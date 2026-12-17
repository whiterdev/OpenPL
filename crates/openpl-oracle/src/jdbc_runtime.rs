//! Estado local del runtime Java y del artefacto JDBC incluido.

use crate::{DbError, JDBC_DRIVER_VERSION};
use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
pub struct JdbcInfo {
    pub driver_version: String,
    pub runtime_ready: bool,
    pub error: Option<String>,
}

pub fn jdbc_info() -> JdbcInfo {
    match crate::driver::runtime_paths() {
        Ok((java, bridge)) => {
            let java_ready = std::process::Command::new(&java)
                .arg("-version")
                .output()
                .is_ok_and(|result| result.status.success());
            let error = if !java_ready {
                Some("No se encontró el runtime Java de OpenPL.".to_string())
            } else if !bridge.is_file() {
                Some("No se encontró el puente JDBC Thin de OpenPL.".to_string())
            } else {
                None
            };
            JdbcInfo {
                driver_version: format!(
                    "{}.{}",
                    JDBC_DRIVER_VERSION.major, JDBC_DRIVER_VERSION.minor
                ),
                runtime_ready: error.is_none(),
                error,
            }
        }
        Err(error) => JdbcInfo {
            driver_version: format!(
                "{}.{}",
                JDBC_DRIVER_VERSION.major, JDBC_DRIVER_VERSION.minor
            ),
            runtime_ready: false,
            error: Some(error.message),
        },
    }
}

pub fn check_runtime() -> Result<(), DbError> {
    let (java, bridge) = crate::driver::runtime_paths()?;
    if !std::process::Command::new(&java)
        .arg("-version")
        .output()
        .is_ok_and(|result| result.status.success())
    {
        return Err(DbError::from_code(
            None,
            "No se encontró el runtime Java de OpenPL.",
        ));
    }
    if !bridge.is_file() {
        return Err(DbError::from_code(
            None,
            "No se encontró el puente JDBC Thin de OpenPL.",
        ));
    }
    Ok(())
}
