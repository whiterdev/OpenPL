use crate::sql_type::{BindInput, Clob, FromSqlValue, OracleType, RefCursor, SqlValue, ToSql};
use crate::{DbError, DbVersion};
use openpl_jdbc::JdbcProcess;
use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::marker::PhantomData;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};

static PREWARMED_PROCESS: OnceLock<Mutex<Option<Arc<JdbcProcess>>>> = OnceLock::new();

fn prewarmed_process() -> &'static Mutex<Option<Arc<JdbcProcess>>> {
    PREWARMED_PROCESS.get_or_init(|| Mutex::new(None))
}

pub fn prewarm_jdbc_bridge() -> Result<(), DbError> {
    let mut warmed = prewarmed_process().lock().unwrap();
    if warmed.is_some() {
        return Ok(());
    }

    let (java, bridge) = runtime_paths()?;
    let process = Arc::new(JdbcProcess::spawn(&java, &bridge).map_err(DbError::from_bridge)?);
    process
        .request("ready", Value::Null)
        .map_err(DbError::from_bridge)?;
    *warmed = Some(process);
    Ok(())
}

fn take_or_spawn_process(java: &Path, bridge: &Path) -> Result<Arc<JdbcProcess>, DbError> {
    let warmed = prewarmed_process().lock().unwrap().take();
    if let Some(process) = warmed.filter(|process| process.is_running()) {
        return Ok(process);
    }

    JdbcProcess::spawn(java, bridge)
        .map(Arc::new)
        .map_err(DbError::from_bridge)
}

#[derive(Debug, Clone)]
pub struct ColumnInfo {
    name: String,
    oracle_type: OracleType,
    numeric: bool,
    lob: bool,
}

impl ColumnInfo {
    pub fn name(&self) -> &str {
        &self.name
    }
    pub fn oracle_type(&self) -> &OracleType {
        &self.oracle_type
    }
    pub fn numeric(&self) -> bool {
        self.numeric
    }
    pub fn lob(&self) -> bool {
        self.lob
    }
}

#[derive(Debug, Clone)]
pub struct Row {
    values: Vec<SqlValue>,
}

impl Row {
    pub fn sql_values(&self) -> &[SqlValue] {
        &self.values
    }

    pub fn get<I, T>(&self, index: I) -> Result<T, DbError>
    where
        I: TryInto<usize>,
        T: FromSqlValue,
    {
        let index = index
            .try_into()
            .map_err(|_| DbError::from_code(None, "Índice de columna inválido."))?;
        self.values
            .get(index)
            .ok_or_else(|| DbError::from_code(None, "Índice de columna fuera de rango."))?
            .get()
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StatementType {
    Select,
    Create,
    Insert,
    Update,
    Delete,
    Merge,
    Begin,
    Declare,
    Call,
    Commit,
    Rollback,
    Other,
}

pub struct Connection {
    process: Arc<JdbcProcess>,
    server_version: DbVersion,
}

impl Connection {
    pub fn connect(user: &str, password: &str, db: &str, role: &str) -> Result<Self, DbError> {
        let (java, bridge) = runtime_paths()?;
        let process = take_or_spawn_process(&java, &bridge)?;
        let tns_admin = std::env::var("TNS_ADMIN").unwrap_or_default();
        let result = process
            .request(
                "open",
                json!({
                    "user": user,
                    "password": password,
                    "db": db,
                    "role": role,
                    "tnsAdmin": tns_admin,
                }),
            )
            .map_err(DbError::from_bridge)?;
        let server_version = DbVersion::new(
            result
                .get("serverMajor")
                .and_then(Value::as_u64)
                .unwrap_or(0) as u32,
            result
                .get("serverMinor")
                .and_then(Value::as_u64)
                .unwrap_or(0) as u32,
            result
                .get("serverUpdate")
                .and_then(Value::as_u64)
                .unwrap_or(0) as u32,
        );
        Ok(Self {
            process,
            server_version,
        })
    }

    pub fn server_version(&self) -> DbVersion {
        self.server_version
    }

    pub fn query_named(
        &self,
        sql: &str,
        binds: &[(&str, &dyn ToSql)],
    ) -> Result<ResultSet<'static, Row>, DbError> {
        let mut args = Map::new();
        args.insert("sql".into(), json!(sql));
        args.insert("pageSize".into(), json!(50));
        args.insert("binds".into(), bind_map(binds));
        let result = self.request("query", Value::Object(args))?;
        ResultSet::from_bridge(self.process.clone(), result, 50)
    }

    pub fn query(
        &self,
        sql: &str,
        binds: &[&dyn ToSql],
    ) -> Result<ResultSet<'static, Row>, DbError> {
        let names: Vec<String> = (1..=binds.len()).map(|index| index.to_string()).collect();
        let named: Vec<(&str, &dyn ToSql)> = names
            .iter()
            .zip(binds)
            .map(|(name, value)| (name.as_str(), *value))
            .collect();
        self.query_named(sql, &named)
    }

