# Ejecutar todo, pestañas de resultado y menú de Estructura. Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use `- [ ]`.

**Goal:** F8 ejecuta todo sin selección, un resultado por pestaña con su propio cursor, y Copiar código / Comentar en Estructura.

**Architecture:** Rust guarda varios cursores por sesión (`CursorStore`, tope 20). `SqlWindow` pasa de un `grid` a `results: ResultTab[]`, con la pestaña activa derivada de `tab` (`result:N`). `programSymbols` expone el rango de cada declaración; un helper puro alterna comentarios de línea.

**Tech Stack:** Rust (`openpl-core`), React 19, CodeMirror 6, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-30-openpl-ejecutar-todo-y-pestanas-design.md`

## Global Constraints

- Textos: "Ejecutar sentencia", "Copiar código", "Comentar", "Descomentar", "Select <tabla>", "Consulta N".
- Atajos solo en `keymap.ts`: `execute` F8 (sin alt), `executeStatement` Ctrl+Enter.
- Tope de cursores abiertos por sesión: 20.
- TDD; `cargo test -p openpl-core`, `cargo clippy -D warnings`, `npx.cmd tsc --noEmit`, `npm.cmd test` en verde antes de cada commit.

## Review Focus

- Una ejecución nueva mientras otra pestaña trae filas (Traer todas) no debe mezclar filas entre pestañas.
- Cambiar de pestaña con ediciones pendientes no pierde datos sin preguntar.
- Un script con 25 SELECT: las primeras pestañas quedan sin "más filas" en vez de fallar.
- Rollback con varias pestañas abiertas deja todas sin "más filas".
- Ctrl+Enter en la ventana de programa sigue compilando.

---

### Task 1: Varios cursores por sesión (Rust)

**Files:** `crates/openpl-core/src/sql.rs`

- Produces: `struct CursorStore<T> { cap, items: VecDeque<(u64, T)> }` con `insert(id, T)` (expulsa el más viejo si pasa `cap`), `get_mut(id)`, `remove(id)`, `clear()`. `execute` ya no vacía los cursores; `fetch(cursor, 0)` libera solo ese; `rollback` vacía todos.
- [ ] Tests unitarios de `CursorStore`: inserta y obtiene por id; el 21.º expulsa el primero; `remove` y `clear`.
- [ ] Ver fallar, implementar, `cargo test -p openpl-core`, clippy. Commit.

### Task 2: F8 ejecuta todo; Ctrl+Enter ejecuta la sentencia

**Files:** `app/src/keymap.ts`, `components/SqlWindow.tsx`, `components/ProgramWindow.tsx`, `App.tsx`, tests de los tres.

- [ ] Tests: SqlWindow con dos INSERT y cursor en el primero: `execute` llama `sqlExecute` dos veces; `executeStatement` una. ProgramWindow: `executeStatement` compila igual que `execute`. Keymap: Ctrl+Enter → `executeStatement`.
- [ ] Implementar (`execute: run(targets(true).list)`; `executeStatement: run(targets().list)`; App enruta `executeStatement` en SQL y programa). Commit.

### Task 3: Una pestaña por resultado

**Files:** `components/SqlWindow.tsx`, `components/SqlWindow.test.tsx`, `app/src/sqlScript.ts` (título).

- Produces: `resultTitle(sql: string, index: number): string` en `sqlScript.ts`.
- [ ] Tests: `resultTitle("select * from PER_MARCACION_REG t", 0)` → "Select PER_MARCACION_REG"; sin FROM → "Consulta 1". SqlWindow: dos SELECT → dos pestañas con esos nombres, activa la última, cada una muestra sus filas; Traer todas en la primera pide el cursor de la primera; ejecutar de nuevo libera cursores anteriores (`sqlFetch(..., 0)`); cambiar de pestaña con edición pendiente pide confirmar.
- [ ] Implementar. Commit.

### Task 4: Copiar código y Comentar en Estructura

**Files:** `app/src/programSymbols.ts` (`range`), `app/src/lineComments.ts` (nuevo), `components/ProgramWindow.tsx`, tests.

- Produces: `ProgramSymbol.range: { from: number; to: number }`; `toggleLineComments(text: string, from: number, to: number): { changes: { from: number; to?: number; insert: string }[]; commented: boolean }` (`commented` = el rango ya estaba comentado).
- [ ] Tests: rango de una rutina definida va de PROCEDURE a `END;`; de una variable, hasta su `;`. `toggleLineComments` comenta y descomenta conservando sangría y saltando líneas vacías. ProgramWindow: menú de una entrada privada ofrece Copiar código y Comentar; Comentar se deshace con un undo; en solo lectura no hay Comentar.
- [ ] Implementar. Commit.

### Task 5: Documentación y cierre

- [ ] `docs/behavior/sql.md` (F8, Ctrl+Enter, pestañas), `docs/behavior/programa.md` (menú Estructura), `docs/ESTADO.md` (teclas que cambian), antislop corto. Suite completa. Commit.
