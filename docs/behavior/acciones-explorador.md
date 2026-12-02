# Acciones del explorador

- **Describir** muestra las columnas de una relación o la fuente que devuelve Oracle. El tipo incluye su longitud, como en SQL*Plus: `VARCHAR2(30)`, `VARCHAR2(30 CHAR)`, `NUMBER(10,2)`, `NUMBER(38)` para INTEGER. La ficha al pasar el mouse y `DESC` de la consola usan el mismo formato; `DESC` muestra las columnas Name, Null? y Type. **Propiedades** muestra los metadatos del catálogo. **Comparar con…** coloca lado a lado el DDL de dos objetos del mismo tipo en la conexión activa.
- **Nuevo…**, **Renombrar**, **Eliminar** y **Editar usuario** preparan SQL en una pestaña independiente. El renombre se admite para tablas e índices y la edición de usuario prepara el bloqueo o desbloqueo de la cuenta.
- **Privilegios** consulta los roles y permisos directos de la cuenta seleccionada. Requiere acceso a las vistas de administración del diccionario.
- **Exportar datos** guarda un CSV con encabezados y todas las filas de la consulta. Desde SQL, la misma acción exporta el resultado actual.
