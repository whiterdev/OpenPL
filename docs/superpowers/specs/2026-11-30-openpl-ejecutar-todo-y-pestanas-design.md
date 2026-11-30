# Ejecutar todo, una pestaña por resultado y menú de Estructura

Fecha: 2026-11-30. Estado: aprobado por el usuario. Issues de GitHub #17 y #16.

## Intención

- **#17:** en una ventana SQL con varios INSERT o SELECT, F8 sin selección debe ejecutarlos todos,
  no solo el del cursor. Si hay varios SELECT, cada resultado va en su propia pestaña (el usuario
  mostró una captura con "Select per_marcacion_reg" y "Select per_marcacion_aux").
- **#16:** desde el panel Estructura, copiar el código completo de un procedimiento, función o
  cualquier declaración, y comentarlo o descomentarlo entero.

## Comportamiento

1. **F8 / Ejecutar:** con selección, lo seleccionado. Sin selección, todas las sentencias en orden;
   se detiene en el primer error (lo que hoy hace Shift+F8, que sigue igual).
2. **Ctrl+Enter / Ejecutar sentencia:** comando propio, solo la sentencia del cursor. En la ventana
   de programa, Ctrl+Enter sigue compilando como F8.
3. **Pestañas de resultado:** cada SELECT de la ejecución abre una pestaña "Select tabla" (primera
   tabla del FROM, tal como está escrita) o "Consulta N". Los DML informan en Salida. Al terminar
   queda activa la del último SELECT. Una ejecución nueva reemplaza las pestañas. Sin resultados
   queda la pestaña "Resultados" vacía, como hoy.
4. **Cada pestaña es independiente:** trae más filas, Traer todas, exporta, copia y edita su
   propio resultado. Cambiar de pestaña con ediciones pendientes pide confirmación.
5. **Cursores (Rust):** la sesión guarda hasta 20 cursores abiertos; el más viejo se cierra al
   pasar el tope. Una ejecución nueva libera los cursores de la anterior (`sql_fetch` con tamaño
   0). Rollback cierra todos.
6. **Estructura:** clic derecho en cualquier entrada ofrece **Copiar código** (la declaración
   entera; una rutina desde PROCEDURE o FUNCTION hasta su `END;`) y **Comentar** / **Descomentar**
   (`-- ` al inicio de cada línea, un solo Ctrl+Z). Comentar no aparece en solo lectura. **Probar**
   sigue donde estaba.

## Enfoques

- **Elegido: un cursor por pestaña** en la sesión de Rust. Cada pestaña sigue viva.
- Descartado: un solo cursor y pestañas anteriores con la primera tanda "parcial". Más simple,
  pero las pestañas viejas no traen más filas ni se editan.

## Fuera de alcance

La consola de comandos y la ventana de prueba no cambian.
