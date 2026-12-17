//! Errores JDBC con el código Oracle y una categoría estable para la interfaz.

use openpl_jdbc::BridgeError;
use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum ErrorKind {
    JdbcRuntimeMissing,
    InvalidCredentials,
    PasswordExpired,
    AccountLocked,
    UnknownService,
    Timeout,
    ConnectionLost,
    Other,
}

#[derive(Debug, Clone, Serialize, thiserror::Error)]
#[error("{message}")]
pub struct DbError {
    pub code: Option<String>,
    pub kind: ErrorKind,
    pub message: String,
    pub offset: Option<u32>,
}

pub fn classify(code: &str) -> ErrorKind {
    match code {
        "ORA-01017" | "ORA-01005" | "ORA-01045" => ErrorKind::InvalidCredentials,
        "ORA-28001" => ErrorKind::PasswordExpired,
        "ORA-28000" => ErrorKind::AccountLocked,
        "ORA-12154" | "ORA-12514" | "ORA-12541" | "ORA-12505" | "ORA-12545" => {
            ErrorKind::UnknownService
        }
        "ORA-12170" => ErrorKind::Timeout,
        "ORA-03113" | "ORA-03114" | "ORA-03135" | "ORA-02396" | "ORA-00028" | "ORA-01012"
        | "ORA-12537" | "ORA-12547" | "ORA-12571" => ErrorKind::ConnectionLost,
        _ => ErrorKind::Other,
    }
}

impl DbError {
    pub fn from_code(code: Option<String>, original: &str) -> Self {
        let kind = code.as_deref().map(classify).unwrap_or(ErrorKind::Other);
        let message = match kind {
            ErrorKind::InvalidCredentials => "Usuario o contraseña incorrectos.".to_string(),
            ErrorKind::PasswordExpired => {
                "Clave vencida. Cámbiala y vuelve a conectar.".to_string()
            }
            ErrorKind::AccountLocked => "Cuenta bloqueada.".to_string(),
            ErrorKind::Timeout => "No se alcanzó el servidor.".to_string(),
            _ => original.to_string(),
        };
        Self {
            code,
            kind,
            message,
            offset: None,
        }
    }

    pub(crate) fn from_bridge(error: BridgeError) -> Self {
        let mut result = Self::from_code(error.code, &error.message);
        result.offset = error.offset;
        result
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clasifica_errores_jdbc_comunes() {
        assert_eq!(classify("ORA-01017"), ErrorKind::InvalidCredentials);
        assert_eq!(classify("ORA-28001"), ErrorKind::PasswordExpired);
        assert_eq!(classify("ORA-12154"), ErrorKind::UnknownService);
        for code in [
            "ORA-03113",
            "ORA-03114",
            "ORA-03135",
            "ORA-12537",
            "ORA-12571",
        ] {
            assert_eq!(classify(code), ErrorKind::ConnectionLost, "{code}");
        }
        assert_eq!(classify("ORA-00942"), ErrorKind::Other);
    }

    #[test]
    fn mensaje_de_credenciales_no_expone_el_detalle_del_driver() {
        let error = DbError::from_code(Some("ORA-01017".into()), "invalid username/password");
        assert_eq!(error.message, "Usuario o contraseña incorrectos.");
    }
}
