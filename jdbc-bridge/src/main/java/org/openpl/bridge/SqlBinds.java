package org.openpl.bridge;

import java.util.ArrayList;
import java.util.List;

/** Rewrites Oracle bind tokens for JDBC without touching SQL literals or comments. */
final class SqlBinds {
  private SqlBinds() {}

  record Parsed(String sql, List<String> names, String code) {
    Parsed {
      names = List.copyOf(names);
    }
  }

  static Parsed parse(String sql) {
    var rewritten = new StringBuilder(sql.length());
    var code = new StringBuilder(sql.length());
    var names = new ArrayList<String>();
    int i = 0;

    while (i < sql.length()) {
      char current = sql.charAt(i);

      if (current == '\'' || current == '"') {
        code.append(' ');
        char quote = current;
        rewritten.append(current);
        i++;
        while (i < sql.length()) {
          char c = sql.charAt(i++);
          rewritten.append(c);
          if (c == quote) {
            if (i < sql.length() && sql.charAt(i) == quote) {
              rewritten.append(sql.charAt(i++));
            } else {
              break;
            }
          }
        }
        continue;
      }

      if ((current == 'q' || current == 'Q')
          && i + 2 < sql.length()
          && sql.charAt(i + 1) == '\'') {
        char open = sql.charAt(i + 2);
        char close = matchingDelimiter(open);
        if (close != 0) {
          code.append(' ');
          rewritten.append(sql, i, i + 3);
          i += 3;
          while (i < sql.length()) {
            char c = sql.charAt(i++);
            rewritten.append(c);
            if (c == close && i < sql.length() && sql.charAt(i) == '\'') {
              rewritten.append(sql.charAt(i++));
              break;
            }
          }
          continue;
        }
      }

      if (current == '-' && i + 1 < sql.length() && sql.charAt(i + 1) == '-') {
        code.append(' ');
        int end = sql.indexOf('\n', i + 2);
        if (end < 0) {
          rewritten.append(sql, i, sql.length());
          break;
        }
        rewritten.append(sql, i, end + 1);
        i = end + 1;
        continue;
      }

      if (current == '/' && i + 1 < sql.length() && sql.charAt(i + 1) == '*') {
        code.append(' ');
        int end = sql.indexOf("*/", i + 2);
        if (end < 0) {
          rewritten.append(sql, i, sql.length());
          break;
        }
        rewritten.append(sql, i, end + 2);
        i = end + 2;
        continue;
      }

      if (current == ':'
          && i + 1 < sql.length()
          && sql.charAt(i + 1) != '='
          && sql.charAt(i + 1) != ':'
          && isBindStart(sql.charAt(i + 1))) {
        int end = i + 2;
        while (end < sql.length() && isBindPart(sql.charAt(end))) {
          end++;
        }
        names.add(sql.substring(i + 1, end));
        rewritten.append('?');
        code.append('?');
        i = end;
        continue;
      }

      rewritten.append(current);
      code.append(current);
      i++;
    }

    return new Parsed(rewritten.toString(), names, code.toString());
  }

  private static boolean isBindStart(char c) {
    return Character.isLetter(c) || c == '_' || c == '$' || c == '#' || Character.isDigit(c);
  }

  private static boolean isBindPart(char c) {
    return isBindStart(c);
  }

  private static char matchingDelimiter(char open) {
    return switch (open) {
      case '[' -> ']';
      case '(' -> ')';
      case '{' -> '}';
      case '<' -> '>';
      case '\'', '"' -> open;
      default -> Character.isWhitespace(open) ? 0 : open;
    };
  }
}
