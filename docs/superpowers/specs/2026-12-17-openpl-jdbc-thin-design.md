# Migración del acceso Oracle a JDBC Thin

## Intención

OpenPL debe conectarse a Oracle sin Oracle Instant Client. El usuario instala OpenPL y conecta
con el driver JDBC Thin oficial, eliminando la carga de ODPI-C/OCI en cada equipo.

## Objetivos

- Reemplazar por completo `oracle`/ODPI-C y toda referencia de ejecución a `oci.dll` o Instant
  Client.
- Mantener consultas, transacciones, binds, cursores paginados, `DBMS_OUTPUT`, CLOB, ROWID,
  cancelación y las ventanas existentes.
- Incluir el puente JDBC y un runtime Java reducido en el instalador, para no exigir al usuario
  instalar Java.
- Mantener Oracle 12.1 como piso de conexión, los roles SYSDBA/SYSOPER y perfiles TNS.
- Quitar del arranque y preferencias la selección de carpeta de Instant Client.

## No objetivos

- Cambiar la interfaz de consultas, el editor de tablas o las reglas funcionales de sesión.
- Permitir escrituras automatizadas contra las conexiones reales usadas para desarrollo.
- Publicar una beta, integrar a `main` o hacer push durante esta implementación.

## Enfoques considerados

1. **Proceso Java local con protocolo JSON por stdin/stdout.** Aísla JDBC del núcleo Rust, permite
   empaquetar el runtime y conserva Rust como dueño de las sesiones. Un canal multiplexado permite
   cancelar una sentencia desde otro hilo. Es la opción elegida.
2. **JNI dentro del proceso Rust.** Evita el protocolo, pero mezcla ciclos de vida y errores de la
   JVM con Tauri, complica la carga de `jvm.dll` y conserva la necesidad de empaquetar un runtime.
3. **Reescribir el driver en Rust con protocolo Thin.** Evita Java, pero no sería una migración a
   JDBC Thin y exigiría implementar Oracle Net/TTC y su compatibilidad.

## Arquitectura elegida

Un proceso Java por conexión lógica ejecuta OJDBC Thin 19.25 sobre TCP. El instalador incorpora un
runtime Java 21 reducido y el artefacto del puente. Rust conversa con él usando mensajes JSON
delimitados por línea, identificadores de petición y respuestas multiplexadas. La cancelación usa
una operación de control atendida en paralelo a la cola de SQL, y cada sesión JDBC ejecuta las
operaciones de base de datos en serie.

La dependencia del driver se fija a Oracle JDBC 19.25, que admite JDK 21 desde esa versión y
mantiene interoperabilidad con Oracle 12.1. Oracle clasifica las combinaciones con 12.1 como
compatibles sin soporte de mantenimiento vigente. La Thin es Java puro y no requiere Oracle
software en el cliente. El driver se distribuye bajo Oracle Free Use Terms and Conditions; el
paquete debe incluir esos términos y no cobrar un cargo adicional por ese componente. El runtime
Temurin debe incluir su aviso/licencia.

Los perfiles conservan host/puerto/servicio y TNS aliases. Los aliases usan `TNS_ADMIN` o una ruta
configurada para `tnsnames.ora`; no requieren OCI. La conexión Thin soporta TCP/TLS y roles
internos JDBC; no promete protocolos locales exclusivos de OCI.

## Restricciones

- Sin Oracle Client ni biblioteca nativa Oracle en el runtime o CI.
- Nunca guardar contraseña en argumentos, variables de entorno, archivos temporales o logs; el
  inicio de sesión la envía por stdin del proceso hijo.
- No registrar SQL, binds ni errores con credenciales.
- Todas las consultas de desarrollo siguen siendo de solo lectura; las pruebas locales no se
  conectan a bases reales.
- Mantener la interfaz actual de Rust/TypeScript salvo el estado inicial y la antigua preferencia
  del cliente Oracle.

## Éxito verificable

- Búsqueda del repo sin `oracle` ODPI-C, configuración de Instant Client ni pasos CI que lo
  descarguen.
- Pruebas unitarias del protocolo, binds, errores, tipado y cierre/cancelación del proceso.
- `cargo fmt`, `cargo clippy`, `cargo test`, TypeScript, Vitest y build de escritorio sin Oracle
  Client.
- El artefacto Windows contiene runtime y puente, y puede detectar JDBC sin usar `PATH`.
- La app conecta a Oracle 12.1+ con ambas formas de dirección y muestra versión del servidor.
- Validación manual contra la base de desarrollo queda en manos del usuario y es solo lectura.

## Decisiones abiertas para registrar durante implementación

- Qué módulos del runtime Java se necesitan según las capacidades reales del driver y de TLS.
- Cómo transforma el puente los binds Oracle nombrados y los OUT/ref cursors sin alterar el SQL.
- Qué parte de la metadata JDBC basta para preservar los tipos y formato de la grilla.
