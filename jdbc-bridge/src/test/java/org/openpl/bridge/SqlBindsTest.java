package org.openpl.bridge;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.List;
import org.junit.jupiter.api.Test;

class SqlBindsTest {
  @Test
  void replaces_named_binds_but_not_colons_inside_literals_or_comments() {
    var parsed = SqlBinds.parse(
        "SELECT ':literal', q'[ :quoted ]', value FROM t "
            + "WHERE owner = :owner AND parent = :owner -- :line\n"
            + "AND note = /* :block */ :note");

    assertEquals(
        "SELECT ':literal', q'[ :quoted ]', value FROM t "
            + "WHERE owner = ? AND parent = ? -- :line\n"
            + "AND note = /* :block */ ?",
        parsed.sql());
    assertEquals(List.of("owner", "owner", "note"), parsed.names());
  }

  @Test
  void keeps_positional_oracle_bind_numbers() {
    var parsed = SqlBinds.parse("SELECT * FROM t WHERE a = :1 AND b = :2");

    assertEquals("SELECT * FROM t WHERE a = ? AND b = ?", parsed.sql());
    assertEquals(List.of("1", "2"), parsed.names());
  }
}
