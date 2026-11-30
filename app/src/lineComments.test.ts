import { expect, test } from "vitest";
import { toggleLineComments } from "./lineComments";

const apply = (text: string, changes: { from: number; to?: number; insert: string }[]) =>
  [...changes].sort((a, b) => b.from - a.from)
    .reduce((acc, change) => acc.slice(0, change.from) + change.insert + acc.slice(change.to ?? change.from), text);

test("comenta cada línea conservando la sangría y salta las vacías", () => {
  const text = "x;\n  PROCEDURE p IS\n\n  BEGIN NULL; END;\ny;";
  const from = text.indexOf("  PROCEDURE");
  const to = text.indexOf("END;") + 4;
  const { changes, commented } = toggleLineComments(text, from, to);
  expect(commented).toBe(false);
  expect(apply(text, changes)).toBe("x;\n  -- PROCEDURE p IS\n\n  -- BEGIN NULL; END;\ny;");
});

test("descomenta si todas las líneas ya están comentadas", () => {
  const text = "  -- PROCEDURE p IS\n  --BEGIN NULL; END;";
  const { changes, commented } = toggleLineComments(text, 0, text.length);
  expect(commented).toBe(true);
  expect(apply(text, changes)).toBe("  PROCEDURE p IS\n  BEGIN NULL; END;");
});
