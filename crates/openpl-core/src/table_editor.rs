//! Metadatos del editor de tablas. Cada sección usa una consulta fija.

use crate::sql::{result_columns, row_cells, Column};
use openpl_oracle::{DbConn, DbError};
use oracle::sql_type::ToSql;
use serde::{Deserialize, Serialize};

#[derive(Clone, Copy, Debug, Deserialize)]
pub enum Section {
    General,
    Columnas,
    Claves,
    Restricciones,
    #[serde(rename = "Índices")]
    Indices,
    Privilegios,
    Triggers,
}

#[derive(Serialize)]
pub struct Metadata {
    columns: Vec<Column>,
    rows: Vec<Vec<Option<String>>>,
}

fn query(section: Section) -> &'static str {
    match section {
        Section::General => "SELECT t.TABLE_NAME, c.COMMENTS, t.TABLESPACE_NAME, t.LOGGING, t.PCT_FREE, t.INI_TRANS,
             t.TEMPORARY, t.DURATION, t.COMPRESSION, t.COMPRESS_FOR
      FROM ALL_TABLES t LEFT JOIN ALL_TAB_COMMENTS c ON c.OWNER = t.OWNER AND c.TABLE_NAME = t.TABLE_NAME
      WHERE t.OWNER = :owner AND t.TABLE_NAME = :name",
        Section::Columnas => "SELECT c.COLUMN_NAME, c.DATA_TYPE, c.CHAR_LENGTH, c.DATA_PRECISION, c.DATA_SCALE, c.NULLABLE, c.DATA_DEFAULT, m.COMMENTS,
             c.VIRTUAL_COLUMN, c.HIDDEN_COLUMN, c.DEFAULT_ON_NULL, c.IDENTITY_COLUMN, c.CHAR_USED, c.DATA_LENGTH, c.DATA_TYPE_OWNER
      FROM ALL_TAB_COLS c LEFT JOIN ALL_COL_COMMENTS m
        ON m.OWNER = c.OWNER AND m.TABLE_NAME = c.TABLE_NAME AND m.COLUMN_NAME = c.COLUMN_NAME
      WHERE c.OWNER = :owner AND c.TABLE_NAME = :name AND c.USER_GENERATED = 'YES'
      ORDER BY c.COLUMN_ID NULLS LAST, c.COLUMN_NAME",
        Section::Claves => "SELECT c.CONSTRAINT_NAME, c.CONSTRAINT_TYPE, d.COLUMN_NAME, c.STATUS, c.R_OWNER, c.R_CONSTRAINT_NAME,
             rc.TABLE_NAME, rd.COLUMN_NAME, c.DELETE_RULE, c.DEFERRABLE, c.DEFERRED, c.VALIDATED
      FROM ALL_CONSTRAINTS c JOIN ALL_CONS_COLUMNS d ON d.OWNER = c.OWNER AND d.CONSTRAINT_NAME = c.CONSTRAINT_NAME
      LEFT JOIN ALL_CONSTRAINTS rc ON rc.OWNER = c.R_OWNER AND rc.CONSTRAINT_NAME = c.R_CONSTRAINT_NAME
      LEFT JOIN ALL_CONS_COLUMNS rd ON rd.OWNER = rc.OWNER AND rd.CONSTRAINT_NAME = rc.CONSTRAINT_NAME AND rd.POSITION = d.POSITION
      WHERE c.OWNER = :owner AND c.TABLE_NAME = :name AND c.CONSTRAINT_TYPE IN ('P','U','R')
      ORDER BY c.CONSTRAINT_NAME, d.POSITION",
        Section::Restricciones => "SELECT CONSTRAINT_NAME, STATUS, SEARCH_CONDITION, DEFERRABLE, DEFERRED, VALIDATED
      FROM ALL_CONSTRAINTS WHERE OWNER = :owner AND TABLE_NAME = :name AND CONSTRAINT_TYPE = 'C' ORDER BY CONSTRAINT_NAME",
        Section::Indices => "SELECT i.INDEX_NAME, i.OWNER, i.UNIQUENESS, i.INDEX_TYPE, c.COLUMN_NAME, c.DESCEND, i.STATUS,
             i.VISIBILITY, i.LOGGING, i.TABLESPACE_NAME
      FROM ALL_INDEXES i LEFT JOIN ALL_IND_COLUMNS c ON c.INDEX_OWNER = i.OWNER AND c.INDEX_NAME = i.INDEX_NAME
      WHERE i.TABLE_OWNER = :owner AND i.TABLE_NAME = :name ORDER BY i.OWNER, i.INDEX_NAME, c.COLUMN_POSITION",
        Section::Privilegios => "SELECT GRANTEE, PRIVILEGE, GRANTABLE, GRANTOR FROM ALL_TAB_PRIVS WHERE TABLE_SCHEMA = :owner AND TABLE_NAME = :name ORDER BY GRANTEE, PRIVILEGE",
        Section::Triggers => "SELECT TRIGGER_NAME, OWNER, STATUS, TRIGGER_TYPE, TRIGGERING_EVENT FROM ALL_TRIGGERS WHERE TABLE_OWNER = :owner AND TABLE_NAME = :name AND BASE_OBJECT_TYPE = 'TABLE' ORDER BY OWNER, TRIGGER_NAME",
    }
}

pub fn load(conn: &DbConn, owner: &str, name: &str, section: Section) -> Result<Metadata, DbError> {
    let params: &[(&str, &dyn ToSql)] = &[("owner", &owner), ("name", &name)];
    let result = conn.raw().query_named(query(section), params)?;
    let columns = result_columns(result.column_info());
    let rows = result
        .map(|row| row_cells(&row?))
        .collect::<Result<_, _>>()?;
    Ok(Metadata { columns, rows })
}