    pub fn query_as<T: FromRow>(
        &self,
        sql: &str,
        binds: &[&dyn ToSql],
    ) -> Result<QueryAs<T>, DbError> {
        Ok(QueryAs {
            rows: self.query(sql, binds)?,
            marker: PhantomData,
        })
    }

    pub fn query_row_as<T: FromRow>(&self, sql: &str, binds: &[&dyn ToSql]) -> Result<T, DbError> {
        self.query_as(sql, binds)?
            .next()
            .transpose()?
            .ok_or_else(|| DbError::from_code(None, "Oracle no devolvió filas."))
    }

    pub fn execute(&self, sql: &str, binds: &[&dyn ToSql]) -> Result<u64, DbError> {
        let names: Vec<String> = (1..=binds.len()).map(|index| index.to_string()).collect();
        let named: Vec<(&str, &dyn ToSql)> = names
            .iter()
            .zip(binds)
            .map(|(name, value)| (name.as_str(), *value))
            .collect();
        let result = self.execute_request(sql, &named, &[], 50)?;
        Ok(result
            .get("updateCount")
            .and_then(Value::as_u64)
            .unwrap_or(0))
    }

    pub fn execute_named(
        &self,
        sql: &str,
        binds: &[(&str, &dyn ToSql)],
    ) -> Result<Statement, DbError> {
        let outputs = binds
            .iter()
            .filter_map(|(name, bind)| {
                let input = bind.bind_input();
                input
                    .output
                    .then(|| json!({"name": name, "kind": input.kind}))
            })
            .collect::<Vec<_>>();
        let result = self.execute_request(sql, binds, &outputs, 50)?;
        Ok(Statement::from_result(self.clone(), sql, result))
    }

    pub fn statement(&self, sql: &str) -> StatementBuilder<'_> {
        StatementBuilder {
            connection: self,
            sql: sql.to_string(),
            page_size: 50,
            lob_preview: false,
        }
    }

    pub fn commit(&self) -> Result<(), DbError> {
        self.request("commit", Value::Null).map(|_| ())
    }

    pub fn rollback(&self) -> Result<(), DbError> {
        self.request("rollback", Value::Null).map(|_| ())
    }

    pub fn ping(&self) -> Result<(), DbError> {
        let response = self.request("ping", Value::Null)?;
        if response.get("connected").and_then(Value::as_bool) == Some(true) {
            Ok(())
        } else {
            Err(DbError::from_code(
                Some("ORA-03114".into()),
                "Se perdió la conexión con Oracle.",
            ))
        }
    }

    pub fn read_output(&self, limit: usize) -> Result<Vec<String>, DbError> {
        let result = self.request("dbms_output", json!({"limit": limit}))?;
        serde_json::from_value(result["lines"].clone())
            .map_err(|_| DbError::from_code(None, "Respuesta DBMS_OUTPUT inválida."))
    }

    pub fn break_execution(&self) -> Result<(), DbError> {
        self.request("cancel", Value::Null).map(|_| ())
    }

    fn execute_request(
        &self,
        sql: &str,
        binds: &[(&str, &dyn ToSql)],
        outputs: &[Value],
        page_size: usize,
    ) -> Result<Value, DbError> {
        let result = self.request(
            "execute",
            json!({
                "sql": sql,
                "binds": bind_map(binds),
                "outputs": outputs,
                "pageSize": page_size,
            }),
        )?;
        Ok(result)
    }

    fn request(&self, operation: &str, args: Value) -> Result<Value, DbError> {
        self.process
            .request(operation, args)
            .map_err(DbError::from_bridge)
    }
}

