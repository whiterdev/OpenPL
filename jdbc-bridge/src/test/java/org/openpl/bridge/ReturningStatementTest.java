package org.openpl.bridge;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class ReturningStatementTest {
  private static boolean isReturningStatement(String sql, boolean hasOutputBinds) {
    return Main.isReturningStatement(SqlBinds.parse(sql), hasOutputBinds);
  }

  @Test
  void identifies_dml_returning_into_for_jdbc_return_parameters() {
    assertTrue(isReturningStatement("INSERT INTO t VALUES (?) RETURNING rowid INTO ?", true));
  }

  @Test
  void does_not_treat_regular_dml_as_a_return_parameter_statement() {
    assertFalse(isReturningStatement("UPDATE t SET value = ?", true));
    assertFalse(isReturningStatement("INSERT INTO t VALUES (?) RETURNING rowid INTO ?", false));
  }

  @Test
  void ignores_returning_in_literals_comments_and_anonymous_blocks() {
    assertFalse(isReturningStatement("UPDATE t SET value = q'[RETURNING rowid INTO ?]'", true));
    assertFalse(isReturningStatement("UPDATE t SET value = ? /* RETURNING rowid INTO ? */", true));
    assertFalse(isReturningStatement("BEGIN UPDATE t SET value = ? RETURNING rowid INTO ?; END;", true));
    assertTrue(isReturningStatement("UPDATE t SET value = ? RETURNING rowid /* note */ INTO ?", true));
  }
}
