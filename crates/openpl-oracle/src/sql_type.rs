use crate::DbError;
use serde_json::{json, Value};
use std::fmt;
use std::io::{Cursor, Read};
use std::str::FromStr;

#[allow(non_camel_case_types)]
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum OracleType {
    Number(u8, i8),
    Float(u8),
    BinaryFloat,
    BinaryDouble,
    Int64,
    UInt64,
    Varchar2(u32),
    Date,
    Timestamp(u8),
    TimestampTZ(u8),
    TimestampLTZ(u8),
    CLOB,
    NCLOB,
    BLOB,
    BFILE,
    Long,
    LongRaw,
    RefCursor,
    Object(String),
    Other(String),
}

impl OracleType {
    pub fn from_jdbc(name: &str) -> Self {
        let name = name.trim().to_ascii_uppercase();
        match name.as_str() {
            "NUMBER" | "DECIMAL" | "NUMERIC" => Self::Number(0, 0),
            "FLOAT" => Self::Float(0),
            "BINARY_FLOAT" => Self::BinaryFloat,
            "BINARY_DOUBLE" => Self::BinaryDouble,
            "DATE" => Self::Date,
            "TIMESTAMP WITH TIME ZONE" => Self::TimestampTZ(9),
            "TIMESTAMP WITH LOCAL TIME ZONE" => Self::TimestampLTZ(9),
            "TIMESTAMP" => Self::Timestamp(9),
            "CLOB" => Self::CLOB,
            "NCLOB" => Self::NCLOB,
            "BLOB" => Self::BLOB,
            "BFILE" => Self::BFILE,
            "LONG" => Self::Long,
            "LONG RAW" => Self::LongRaw,
            "REF CURSOR" | "SYS_REFCURSOR" => Self::RefCursor,
            _ if name.starts_with("VARCHAR2") => Self::Varchar2(0),
            _ if name.starts_with("OBJECT") => Self::Object(name),
            _ => Self::Other(name),
        }
    }

    fn bind_kind(&self) -> &'static str {
        match self {
            Self::Number(..)
            | Self::Float(..)
            | Self::BinaryFloat
            | Self::BinaryDouble
            | Self::Int64
            | Self::UInt64 => "Number",
            Self::Date => "Date",
            Self::Timestamp(..) | Self::TimestampTZ(..) | Self::TimestampLTZ(..) => "Timestamp",
            Self::CLOB | Self::NCLOB => "Clob",
            Self::RefCursor => "Cursor",
            _ => "Text",
        }
    }
}

impl fmt::Display for OracleType {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Number(0, 0) => f.write_str("NUMBER"),
            Self::Number(precision, scale) => write!(f, "NUMBER({precision},{scale})"),
            Self::Float(0) => f.write_str("FLOAT"),
            Self::Float(precision) => write!(f, "FLOAT({precision})"),
            Self::BinaryFloat => f.write_str("BINARY_FLOAT"),
            Self::BinaryDouble => f.write_str("BINARY_DOUBLE"),
            Self::Int64 => f.write_str("INT64"),
            Self::UInt64 => f.write_str("UINT64"),
            Self::Varchar2(0) => f.write_str("VARCHAR2"),
            Self::Varchar2(length) => write!(f, "VARCHAR2({length})"),
            Self::Date => f.write_str("DATE"),
            Self::Timestamp(precision) => write!(f, "TIMESTAMP({precision})"),
            Self::TimestampTZ(precision) => write!(f, "TIMESTAMP({precision}) WITH TIME ZONE"),
            Self::TimestampLTZ(precision) => {
                write!(f, "TIMESTAMP({precision}) WITH LOCAL TIME ZONE")
            }
            Self::CLOB => f.write_str("CLOB"),
            Self::NCLOB => f.write_str("NCLOB"),
            Self::BLOB => f.write_str("BLOB"),
            Self::BFILE => f.write_str("BFILE"),
            Self::Long => f.write_str("LONG"),
            Self::LongRaw => f.write_str("LONG RAW"),
            Self::RefCursor => f.write_str("REF CURSOR"),
            Self::Object(name) | Self::Other(name) => f.write_str(name),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ParseOracleTypeError;

impl fmt::Display for ParseOracleTypeError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("fecha u hora Oracle inválida")
    }
}

impl std::error::Error for ParseOracleTypeError {}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Timestamp {
    year: i32,
    month: u32,
    day: u32,
    hour: u32,
    minute: u32,
    second: u32,
    nanosecond: u32,
    tz_offset: i32,
}

