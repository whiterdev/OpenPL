# Migración JDBC Thin: Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** OpenPL usa JDBC Thin y ya no carga ni pide Oracle Instant Client.

**Architecture:** Rust conserva el control de sesiones y lanza un proceso Java local por conexión. El proceso ejecuta OJDBC Thin y expone consultas, páginas, binds, transacciones y cancelación por JSON Lines. La distribución incluye un runtime Java 21 reducido y el puente.

**Tech Stack:** Rust/Tauri v2, Java 21, Oracle JDBC 19.25, Maven, JSON Lines.

**Spec:** `docs/superpowers/specs/2026-12-17-openpl-jdbc-thin-design.md`.

## Global Constraints

- Oracle 12.1 o superior sigue siendo el mínimo del proyecto.
- Las pruebas locales no acceden a bases reales ni ejecutan DML/DDL/PLSQL.
- El protocolo nunca escribe contraseñas en argumentos, logs o archivos.
- La salida publicada conserva los términos de OJDBC (FUTC) y Temurin.
- No hacer push, merge, tag ni release en esta entrega.

## Review Focus

- SQL con literales, comentarios y binds repetidos: traductor de binds preserva el contenido.
- CLOB, NCLOB, DATE/TIMESTAMP y tipos binarios: metadata y valores conservan la presentación actual.
- OUT binds, REF CURSOR y `RETURNING ROWID`: puente registra tipos y mapea respuestas correctamente.
- Cancelación durante ejecución y cierre de app: no deja procesos Java huérfanos ni pierde la sesión sin necesidad.
- Empaquetado de Tauri: el instalador resuelve runtime/puente desde recursos sin consultar PATH.

---

### Task 1: Protocolo JDBC Java

**Files:**
- Create: `jdbc-bridge/pom.xml`
- Create: `jdbc-bridge/src/main/java/org/openpl/bridge/Main.java`
- Create: `jdbc-bridge/src/main/java/org/openpl/bridge/SqlBinds.java`
- Create: `jdbc-bridge/src/test/java/org/openpl/bridge/SqlBindsTest.java`
- Modify: `.github/workflows/ci.yml`

**Interfaces:**
- Request: `{id:number, op:string, args:object}`; response: `{id:number, ok:boolean, result?:object, error?:{code?, message, offset?}}`.
- Operations: `open`, `query`, `fetch`, `close_cursor`, `execute`, `ping`, `cancel`, `commit`, `rollback`, `dbms_output`, `close`.
- SQL binds accept a map of names to `{direction, type, value}`; the bridge rewrites bind tokens outside strings/comments to positional JDBC placeholders.

- [x] Add Java tests for named/repeated/positional binds and strings/comments containing colons; run red.
- [x] Implement scanner and JSON-lines request loop; serialize all process output as protocol JSON only.
- [x] Use OJDBC Thin 19.25; keep one JDBC connection and a serialized SQL executor per process.
- [x] Add `cancel` control path using the active JDBC statement.
- [ ] Add Oracle connect and close lifecycle tests against a test double or an authorized read-only Oracle environment.
- [x] Package a shaded bridge jar and include Oracle/Java license notices.

### Task 2: Rust bridge transport and typed DB API

**Files:**
- Create: `crates/openpl-jdbc/Cargo.toml`
- Create: `crates/openpl-jdbc/src/{lib.rs,process.rs,protocol.rs,value.rs}`
- Modify: `Cargo.toml`, `Cargo.lock`
- Test: `crates/openpl-jdbc/tests/protocol.rs`

**Interfaces:**
- `JdbcProcess::spawn(config) -> Result<JdbcProcess, DbError>` owns child stdin/stdout and a reader thread.
- `JdbcProcess::request(op, args) -> Result<Value, DbError>` multiplexes by request id.
- `JdbcConnection` exposes `query`, `execute`, `fetch`, `ping`, `cancel`, `commit`, `rollback`, and close.
- Typed rows expose column name, Oracle type name, null, text, and binary marker/value.

- [x] Test protocol success/error parsing and a Rust↔Java JSON exchange without a database.
- [ ] Extend tests for concurrent correlation, secret redaction, EOF and child exit.
- [x] Implement concurrent request correlation, serialized writes and child cleanup.
- [x] Implement bind/result conversion for strings, numbers, timestamps, CLOB/NCLOB and cursor metadata.
- [ ] Add direct tests for TNS aliases and SYSDBA/SYSOPER connection properties.

