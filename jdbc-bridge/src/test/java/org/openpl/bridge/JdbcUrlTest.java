package org.openpl.bridge;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.api.Test;

class JdbcUrlTest {
  @Test
  void converts_host_port_and_service_to_thin_url() {
    assertEquals(
        "jdbc:oracle:thin:@//db.example.com:1521/DEVPDB",
        JdbcUrl.from("db.example.com:1521/DEVPDB"));
  }

  @Test
  void retains_tns_aliases_for_thin_resolution() {
    assertEquals("jdbc:oracle:thin:@ORCL", JdbcUrl.from("ORCL"));
  }

  @Test
  void accepts_an_explicit_thin_url_unchanged() {
    assertEquals(
        "jdbc:oracle:thin:@//db.example.com:1521/DEVPDB",
        JdbcUrl.from("jdbc:oracle:thin:@//db.example.com:1521/DEVPDB"));
  }
}
