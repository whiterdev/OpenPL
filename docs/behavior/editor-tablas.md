# Editor de tablas

Editar abre una pestaña de trabajo en Columnas. Nuevo desde la categoría Tablas abre el mismo editor en General, con una definición vacía. General permite editar el nombre, comentario y propiedades. Columnas permite editar celdas, agregar y quitar filas. Los tipos frecuentes se ofrecen como sugerencias. Las columnas nuevas pueden definirse como virtuales, de identidad o invisibles. Para una columna existente, se puede editar la visibilidad y se conservan las propiedades virtual y de identidad del catálogo.

- **General** ofrece esquemas y tablespaces del catálogo. Permite elegir compresión y, en una tabla nueva, duración de las filas de una tabla temporal.
- **Columnas** ofrece tipos integrados y tipos del catálogo, además de campos separados de longitud, precisión y escala.
- **Claves** agrupa las columnas compuestas en una fila. El selector de columnas abre desde la celda y mantiene el orden de selección. Al elegir la tabla referenciada, se ofrecen las claves primarias y únicas con la misma cantidad de columnas. Las referencias a la propia tabla permiten elegir sus columnas.
- **Restricciones** abre un diálogo desde la condición. Para las nuevas condiciones permite elegir columna, operador y valor o escribir una expresión compuesta.
- **Índices** agrupa las columnas por índice. En la fila de alta se eligen unicidad, columnas y orden y se abre el diálogo de tablespace y propiedades. Los índices existentes tienen casillas de registro y visibilidad y acciones de renombrar, reconstruir y eliminar.
- **Privilegios** permite elegir un usuario, rol o PUBLIC desde la fila de alta. Cada celda ofrece ausencia de permiso, permiso concedido y, para usuarios, permiso delegable. Quitar solo la delegación prepara una revocación seguida del otorgamiento básico. La revocación puede retirar permisos otorgados por ese destinatario.
- **Triggers** permite elegir momento y eventos y escribir el cuerpo PL/SQL desde la fila de alta. Cada trigger existente tiene acciones de estado y acceso a su código.

Las claves, restricciones y triggers ofrecen casillas de estado en la grilla. Cambiar la definición de una clave o un CHECK existente prepara las sentencias de eliminación y alta para revisión. Ver SQL muestra el DDL actual junto con los cambios pendientes. El borrador se puede copiar o abrir en una ventana SQL. Datos permite consultar o editar filas en la grilla con la pestaña de estructura abierta.