impl Timestamp {
    pub fn year(&self) -> i32 {
        self.year
    }
    pub fn month(&self) -> u32 {
        self.month
    }
    pub fn day(&self) -> u32 {
        self.day
    }
    pub fn hour(&self) -> u32 {
        self.hour
    }
    pub fn minute(&self) -> u32 {
        self.minute
    }
    pub fn second(&self) -> u32 {
        self.second
    }
    pub fn nanosecond(&self) -> u32 {
        self.nanosecond
    }
    pub fn tz_offset(&self) -> i32 {
        self.tz_offset
    }
}

impl FromStr for Timestamp {
    type Err = ParseOracleTypeError;

    fn from_str(input: &str) -> Result<Self, Self::Err> {
        let mut text = input.trim();
        let mut tz_offset = 0;
        if text.ends_with('Z') || text.ends_with('z') {
            text = &text[..text.len() - 1];
        } else if text.len() >= 6 {
            let offset_start = text.len() - 6;
            let offset = &text[offset_start..];
            if (offset.starts_with('+') || offset.starts_with('-')) && offset.as_bytes()[3] == b':'
            {
                let hours: i32 = offset[1..3].parse().map_err(|_| ParseOracleTypeError)?;
                let minutes: i32 = offset[4..6].parse().map_err(|_| ParseOracleTypeError)?;
                let sign = if offset.starts_with('-') { -1 } else { 1 };
                tz_offset = sign * (hours * 3600 + minutes * 60);
                text = text[..offset_start].trim_end();
            }
        }

        let (date, time) = text.split_once(['T', ' ']).unwrap_or((text, "00:00:00"));
        let mut date_parts = date.split('-');
        let year = date_parts
            .next()
            .ok_or(ParseOracleTypeError)?
            .parse()
            .map_err(|_| ParseOracleTypeError)?;
        let month = date_parts
            .next()
            .ok_or(ParseOracleTypeError)?
            .parse()
            .map_err(|_| ParseOracleTypeError)?;
        let day = date_parts
            .next()
            .ok_or(ParseOracleTypeError)?
            .parse()
            .map_err(|_| ParseOracleTypeError)?;
        if date_parts.next().is_some() {
            return Err(ParseOracleTypeError);
        }

        let mut time_parts = time.split(':');
        let hour = time_parts
            .next()
            .ok_or(ParseOracleTypeError)?
            .parse()
            .map_err(|_| ParseOracleTypeError)?;
        let minute = time_parts
            .next()
            .ok_or(ParseOracleTypeError)?
            .parse()
            .map_err(|_| ParseOracleTypeError)?;
        let seconds = time_parts.next().ok_or(ParseOracleTypeError)?;
        if time_parts.next().is_some() {
            return Err(ParseOracleTypeError);
        }
        let (second, fraction) = seconds.split_once('.').unwrap_or((seconds, ""));
        let second = second.parse().map_err(|_| ParseOracleTypeError)?;
        let nanosecond = if fraction.is_empty() {
            0
        } else {
            let digits = fraction.trim_end_matches(|c: char| !c.is_ascii_digit());
            if digits.is_empty() || digits.len() > 9 || !digits.bytes().all(|c| c.is_ascii_digit())
            {
                return Err(ParseOracleTypeError);
            }
            format!("{digits:0<9}")
                .parse()
                .map_err(|_| ParseOracleTypeError)?
        };
        if !(1..=12).contains(&month)
            || !(1..=31).contains(&day)
            || hour > 23
            || minute > 59
            || second > 59
        {
            return Err(ParseOracleTypeError);
        }
        Ok(Self {
            year,
            month,
            day,
            hour,
            minute,
            second,
            nanosecond,
            tz_offset,
        })
    }
}

impl fmt::Display for Timestamp {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            f,
            "{:04}-{:02}-{:02} {:02}:{:02}:{:02}",
            self.year, self.month, self.day, self.hour, self.minute, self.second
        )?;
        if self.nanosecond > 0 {
            let fraction = format!(".{:09}", self.nanosecond);
            f.write_str(fraction.trim_end_matches('0'))?;
        }
        if self.tz_offset != 0 {
            let minutes = self.tz_offset.unsigned_abs() / 60;
            let sign = if self.tz_offset < 0 { '-' } else { '+' };
            write!(f, " {sign}{:02}:{:02}", minutes / 60, minutes % 60)?;
        }
        Ok(())
    }
}

#[derive(Debug, Clone)]
pub struct BindInput {
    pub kind: &'static str,
    pub value: Value,
    pub output: bool,
}

impl BindInput {
    pub fn input(kind: &'static str, value: Value) -> Self {
        Self {
            kind,
            value,
            output: false,
        }
    }
}

pub trait ToSql {
    fn bind_input(&self) -> BindInput;
    fn null_kind() -> &'static str
    where
        Self: Sized,
    {
        "Text"
    }
}

