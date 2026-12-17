package org.openpl.bridge;

/** Converts OpenPL connection addresses to Oracle JDBC Thin URLs. */
final class JdbcUrl {
  private static final String THIN_PREFIX = "jdbc:oracle:thin:@";

  private JdbcUrl() {}

  static String from(String address) {
    String value = address.trim();
    if (value.startsWith("jdbc:oracle:thin:")) {
      return value;
    }
    if (value.startsWith("(")) {
      return THIN_PREFIX + value;
    }
    if (value.startsWith("//")) {
      return THIN_PREFIX + value;
    }

    int slash = value.indexOf('/');
    if (slash > 0) {
      String authority = value.substring(0, slash);
      int colon = authority.lastIndexOf(':');
      if (colon > 0 && colon < authority.length() - 1
          && authority.substring(colon + 1).chars().allMatch(Character::isDigit)) {
        return THIN_PREFIX + "//" + value;
      }
    }
    return THIN_PREFIX + value;
  }
}
