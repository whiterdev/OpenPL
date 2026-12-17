use openpl_oracle::sql_type::{OracleType, Timestamp};
use std::str::FromStr;

#[test]
fn parses_jdbc_timestamp_with_fraction_and_offset() {
    let value = Timestamp::from_str("2026-11-24 14:20:05.120000 +05:30").unwrap();
    assert_eq!(value.nanosecond(), 120_000_000);
    assert_eq!(value.tz_offset(), 19_800);
}

#[test]
fn recognizes_jdbc_oracle_types_for_grid_formatting() {
    assert_eq!(
        OracleType::from_jdbc("TIMESTAMP WITH TIME ZONE"),
        OracleType::TimestampTZ(9)
    );
    assert_eq!(OracleType::from_jdbc("CLOB"), OracleType::CLOB);
    assert_eq!(OracleType::from_jdbc("NUMBER"), OracleType::Number(0, 0));
}

#[test]
fn parses_oracle_dates_without_a_time_component() {
    let date: Timestamp = "2026-11-24".parse().unwrap();
    assert_eq!(date.to_string(), "2026-11-24 00:00:00");
}
