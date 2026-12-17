use openpl_jdbc::{parse_response, BridgeError};
use serde_json::json;

#[test]
fn parses_correlated_success_response() {
    let response = parse_response(r#"{"id":7,"ok":true,"result":{"connected":true}}"#).unwrap();
    assert_eq!(response.id, 7);
    assert_eq!(response.result.unwrap(), json!({"connected": true}));
    assert!(response.error.is_none());
}

#[test]
fn parses_oracle_error_without_losing_code_or_offset() {
    let response = parse_response(
        r#"{"id":9,"ok":false,"error":{"code":"ORA-00942","message":"missing table","offset":12}}"#,
    )
    .unwrap();
    assert_eq!(response.id, 9);
    assert_eq!(
        response.error,
        Some(BridgeError {
            code: Some("ORA-00942".into()),
            message: "missing table".into(),
            offset: Some(12),
        })
    );
}
