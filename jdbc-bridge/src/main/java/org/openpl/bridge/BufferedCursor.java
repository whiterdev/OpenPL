package org.openpl.bridge;

import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;

/** Forward-only paging with one buffered lookahead row. */
final class BufferedCursor<T> {
  @FunctionalInterface
  interface Source<T> {
    T next() throws SQLException;
  }

  record Page<T>(List<T> items, boolean more) {}

  private final Source<T> source;
  private T pending;
  private boolean ended;

  BufferedCursor(Source<T> source) {
    this.source = source;
  }

  Page<T> take(int size) throws SQLException {
    List<T> items = new ArrayList<>(size);
    while (items.size() < size && !ended) {
      T item = pending != null ? pending : source.next();
      pending = null;
      if (item == null) {
        ended = true;
      } else {
        items.add(item);
      }
    }
    if (!ended && pending == null) {
      pending = source.next();
      ended = pending == null;
    }
    return new Page<>(List.copyOf(items), !ended);
  }
}