impl Clone for Connection {
    fn clone(&self) -> Self {
        Self {
            process: self.process.clone(),
            server_version: self.server_version,
        }
    }
}

pub struct StatementBuilder<'a> {
    connection: &'a Connection,
    sql: String,
    page_size: usize,
    lob_preview: bool,
}

impl StatementBuilder<'_> {
    pub fn fetch_array_size(&mut self, size: u32) -> &mut Self {
        self.page_size = size.max(1) as usize;
        self
    }

    pub fn lob_locator(&mut self) -> &mut Self {
        self.lob_preview = true;
        self
    }

    pub fn build(&self) -> Result<Statement, DbError> {
        Ok(Statement {
            connection: self.connection.clone(),
            sql: self.sql.clone(),
            kind: statement_type(&self.sql),
            page_size: self.page_size,
            lob_preview: self.lob_preview,
            outputs: HashMap::new(),
            result: Value::Null,
            row_count: 0,
        })
    }
}

pub struct Statement {
    connection: Connection,
    sql: String,
    kind: StatementType,
    page_size: usize,
    lob_preview: bool,
    outputs: HashMap<String, Value>,
    result: Value,
    row_count: u64,
}

impl Statement {
    pub fn statement_type(&self) -> StatementType {
        self.kind
    }
    pub fn is_query(&self) -> bool {
        matches!(self.kind, StatementType::Select)
    }

    pub fn into_result_set_named<T>(
        self,
        binds: &[(&str, &dyn ToSql)],
    ) -> Result<ResultSet<'static, Row>, DbError> {
        let _ = PhantomData::<T>;
        let mut args = Map::new();
        args.insert("sql".into(), json!(self.sql));
        args.insert("pageSize".into(), json!(self.page_size));
        args.insert("lobPreview".into(), json!(self.lob_preview));
        args.insert("binds".into(), bind_map(binds));
        let result = self.connection.request("query", Value::Object(args))?;
        ResultSet::from_bridge(self.connection.process.clone(), result, self.page_size)
    }

    pub fn execute_named(&mut self, binds: &[(&str, &dyn ToSql)]) -> Result<(), DbError> {
        let outputs = binds
            .iter()
            .filter_map(|(name, bind)| {
                let input = bind.bind_input();
                input
                    .output
                    .then(|| json!({"name": name, "kind": input.kind}))
            })
            .collect::<Vec<_>>();
        self.result =
            self.connection
                .execute_request(&self.sql, binds, &outputs, self.page_size)?;
        self.row_count = self
            .result
            .get("updateCount")
            .and_then(Value::as_u64)
            .unwrap_or(0);
        self.read_outputs();
        Ok(())
    }

    pub fn execute(&mut self, types: &[&OracleType]) -> Result<(), DbError> {
        let names: Vec<String> = (1..=types.len()).map(|index| index.to_string()).collect();
        let binds: Vec<(&str, &dyn ToSql)> = names
            .iter()
            .zip(types)
            .map(|(name, value)| (name.as_str(), *value as &dyn ToSql))
            .collect();
        self.execute_named(&binds)
    }

    pub fn bind_value<K: ToString, T: FromBindValue>(&self, key: K) -> Result<T, DbError> {
        let key = key.to_string();
        let value = self.outputs.get(&key).unwrap_or(&Value::Null);
        T::from_bind_value(value)
    }

    pub fn row_count(&self) -> Result<u64, DbError> {
        Ok(self.row_count)
    }

    pub fn returned_values(&self, name: &str) -> Result<Vec<String>, DbError> {
        let Some(value) = self.outputs.get(name) else {
            return Ok(Vec::new());
        };
        if let Some(values) = value.as_array() {
            Ok(values.iter().filter_map(value_as_string).collect())
        } else {
            Ok(value_as_string(value).into_iter().collect())
        }
    }

    fn from_result(connection: Connection, sql: &str, result: Value) -> Self {
        let mut statement = Self {
            connection,
            sql: sql.to_string(),
            kind: statement_type(sql),
            page_size: 50,
            lob_preview: false,
            outputs: HashMap::new(),
            row_count: result
                .get("updateCount")
                .and_then(Value::as_u64)
                .unwrap_or(0),
            result,
        };
        statement.read_outputs();
        statement
    }

    fn read_outputs(&mut self) {
        if let Some(outputs) = self.result.get("outputs").and_then(Value::as_array) {
            for item in outputs {
                if let Some(name) = item.get("name").and_then(Value::as_str) {
                    let value = item.get("value").cloned().unwrap_or_else(|| item.clone());
                    self.outputs.insert(name.to_string(), value);
                }
            }
        }
    }
}

