package org.openpl.bridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.sql.CallableStatement;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.concurrent.atomic.AtomicInteger;
import oracle.jdbc.OracleConnection;
import org.junit.jupiter.api.Test;

class JdbcPerformanceTest {
  private static final ObjectMapper JSON = new ObjectMapper();

  @Test
  void configureConnectionMatchesPageSizeAndEnablesStatementCache() throws Exception {
    AtomicInteger[] configured = {new AtomicInteger(), new AtomicInteger(), new AtomicInteger()};
    OracleConnection oracle = proxy(
        OracleConnection.class,
        (instance, method, args) -> {
          switch (method.getName()) {
            case "setDefaultRowPrefetch" -> configured[0].set((int) args[0]);
            case "setStatementCacheSize" -> configured[1].set((int) args[0]);
            case "setImplicitCachingEnabled" -> configured[2].set((boolean) args[0] ? 1 : 0);
            default -> {}
          }
          return defaultValue(method.getReturnType());
        });
    Connection connection = proxy(
        Connection.class,
        (instance, method, args) -> method.getName().equals("unwrap") ? oracle
            : defaultValue(method.getReturnType()));

    Method configure = Main.class.getDeclaredMethod("configureConnection", Connection.class);
    configure.setAccessible(true);
    configure.invoke(null, connection);

    assertEquals(50, configured[0].get());
    assertEquals(32, configured[1].get());
    assertEquals(1, configured[2].get());
  }

  @Test
  void executeDoesNotQueryTransactionAndOutputTwice() throws Exception {
    AtomicInteger extraStateQueries = new AtomicInteger();
    Main main = new Main();
    setConnection(main, connection(extraStateQueries));

    ObjectNode result = (ObjectNode) invoke(
        main,
        "execute",
        new Class<?>[] {JsonNode.class},
        JSON.readTree("""
            {"sql":"UPDATE sample_table SET value = 1","binds":{},"outputs":[],"pageSize":50}
            """));

    assertEquals(0, extraStateQueries.get());
    assertFalse(result.has("transaction"));
    assertFalse(result.has("dbmsOutput"));
  }

  @Test
  void executeSendsTriggerSourceUnchangedUsingPlainStatement() throws Exception {
    String source = """
        /* compile */
        CREATE OR REPLACE /* comment */ EDITIONABLE TRIGGER demo_trigger
        BEFORE UPDATE ON sample_table FOR EACH ROW
        BEGIN
          :NEW.amount := :OLD.amount + 1;
        END;
        """;
    AtomicInteger executed = new AtomicInteger();
    Statement ddl = proxy(Statement.class, (instance, method, args) -> {
      if (method.getName().equals("execute")) {
        assertEquals(source, args[0]);
        executed.incrementAndGet();
      }
      return defaultValue(method.getReturnType());
    });
    Main main = new Main();
    setConnection(main, proxy(Connection.class, (instance, method, args) -> switch (method.getName()) {
      case "createStatement" -> ddl;
      case "prepareStatement", "prepareCall" -> throw new AssertionError("Trigger prepared as bind SQL");
      default -> defaultValue(method.getReturnType());
    }));

    invoke(main, "execute", new Class<?>[] {JsonNode.class}, JSON.createObjectNode().put("sql", source));
    assertEquals(1, executed.get());
  }

  @Test
  void executeBindsAllCaseVariants() throws Exception {
    AtomicInteger bound = new AtomicInteger();
    PreparedStatement sql = proxy(PreparedStatement.class, (instance, method, args) -> {
      if (method.getName().equals("setString")) {
        assertEquals(bound.incrementAndGet(), args[0]);
        assertEquals("demo", args[1]);
      }
      return defaultValue(method.getReturnType());
    });
    Main main = new Main();
    setConnection(main, proxy(Connection.class, (instance, method, args) -> switch (method.getName()) {
      case "prepareStatement" -> sql;
      default -> defaultValue(method.getReturnType());
    }));
    invoke(main, "execute", new Class<?>[] {JsonNode.class}, JSON.readTree("""
        {"sql":"BEGIN demo(:value, :VALUE); END;","binds":{"value":{"value":"demo"}}}
        """));
    assertEquals(2, bound.get());
  }

  @Test
  void commitDoesNotQueryTransactionStateTwice() throws Exception {
    AtomicInteger extraStateQueries = new AtomicInteger();
    Main main = new Main();
    setConnection(main, connection(extraStateQueries));

    invoke(main, "transaction", new Class<?>[] {boolean.class}, true);

    assertEquals(0, extraStateQueries.get());
  }

  private static Connection connection(AtomicInteger extraStateQueries) {
    return proxy(Connection.class, (instance, method, args) -> switch (method.getName()) {
      case "isClosed" -> false;
      case "prepareStatement" -> preparedStatement();
      case "createStatement" -> {
        extraStateQueries.incrementAndGet();
        yield statement();
      }
      case "prepareCall" -> {
        extraStateQueries.incrementAndGet();
        yield callableStatement();
      }
      default -> defaultValue(method.getReturnType());
    });
  }

  private static PreparedStatement preparedStatement() {
    return proxy(PreparedStatement.class, (instance, method, args) -> switch (method.getName()) {
      case "execute" -> false;
      case "getUpdateCount" -> 1;
      case "isClosed" -> false;
      default -> defaultValue(method.getReturnType());
    });
  }

  private static Statement statement() {
    return proxy(Statement.class, (instance, method, args) -> switch (method.getName()) {
      case "executeQuery" -> resultSet();
      case "isClosed" -> false;
      default -> defaultValue(method.getReturnType());
    });
  }

  private static CallableStatement callableStatement() {
    return proxy(CallableStatement.class, (instance, method, args) -> switch (method.getName()) {
      case "execute" -> true;
      case "getInt" -> 1;
      case "isClosed" -> false;
      default -> defaultValue(method.getReturnType());
    });
  }

  private static ResultSet resultSet() {
    return proxy(ResultSet.class, (instance, method, args) -> switch (method.getName()) {
      case "next" -> false;
      case "getString" -> null;
      case "isClosed" -> false;
      default -> defaultValue(method.getReturnType());
    });
  }

  private static void setConnection(Main main, Connection connection) throws Exception {
    var field = Main.class.getDeclaredField("connection");
    field.setAccessible(true);
    field.set(main, connection);
  }

  private static Object invoke(Main main, String name, Class<?>[] parameterTypes, Object... args)
      throws Exception {
    Method method = Main.class.getDeclaredMethod(name, parameterTypes);
    method.setAccessible(true);
    try {
      return method.invoke(main, args);
    } catch (InvocationTargetException error) {
      if (error.getCause() instanceof Exception cause) throw cause;
      throw error;
    }
  }

  @SuppressWarnings("unchecked")
  private static <T> T proxy(Class<T> type, InvocationHandler handler) {
    return (T) Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[] {type}, handler);
  }

  private static Object defaultValue(Class<?> type) {
    if (!type.isPrimitive()) return null;
    if (type == boolean.class) return false;
    if (type == byte.class) return (byte) 0;
    if (type == short.class) return (short) 0;
    if (type == int.class) return 0;
    if (type == long.class) return 0L;
    if (type == float.class) return 0f;
    if (type == double.class) return 0d;
    if (type == char.class) return '\0';
    return null;
  }
}
