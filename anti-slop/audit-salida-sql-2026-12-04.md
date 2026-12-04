# Salida y panel inferior de la ventana SQL

- **PASS automatizado:** ejecutar SQL, plegar resultados y ejecutar de nuevo. El panel vuelve a abrirse y Salida muestra el segundo resultado. Las pruebas de consola comprueban la transcripción existente.
- **PASS revisión de código:** el botón reutiliza el estilo existente, indica el estado mediante `aria-expanded` y tiene el atajo registrado en `keymap.ts`. Los paneles ocultos quedan fuera de la navegación. Se mantienen los colores y estados existentes.
- **Pendiente en escritorio:** recorrido manual del botón y su atajo en la app instalada.