pub trait FromBindValue: Sized {
    fn from_bind_value(value: &Value) -> Result<Self, DbError>;
}

impl FromBindValue for String {
    fn from_bind_value(value: &Value) -> Result<Self, DbError> {
        value_as_string(value).ok_or_else(|| DbError::from_code(None, "El parámetro OUT es NULL."))
    }
}
impl<T: FromBindValue> FromBindValue for Option<T> {
    fn from_bind_value(value: &Value) -> Result<Self, DbError> {
        if value.is_null() {
            Ok(None)
        } else {
            T::from_bind_value(value).map(Some)
        }
    }
}
impl FromBindValue for i32 {
    fn from_bind_value(value: &Value) -> Result<Self, DbError> {
        value_as_string(value)
            .ok_or_else(|| DbError::from_code(None, "El parámetro OUT es NULL."))?
            .parse()
            .map_err(|_| DbError::from_code(None, "El parámetro OUT no es entero."))
    }
}
impl FromBindValue for Clob {
    fn from_bind_value(value: &Value) -> Result<Self, DbError> {
        Ok(Clob::new(value_as_string(value).unwrap_or_default()))
    }
}
impl FromBindValue for RefCursor {
    fn from_bind_value(value: &Value) -> Result<Self, DbError> {
        let columns = parse_columns(
            value
                .get("columns")
                .and_then(Value::as_array)
                .map(Vec::as_slice)
                .unwrap_or(&[]),
        );
        let rows = parse_page_rows(
            value
                .get("page")
                .and_then(|page| page.get("rows"))
                .and_then(Value::as_array),
        );
        Ok(RefCursor {
            columns,
            rows,
            more: value["page"]["more"].as_bool().unwrap_or(false),
        })
    }
}

pub struct ResultSet<'a, T = Row> {
    process: Option<Arc<JdbcProcess>>,
    cursor: Option<u64>,
    page_size: usize,
    columns: Vec<ColumnInfo>,
    pending: std::collections::VecDeque<Row>,
    more: bool,
    marker: PhantomData<(&'a (), T)>,
}

