import { describe, expect, it } from "vitest";
import { closeNotice, closeScopes, planClose } from "./closeTabs";

const program = (id: string, dirty = false) => ({ id, dirty });
const sql = (id: string, transaction = false, dirty = false) => ({ id, dirty, sql: { transaction } });

describe("planClose", () => {
  it("cierra todo lo pedido y cuenta lo que se descarta", () => {
    const plan = planClose([program("a", true), sql("b"), sql("c", false, true)], () => 0);
    expect(plan.close.map((tab) => tab.id)).toEqual(["a", "b", "c"]);
    expect(plan.discard).toBe(2);
    expect(plan.kept).toBe(0);
  });

  it("deja abiertas las ventanas con transacción abierta", () => {
    const plan = planClose([sql("a", true), sql("b"), sql("c", true, true)], () => 0);
    expect(plan.close.map((tab) => tab.id)).toEqual(["b"]);
    expect(plan.kept).toBe(2);
    expect(plan.discard).toBe(0);
  });

  it("cuenta como descarte una ventana con cambios de grilla sin aplicar", () => {
    const plan = planClose([sql("a"), sql("b")], (tab) => (tab.id === "b" ? 3 : 0));
    expect(plan.discard).toBe(1);
  });
});

describe("closeScopes", () => {
  const tabs = [program("p1"), sql("s1"), program("p2"), sql("s2")];
  const ids = (list: { id: string }[]) => list.map((tab) => tab.id);

  it("separa otras, ventanas SQL, programas y todas", () => {
    const scopes = closeScopes(tabs, "s1");
    expect(ids(scopes.others)).toEqual(["p1", "p2", "s2"]);
    expect(ids(scopes.sql)).toEqual(["s1", "s2"]);
    expect(ids(scopes.programs)).toEqual(["p1", "p2"]);
    expect(ids(scopes.all)).toEqual(["p1", "s1", "p2", "s2"]);
  });
});

describe("closeNotice", () => {
  it("avisa cuántas quedaron abiertas por su transacción", () => {
    expect(closeNotice(0)).toBeNull();
    expect(closeNotice(1)).toBe("1 ventana con transacción abierta sigue abierta");
    expect(closeNotice(2)).toBe("2 ventanas con transacción abierta siguen abiertas");
  });
});