impl<T: ToSql + ?Sized> ToSql for &T {
    fn bind_input(&self) -> BindInput {
        (**self).bind_input()
    }
}

impl ToSql for str {
    fn bind_input(&self) -> BindInput {
        BindInput::input("Text", json!(self))
    }
}
impl ToSql for String {
    fn bind_input(&self) -> BindInput {
        self.as_str().bind_input()
    }
}
impl ToSql for bool {
    fn bind_input(&self) -> BindInput {
        BindInput::input("Text", json!(self.to_string()))
    }
}
macro_rules! number_bind {
    ($($ty:ty),+ $(,)?) => {$ (
        impl ToSql for $ty {
            fn bind_input(&self) -> BindInput { BindInput::input("Number", json!(self.to_string())) }
            fn null_kind() -> &'static str { "Number" }
        }
    )+};
}
number_bind!(i8, i16, i32, i64, u8, u16, u32, u64, f32, f64);
impl ToSql for Timestamp {
    fn bind_input(&self) -> BindInput {
        BindInput::input("Timestamp", json!(self.to_string()))
    }
    fn null_kind() -> &'static str {
        "Timestamp"
    }
}
impl<T: ToSql> ToSql for Option<T> {
    fn bind_input(&self) -> BindInput {
        match self {
            Some(value) => value.bind_input(),
            None => BindInput::input(T::null_kind(), Value::Null),
        }
    }
}
impl ToSql for OracleType {
    fn bind_input(&self) -> BindInput {
        BindInput {
            kind: self.bind_kind(),
            value: Value::Null,
            output: true,
        }
    }
}

pub trait FromSqlValue: Sized {
    fn from_sql_value(value: &SqlValue) -> Result<Self, DbError>;
}

#[derive(Debug, Clone)]
pub struct SqlValue {
    pub value: Option<String>,
    pub oracle_type: OracleType,
}

impl SqlValue {
    pub fn oracle_type(&self) -> Result<&OracleType, DbError> {
        Ok(&self.oracle_type)
    }
    pub fn is_null(&self) -> Result<bool, DbError> {
        Ok(self.value.is_none())
    }
    pub fn get<T: FromSqlValue>(&self) -> Result<T, DbError> {
        T::from_sql_value(self)
    }
}

impl FromSqlValue for String {
    fn from_sql_value(value: &SqlValue) -> Result<Self, DbError> {
        value
            .value
            .clone()
            .ok_or_else(|| DbError::from_code(None, "El valor Oracle es NULL."))
    }
}
impl<T: FromSqlValue> FromSqlValue for Option<T> {
    fn from_sql_value(value: &SqlValue) -> Result<Self, DbError> {
        if value.value.is_none() {
            Ok(None)
        } else {
            T::from_sql_value(value).map(Some)
        }
    }
}
impl FromSqlValue for Timestamp {
    fn from_sql_value(value: &SqlValue) -> Result<Self, DbError> {
        value
            .value
            .as_deref()
            .ok_or_else(|| DbError::from_code(None, "El valor Oracle es NULL."))?
            .parse()
            .map_err(|error: ParseOracleTypeError| DbError::from_code(None, &error.to_string()))
    }
}
macro_rules! number_from_value {
    ($($ty:ty),+ $(,)?) => {$ (
        impl FromSqlValue for $ty {
            fn from_sql_value(value: &SqlValue) -> Result<Self, DbError> {
                value.value.as_deref().ok_or_else(|| DbError::from_code(None, "El valor Oracle es NULL."))?
                    .parse().map_err(|_| DbError::from_code(None, "El valor Oracle no es numérico."))
            }
        }
    )+};
}
number_from_value!(i32, i64, u32, u64, usize);

#[derive(Debug, Clone)]
pub struct Clob(Cursor<Vec<u8>>);
impl Clob {
    pub fn new(text: String) -> Self {
        Self(Cursor::new(text.into_bytes()))
    }
}
impl Read for Clob {
    fn read(&mut self, buffer: &mut [u8]) -> std::io::Result<usize> {
        self.0.read(buffer)
    }
}
pub type Nclob = Clob;
impl FromSqlValue for Clob {
    fn from_sql_value(value: &SqlValue) -> Result<Self, DbError> {
        Ok(Self::new(value.value.clone().unwrap_or_default()))
    }
}

#[derive(Debug, Clone)]
pub struct RefCursor {
    pub columns: Vec<crate::ColumnInfo>,
    pub rows: Vec<Vec<Option<String>>>,
    pub more: bool,
}
impl RefCursor {
    pub fn query(self) -> Result<crate::ResultSet<'static, crate::Row>, DbError> {
        Ok(crate::ResultSet::inline(self.columns, self.rows))
    }
}