impl ResultSet<'static, Row> {
    fn from_bridge(
        process: Arc<JdbcProcess>,
        result: Value,
        page_size: usize,
    ) -> Result<Self, DbError> {
        let columns = parse_columns(
            result
                .get("columns")
                .and_then(Value::as_array)
                .map(Vec::as_slice)
                .unwrap_or(&[]),
        );
        let page = result
            .get("page")
            .ok_or_else(|| DbError::from_code(None, "JDBC no devolvió una página."))?;
        let rows: std::collections::VecDeque<Row> =
            parse_page_rows(page.get("rows").and_then(Value::as_array))
                .into_iter()
                .map(|values| row_from_values(&columns, values))
                .collect();
        let more = page.get("more").and_then(Value::as_bool).unwrap_or(false);
        let cursor = result.get("cursor").and_then(Value::as_u64);
        Ok(Self {
            process: Some(process),
            cursor,
            page_size,
            columns,
            pending: rows,
            more,
            marker: PhantomData,
        })
    }

    pub(crate) fn inline(columns: Vec<ColumnInfo>, rows: Vec<Vec<Option<String>>>) -> Self {
        let pending = rows
            .into_iter()
            .map(|values| row_from_values(&columns, values))
            .collect();
        Self {
            process: None,
            cursor: None,
            page_size: 50,
            columns,
            pending,
            more: false,
            marker: PhantomData,
        }
    }

    pub fn column_info(&self) -> &[ColumnInfo] {
        &self.columns
    }

    fn fetch_next_page(&mut self) -> Result<(), DbError> {
        let (Some(process), Some(cursor)) = (&self.process, self.cursor) else {
            self.more = false;
            return Ok(());
        };
        let result = process
            .request(
                "fetch",
                json!({"cursor": cursor, "pageSize": self.page_size}),
            )
            .map_err(DbError::from_bridge)?;
        self.pending = parse_page_rows(result.get("rows").and_then(Value::as_array))
            .into_iter()
            .map(|values| row_from_values(&self.columns, values))
            .collect();
        self.more = result.get("more").and_then(Value::as_bool).unwrap_or(false);
        if !self.more {
            self.cursor = None;
        }
        Ok(())
    }
}

impl Iterator for ResultSet<'static, Row> {
    type Item = Result<Row, DbError>;

    fn next(&mut self) -> Option<Self::Item> {
        if let Some(row) = self.pending.pop_front() {
            return Some(Ok(row));
        }
        if !self.more {
            return None;
        }
        if let Err(error) = self.fetch_next_page() {
            self.more = false;
            return Some(Err(error));
        }
        self.pending.pop_front().map(Ok)
    }
}

impl<'a, T> Drop for ResultSet<'a, T> {
    fn drop(&mut self) {
        if let (Some(process), Some(cursor)) = (&self.process, self.cursor) {
            let _ = process.request("close_cursor", json!({"cursor": cursor}));
        }
    }
}

pub trait FromRow: Sized {
    fn from_row(row: Row) -> Result<Self, DbError>;
}
impl FromRow for Row {
    fn from_row(row: Row) -> Result<Self, DbError> {
        Ok(row)
    }
}
impl<T: FromSqlValue> FromRow for T {
    fn from_row(row: Row) -> Result<Self, DbError> {
        row.get::<usize, T>(0)
    }
}
macro_rules! tuple_from_row {
    ($($index:tt: $type:ident),+ $(,)?) => {
        impl<$($type: FromSqlValue),+> FromRow for ($($type,)+) {
            fn from_row(row: Row) -> Result<Self, DbError> {
                Ok(($(row.get::<usize, $type>($index)?,)+))
            }
        }
    };
}
tuple_from_row!(0: A);
tuple_from_row!(0: A, 1: B);
tuple_from_row!(0: A, 1: B, 2: C);
tuple_from_row!(0: A, 1: B, 2: C, 3: D);
tuple_from_row!(0: A, 1: B, 2: C, 3: D, 4: E);
tuple_from_row!(0: A, 1: B, 2: C, 3: D, 4: E, 5: F);
tuple_from_row!(0: A, 1: B, 2: C, 3: D, 4: E, 5: F, 6: G);
tuple_from_row!(0: A, 1: B, 2: C, 3: D, 4: E, 5: F, 6: G, 7: H);

pub struct QueryAs<T> {
    rows: ResultSet<'static, Row>,
    marker: PhantomData<T>,
}
impl<T: FromRow> Iterator for QueryAs<T> {
    type Item = Result<T, DbError>;
    fn next(&mut self) -> Option<Self::Item> {
        self.rows.next().map(|row| row.and_then(T::from_row))
    }
}

