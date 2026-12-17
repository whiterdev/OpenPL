package org.openpl.bridge;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Iterator;
import java.util.List;
import org.junit.jupiter.api.Test;

class BufferedCursorTest {
  @Test
  void pages_keep_the_lookahead_row_without_requiring_scrollable_result_sets() throws Exception {
    Iterator<String> source = List.of("one", "two", "three").iterator();
    BufferedCursor<String> cursor = new BufferedCursor<>(() -> source.hasNext() ? source.next() : null);

    var first = cursor.take(2);
    assertEquals(List.of("one", "two"), first.items());
    assertTrue(first.more());

    var second = cursor.take(2);
    assertEquals(List.of("three"), second.items());
    assertFalse(second.more());
  }

  @Test
  void exact_page_length_does_not_report_more_rows_when_exhausted() throws Exception {
    Iterator<String> source = List.of("one", "two").iterator();
    BufferedCursor<String> cursor = new BufferedCursor<>(() -> source.hasNext() ? source.next() : null);

    var page = cursor.take(2);
    assertEquals(List.of("one", "two"), page.items());
    assertFalse(page.more());
  }
}
