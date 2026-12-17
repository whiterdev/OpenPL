package org.openpl.bridge;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.io.PrintWriter;
import java.math.BigDecimal;
import java.sql.Blob;
import java.sql.CallableStatement;
import java.sql.Clob;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.NClob;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.sql.Statement;
import java.sql.Timestamp;
import java.sql.Types;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import java.util.regex.Pattern;
import oracle.jdbc.OracleConnection;
import oracle.jdbc.OracleTypes;
import oracle.jdbc.OraclePreparedStatement;

/** One JDBC Thin connection controlled by newline-delimited JSON requests. */
public final class Main {
  private static final ObjectMapper JSON = new ObjectMapper();
  private static final int DEFAULT_PAGE_SIZE = 50;
  private static final int DEFAULT_ROW_PREFETCH = 50;
  private static final int STATEMENT_CACHE_SIZE = 32;
  private static final Pattern CREATE_TRIGGER = Pattern.compile(
      "(?i)\\s*CREATE\\s+(?:OR\\s+REPLACE\\s+)?(?:(?:NON)?EDITIONABLE\\s+)?TRIGGER(?![\\w$#])");
  private static final Pattern DML_RETURNING = Pattern.compile(
      "(?is)\\s*(?:INSERT|UPDATE|DELETE|MERGE)(?![\\w$#]).*?"
          + "(?<![\\w$#])RETURN(?:ING)?(?![\\w$#]).+?(?<![\\w$#])INTO(?![\\w$#])");
  private static final int LOB_PREVIEW_CHARS = 4_096;
  private static final int MAX_LOB_CHARS = 1_000_000;
  private static final Map<String, Integer> OUTPUT_TYPES =
      Map.of(
          "Text", Types.VARCHAR,
          "Number", Types.NUMERIC,
          "Date", Types.DATE,
          "Timestamp", Types.TIMESTAMP,
          "Clob", Types.CLOB,
          "Cursor", OracleTypes.CURSOR);

  private final ExecutorService sql = Executors.newSingleThreadExecutor(r -> {
    Thread thread = new Thread(r, "openpl-jdbc");
    thread.setDaemon(true);
    return thread;
  });
  private final AtomicLong cursorIds = new AtomicLong(1);
  private final Map<Long, QueryCursor> cursors = new java.util.concurrent.ConcurrentHashMap<>();
  private volatile Connection connection;
  private volatile Statement activeStatement;
  private volatile String password = "";
  private final PrintWriter output =
      new PrintWriter(new OutputStreamWriter(System.out, StandardCharsets.UTF_8), true);

  public static void main(String[] args) throws Exception {
    new Main().serve();
  }

