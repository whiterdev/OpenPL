import { describe, expect, it } from "vitest";
import { catalogColumn, tableSections, tableStatement } from "./tableEditor";

const table = { owner: "HR", name: "VENTAS" };

describe("editor de tablas", () => {
  it("conserva el propietario del tipo y las unidades de longitud del catálogo", () => {
    expect(catalogColumn(["DIRECCION", "DIRECCION_T", null, null, null, "Y", null, null,
      null, null, null, null, null, null, "HR"], 0).type).toBe("HR.DIRECCION_T");
    expect(catalogColumn(["DESCRIPCION", "VARCHAR2", "40", null, null, "Y", null, null,
      null, null, null, null, "B", "40"], 0).type).toBe("VARCHAR2(40 BYTE)");
  });
  it("cubre todas las secciones de estructura", () => {
    expect(Object.keys(tableSections)).toEqual(["General", "Columnas", "Claves", "Restricciones", "Índices", "Privilegios", "Triggers"]);
  });

  it("escapa los comentarios y conserva nombres exactos", () => {
    expect(tableStatement(table, "General", 1, ["Área's"])).toBe("COMMENT ON TABLE HR.VENTAS IS 'Área''s';");
    expect(tableStatement(table, "Columnas", 1, ["Total neto", "TOTAL"])).toBe('ALTER TABLE HR.VENTAS RENAME COLUMN "Total neto" TO TOTAL;');
  });

  it("rechaza un campo requerido vacío y permite retirar un comentario", () => {
    expect(tableStatement(table, "Columnas", 0, ["", "NUMBER"])).toBe("");
    expect(tableStatement(table, "General", 1, [""])).toBe("COMMENT ON TABLE HR.VENTAS IS '';");
  });

  it("prepara cambios para claves, restricciones, índices, privilegios y triggers", () => {
    expect(tableStatement(table, "Claves", 0, ["PK_VENTAS", "PRIMARY KEY (ID)"]))
      .toBe("ALTER TABLE HR.VENTAS ADD CONSTRAINT PK_VENTAS PRIMARY KEY (ID);");
    expect(tableStatement(table, "Restricciones", 0, ["CK_TOTAL", "TOTAL > 0"]))
      .toBe("ALTER TABLE HR.VENTAS ADD CONSTRAINT CK_TOTAL CHECK (TOTAL > 0);");
    expect(tableStatement(table, "Índices", 2, ["IDX_OLD", "OTHER", "IDX_NEW"]))
      .toBe("ALTER INDEX OTHER.IDX_OLD RENAME TO IDX_NEW;");
    expect(tableStatement(table, "Privilegios", 1, ["PUBLIC", "SELECT"]))
      .toBe("REVOKE SELECT ON HR.VENTAS FROM PUBLIC;");
    expect(tableStatement(table, "Triggers", 2, ["TRG_VENTAS", "HR"]))
      .toBe("ALTER TRIGGER HR.TRG_VENTAS DISABLE;");
  });
});
