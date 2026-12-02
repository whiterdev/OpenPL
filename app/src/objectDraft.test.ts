import { expect, test } from "vitest";
import { createDraft, dropDraft, renameDraft } from "./objectDraft";

test("prepara DDL con comillas solo donde hacen falta", () => {
  const table = { object_type: "Table", owner: "HR", name: 'A"B' } as const;
  expect(renameDraft(table, "NUEVA")).toBe('ALTER TABLE HR."A""B" RENAME TO NUEVA;');
  expect(renameDraft(table, "nueva")).toBe('ALTER TABLE HR."A""B" RENAME TO "nueva";');
  expect(dropDraft(table)).toBe('DROP TABLE HR."A""B";');
  expect(dropDraft({ ...table, object_type: "RecycleBin" })).toBeUndefined();
  expect(createDraft("Table")).toContain("CREATE TABLE");
});
