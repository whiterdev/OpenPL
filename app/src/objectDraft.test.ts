import { expect, test } from "vitest";
import { createDraft, dropDraft, jobDraft, renameDraft } from "./objectDraft";

test("prepara acciones del Scheduler con un único nombre calificado", () => {
  const job = { object_type: "Job", owner: "HR", name: "Lote O'Hara" } as const;
  expect(jobDraft(job, "start")).toContain(`RUN_JOB(job_name => 'HR."Lote O''Hara"', use_current_session => FALSE)`);
  expect(jobDraft(job, "stop")).toContain("STOP_JOB(job_name =>");
  expect(jobDraft(job, "disable")).toContain("DISABLE(name =>");
  expect(jobDraft({ ...job, object_type: "DbmsJob" }, "start")).toBeUndefined();
});

test("prepara DDL con comillas solo donde hacen falta", () => {
  const table = { object_type: "Table", owner: "HR", name: 'A"B' } as const;
  expect(renameDraft(table, "NUEVA")).toBe('ALTER TABLE HR."A""B" RENAME TO NUEVA;');
  expect(renameDraft(table, "nueva")).toBe('ALTER TABLE HR."A""B" RENAME TO "nueva";');
  expect(dropDraft(table)).toBe('DROP TABLE HR."A""B";');
  expect(dropDraft({ ...table, object_type: "RecycleBin" })).toBeUndefined();
  expect(createDraft("Table")).toContain("CREATE TABLE");
});