  private void serve() throws Exception {
    try (var input =
        new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8))) {
      String line;
      while ((line = input.readLine()) != null) {
        JsonNode request;
        try {
          request = JSON.readTree(line);
        } catch (Exception ignored) {
          writeError(null, "PROTOCOL", "Solicitud JSON inválida.");
          continue;
        }
        String operation = request.path("op").asText("");
        if (operation.equals("cancel")) {
          cancel(request);
        } else {
          sql.execute(() -> handle(request));
          if (operation.equals("close")) {
            break;
          }
        }
      }
    } finally {
      sql.shutdown();
      if (!sql.awaitTermination(30, TimeUnit.SECONDS)) {
        sql.shutdownNow();
      }
      closeConnection();
    }
  }

  private void handle(JsonNode request) {
    JsonNode id = request.get("id");
    String operation = request.path("op").asText("");
    JsonNode args = request.path("args");
    try {
      ObjectNode result = switch (operation) {
        case "open" -> open(args);
        case "query" -> query(args);
        case "execute" -> execute(args);
        case "fetch" -> fetch(args);
        case "close_cursor" -> closeCursor(args);
        case "ready" -> ready();
        case "ping" -> ping();
        case "commit" -> transaction(true);
        case "rollback" -> transaction(false);
        case "dbms_output" -> readDbmsOutput(args);
        case "close" -> close();
        default -> throw new IllegalArgumentException("Operación JDBC desconocida.");
      };
      writeSuccess(id, result);
    } catch (Exception error) {
      writeError(id, errorCode(error), safeMessage(error));
    }
  }

  private ObjectNode open(JsonNode args) throws SQLException {
    closeConnection();
    String user = args.path("user").asText();
    password = args.path("password").asText();
    Properties properties = new Properties();
    properties.setProperty("user", user);
    properties.setProperty("password", password);
    properties.setProperty("oracle.jdbc.ReadTimeout", "0");
    properties.setProperty("oracle.net.keepAlive", "true");
    String role = args.path("role").asText("Normal");
    if (role.equals("SysDba")) {
      properties.setProperty("internal_logon", "sysdba");
    } else if (role.equals("SysOper")) {
      properties.setProperty("internal_logon", "sysoper");
    }
    String tnsAdmin = args.path("tnsAdmin").asText("");
    if (!tnsAdmin.isBlank()) {
      properties.setProperty("oracle.net.tns_admin", tnsAdmin);
    }
    connection = DriverManager.getConnection(JdbcUrl.from(args.path("db").asText()), properties);
    configureConnection(connection);
    connection.setAutoCommit(false);
    var metadata = connection.getMetaData();
    ObjectNode result = JSON.createObjectNode();
    result.put("serverVersion", metadata.getDatabaseProductVersion());
    result.put("database", metadata.getDatabaseProductName());
    result.put("serverMajor", metadata.getDatabaseMajorVersion());
    result.put("serverMinor", metadata.getDatabaseMinorVersion());
    result.put("serverUpdate", 0);
    result.put("connected", true);
    return result;
  }

  private ObjectNode query(JsonNode args) throws SQLException {
    ensureConnection();
    SqlBinds.Parsed parsed = SqlBinds.parse(args.path("sql").asText());
    PreparedStatement statement = connection.prepareStatement(parsed.sql());
    activeStatement = statement;
    try {
      bindInputs(statement, parsed.names(), args.path("binds"), Set.of());
      ResultSet rows = statement.executeQuery();
      long cursor = cursorIds.getAndIncrement();
      QueryCursor openCursor = createCursor(rows, args.path("lobPreview").asBoolean(false));
      Page page = readPage(openCursor, pageSize(args));
      if (page.more()) {
        cursors.put(cursor, openCursor);
      } else {
        closeCursor(openCursor);
      }
      ObjectNode result = JSON.createObjectNode();
      result.put("cursor", cursor);
      result.set("columns", page.columns());
      result.set("page", pageNode(page));
      return result;
    } finally {
      activeStatement = null;
      if (statement.isClosed() == false && !containsStatement(statement)) {
        statement.close();
      }
    }
  }

  private ObjectNode execute(JsonNode args) throws SQLException {
    ensureConnection();
    String source = args.path("sql").asText();
    SqlBinds.Parsed parsed = SqlBinds.parse(source);
    if (CREATE_TRIGGER.matcher(parsed.code()).lookingAt()) {
      return executeTriggerDdl(source);
    }
    JsonNode outputBinds = args.path("outputs");
    Set<String> outputNames = new HashSet<>();
    if (outputBinds.isArray()) {
      outputBinds.forEach(value -> outputNames.add(value.path("name").asText().toUpperCase(java.util.Locale.ROOT)));
    }
    boolean returning = isReturningStatement(parsed, !outputNames.isEmpty());
    PreparedStatement statement = outputNames.isEmpty() || returning
        ? connection.prepareStatement(parsed.sql())
        : connection.prepareCall(parsed.sql());
    activeStatement = statement;
    try {
      bindInputs(statement, parsed.names(), args.path("binds"), outputNames);
      ObjectNode result = JSON.createObjectNode();
      if (returning) {
        OraclePreparedStatement oracleStatement = statement.unwrap(OraclePreparedStatement.class);
        registerReturnParameters(oracleStatement, parsed.names(), outputBinds);
        result.put("hasRows", false);
        result.put("updateCount", Math.max(0, oracleStatement.executeUpdate()));
        result.set("outputs", readReturnOutputs(oracleStatement, outputBinds));
      } else {
        if (statement instanceof CallableStatement callable) {
          registerOutputs(callable, parsed.names(), outputBinds);
        }
        boolean hasRows = statement.execute();
        result.put("hasRows", hasRows);
        if (hasRows) {
          ResultSet rows = statement.getResultSet();
          long cursor = cursorIds.getAndIncrement();
          QueryCursor openCursor = createCursor(rows, false);
          Page page = readPage(openCursor, pageSize(args));
          if (page.more()) {
            cursors.put(cursor, openCursor);
          } else {
            closeCursor(openCursor);
          }
          result.put("cursor", cursor);
          result.set("columns", page.columns());
          result.set("page", pageNode(page));
        } else {
          result.put("updateCount", Math.max(0, statement.getUpdateCount()));
        }
        if (statement instanceof CallableStatement callable && outputBinds.isArray()) {
          result.set("outputs", readOutputs(callable, parsed.names(), outputBinds, pageSize(args)));
        }
      }
      return result;
    } finally {
      activeStatement = null;
      if (!statement.isClosed() && !containsStatement(statement)) {
        statement.close();
      }
    }
  }

  private ObjectNode executeTriggerDdl(String source) throws SQLException {
    // Correlation names such as :NEW and :OLD belong to the trigger body.
    try (Statement statement = connection.createStatement()) {
      activeStatement = statement;
      statement.setEscapeProcessing(false);
      statement.execute(source);
      return JSON.createObjectNode().put("hasRows", false).put("updateCount", 0);
    } finally {
      activeStatement = null;
    }
  }

  private void bindInputs(
      PreparedStatement statement,
      List<String> names,
      JsonNode binds,
      Set<String> outputNames) throws SQLException {
    Map<String, JsonNode> named = new java.util.HashMap<>();
    binds.fields().forEachRemaining(entry ->
        named.put(entry.getKey().toUpperCase(java.util.Locale.ROOT), entry.getValue()));
    for (int index = 0; index < names.size(); index++) {
      String name = names.get(index);
      String key = name.toUpperCase(java.util.Locale.ROOT);
      if (outputNames.contains(key)) {
        continue;
      }
      JsonNode value = named.getOrDefault(key, binds.path(name));
      if (value.isMissingNode() && name.matches("\\d+")) {
        value = binds.path(Integer.parseInt(name) - 1);
      }
      bindValue(statement, index + 1, value);
    }
  }

  private void bindValue(PreparedStatement statement, int index, JsonNode bind) throws SQLException {
    JsonNode value = bind.has("value") ? bind.get("value") : bind;
    String kind = bind.path("kind").asText("Text");
    if (value == null || value.isNull()) {
      statement.setNull(index, switch (kind) {
        case "Number" -> Types.NUMERIC;
        case "Date" -> Types.DATE;
        case "Timestamp" -> Types.TIMESTAMP;
        default -> Types.VARCHAR;
      });
      return;
    }
    String text = value.asText();
    switch (kind) {
      case "Number" -> statement.setBigDecimal(index, new BigDecimal(text.replace(',', '.')));
      case "Date" -> statement.setTimestamp(index, parseTimestamp(text));
      case "Timestamp" -> {
        String normalized = text.trim().replaceFirst("^(\\d{4}-\\d{2}-\\d{2})\\s+", "$1T")
            .replaceFirst("\\s+([+-]\\d{2}:\\d{2}|Z)$", "$1");
        if (normalized.matches(".*(?:[+-]\\d{2}:\\d{2}|Z)$")) {
          statement.setObject(index, OffsetDateTime.parse(normalized), Types.TIMESTAMP_WITH_TIMEZONE);
        } else {
          statement.setTimestamp(index, parseTimestamp(text));
        }
      }
      default -> statement.setString(index, text);
    }
  }

  private void registerOutputs(
      CallableStatement statement, List<String> names, JsonNode outputs) throws SQLException {
    for (JsonNode output : outputs) {
      String name = output.path("name").asText();
      int type = OUTPUT_TYPES.getOrDefault(output.path("kind").asText("Text"), Types.VARCHAR);
      for (int index = 0; index < names.size(); index++) {
        if (names.get(index).equalsIgnoreCase(name)) {
          statement.registerOutParameter(index + 1, type);
        }
      }
    }
  }

  static boolean isReturningStatement(SqlBinds.Parsed sql, boolean hasOutputBinds) {
    return hasOutputBinds && DML_RETURNING.matcher(sql.code()).lookingAt();
  }

  private void registerReturnParameters(
      OraclePreparedStatement statement, List<String> names, JsonNode outputs) throws SQLException {
    for (JsonNode output : outputs) {
      String name = output.path("name").asText();
      int type = OUTPUT_TYPES.getOrDefault(output.path("kind").asText("Text"), Types.VARCHAR);
      for (int index = 0; index < names.size(); index++) {
        if (names.get(index).equalsIgnoreCase(name)) {
          statement.registerReturnParameter(index + 1, type);
        }
      }
    }
  }

  private ArrayNode readReturnOutputs(OraclePreparedStatement statement, JsonNode outputs)
      throws SQLException {
    ArrayNode result = JSON.createArrayNode();
    try (ResultSet returned = statement.getReturnResultSet()) {
      if (returned == null || !returned.next()) return result;
      int index = 1;
      for (JsonNode output : outputs) {
        ObjectNode item = result.addObject();
        item.put("name", output.path("name").asText());
        String value = returned.getString(index++);
        if (value == null) item.putNull("value"); else item.put("value", value);
      }
    }
    return result;
  }

  private ArrayNode readOutputs(
      CallableStatement statement, List<String> names, JsonNode outputs, int size)
      throws SQLException {
    ArrayNode result = JSON.createArrayNode();
    for (JsonNode output : outputs) {
      String name = output.path("name").asText();
      int index = -1;
      for (int i = 0; i < names.size(); i++) {
        if (names.get(i).equalsIgnoreCase(name)) {
          index = i + 1;
        }
      }
      if (index < 0) {
        continue;
      }
      ObjectNode item = result.addObject();
      item.put("name", name);
      if (output.path("kind").asText().equals("Cursor")) {
        Object value = statement.getObject(index);
        if (value instanceof ResultSet rows) {
          QueryCursor cursor = createCursor(rows, false);
          Page page = readPage(cursor, size);
          item.set("columns", page.columns());
          item.set("page", pageNode(page));
          rows.close();
        } else {
          item.putNull("value");
        }
      } else {
        Object value = statement.getObject(index);
        item.set("value", value == null ? JSON.nullNode() : JSON.valueToTree(formatValue(value)));
      }
    }
    return result;
  }

  private ObjectNode fetch(JsonNode args) throws SQLException {
    long id = args.path("cursor").asLong();
    int size = pageSize(args);
    QueryCursor cursor = cursors.get(id);
    if (cursor == null) {
      throw new IllegalStateException("Cursor cerrado.");
    }
    Page page = readPage(cursor, size);
    if (!page.more()) {
      closeCursorById(id);
    }
    return pageNode(page);
  }

  private ObjectNode closeCursor(JsonNode args) throws SQLException {
    closeCursorById(args.path("cursor").asLong());
    return JSON.createObjectNode().put("closed", true);
  }

  private ObjectNode ping() throws SQLException {
    ensureConnection();
    ObjectNode result = JSON.createObjectNode();
    result.put("connected", connection.isValid(5));
    return result;
  }

  private ObjectNode ready() throws ClassNotFoundException {
    Class.forName("oracle.jdbc.OracleDriver");
    return JSON.createObjectNode().put("ready", true);
  }

  private ObjectNode transaction(boolean commit) throws SQLException {
    ensureConnection();
    if (commit) {
      connection.commit();
    } else {
      connection.rollback();
      closeAllCursors();
    }
    return JSON.createObjectNode();
  }

  private ObjectNode readDbmsOutput(JsonNode args) throws SQLException {
    ObjectNode result = JSON.createObjectNode();
    result.set("lines", readOutputLines(Math.max(0, args.path("limit").asInt(10_000))));
    return result;
  }

  private ArrayNode readOutputLines(int limit) throws SQLException {
    ArrayNode lines = JSON.createArrayNode();
    try (CallableStatement statement = connection.prepareCall(
        "BEGIN DBMS_OUTPUT.GET_LINES(?, ?); END;")) {
      statement.registerOutParameter(1, Types.ARRAY, "SYS.DBMSOUTPUT_LINESARRAY");
      statement.registerOutParameter(2, Types.INTEGER);
      while (lines.size() < limit) {
        int size = Math.min(100, limit - lines.size());
        statement.setInt(2, size);
        statement.execute();
        int count = statement.getInt(2);
        if (count == 0) break;
        java.sql.Array batch = statement.getArray(1);
        try {
          Object[] values = (Object[]) batch.getArray();
          for (int i = 0; i < count; i++) {
            lines.add(values[i] == null ? "" : values[i].toString());
          }
        } finally {
          batch.free();
        }
        if (count < size) break;
      }
    }
    return lines;
  }

  private static void configureConnection(Connection connection) throws SQLException {
    OracleConnection oracle = connection.unwrap(OracleConnection.class);
    oracle.setDefaultRowPrefetch(DEFAULT_ROW_PREFETCH);
    oracle.setStatementCacheSize(STATEMENT_CACHE_SIZE);
    oracle.setImplicitCachingEnabled(true);
  }

  private ObjectNode close() throws SQLException {
    closeConnection();
    return JSON.createObjectNode().put("closed", true);
  }

  private synchronized void cancel(JsonNode request) {
    Statement statement = activeStatement;
    try {
      if (statement != null) {
        statement.cancel();
      }
      writeSuccess(request.get("id"), JSON.createObjectNode().put("cancelled", statement != null));
    } catch (SQLException error) {
      writeError(request.get("id"), errorCode(error), safeMessage(error));
    }
  }

  private synchronized void closeConnection() {
    closeAllCursors();
    Connection open = connection;
    connection = null;
    if (open != null) {
      try {
        open.close();
      } catch (SQLException ignored) {
        // Closing an already broken network connection is best effort.
      }
    }
    password = "";
  }

  private void closeAllCursors() {
    for (Long id : List.copyOf(cursors.keySet())) {
      try {
        closeCursorById(id);
      } catch (SQLException ignored) {
        cursors.remove(id);
      }
    }
  }

  private void closeCursorById(long id) throws SQLException {
    QueryCursor cursor = cursors.remove(id);
    if (cursor != null) closeCursor(cursor);
  }

  private QueryCursor createCursor(ResultSet rows, boolean lobPreview) throws SQLException {
    ResultSetMetaData metadata = rows.getMetaData();
    ArrayNode columns = JSON.createArrayNode();
    for (int index = 1; index <= metadata.getColumnCount(); index++) {
      ObjectNode column = columns.addObject();
      String type = metadata.getColumnTypeName(index);
      column.put("name", metadata.getColumnLabel(index));
      column.put("typeName", type);
      column.put("numeric", isNumeric(metadata.getColumnType(index)));
      column.put("lob", isLob(metadata.getColumnType(index), type));
    }
    BufferedCursor<ArrayNode> buffered = new BufferedCursor<>(() -> {
      if (!rows.next()) return null;
      ArrayNode row = JSON.createArrayNode();
      for (int index = 1; index <= metadata.getColumnCount(); index++) {
        Object value = rows.getObject(index);
        if (value == null) {
          row.addNull();
        } else {
          row.add(formatJdbcValue(
              rows, index, value, metadata.getColumnType(index), metadata.getColumnTypeName(index), lobPreview));
        }
      }
      return row;
    });
    return new QueryCursor(rows, columns, buffered);
  }

  private Page readPage(QueryCursor cursor, int limit) throws SQLException {
    BufferedCursor.Page<ArrayNode> buffered = cursor.buffered().take(limit);
    ArrayNode pageRows = JSON.createArrayNode();
    buffered.items().forEach(pageRows::add);
    return new Page(cursor.columns(), pageRows, buffered.more());
  }

  private void closeCursor(QueryCursor cursor) throws SQLException {
    Statement statement = cursor.rows().getStatement();
    cursor.rows().close();
    if (statement != null && !statement.isClosed()) statement.close();
  }

  private String formatJdbcValue(
      ResultSet rows, int index, Object value, int jdbcType, String typeName, boolean lobPreview) throws SQLException {
    if (value instanceof NClob nclob) {
      return readClob(nclob, lobPreview);
    }
    if (value instanceof Clob clob) {
      return readClob(clob, lobPreview);
    }
    if (value instanceof Blob || jdbcType == Types.BLOB || jdbcType == Types.BINARY
        || jdbcType == Types.VARBINARY || jdbcType == Types.LONGVARBINARY) {
      return "(" + typeName + ")";
    }
    if (jdbcType == Types.DATE || jdbcType == Types.TIMESTAMP || typeName.startsWith("TIMESTAMP")) {
      return rows.getString(index);
    }
    return formatValue(value);
  }

  private String readClob(Clob clob, boolean preview) throws SQLException {
    int limit = preview ? LOB_PREVIEW_CHARS : MAX_LOB_CHARS;
    try (var reader = clob.getCharacterStream()) {
      StringBuilder text = new StringBuilder();
      char[] buffer = new char[8192];
      int count;
      while (text.length() <= limit && (count = reader.read(buffer, 0, Math.min(buffer.length, limit + 1 - text.length()))) >= 0) {
        int remaining = limit + 1 - text.length();
        text.append(buffer, 0, Math.min(count, remaining));
      }
      if (text.length() > limit) {
        text.setLength(Character.isHighSurrogate(text.charAt(limit - 1)) ? limit - 1 : limit);
        if (preview) text.append("\u2026");
      }
      return text.toString();
    } catch (java.io.IOException error) {
      throw new SQLException("No se pudo leer el CLOB.", error);
    }
  }

  private static String formatValue(Object value) {
    if (value instanceof BigDecimal number) {
      return number.toPlainString();
    }
    if (value instanceof Timestamp timestamp) {
      return timestamp.toLocalDateTime().toString().replace('T', ' ');
    }
    return String.valueOf(value);
  }

  private static Timestamp parseTimestamp(String text) throws SQLException {
    try {
      String normalized = text.trim().replaceFirst("^(\\d{4}-\\d{2}-\\d{2})\\s+", "$1T");
      normalized = normalized.replaceFirst("\\s+([+-]\\d{2}:\\d{2})$", "$1");
      if (normalized.contains("+") || normalized.endsWith("Z")
          || normalized.matches(".*-\\d{2}:\\d{2}$")) {
        return Timestamp.valueOf(OffsetDateTime.parse(normalized).toLocalDateTime());
      }
      return Timestamp.valueOf(LocalDateTime.parse(normalized.replace(' ', 'T')));
    } catch (Exception error) {
      try {
        return Timestamp.valueOf(text);
      } catch (IllegalArgumentException ignored) {
        throw new SQLException("Fecha u hora inválida.", error);
      }
    }
  }

  private ObjectNode pageNode(Page page) {
    ObjectNode result = JSON.createObjectNode();
    result.set("rows", page.rows());
    result.put("more", page.more());
    return result;
  }

  private int pageSize(JsonNode args) {
    return Math.max(1, Math.min(10_000, args.path("pageSize").asInt(DEFAULT_PAGE_SIZE)));
  }

  private boolean containsStatement(Statement statement) {
    return cursors.values().stream().anyMatch(rows -> {
      try {
        return rows.rows().getStatement() == statement;
      } catch (SQLException ignored) {
        return false;
      }
    });
  }

  private void ensureConnection() throws SQLException {
    if (connection == null || connection.isClosed()) {
      throw new SQLException("No hay una conexión JDBC abierta.");
    }
  }

  private static boolean isNumeric(int type) {
    return switch (type) {
      case Types.BIGINT, Types.DECIMAL, Types.DOUBLE, Types.FLOAT, Types.INTEGER,
          Types.NUMERIC, Types.REAL, Types.SMALLINT, Types.TINYINT -> true;
      default -> false;
    };
  }

  private static boolean isLob(int type, String name) {
    String upper = name.toUpperCase(java.util.Locale.ROOT);
    return type == Types.CLOB || type == Types.NCLOB || type == Types.BLOB
        || upper.contains("LONG RAW") || upper.equals("BFILE");
  }

  private String errorCode(Exception error) {
    if (error instanceof SQLException sqlError && sqlError.getErrorCode() > 0) {
      return String.format("ORA-%05d", sqlError.getErrorCode());
    }
    return null;
  }

  private String safeMessage(Exception error) {
    String message = error.getMessage() == null ? "Error JDBC." : error.getMessage();
    String secret = password;
    if (!secret.isEmpty()) {
      message = message.replace(secret, "***");
    }
    return message;
  }

  private synchronized void writeSuccess(JsonNode id, ObjectNode result) {
    ObjectNode response = JSON.createObjectNode();
    if (id != null) response.set("id", id);
    response.put("ok", true);
    response.set("result", result);
    output.println(response);
  }

  private synchronized void writeError(JsonNode id, String code, String message) {
    ObjectNode response = JSON.createObjectNode();
    if (id != null) response.set("id", id);
    response.put("ok", false);
    ObjectNode error = response.putObject("error");
    if (code != null) error.put("code", code);
    error.put("message", message);
    response.set("error", error);
    output.println(response);
  }

  private record Page(ArrayNode columns, ArrayNode rows, boolean more) {}
  private record QueryCursor(
      ResultSet rows, ArrayNode columns, BufferedCursor<ArrayNode> buffered) {}
}
