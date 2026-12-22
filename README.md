# OpenPL

IDE de escritorio open source para desarrollo Oracle PL/SQL, alternativa libre a PL/SQL Developer.
Rust + Tauri v2 + React. Windows y Linux.

**Estado:** en beta. Incluye explorador de objetos, editor PL/SQL, consola de comandos,
grilla SQL editable y pruebas de rutinas. Detalle en [docs/ESTADO.md](docs/ESTADO.md).

## Descargar

Usa la versión beta más reciente en [Pre-releases de OpenPL](https://github.com/whiterdev/OpenPL/releases).

## Conectar a Oracle

OpenPL usa OCI desde Rust. Instala Oracle Instant Client (se recomienda 19 o 21) y selecciona
su carpeta en el arranque si OpenPL no lo detecta. Se requiere Oracle Database 12.1 o posterior.
Los perfiles aceptan un alias TNS o una dirección `host:puerto/servicio`.

En **Sesión**, **Comprobar conexión** y **Comprobar todas las sesiones** controlan el
sondeo periódico. Si se detecta un corte, puedes reconectar desde la aplicación.

## Contribuir

Lee [AGENTS.md](AGENTS.md): reglas (clean-room, sin datos reales, TDD), mapa del código y cómo
hacer los cambios típicos.

## Licencia

Apache-2.0 o MIT, a elección del usuario.
