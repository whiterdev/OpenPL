//! Versiones de servidor y compatibilidad del driver Oracle JDBC Thin.

use serde::Serialize;

pub const JDBC_DRIVER_VERSION: DbVersion = DbVersion::new(19, 25, 0);

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize)]
pub struct DbVersion {
    pub major: u32,
    pub minor: u32,
    pub update: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "kind", content = "reason")]
pub enum Compat {
    Supported,
    Warn(String),
    Unsupported(String),
}

impl DbVersion {
    pub const fn new(major: u32, minor: u32, update: u32) -> Self {
        Self {
            major,
            minor,
            update,
        }
    }
}

impl std::fmt::Display for DbVersion {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}.{}.{}", self.major, self.minor, self.update)
    }
}

const MIN_SERVER: DbVersion = DbVersion::new(12, 1, 0);

pub fn check_compat(_driver: DbVersion, server: DbVersion) -> Compat {
    if server < MIN_SERVER {
        Compat::Unsupported(format!(
            "OpenPL requiere Oracle 12.1 o superior; el servidor es {server}."
        ))
    } else {
        Compat::Supported
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn jdbc_thin_19_25_acepta_oracle_12_1() {
        assert_eq!(
            check_compat(JDBC_DRIVER_VERSION, DbVersion::new(12, 1, 0)),
            Compat::Supported
        );
    }

    #[test]
    fn bloquea_servidores_anteriores_a_12_1() {
        assert!(matches!(
            check_compat(JDBC_DRIVER_VERSION, DbVersion::new(11, 2, 0)),
            Compat::Unsupported(_)
        ));
    }

    #[test]
    fn version_tiene_formato_de_usuario() {
        assert_eq!(DbVersion::new(19, 25, 0).to_string(), "19.25.0");
    }
}
