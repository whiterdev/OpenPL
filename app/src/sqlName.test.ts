import { describe, expect, it } from "vitest";
import { cleanProgramHeader, identifier, objectName } from "./sqlName";

describe("identifier", () => {
  it("deja sin comillas los nombres comunes", () => {
    expect(identifier("ACL_ANA_CARGA")).toBe("ACL_ANA_CARGA");
    expect(identifier("T$1#")).toBe("T$1#");
  });

  it("pone comillas cuando hacen falta", () => {
    expect(identifier("Mi Tabla")).toBe('"Mi Tabla"');
    expect(identifier("clientes")).toBe('"clientes"');
    expect(identifier("1ERA")).toBe('"1ERA"');
    expect(identifier("TABLE")).toBe('"TABLE"');
    expect(identifier('A"B')).toBe('"A""B"');
  });
});

describe("objectName", () => {
  it("omite el esquema del usuario conectado", () => {
    expect(objectName("ADCS", "ACL_ANA_CARGA", "ADCS")).toBe("ACL_ANA_CARGA");
    expect(objectName("ADCS", "ACL_ANA_CARGA", "adcs")).toBe("ACL_ANA_CARGA");
  });

  it("califica con otro esquema o sin usuario conocido", () => {
    expect(objectName("HR", "CLIENTES", "ADCS")).toBe("HR.CLIENTES");
    expect(objectName("HR", "Mis Datos")).toBe('HR."Mis Datos"');
  });
});

describe("cleanProgramHeader", () => {
  it("quita comillas y espacios de más del nombre", () => {
    expect(cleanProgramHeader('CREATE OR REPLACE PACKAGE        "COMI010" IS\n  x NUMBER;\nEND;\n'))
      .toBe("CREATE OR REPLACE PACKAGE COMI010 IS\n  x NUMBER;\nEND;\n");
  });

  it("limpia esquema y nombre de un cuerpo, un tipo y un trigger", () => {
    expect(cleanProgramHeader('CREATE OR REPLACE PACKAGE BODY "ADCS"."COMI010" AS\n'))
      .toBe("CREATE OR REPLACE PACKAGE BODY ADCS.COMI010 AS\n");
    expect(cleanProgramHeader('CREATE OR REPLACE TYPE   "T_FILA" AS OBJECT (id NUMBER);\n'))
      .toBe("CREATE OR REPLACE TYPE T_FILA AS OBJECT (id NUMBER);\n");
    expect(cleanProgramHeader('CREATE OR REPLACE trigger "TRG_X"\n  BEFORE INSERT ON t\n'))
      .toBe("CREATE OR REPLACE trigger TRG_X\n  BEFORE INSERT ON t\n");
    expect(cleanProgramHeader('CREATE OR REPLACE FUNCTION "F"(p NUMBER) RETURN NUMBER\n'))
      .toBe("CREATE OR REPLACE FUNCTION F(p NUMBER) RETURN NUMBER\n");
  });

  it("conserva las comillas que el nombre necesita y el resto del código", () => {
    const source = 'CREATE OR REPLACE PACKAGE "Mi Paquete" AS\n  "x" NUMBER;\nEND "Mi Paquete";\n';
    expect(cleanProgramHeader(source)).toBe(source);
    expect(cleanProgramHeader("CREATE OR REPLACE PROCEDURE p IS\nBEGIN NULL; END;\n"))
      .toBe("CREATE OR REPLACE PROCEDURE p IS\nBEGIN NULL; END;\n");
  });
});
