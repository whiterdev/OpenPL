# Auditoría de Jobs y Salida

- **PASS automatizado.** El menú del Scheduler llama a la acción elegida. Un script con DBMS_OUTPUT seguido de un SELECT muestra Salida.
- **PASS de código.** Se reutilizan el menú, la confirmación y la ventana SQL. La confirmación identifica el job y la conexión. Errores de Oracle quedan en Salida.
- **FAIL pendiente.** Falta validar el recorrido en escritorio con un job autorizado de prueba. Las pruebas automatizadas usan datos simulados.
