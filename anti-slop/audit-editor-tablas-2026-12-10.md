# Auditoría del editor de tablas

| Revisión | Resultado | Evidencia |
| --- | --- | --- |
| Estados y acciones | PASS de código | Carga, vacío, error, selección de metadatos, borrador, quitar y copiar. |
| Teclado | PASS de código | Diálogo nativo, foco visible, flechas, Inicio y Fin en las pestañas. El atajo del formulario está en el mapa de teclas. |
| Contraste Grafito | PASS medido | Texto sobre campo 10,77:1, texto sobre panel 9,83:1, foco sobre panel 5,59:1, borde sobre campo 3,45:1. |
| Catálogo Oracle | PASS de solo lectura | Las siete consultas devolvieron las columnas esperadas con nombres sintéticos y cero filas. |
| Validación nativa | FAIL pendiente | Compilación Tauri correcta. Falta revisar la vista en WebView y probar la carga de filas desde una tabla. |
