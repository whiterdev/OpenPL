# Auditoría de uniformidad de OpenPL

La revisión compara las familias de componentes del escritorio con [la guía de diseño](../DESIGN.md).

| Familia | Hallazgo | Ajuste |
|---|---|---|
| Barra superior, menús y conexión | Alturas de control distintas en la misma fila. | Medida común para menús, conexión y acciones del escritorio. |
| Programas, SQL y tablas | Selecciones y alineaciones distintas entre pestañas internas. | Altura, subrayado, hover y foco coherentes. Desplazamiento horizontal en listas largas. |
| Resultados y grillas | Acciones separadas por espacios flexibles y poco sitio en ventanas angostas. | Grupo de acciones alineado a la derecha con salto de fila. |
| Explorador, búsqueda, consola y conexión | El foco de algunos campos se indicaba solo por un cambio de color del borde o del texto. | Contorno visible en filtros y marca en el prompt. La búsqueda del editor conserva su indicador de foco existente. |
| Inspector, editor de tablas y herramientas | Campos con bordes decorativos o sin altura común. | Contornos de campo y medidas del tema. |
| Arranque, temas, recuperación y visor de celdas | Contenedores y acciones con medidas independientes. | Alturas compartidas en diálogos y límites de ancho para arranque, visor y ayuda de símbolos. |

La auditoría de código abarca estas familias. El recorrido visual interactivo con temas claro y oscuro, tamaños de ventana reducidos y datos de Oracle queda pendiente.
