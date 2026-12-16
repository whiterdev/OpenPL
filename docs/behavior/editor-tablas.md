# Editor de tablas

Editar abre una pestaña de trabajo en Columnas. Nuevo desde la categoría Tablas abre el mismo editor en General, con una definición vacía. General permite editar el nombre, comentario y propiedades. Columnas permite editar celdas, agregar y quitar filas. Los tipos frecuentes se ofrecen como sugerencias. Las columnas nuevas pueden definirse como virtuales, de identidad o invisibles. Para una columna existente, se puede editar la visibilidad y se conservan las propiedades virtual y de identidad del catálogo.

- **General** permite elegir compresión y, en una tabla nueva, duración de las filas de una tabla temporal.
- **Columnas** ofrece selectores de tipos y valores por defecto, y campos separados de longitud, precisión y escala.
- **Claves** permite elegir el tipo y las columnas en orden. Para una clave foránea, se eligen las columnas de la tabla referenciada y la regla al borrar.
- **Restricciones** permite elegir columna, operador y valor. Las condiciones compuestas se pueden escribir en el modo avanzado.
- **Índices** permite elegir columnas y orden, unicidad, tablespace, registro y visibilidad.
- **Privilegios** organiza los permisos por destinatario. Marcar o desmarcar una casilla prepara el otorgamiento o la revocación.
- **Triggers** permite elegir el momento y los eventos, y escribir el cuerpo PL/SQL. El código de un trigger existente se puede abrir en una ventana SQL.

Las claves, restricciones y triggers ofrecen casillas de estado en la grilla. Ver SQL muestra el DDL actual junto con los cambios pendientes. El borrador se puede copiar o abrir en una ventana SQL. Datos permite consultar o editar filas en la grilla con la pestaña de estructura abierta.
