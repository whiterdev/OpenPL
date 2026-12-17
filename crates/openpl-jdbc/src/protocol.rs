use serde::Deserialize;
use serde_json::Value;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, thiserror::Error)]
#[error("{message}")]
pub struct BridgeError {
    pub code: Option<String>,
    pub message: String,
    pub offset: Option<u32>,
}

#[derive(Debug, Deserialize)]
pub struct BridgeResponse {
    pub id: u64,
    pub ok: bool,
    pub result: Option<Value>,
    pub error: Option<BridgeError>,
}

#[derive(Debug, thiserror::Error)]
#[error("Respuesta JDBC inválida: {0}")]
pub struct ProtocolError(#[from] serde_json::Error);

pub fn parse_response(line: &str) -> Result<BridgeResponse, ProtocolError> {
    Ok(serde_json::from_str(line)?)
}
