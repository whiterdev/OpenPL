//! Parámetros de conexión y dueño de una conexión JDBC Thin.

use crate::{Connection, DbError, DbVersion, ErrorKind};
use serde::{Deserialize, Serialize};
use std::sync::Arc;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum Role {
    Normal,
    SysDba,
    SysOper,
}

#[derive(Clone, Deserialize)]
pub struct ConnectParams {
    pub user: String,
    pub password: String,
    pub db: String,
    pub role: Role,
}

impl std::fmt::Debug for ConnectParams {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ConnectParams")
            .field("user", &self.user)
            .field("password", &"***")
            .field("db", &self.db)
            .field("role", &self.role)
            .finish()
    }
}

pub struct DbConn {
    conn: Arc<Connection>,
    server_version: DbVersion,
}

impl DbConn {
    pub fn connect(params: &ConnectParams) -> Result<Self, DbError> {
        let conn = Connection::connect(
            &params.user,
            &params.password,
            &params.db,
            &format!("{:?}", params.role),
        )?;
        let server_version = conn.server_version();
        if server_version.major == 0 {
            return Err(DbError::from_code(
                None,
                "El servidor Oracle no devolvió una versión reconocible.",
            ));
        }
        if server_version < DbVersion::new(12, 1, 0) {
            return Err(DbError {
                code: None,
                kind: ErrorKind::Other,
                message: format!(
                    "OpenPL requiere Oracle 12.1 o superior; el servidor es {server_version}."
                ),
                offset: None,
            });
        }
        Ok(Self {
            conn: Arc::new(conn),
            server_version,
        })
    }

    pub fn server_version(&self) -> DbVersion {
        self.server_version
    }
    pub fn raw(&self) -> &Connection {
        &self.conn
    }
    pub fn shared(&self) -> Arc<Connection> {
        self.conn.clone()
    }
    pub fn ping(&self) -> Result<(), DbError> {
        self.conn.ping()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn debug_oculta_password() {
        let params = ConnectParams {
            user: "hr".into(),
            password: "s3cr3t".into(),
            db: "dev".into(),
            role: Role::Normal,
        };
        assert!(!format!("{params:?}").contains("s3cr3t"));
    }
}
