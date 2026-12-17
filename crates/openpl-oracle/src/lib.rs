//! Acceso a Oracle para OpenPL.

pub mod connect;
mod driver;
pub mod error;
pub mod jdbc_runtime;
pub mod sql_type;
pub mod version;

pub use connect::{ConnectParams, DbConn, Role};
pub use driver::{
    prewarm_jdbc_bridge, ColumnInfo, Connection, FromBindValue, FromRow, QueryAs, ResultSet, Row,
    Statement, StatementBuilder, StatementType,
};
pub use error::{classify, DbError, ErrorKind};
pub use jdbc_runtime::{check_runtime, jdbc_info, JdbcInfo};
pub use sql_type::ParseOracleTypeError;
pub use version::{check_compat, Compat, DbVersion, JDBC_DRIVER_VERSION};

pub type Error = DbError;
