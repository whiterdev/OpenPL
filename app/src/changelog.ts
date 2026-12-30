// Novedades por versión, la más nueva primero. Cada release agrega su entrada aquí:
// la app las muestra en Ayuda › Novedades y el workflow de release arma con ellas las notas
// de GitHub y del diálogo de actualización (scripts/release-notes.ts).
// Sin imports: el script de release lo carga con Node directamente.

export interface Release {
  version: string;
  date: string;
  changes: string[];
  tests: string[];
}

export const changelog: Release[] = [
  {
    version: "1.0.0-beta.42",
    date: "2026-12-30",
    changes: ["Guardar un paquete desde Spec o Body escribe ambas partes en un solo archivo SQL."],
    tests: ["Abrir un paquete con cuerpo, guardar desde cada pestaña y comprobar que el archivo contiene ambas partes."],
  },
  {
    version: "1.0.0-beta.41",
    date: "2026-12-22",
    changes: [
      "OpenPL vuelve a conectar mediante OCI desde Rust. Requiere Oracle Instant Client instalado por separado.",
      "La comprobación de todas las sesiones viene activada: revisa las conexiones cada minuto y al volver a la ventana.",
      "Las sesiones caídas se indican con una opción para reconectar.",
    ],
    tests: [
      "Instalar Oracle Instant Client, abrir OpenPL y conectar con un perfil guardado.",
      "Comprobar que ambas opciones están marcadas en Sesión y dejar abiertas una conexión y una pestaña SQL para verificar el sondeo.",
    ],
  },
  {
    version: "1.0.0-beta.40",
    date: "2026-12-18",
    changes: [
      "La grilla reserva espacio para los nombres completos de las columnas.",
      "Al desconectar, OpenPL confirma y cierra solo las pesta\u00f1as de esa conexi\u00f3n.",
    ],
    tests: ["Abrir resultados con encabezados largos y probar cancelar y confirmar la desconexi\u00f3n."],
  },
  {
    version: "1.0.0-beta.39",
    date: "2026-12-17",
    changes: [
      "La barra superior integra los controles de la ventana.",
      "Las pesta\u00f1as, barras de acciones y campos usan medidas coherentes.",
      "La sesi\u00f3n anterior tiene un panel propio para restaurar o descartar las pesta\u00f1as.",
    ],
    tests: ["Abrir OpenPL, revisar los controles de ventana y comparar las pesta\u00f1as de SQL, PL/SQL y el editor de tablas."],
  },
  {
    version: "1.0.0-beta.38",
    date: "2026-12-17",
    changes: [
      "La ventana SQL conserva completos los triggers compuestos, los bloques con rutinas locales y las consultas WITH FUNCTION.",
      "JDBC conserva :OLD y :NEW con comentarios en el encabezado y reconoce los par\u00e1metros sin distinguir may\u00fasculas.",
      "El editor admite barras dentro de literales y JDBC ignora RETURNING escrito en comentarios o literales.",
    ],
    tests: ["Revisar un script con un trigger compuesto, una rutina local y una consulta posterior en una base de prueba habilitada."],
  },
  {
    version: "1.0.0-beta.37",
    date: "2026-12-17",
    changes: ["Al compilar triggers, JDBC conserva :OLD, :NEW y el cuerpo del borrador."],
    tests: ["En una base de prueba habilitada, compilar un trigger de fila con :OLD y :NEW y revisar sus diagn\u00f3sticos."],
  },
  {
    version: "1.0.0-beta.36",
    date: "2026-12-17",
    changes: ["El puente JDBC y la comprobaci\u00f3n de Java ya no abren una consola en Windows."],
    tests: ["Abrir OpenPL y conectar a Oracle. La sesi\u00f3n debe abrirse sin una ventana de Java."],
  },
  {
    version: "1.0.0-beta.35",
    date: "2026-12-17",
    changes: ["Corrige el inicio del puente JDBC en instalaciones de Windows con rutas extendidas."],
    tests: ["Instalar la beta y conectar a Oracle desde el perfil habitual."],
  },
  {
    version: "1.0.0-beta.34",
    date: "2026-12-17",
    changes: [
      "Consultar y editar datos desde el nombre de una tabla en los editores SQL y PL/SQL.",
      "Retorno del foco al editor y formateo PL/SQL del documento o la selecci\u00f3n.",
      "Conexi\u00f3n JDBC Thin con Java incluido y arranque en segundo plano.",
    ],
    tests: [
      "Abrir el men\u00fa sobre una tabla, consultar sus datos y volver a la pesta\u00f1a anterior.",
      "Seleccionar c\u00f3digo PL/SQL y pulsar Ctrl+Alt+L. Deshacer con Ctrl+Z.",
    ],
  },
  {
    version: "1.0.0-beta.33",
    date: "2026-12-17",
    changes: [
      "Las claves, restricciones, índices, privilegios y triggers se manejan desde sus filas en el editor de tablas.",
      "Las claves foráneas ofrecen las claves primarias y únicas de la tabla referenciada, con sus columnas en orden.",
    ],
    tests: [
      "Abrir una tabla con Editar, ir a Claves, elegir columnas desde su celda y revisar el borrador en Ver SQL.",
      "En Restricciones abrir la condición del CHECK desde su celda y cancelar para conservarla.",
    ],
  },
  {
    version: "1.0.0-beta.32",
    date: "2026-12-17",
    changes: ["La grilla SQL y el formulario de filas muestran y aceptan fechas como DD/MM/YYYY, con hora cuando corresponde."],
    tests: ["Ejecutar SELECT SYSDATE, SYSTIMESTAMP FROM DUAL y abrir Formulario para comprobar el formato de fecha."],
  },
  {
    version: "1.0.0-beta.31",
    date: "2026-12-16",
    changes: [
      "El fondo personalizado se extiende al editor de tablas y a las demás ventanas internas.",
      "El formulario de tablas usa listas y casillas para definir columnas, claves, índices, permisos y triggers.",
      "Las listas cargan los objetos del catálogo de Oracle. Al elegir una tabla referenciada, se cargan sus columnas.",
    ],
    tests: [
      "Con una imagen de fondo activa, abrir el editor de tablas y comprobar el fondo al cambiar de pestaña.",
      "Abrir una tabla con Editar, preparar una clave foránea con una tabla y columnas del catálogo y comprobar el DDL en Ver SQL.",
    ],
  },
  {
    version: "1.0.0-beta.30",
    date: "2026-12-16",
    changes: [
      "El fondo personalizado también se ve detrás del panel Estructura.",
    ],
    tests: [
      "Con una imagen de fondo activa, abrir un programa PL/SQL y comprobar que la imagen se vea detrás de Estructura.",
    ],
  },
  {
    version: "1.0.0-beta.29",
    date: "2026-12-15",
    changes: [
      "El fondo personalizado también se ve en los editores SQL y PL/SQL y en la vista de comparación.",
    ],
    tests: [
      "Guardar una imagen en Personalizar interfaz, abrir un editor SQL y comprobar que el fondo se vea detrás del código.",
    ],
  },
  {
    version: "1.0.0-beta.28",
    date: "2026-12-15",
    changes: [
      "La imagen de fondo se extiende al panel lateral con el mismo desenfoque y transparencia.",
      "Personalizar interfaz admite imágenes de más de 2 MB y conserva el fondo guardado en la Beta 27.",
    ],
    tests: [
      "Elegir una imagen de más de 2 MB en Personalizar interfaz y guardar.",
      "Abrir el explorador y comprobar que el fondo continúa detrás del panel lateral.",
    ],
  },
  {
    version: "1.0.0-beta.27",
    date: "2026-12-15",
    changes: [
      "Personalizar interfaz permite usar una imagen local de fondo y ajustar su desenfoque y transparencia.",
      "El ícono de GitHub de la barra superior abre el repositorio.",
      "El editor de tablas muestra el DDL actual y los cambios pendientes en Ver SQL. Datos permite consultar las filas.",
    ],
    tests: [
      "Elegir una imagen en Personalizar interfaz, ajustar los controles y guardar.",
      "Abrir una tabla existente y comprobar Ver SQL y Datos → Ver datos.",
    ],
  },
  {
    version: "1.0.0-beta.26",
    date: "2026-12-14",
    changes: [
      "Crear y editar tablas abre una pestaña de trabajo con una grilla de columnas editable.",
      "Ver SQL reúne los cambios de estructura y permite copiarlos o abrirlos en una ventana SQL.",
    ],
    tests: [
      "En el explorador, hacer clic derecho en Tablas y elegir Nuevo. Cargar el nombre y agregar columnas.",
      "Abrir una tabla existente con Editar. Cambiar una celda en Columnas y revisar la sentencia en Ver SQL.",
    ],
  },
  {
    version: "1.0.0-beta.25",
    date: "2026-12-14",
    changes: [
      "Salida se abre cuando el script devuelve DBMS_OUTPUT, aunque termine con un SELECT.",
      "El menú de Jobs de Oracle Scheduler permite abrir el código e iniciar, detener o desactivar un job con confirmación.",
    ],
    tests: [
      "En una conexión de pruebas, ejecutar un bloque con DBMS_OUTPUT seguido de un SELECT y alternar entre Salida y Resultados.",
      "En el explorador, hacer clic derecho en un job de prueba, elegir Abrir y comprobar el bloque SQL. Probar la confirmación con un job de prueba.",
    ],
  },
  {
    version: "1.0.0-beta.24",
    date: "2026-12-10",
    changes: [
      "El editor de tablas reúne Datos, General, Columnas, Claves, Restricciones, Índices, Privilegios y Triggers.",
      "Ver SQL permite revisar y copiar los cambios de estructura. La ventana SQL ofrece una vista de formulario para editar una fila a la vez.",
    ],
    tests: [
      "En el explorador, hacer clic derecho en una tabla y elegir Editar. Cambiar un comentario y comprobar el borrador en Ver SQL.",
      "En Datos, elegir Editar filas y abrir Formulario. Recorrer las filas con Anterior y Siguiente.",
    ],
  },
  {
    version: "1.0.0-beta.23",
    date: "2026-12-04",
    changes: [
      "Cada ejecución de la ventana SQL empieza con Salida vacía. La consola conserva su historial.",
      "El panel inferior se puede plegar y vuelve a abrir al ejecutar.",
    ],
    tests: [
      "Ejecutar dos scripts con salida y comprobar que Salida muestra solo la segunda ejecución.",
      "Plegar resultados y ejecutar otra vez para que el panel vuelva a abrir.",
    ],
  },
  {
    version: "1.0.0-beta.22",
    date: "2026-12-04",
    changes: [
      "Compilar ya no se queda colgado esperando al explorador o al autocompletado, y Detener corta la compilación en cualquier paso.",
      "Si Oracle rechaza la compilación (bloqueo, permisos, cancelación), la barra muestra el error en lugar de Compilado.",
      "En la ventana SQL con muchas filas cargadas, Ctrl A, Shift con flechas y mover el cursor ya no se traban.",
    ],
    tests: [
      "Abrir un procedure, cambiar algo y compilar: termina y muestra Compilado o los errores.",
      "Compilar y apretar Detener: se ve Compilación detenida.",
      "En una ventana SQL, Traer todas de una tabla grande y después seleccionar texto con Shift y flechas.",
    ],
  },
  {
    version: "1.0.0-beta.21",
    date: "2026-12-04",
    changes: [
      "Mayúsculas (Ctrl Shift U) y Minúsculas (Ctrl Alt U) funcionan en la ventana SQL. Sin selección cambian la palabra bajo el cursor.",
      "Mientras algo está en curso, la barra muestra cuánto lleva: Ejecutando 12 s, Trayendo filas, Aplicando cambios, Compilando. Pasado el minuto: 1:05.",
    ],
    tests: [
      "En una ventana SQL seleccionar texto y apretar Ctrl Shift U; después poner el cursor en una palabra y apretar Ctrl Alt U.",
      "Ejecutar una consulta lenta: el contador sube cada segundo.",
      "Compilar un paquete: se ve Compilando con los segundos.",
    ],
  },
  {
    version: "1.0.0-beta.20",
    date: "2026-12-02",
    changes: [
      "Ayuda › Novedades muestra qué cambió en cada versión y cómo probarlo.",
      "Después de actualizar, Novedades se abre sola una vez.",
      "El diálogo de actualización muestra las novedades de la versión que se va a instalar.",
    ],
    tests: [
      "Al abrir esta versión por primera vez, cerrar el diálogo de conexión: se abre Novedades.",
      "Ayuda › Novedades: la Beta 20 aparece primera y marcada como instalada.",
    ],
  },
  {
    version: "1.0.0-beta.19",
    date: "2026-12-02",
    changes: [
      "El editor resalta %ROWTYPE, %NOTFOUND, %ISOPEN, %ROWCOUNT, PRAGMA AUTONOMOUS_TRANSACTION, FORALL, BULK COLLECT, OTHERS, tipos como SYS_REFCURSOR y funciones de Oracle como NVL, TO_CHAR y SQLERRM.",
      "Describir, la ficha de columnas y el autocompletado muestran el tipo con su longitud: VARCHAR2(30), NUMBER(10,2).",
      "DESC en la consola muestra Name, Null? y Type, como SQL*Plus.",
    ],
    tests: [
      "Abrir un paquete con variables %ROWTYPE: ROWTYPE se ve con color.",
      "Clic derecho en una tabla › Describir: los tipos muestran su longitud.",
      "En la consola: DESC de una tabla.",
    ],
  },
  {
    version: "1.0.0-beta.18",
    date: "2026-12-02",
    changes: ["Los comentarios del editor se ven con letra normal, sin cursiva."],
    tests: ["Abrir un paquete con comentarios -- y /* */: se ven sin cursiva."],
  },
  {
    version: "1.0.0-beta.17",
    date: "2026-12-02",
    changes: [
      "Al abrir un programa, el encabezado se muestra sin comillas innecesarias ni espacios de más: PACKAGE COMI010 IS.",
      "Consultar datos y Editar datos arman SELECT t.* FROM TABLA t, sin comillas innecesarias y sin el esquema propio.",
      "Al compilar con errores, el cursor va al primer error y las líneas con error quedan resaltadas.",
    ],
    tests: [
      "Abrir un paquete compilado con comillas: la primera línea se ve sin comillas.",
      "Clic derecho en una tabla propia › Consultar datos.",
      "Compilar un paquete con un error a propósito.",
    ],
  },
  {
    version: "1.0.0-beta.16",
    date: "2026-12-02",
    changes: [
      "Zoom de letra como Notepad: Ctrl + rueda, Ctrl + y Ctrl - cambian la letra de editores, consola y grilla; Ctrl 0 vuelve al 100 %. También en Ver.",
    ],
    tests: ["En una ventana SQL con resultados: Ctrl + rueda hacia arriba y después Ctrl 0."],
  },
  {
    version: "1.0.0-beta.15",
    date: "2026-12-01",
    changes: [
      "Al abrir una ventana SQL o volver a su pestaña, el cursor queda en el editor sin hacer clic.",
      "Ctrl A fuera de un campo de texto selecciona el texto del editor activo, no la interfaz.",
    ],
    tests: ["Ctrl N y escribir sin hacer clic.", "Clic en la pestaña y Ctrl A."],
  },
  {
    version: "1.0.0-beta.14",
    date: "2026-12-01",
    changes: [
      "Clic derecho en una pestaña: Cerrar otras, Cerrar ventanas SQL, Cerrar programas y Cerrar todas. También Archivo › Cerrar todas.",
      "Las ventanas SQL con transacción abierta no se cierran y un aviso dice cuántas siguen abiertas.",
    ],
    tests: ["Abrir dos ventanas SQL y un programa; clic derecho en una pestaña › Cerrar ventanas SQL."],
  },
  {
    version: "1.0.0-beta.13",
    date: "2026-11-30",
    changes: [
      "F8 sin selección ejecuta todas las sentencias; Ctrl Enter ejecuta solo la del cursor.",
      "Cada SELECT abre su propia pestaña de resultado.",
      "Clic derecho en el panel Estructura: Copiar código y Comentar.",
    ],
    tests: [
      "Escribir dos SELECT en una ventana SQL y apretar F8.",
      "Clic derecho en una rutina del panel Estructura › Copiar código.",
    ],
  },
];

export function releaseNotes(release: Release): string {
  return [
    "Qué cambió",
    ...release.changes.map((change) => `- ${change}`),
    "",
    "Cómo probarlo",
    ...release.tests.map((test, index) => `${index + 1}. ${test}`),
  ].join("\n");
}

const SEEN_KEY = "openpl.seenVersion";

export function markSeen(version: string) {
  try {
    localStorage.setItem(SEEN_KEY, version);
  } catch {
    // Sin almacenamiento las novedades no se abren solas.
  }
}

/** Novedades a abrir solas: la versión actual, si se acaba de actualizar y no se vieron. */
export function unseenRelease(current: string): Release | null {
  let seen: string | null = null;
  try {
    seen = localStorage.getItem(SEEN_KEY);
  } catch {
    return null;
  }
  if (seen === null) {
    markSeen(current);
    return null;
  }
  if (seen === current) return null;
  return changelog.find((entry) => entry.version === current) ?? null;
}