### Task 3: Replace ODPI-C facade and migrate core queries

**Files:**
- Modify: `crates/openpl-oracle/src/{client.rs,connect.rs,error.rs,lib.rs,version.rs}`
- Modify: `crates/openpl-core/Cargo.toml`
- Modify: `crates/openpl-core/src/{actions.rs,catalog.rs,grid.rs,program.rs,routine.rs,session.rs,sql.rs,table_editor.rs,value_fmt.rs}`
- Modify: `crates/openpl-oracle/tests/live.rs`, `crates/openpl-core/tests/live_catalog.rs`

**Interfaces:**
- `DbConn` owns `JdbcConnection`; `raw()` is removed.
- Query helpers preserve named/positional binds, row iteration, column metadata and lazy page fetch.
- Existing `Session` API and `Connector` contract remain stable; cancellation dispatches to JDBC.

- [ ] Expand tests for row/value conversion, JDBC page continuation, transaction state, SQL classification and cancellation; live Oracle checks remain manual.
- [x] Port catalog, program, action, routine and table-editor queries to the JDBC API.
- [x] Port SQL execution, paging, binds, DBMS_OUTPUT, routine OUT values and REF CURSOR results.
- [x] Port grid editing operations, savepoints, typed values, `FOR UPDATE NOWAIT`, and `RETURNING ROWID`.
- [x] Remove the external Rust `oracle` driver and ODPI-C/OCI calls; retain the OpenPL Oracle facade over JDBC.

### Task 4: Remove Instant Client UX and configure bundled bridge

**Files:**
- Modify: `app/src-tauri/src/{commands.rs,state.rs,lib.rs}`
- Modify: `app/src-tauri/tauri.conf.json`
- Modify: `app/src/{api.ts,types.ts,App.tsx}`
- Modify: `app/src/components/{StartupCheck.tsx,StartupCheck.test.tsx,LoginDialog.tsx,LoginDialog.test.tsx}`
- Modify: `docs/behavior/conexion.md`

- [x] Add tests for JDBC startup info and connection compatibility policy; verify red.
- [x] Remove client directory settings, picker, DPI messages and client/server compatibility warnings.
- [x] Resolve JDBC bridge/runtime from Tauri resource directory; retain Java PATH fallback for development only.
- [x] Preserve connection setup and use clear Spanish errors for missing bridge/runtime and JDBC failures.

### Task 5: Bundle runtime and remove OCI from automation

**Files:**
- Modify: `.github/workflows/ci.yml`, `.github/workflows/release.yml`
- Modify: `app/src-tauri/tauri.conf.json`, `app/src-tauri/Cargo.toml`
- Create: `scripts/package-jdbc-runtime.ps1`, `scripts/package-jdbc-runtime.sh`
- Create: `docs/third-party-notices.md`
- Modify: `AGENTS.md`, `README.md`, `docs/ESTADO.md`, `docs/RELEASE-v1.md`

- [x] Add CI steps to compile/test Java bridge without downloading Instant Client or connecting to Oracle.
- [x] Build a reduced Temurin 21 runtime and bundle it with the bridge in Windows release resources.
- [x] Remove Instant Client setup and `libaio` setup that only supported ODPI-C.
- [x] Include license notices and verify the Tauri resource mapping with a Windows NSIS debug bundle.
- [ ] Run the Linux runtime packager on a Linux host or CI.

### Task 6: End-to-end verification and cleanup

**Files:** all migration files.

- [x] Run Java unit tests, `cargo fmt --all --check`, `cargo clippy --workspace --all-targets -- -D warnings`, `cargo test --workspace`, `npm.cmd test`, `npx.cmd tsc --noEmit`, and Tauri debug build.
- [x] Search active source/workflows/docs for old driver setup and remove stale runtime instructions; historical notes identify the superseded design.
- [x] Record verification and pending manual read-only Oracle validation in `docs/ESTADO.md`.
- [x] Review final diff with `git diff --check`, dependency-tree inspection and targeted review of
      the Rust process, Java bridge, packaging scripts and CI. Leave branch local without push or
      release; Oracle-backed lifecycle tests and Linux package execution remain pending.
