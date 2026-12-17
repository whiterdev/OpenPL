package org.openpl.bridge;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class ReturningStatementTest {
  @Test
  void identifies_dml_returning_into_for_jdbc_return_parameters() {
    assertTrue(Main.isReturningStatement("INSERT INTO t VALUES (?) RETURNING rowid INTO ?", true));
  }

  @Test
  void does_not_treat_regular_dml_as_a_return_parameter_statement() {
    assertFalse(Main.isReturningStatement("UPDATE t SET value = ?", true));
    assertFalse(Main.isReturningStatement("INSERT INTO t VALUES (?) RETURNING rowid INTO ?", false));
  }
}