fn bind_map(binds: &[(&str, &dyn ToSql)]) -> Value {
    let mut map = Map::new();
    for (name, value) in binds {
        let BindInput {
            kind,
            value,
            output,
        } = value.bind_input();
        map.insert(
            (*name).to_string(),
            json!({"kind": kind, "value": value, "output": output}),
        );
    }
    Value::Object(map)
}

fn parse_columns(columns: &[Value]) -> Vec<ColumnInfo> {
    columns
        .iter()
        .map(|column| {
            let name = column
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_string();
            let type_name = column
                .get("typeName")
                .and_then(Value::as_str)
                .unwrap_or("UNKNOWN");
            ColumnInfo {
                name,
                oracle_type: OracleType::from_jdbc(type_name),
                numeric: column
                    .get("numeric")
                    .and_then(Value::as_bool)
                    .unwrap_or(false),
                lob: column.get("lob").and_then(Value::as_bool).unwrap_or(false),
            }
        })
        .collect()
}

fn parse_page_rows(rows: Option<&Vec<Value>>) -> Vec<Vec<Option<String>>> {
    rows.into_iter()
        .flatten()
        .map(|row| {
            row.as_array()
                .map(|values| {
                    values
                        .iter()
                        .map(|value| value.as_str().map(str::to_string))
                        .collect()
                })
                .unwrap_or_default()
        })
        .collect()
}

fn row_from_values(columns: &[ColumnInfo], values: Vec<Option<String>>) -> Row {
    let values = values
        .into_iter()
        .enumerate()
        .map(|(index, value)| SqlValue {
            value,
            oracle_type: columns
                .get(index)
                .map(|column| column.oracle_type.clone())
                .unwrap_or(OracleType::Other("UNKNOWN".into())),
        })
        .collect();
    Row { values }
}

fn value_as_string(value: &Value) -> Option<String> {
    if let Some(text) = value.as_str() {
        Some(text.to_string())
    } else if value.is_null() {
        None
    } else {
        Some(value.to_string().trim_matches('"').to_string())
    }
}

fn statement_type(sql: &str) -> StatementType {
    let trimmed = sql.trim_start();
    let first = trimmed
        .split_whitespace()
        .next()
        .unwrap_or("")
        .trim_start_matches('(')
        .to_ascii_uppercase();
    let first = first.trim_end_matches(';');
    match first {
        "SELECT" | "WITH" => StatementType::Select,
        "CREATE" => StatementType::Create,
        "INSERT" => StatementType::Insert,
        "UPDATE" => StatementType::Update,
        "DELETE" => StatementType::Delete,
        "MERGE" => StatementType::Merge,
        "BEGIN" => StatementType::Begin,
        "DECLARE" => StatementType::Declare,
        "CALL" => StatementType::Call,
        "COMMIT" => StatementType::Commit,
        "ROLLBACK" => StatementType::Rollback,
        _ => StatementType::Other,
    }
}

pub(crate) fn runtime_paths() -> Result<(PathBuf, PathBuf), DbError> {
    let java = std::env::var_os("OPENPL_JAVA_EXECUTABLE")
        .map(PathBuf::from)
        .or_else(|| {
            std::env::var_os("JAVA_HOME")
                .map(|home| PathBuf::from(home).join("bin").join(java_name()))
        })
        .unwrap_or_else(|| PathBuf::from(java_name()));
    let bridge = std::env::var_os("OPENPL_JDBC_BRIDGE_JAR")
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../../jdbc-bridge/target/openpl-jdbc-bridge.jar")
        });
    if !bridge.exists() {
        return Err(DbError::from_code(
            None,
            "Falta el puente JDBC Thin de OpenPL.",
        ));
    }
    Ok((java, bridge))
}

fn java_name() -> &'static str {
    if cfg!(windows) {
        "java.exe"
    } else {
        "java"
    }
}
