VERSIÓN 2.1.8 · ESPACIO INTERNO EN HEROES VML

La simulación Classic respeta el inset explícito de v:textbox en fondos
rectangulares VML compatibles. Un inset="20px,0,20px,0" añade 20 px a cada
lado del título y el botón, manteniendo el fondo completo del hero.
No modifica el HTML del proyecto ni las descargas. La vista Navegador conserva
sus propios estilos. No requiere variables ni migraciones nuevas.
Después de desplegar, recarga con Ctrl+F5. La ayuda incluye esta corrección.

VERSIÓN 2.1.7 · GUARDADO SIN BLOQUEO POR IMÁGENES

Se guarda el HTML aunque use imágenes locales, relativas, CID, blob: o data:.
Las referencias se conservan sin modificar. El aviso i es informativo y no
bloquea el guardado ni cambia la altura de los paneles. Los archivos de imagen
no se suben; data: sí queda incrustado en el HTML y consume tamaño y cuota.
Se mantiene el límite de 2 MB, cuotas, permisos y protección de la vista previa.
Esta política sustituye la restricción descrita en las notas de versiones previas.
Sin variables ni migraciones nuevas. Despliega y recarga con Ctrl+F5.

VERSIÓN 2.1.6 · SANGRÍA EN AJUSTAR LÍNEAS

Las continuaciones visuales conservan la sangría de la línea original, con
espacios o tabuladores, también al aplicar y deshacer Formatear código.
Funciona aunque las guías verticales estén desactivadas. No modifica el HTML.
Sin variables ni migraciones nuevas. Despliega y recarga con Ctrl+F5.

VERSIÓN 2.1.5 · COINCIDENCIAS, COLORES Y DESCARGA

El texto seleccionado resalta sus otras coincidencias exactas, incluidas las
selecciones de varias líneas. Al pasar el puntero sobre HEX, RGB/RGBA o HSL/HSLA
se muestra el color. Son ayudas visuales y no modifican el HTML.
La ventana de Outlook se cierra al iniciar la descarga .eml; si falla, queda abierta.
Sin variables ni migraciones nuevas. Despliega y recarga con Ctrl+F5.

VERSIÓN 2.1.4 · TAMAÑO DEL DOCUMENTO

El pie del código muestra el tamaño del HTML en B, KB o MB y los bytes exactos
al pasar el puntero. Se actualiza al editar y cambiar de documento. El cálculo
es en UTF-8 y no incluye imágenes externas ni el empaquetado del correo .eml.
No requiere nuevas variables ni migraciones. Despliega y recarga con Ctrl+F5.

VERSIÓN 2.1.2 · AYUDA ACTUALIZADA

Ayuda (F1) incluye 16 temas con guía de proyectos, carpetas, equipos, turnos de
edición, revisiones, guardado, recuperación, cuotas, copias y modo invitado.
El campo Carpeta explica su uso sin salir de Colaboración.
No requiere nuevas variables ni migraciones al actualizar desde 2.1.1.
Tras desplegar, recarga con Ctrl+F5. Lee README.md para más información.

VERSIÓN 2.1.1 · ALINEACIÓN, FORMULARIOS Y ELIMINACIÓN DIRECTA

Barra de acciones y estado de edición alineados; Guardar ahora es un botón
principal. Selectores, campos y filtros comparten el estilo de la aplicación.
Mis proyectos muestra Eliminar en proyectos activos y archivados, con permisos,
nombre exacto y comprobación de edición activa. Cancelar conserva tu turno.
No requiere migraciones nuevas ni variables al actualizar desde 2.1.0.
Tras desplegar, recarga con Ctrl+F5. Lee README.md para más información.

VERSIÓN 2.1.0 · TRASPASO DE EDICIÓN Y AVISOS SIN SALTOS

Tomar edición pide confirmación, guarda automáticamente la sesión anterior,
conserva recuperación y carga el HTML actualizado antes de permitir editar.
El editor anterior recibe un popup y pasa a solo lectura. LED verde propio,
rojo para otro editor, gris disponible y ámbar durante traspaso/desconexión.
El estado se actualiza cada dos segundos. Si la sesión anterior no responde,
se usa el último HTML guardado después de doce segundos, con aviso explícito.
Los cambios locales pendientes pueden conservarse en una pestaña Recuperación.
La alerta de imágenes tiene espacio fijo y un botón ! para ver el detalle;
no hace cambiar de altura los paneles de código y vista previa.

MIGRACIÓN MYSQL: npm run db:migrate, o DB_AUTO_MIGRATE=true en el primer
arranque y luego false. Añade dos tablas, sin borrar proyectos existentes.
Tras desplegar, reinicia y recarga todas las sesiones con Ctrl+F5.
Lee README.md para límites y recuperación cuando no se pudo guardar.

VERSIÓN 2.0.0 · EQUIPOS Y COLABORACIÓN

Lee README.md para instalación y uso. Añade equipos, roles, permisos por
proyecto, edición exclusiva con caducidad, responsables, revisión/aprobación,
comentarios por elemento y versión, menciones y notificaciones internas.
Incluye carpetas, etiquetas, filtros, historial con autoría y comparación,
HTML aprobado protegido, cuotas de equipo, limpieza y eliminación confirmada.
Copias JSON descargables y recuperación como proyectos privados nuevos:
node scripts/restore-backup.mjs copia.json correo@cuenta.existente
No añade plantillas ni bloques compartidos. Las imágenes siguen siendo URL externas.

ACTUALIZACIÓN MYSQL OBLIGATORIA: npm run db:migrate, o DB_AUTO_MIGRATE=true
durante el primer arranque y luego volver a false. Alternativa phpMyAdmin:
online/schema.sql y después online/collaboration-schema.sql.
La migración añade tablas; conserva los proyectos privados existentes.
No se necesitan variables nuevas. Después de desplegar, pulsa Ctrl+F5.

VERSIÓN 1.8.0 · HISTORIAL UNIFICADO Y ESTILOS VISUALES

Lee README.md para las instrucciones actuales. Historial reúne las versiones
permanentes del proyecto y la Recuperación de esta sesión, desplegable.
Crear versión con nombre conserva un hito permanente en la cuenta. Los
puntos temporales del invitado se pierden al cerrar o recargar la aplicación.
Estilos permite seleccionar un elemento de la vista previa y cambiar párrafo
o título H1–H6, fuente, tamaño, colores, fondo y formato sin escribir código.
Aplicar estilos actualiza el HTML original; Ctrl+Z deshace la aplicación y
Ctrl+Y la rehace. Las imágenes y bloques MSO/VML se conservan.
No requiere variables nuevas ni migraciones de MySQL. Despliega y pulsa Ctrl+F5.

VERSIÓN 1.7.0 · PESTAÑAS, INVITADOS Y VERSIONES AGRUPADAS

Lee README.md para las instrucciones actuales. Esta versión permite varios
proyectos en pestañas, con edición e historial independientes, y modo invitado.
El documento actual se guarda por separado de sus versiones. Las versiones
automáticas se crean cada cinco minutos por defecto y solo con cambios;
AUTO_VERSION_MINUTES permite configurar el intervalo en Hostinger.
No requiere migraciones nuevas de MySQL ni elimina versiones antiguas.

VERSIÓN 1.6.0 · USUARIOS Y MIS PROYECTOS EN MYSQL

Las instrucciones actuales de instalación y despliegue están en README.md.
El modo online añade inicio de sesión, usuarios privados, autoguardado,
versiones recuperables, borradores de emergencia y exportación de proyectos.
Las imágenes usan exclusivamente URL externas: no se almacenan en el hosting.
En modo online son necesarios npm ci y las variables DB_* / APP_ORIGIN.
Las explicaciones posteriores sobre procesamiento solo local, ausencia de
base de datos y recursos locales corresponden al modo local sin cuentas.

VISOR HTML · CLASSIC — WEB INDEPENDIENTE

CAMBIOS EN 1.5.11
- Pantalla completa amplía el código y la vista previa. El mismo botón o
  Escape recuperan la vista normal. Conserva el documento y la distribución.
  Si el navegador no admite pantalla completa, se usa toda su ventana.
- La versión se muestra en la cabecera y en la barra del área ampliada.
  El servidor la obtiene de package.json al arrancar.

CAMBIOS EN 1.5.10
- Las guías verticales quedan limitadas a la sangría de la primera fila
  visual de cada línea. Con Ajustar líneas, ya no atraviesan el texto de
  las filas de continuación. Se mantienen las guías con espacios y tabs,
  las dimensiones del editor y el HTML original.
- Comprobación de navegador: node checks/indent-guides-ui.mjs. Compara
  píxeles con las guías activadas y desactivadas para verificar que las
  filas de continuación quedan intactas con espacios y tabuladores.

CAMBIOS EN 1.5.9
- Guías verticales de sangría activadas por defecto en el editor. Siguen la
  sangría configurada (2/4 espacios o tabuladores) y el ajuste de líneas.
  Árbol de tablas permite desactivarlas y recuerda la elección en el navegador.
  No modifican el HTML. El código minificado puede formatearse para que
  aparezcan niveles de sangría visibles.
- La ruta del elemento aparece en una fila de altura fija sobre las
  herramientas del editor. Muestra los contenedores y permite pulsar
  cualquiera para seleccionarlo en el código y resaltarlo en la vista previa.
  Las rutas largas se desplazan horizontalmente sin reducir más el editor.
- Árbol de tablas abre un índice flotante con tablas y subtablas, línea,
  nivel y ancho declarado. Sus ramas se despliegan y se pueden buscar por
  identificador, clase, línea o nivel. Reúne Classic y Navegador, indicando
  las tablas exclusivas de cada vista. Pulsar una tabla localiza su código
  y su vista previa; cambia de vista cuando la tabla solo existe en ella.
- El selector de nivel del árbol pliega el contenido de las tablas del nivel
  elegido: Nivel 1 deja visibles las principales y los niveles siguientes
  muestran progresivamente sus subtablas. Los botones + y - recorren niveles;
  Todo abierto despliega todo. También funciona con HTML minificado y MSO.
  Navegar a un elemento abre los bloques necesarios para verlo. Estas
  operaciones de lectura no cambian el HTML descargado.
- La ayuda integrada explica las cuatro funciones. Comprobación opcional
  de navegador: node checks/structure-ui.mjs, con Playwright y Chrome.

CAMBIOS EN 1.5.8
- El menú ▾ junto a Formatear código permite elegir sangría de 2 espacios,
  4 espacios o tabuladores; atributos en líneas separadas; longitud de línea
  sin límite, 100 o 120 caracteres; y una línea vacía entre tablas o secciones.
- Elegir opciones no modifica el documento hasta pulsar Aplicar formato,
  Formatear código o Alt + Mayús + F. Se recuerdan en el navegador. El menú
  flota sobre el editor sin quitarle altura y admite cierre con Escape.
- Atributos en líneas separadas actúa también sobre enlaces e imágenes
  dentro de párrafos. El límite de línea divide entre atributos; conserva
  completos los valores largos, las URL, el texto y su formato inline.
  Ajustar líneas permite leer visualmente los valores largos sin cambiarlos.
- Se preservan los comentarios MSO/VML, CSS y los espacios significativos.
  Se conserva la copia del historial y deshacer/rehacer de toda la operación.
- Comprobación opcional de navegador: node checks/format-options-ui.mjs.

CAMBIOS EN 1.5.7
- Selección en ambos sentidos: al situar el cursor o seleccionar código se
  resalta en naranja el elemento correspondiente de la vista previa. Funciona
  con tablas y sus cierres, celdas, párrafos, texto con formato e imágenes,
  incluso sin activar Seleccionar elemento.
- Si el elemento queda fuera del área visible, se desplazan el documento de
  la vista previa y, si hace falta, su marco. El foco y la selección se
  conservan en el editor; la página no salta al componente.
- En Comparar se resalta el componente en ambas vistas cuando está presente.
  Las ramas MSO se resuelven según cada vista. Comentarios y estilos no
  señalan componentes ajenos. Al editar se recalculan las posiciones tras
  actualizar la vista, conservando el desplazamiento durante la escritura.
- La guía Ayuda explica esta selección desde el código. Comprobación de
  navegador adicional: node checks/source-selection-ui.mjs.

CAMBIOS EN 1.5.6
- Ayuda abre una guía con 11 apartados, buscador que admite búsquedas sin
  acentos y accesos directos a los temas principales. También se abre con F1.
  Incluye todas las herramientas del editor, selección y Alt + clic, edición
  visual, vistas, Ajustes, imágenes, historial, descargas, preferencias,
  privacidad, alcance de la simulación y atajos de teclado.
- El aviso Aproximación, no motor de Word y la explicación Qué simula se
  integran en la guía. Se retira el aviso de la pantalla principal para
  liberar espacio. El botón de la cabecera muestra ahora ? Ayuda.
- El botón del documento pasa a llamarse Descargar Outlook Classic ↗.
  Abre las mismas opciones para crear el correo .eml o abrir la copia local
  cuando está disponible Outlook Classic en el equipo.
- Comprobación opcional de la guía: node checks/help-ui.mjs, con los mismos
  requisitos de Playwright y Chrome que las otras comprobaciones.

CAMBIOS EN 1.5.5
- La ayuda Alt + clic en la vista previa: seleccionar tabla permanece visible
  en la cabecera de Código fuente, sin añadir otra fila a la vista previa.
- Formatear código organiza sangría y saltos de línea con dos espacios.
  También se activa con Alt + Mayús + F. Se crea una copia en el historial y
  Ctrl + Z deshace toda la operación; Ctrl + Y la recupera. Se mantienen los
  textos, entidades, atributos, CSS, pre/textarea y condicionales MSO/VML.
  El cursor se adapta a las nuevas posiciones y se conserva el scroll de la
  vista previa. El formato no añade etiquetas que falten ni repara errores
  estructurales: esos problemas siguen señalados en Sintaxis.
- Los ajustes se guardan automáticamente en localStorage para esta dirección
  de la app y este perfil del navegador: Ancho del panel, Imágenes remotas,
  ancho manual y alto de la vista, zoom, modo, dispositivo, orientación,
  distribución, ancho de los paneles y Ajustar líneas. Se recuperan al
  recargar. Ancho del panel conserva además el último ancho manual, que se
  recupera al desmarcarlo. La primera visita conserva el reparto 50/50.
- Solo se guardan ajustes; los documentos y su historial siguen en memoria.
  Borrar los datos del sitio elimina las preferencias. Si el navegador no
  permite guardarlas, la app sigue funcionando y lo indica en Ajustes.
- El formateador js-beautify 2.0.3 está compilado en formatter-vendor.js con
  su licencia en formatter-license.txt. No necesita CDN ni npm install para
  ejecutar la app. Para recompilarlo: npm ci dentro de editor-src y después
  npm run build:formatter. No se incluye editor-src/node_modules en el ZIP.
- Comprobación de navegador adicional: node checks/preferences-format-ui.mjs,
  con los requisitos de Playwright y Chrome descritos más abajo.

CAMBIOS EN 1.5.4
- Código fuente y vista previa empiezan con el mismo ancho: 50% para cada
  panel, descontando el separador central. Restablecer ancho, doble clic en
  el separador y la tecla Inicio recuperan ese reparto.

CAMBIOS EN 1.5.3
- Guías más finas y suaves: 0,5 px para los contornos y 1 px para el objetivo
  bajo el puntero o seleccionado. Se mantienen los colores por componente.
- Seleccionar un párrafo o texto con negritas lleva al texto original, con
  el cursor al comienzo. Alt + clic lleva a la apertura exacta de la tabla.
  El mapeo utiliza los mismos saltos de línea que el editor, también al abrir
  archivos de Windows con CRLF. La selección lateral no desplaza la página.
- La vista previa tiene dos barras compactas. Dispositivo, dimensiones, zoom,
  ancho del panel, imágenes remotas y diagnóstico se agrupan en Ajustes.
  El panel flota sobre la vista sin reducir su altura y se cierra con Escape,
  con el botón Cerrar ajustes o pulsando fuera. La ayuda no ocupa otra fila.
- Se elimina el rótulo redundante sobre el documento en la vista individual;
  en Comparar se conservan los nombres de las dos vistas.

CAMBIOS EN 1.5.2
- Selección activa muestra contornos discontinuos: azul para los elementos,
  violeta para las tablas y verde para sus celdas, incluidas las vacías.
  Al pasar el puntero se destaca el objetivo; la selección queda en naranja.
- Alt + clic selecciona la tabla contenedora más cercana, también desde un
  título, párrafo, imagen o celda de una tabla con fondo blanco.
- Las guías desaparecen al desactivar la selección o activar Editar texto.
  No cambian las medidas del diseño ni se incluyen en el HTML descargado.
- Comprobación de estas guías: node checks/selection-ui.mjs, con los mismos
  requisitos opcionales de Playwright y Chrome descritos abajo.

CAMBIOS EN 1.5.1
- Los detalles de Seleccionar elemento aparecen debajo del área de trabajo,
  en una sección plegable. Mostrar, cerrar o cambiar la selección no altera
  la altura ni la posición del editor de código.
- La actualización automática y el botón Actualizar conservan el scroll
  horizontal y vertical del documento. Classic y Navegador mantienen sus
  posiciones por separado, también en Comparar y al cambiar de vista.
- La posición se recupera incluso si las imágenes tardan en cargar. Si
  empiezas a desplazarte durante la carga, tu navegación tiene prioridad.
  Abrir otro archivo o crear un documento nuevo empieza en la parte superior.
- Comprobación opcional de navegador: node checks/preview-ui.mjs. Requiere
  Playwright instalado y Chrome, o las variables PLAYWRIGHT_MODULE (ruta a
  index.mjs de Playwright) y BROWSER_CHANNEL para otro canal compatible.

Esta aplicación no necesita Outlook ni Windows. Utiliza un navegador moderno
y un servidor Node.js. La vista Classic es una aproximación orientativa:
no contiene el motor Word y no genera capturas reales de Outlook.

INICIAR EN LOCAL
1. Instala o utiliza Node.js 22 o posterior.
2. Abre una terminal en esta carpeta.
3. Ejecuta: npm start
4. Abre: http://127.0.0.1:3000

No es necesario ejecutar npm install para iniciar la aplicación. Las
bibliotecas del editor ya están compiladas e incluidas en public/.
En Windows también puedes usar Iniciar-Windows.cmd.
Para detener el servidor: Ctrl+C en la terminal.

SUBIR A UN HOSTING NODE.JS
Sube la carpeta completa conservando public/ y los archivos del servidor.
Configura la raíz de la aplicación en esta carpeta, Node.js >=22 y:
  Comando de inicio: npm start
  Archivo de inicio: server.mjs
  Puerto: el asignado por el hosting mediante la variable PORT
  HOST: 0.0.0.0 si el hosting requiere escuchar en todas las interfaces

Si el panel exige un archivo CommonJS, utiliza app.cjs como archivo de inicio.
package.json declara type=module: conserva las extensiones de los archivos.
La entrada recomendada es node server.mjs.
server.mjs inicia el servidor también cuando el hosting importa ese archivo:
no depende de require.main ni de process.argv. No uses server-core.mjs como
archivo de entrada: contiene la implementación reutilizable, sin arranque.

HOSTINGER (VERSIÓN 1.5.10)
Sube el ZIP completo, incluido server-core.mjs en la raíz, y utiliza:
  Preajuste del marco: Otro
  Versión de Node: 22.x o 24.x
  Comando de compilación: Ninguno
  Gestor de paquetes: npm
  Directorio de salida: vacío
  Archivo de entrada: server.mjs
  Variables: HOST=0.0.0.0 y PORT=3000
Pulsa Volver a desplegar para que se sustituya el proceso de la versión vieja.
El error "App did not call listen() within 3 seconds" de la versión anterior
se corregía eliminando la condición de ejecución directa del punto de entrada.
La versión actual tiene arranque incondicional y pruebas específicas de carga
mediante import() y require() además de la ejecución directa.
Los archivos JavaScript del navegador utilizan extensión .js, ya que Hostinger
puede servir los .mjs estáticos como text/plain y el navegador no los ejecuta.
Tras redesplegar, recarga con Ctrl+F5. El punto de entrada del servidor sigue
siendo server.mjs: la corrección .js se refiere solo a los archivos de public/.

El servidor debe mantenerse activo. Usa el proxy HTTPS y el mecanismo de
reinicio que ofrezca tu hosting. No hay base de datos, claves ni servicios
externos que configurar. La aplicación se sirve desde la raíz de su dominio
o subdominio; configura el proxy para quitar prefijos de ruta si los utilizas.

Ejemplo Linux/macOS:
  HOST=0.0.0.0 PORT=3000 npm start

Ejemplo PowerShell:
  $env:HOST='0.0.0.0'
  $env:PORT='3000'
  npm start

USO
- La app arranca con el editor y la vista previa vacíos, sin cargar ejemplos
  ni crear una versión inicial en el historial. Nuevo documento abre un HTML
  vacío; el historial conserva los documentos reales que ya hayas editado.
- Abre un .html, .htm o .xhtml, arrástralo o pega el código en el editor.
- Elige Classic, Navegador o Comparar.
- Ajusta el ancho del marco y el zoom. Los cambios se actualizan tras una
  breve pausa; Ctrl+Enter fuerza la actualización.
- En Dispositivo, elige un móvil o tableta y gira la orientación. Al seleccionar
  un perfil móvil se activa Navegador para aplicar las media queries del HTML.
  Ancho y Alto admiten medidas personalizadas. Zoom solo escala la vista:
  no altera el ancho utilizado por las media queries.
- Añade la carpeta del HTML para incorporar las imágenes locales.
  Las rutas de src, background y url() CSS se resuelven solo con archivos
  seleccionados por ti. Las rutas ambiguas no se eligen al azar.
- Para mostrar fondos VML con URL externa, activa Imágenes remotas.
  Si está desactivada, se conserva el color de fondo y aparece un aviso.
- La revisión muestra limitaciones habituales, información y líneas de código.
- Descarga el HTML editado (Ctrl+S) y un informe de texto si lo necesitas.
- El HTML descargado mantiene las rutas originales; no incorpora las imágenes.
  Al guardarlo se utiliza UTF-8 y se normaliza su declaración de charset.
- Los límites son 2 MB por HTML, y hasta 400 imágenes/60 MB por selección.

ABRIR EN OUTLOOK CLASSIC
- Pulsa Descargar Outlook Classic ↗ en la barra del documento.
- Si el servidor se ejecuta en tu propio Windows, escucha en 127.0.0.1 o ::1,
  y detecta Outlook Classic instalado, aparece Abrir en Outlook Classic.
  Se abre un correo local en modo lectura; el programa no envía mensajes.
- En un hosting o en otro sistema, utiliza Descargar .eml. En Windows elige
  Abrir con > Outlook (classic), o abre el archivo si Classic ya está asociado.
- El correo contiene el HTML original, condicionales MSO y VML; no utiliza
  el HTML transformado de la simulación. Las imágenes locales disponibles
  y las imágenes data: base64 se incorporan como adjuntos CID. Las imágenes
  remotas mantienen sus URL y dependen de la configuración de Outlook.
- La copia nativa tiene un límite de 25 MB. Las copias grandes pueden
  descargarse como .eml. Las rutas locales entre comillas se incorporan;
  las rutas que no se puedan resolver se conservan.
- La apertura directa se desactiva cuando HOST=0.0.0.0, al acceder por un
  dominio público o desde otro equipo. No permite abrir Outlook del servidor
  desde una web externa. La vista web y la descarga .eml siguen funcionando.

DIAGNÓSTICO, INSPECTOR E HISTORIAL
- Imágenes y fondos abre el diagnóstico. Distingue imágenes, fondos CSS,
  atributos background y fondos VML, con la vista y la línea del código.
  Indica recursos cargados, bloqueados, sin resolver, con error, sin respuesta
  u omitidos en Classic. Puedes filtrar la lista y pulsar Ver código.
  La comprobación verifica la disponibilidad del archivo: los estilos pueden
  ocultarlo o recortarlo. Las hojas CSS pueden incluir reglas inactivas.
  Las imágenes remotas siguen bloqueadas hasta activar Imágenes remotas.
- Seleccionar elemento permite pulsar títulos, botones, imágenes o celdas de
  la vista previa. Abre el editor, selecciona la etiqueta original y muestra
  medidas, márgenes, rellenos, fuente y colores junto al código. Funciona en
  Classic, Navegador y Comparar. Las medidas corresponden al simulador.
  Desactiva Selección activa para volver a la navegación habitual de la vista.
- Recuperación de esta sesión agrupa puntos temporales cada cinco minutos
  por defecto, solo con cambios; AUTO_VERSION_MINUTES configura el intervalo.
  Crear punto añade un punto manual con el nombre que elijas. Selecciona una
  versión para comparar su HTML con el actual y restaurarla. Antes de
  restaurar se conserva el HTML actual. Al abrir otro documento también se
  conserva el anterior en el historial disponible.
  Se mantienen hasta 30 versiones y aproximadamente 12 MB de texto en memoria;
  al llegar al límite salen las más antiguas. Solo guarda HTML y sus datos de
  documento, no copias históricas de las imágenes locales. Cerrar o recargar
  borra el historial. Descarga el HTML para conservar una versión fuera de la
  sesión. No se utilizan bases de datos ni almacenamiento persistente.

EDITOR DE CÓDIGO FUENTE
- Autocompletado local de etiquetas y atributos HTML, propiedades y valores
  CSS, también dentro de style="...". Las sugerencias aparecen al escribir;
  Ctrl+Espacio o Sugerencias las abren manualmente. Flechas para elegir,
  Enter o Tab para aceptar y Escape para cerrar. Si no hay una sugerencia
  activa, Tab conserva la sangría habitual. Se completan etiquetas de cierre.
  Incluye etiquetas VML v:rect, v:fill y v:textbox fuera de comentarios.
  No utiliza IA, cuentas, claves ni solicitudes a servidores de autocompletado.
- El editor incluye resaltado de HTML, atributos, comentarios y CSS.
  Al colocar el cursor en una etiqueta, se resaltan sus nombres de apertura
  y cierre correspondientes. También se señalan pares de llaves y paréntesis.
- Ajustar líneas activa o desactiva el ajuste visual sin añadir saltos al HTML.
  La numeración sigue correspondiendo a las líneas originales del documento.
- Las flechas del margen pliegan bloques HTML, CSS y comentarios multilínea.
  Plegar y Desplegar actúan sobre todos los bloques disponibles. Al saltar
  desde el inspector, un aviso o una búsqueda, se despliega el código necesario.
- Sintaxis abre una lista con línea, columna y descripción del problema.
  También aparecen marcas rojas y subrayados en el código. Se revisan sintaxis
  HTML y CSS, cierres y condicionales MSO; las ramas Classic y Navegador se
  comprueban por separado conservando las coordenadas del original. Admite VML
  rectangular y propiedades mso-* sin tratarlos como errores por su nombre.
  Es una comprobación básica, no un validador completo de estándares ni una
  garantía de renderizado. La compatibilidad con Outlook se revisa por separado.
- Buscar / reemplazar, Ctrl+F o Ctrl+H abren el buscador del editor. Permite
  buscar, avanzar, retroceder, distinguir mayúsculas, usar expresiones regulares
  y palabras completas, reemplazar una coincidencia o reemplazar todas.
  Se conserva una versión de sesión antes de reemplazar. Ctrl+Z deshace la
  edición; Ctrl+Mayús+Z la rehace. Tab y Mayús+Tab ajustan la sangría.
- Arrastra el separador vertical para cambiar el ancho del editor (22–72%).
  Doble clic, la tecla Inicio o Restablecer ancho recuperan el 50% inicial.
  Con foco en el separador, las flechas ajustan el ancho. En pantallas pequeñas
  los paneles se apilan y el separador se oculta.
- El editor se sirve desde la app. No utiliza CDN ni envía el código a un
  servicio de análisis. Resaltado, plegado y ajuste visual no cambian el HTML
  que se descarga o se abre con Outlook.

RECOMPILAR LAS BIBLIOTECAS DEL EDITOR (OPCIONAL)
No se necesita compilar para ejecutar ni desplegar el ZIP publicado.
Para modificar las dependencias: abre editor-src/, ejecuta npm ci y npm run
build. Esto regenera public/editor-vendor.js y public/editor-licenses.txt.
package-lock.json fija las versiones de las bibliotecas utilizadas. Los
archivos fuente y las licencias de terceros están incluidos en el paquete.

DISTRIBUCIÓN Y EDICIÓN VISUAL
- En Distribución puedes elegir Lado a lado o Vista arriba · código debajo.
  En la segunda opción ambos paneles ocupan todo el ancho y el código queda
  debajo de la vista previa. La altura del editor se puede ajustar desde su
  esquina inferior en los navegadores que muestran el control de tamaño.
- Ancho del panel adapta el viewport al espacio disponible; al escoger la
  distribución apilada se activa automáticamente. Desactívalo para fijar un
  ancho concreto. Elegir un perfil de dispositivo recupera sus medidas fijas.
  El HTML conserva los anchos propios de sus tablas e imágenes: un correo de
  600 px sigue midiendo 600 px aunque el marco disponible sea mayor.
- Editar texto activa campos sobre los fragmentos de texto del documento.
  Haz clic en uno para escribir, seleccionar, borrar o pegar texto. Enter y
  los saltos de línea pegados se convierten en <br>. El pegado mantiene el
  formato del destino; no incorpora estilos, imágenes ni HTML del portapapeles.
  Los fragmentos separados por etiquetas (por ejemplo texto en negrita o
  saltos originales) se editan por separado. Los bloques de texto vacíos
  muestran un pequeño destino donde escribir.
- La escritura se sincroniza con el código sin recargar el marco ni perder
  el cursor. Solo se reemplazan los intervalos originales del texto editado;
  no se serializa el HTML saneado de la simulación sobre el documento fuente.
  Se mantienen tablas, estilos, enlaces originales y condicionales MSO/VML.
  El texto pegado se escapa, por lo que las etiquetas literales no se ejecutan.
- Terminar edición confirma el texto pendiente y actualiza la simulación.
  Seleccionar elemento sigue permitiendo consultar el código y las medidas.
  La inspección y la edición son modos diferentes. En Comparar la edición
  está activa solo en Navegador; al cambiar de vista se termina la edición.
- El historial conserva una copia anterior a la edición visual y versiones
  de los cambios. Ctrl+Z / Ctrl+Mayús+Z deshacen y rehacen cambios de texto
  también dentro de la vista previa. Si editas el código fuente directamente,
  se termina la edición visual para que prevalezca ese código.
- Esta edición permite cambiar contenido de texto, no mover elementos ni
  rediseñar tablas. Para modificar estructura, imágenes o estilos usa el código.

ALCANCE DE LA APROXIMACIÓN
Classic selecciona condicionales MSO 16 y omite un subconjunto de CSS moderno:
flex/grid, position y float, sombras, radios, transformaciones, variables,
animaciones, fondos CSS con imagen, media queries y fuentes web.
También omite el padding de h1-h6 y p en la vista Classic, conservando
márgenes, tipografía y padding de las celdas de tabla. Navegador conserva
el padding de títulos y párrafos. El código fuente no se modifica.
Classic aproxima fondos rectangulares VML v:rect/v:fill dentro de celdas de
tabla: tile repite la imagen y frame la estira al tamaño del rectángulo.
Conserva el color, el tamaño básico y el contenido del banner. Las imágenes
siguen la opción Imágenes remotas y la resolución de recursos locales.
Las demás figuras VML, degradados, recortes, opacidad y posicionamiento
avanzado no se reproducen. La aproximación no sustituye el motor de Word.
No se simulan las métricas de Word, DPI, paginación, todas las propiedades
mso-*, versiones de Office ni cambios introducidos al enviar un mensaje.
Los avisos usan detecciones orientativas y pueden incluir falsos positivos.
No tener avisos no garantiza compatibilidad con Outlook.
Navegador también es una vista aislada: elimina contenido activo y fuentes/CSS
externos. No equivale a abrir sin restricciones un sitio web.
Los perfiles móviles simulan tamaño, orientación y reglas responsive del
documento en el navegador: no emulan Outlook para Android/iOS ni otro cliente
de correo concreto. Classic con un marco estrecho sigue aproximando Word de
escritorio, no Outlook Mobile.

PRIVACIDAD Y AISLAMIENTO
Las vistas y las descargas de HTML, informe y .eml se procesan en el navegador.
No se guardan los documentos en bases de datos, cookies o almacenamiento local.
La única excepción es la apertura directa en Outlook: al pulsarla se envía
una copia .eml exclusivamente al servidor local de tu propio Windows.
Esa ruta exige servidor loopback, Host local y Origin exacto. No acepta
aperturas desde otros sitios ni cuando el servidor escucha en la red.
El código del servidor no registra el contenido de los documentos.
La copia nativa se escribe en la carpeta temporal de Windows con el nombre
visor-outlook-<identificador>.eml. Se intenta eliminar al cabo de una hora
mientras el servidor siga activo. Si el servidor se detiene o Outlook bloquea
el archivo, la copia puede permanecer y eliminarse manualmente tras cerrarla.

Los documentos se renderizan en iframes sandbox sin acceso al origen de la
app, formularios ni ventanas emergentes. Se eliminan los scripts del documento,
enlaces activos, eventos y recursos ejecutables. Solo se permite un script
propio del visor, autorizado con un nonce nuevo por vista, para inspeccionar
elementos y comunicar el estado de imágenes. No se permite allow-same-origin.
Los mensajes se validan por ventana y token de la vista; las versiones viejas
no pueden actualizar el diagnóstico actual. Una CSP limita los recursos.
Las imágenes remotas están bloqueadas por defecto; al activarlas se permite
contactar con sus servidores, que pueden recibir la IP y registrar solicitudes.
El navegador puede bloquear imágenes HTTP si la app se sirve por HTTPS.
Las referencias CID requieren los adjuntos originales y no se reconstruyen.
El historial automático permanece solo en memoria: descarga antes de cerrar.

COMPROBACIONES
Ejecuta: npm test
Incluye pruebas de condicionales MSO, Unicode/codificaciones, auditoría,
rutas de recursos y aislamiento de rutas/métodos en el servidor HTTP.
También comprueba los perfiles de dispositivos, el formato MIME/EML, las
imágenes CID y la restricción de la apertura nativa a solicitudes locales.
Comprueba también que los puntos de entrada inician listen() en menos de
3 segundos cuando el hosting los carga desde otro módulo.
Se ha comprobado también el pegado de un documento de 334 líneas en el
navegador: el editor mantiene su altura y la vista previa permanece visible.
Se ha comprobado el espaciado del título: Classic omite los 10 px de padding
inferior y Navegador los conserva; las celdas mantienen su padding.
Se ha comprobado el banner VML de Danysoft: la imagen remota aparece al
activarla y se mantienen el título, el botón y el HTML original del editor.
Las pruebas cubren tile/frame, el color alternativo y las URL no admitidas.
También se comprueban las coordenadas originales dentro de condicionales MSO,
las etiquetas repetidas, comentarios y texto crudo, los límites del historial
y la comparación de versiones. Se ha verificado el inspector, el diagnóstico
de imágenes incorporadas, remotas y ausentes, y una restauración en navegador.
Las pruebas de sintaxis cubren HTML/CSS incompletos, entidades en atributos,
ramas MSO, VML y rangos del documento. Se han comprobado en navegador el
plegado y ajuste sin modificar el HTML, el resaltado, la búsqueda/reemplazo,
deshacer, el arrastre del separador y la restauración desde el historial.
Las pruebas de edición visual cubren intervalos de texto, entidades, etiquetas
inline, ramas MSO, VML, bloques vacíos, caracteres escapados y saltos de línea.
En navegador se ha comprobado el ancho completo, la escritura sin recarga,
el pegado, deshacer/rehacer, la inserción en un párrafo vacío y la restauración.
Se ha comprobado que el inicio mantiene el historial vacío y que los primeros
cambios pertenecen al documento del usuario. Las pruebas del autocompletado
cubren etiquetas, atributos y valores CSS con coordenadas originales; las
propiedades CSS también se comprueban en el navegador, donde se obtiene su
lista del motor CSS local.

ARCHIVOS
server.mjs y app.cjs: servidor y entrada alternativa de hosting.
server-core.mjs: implementación HTTP importada por ambos puntos de entrada.
outlook.mjs: integración opcional con Outlook Classic local en Windows.
public/: interfaz y lógica de previsualización. ejemplo.html se conserva como
fixture de pruebas y no se carga desde la interfaz.
test/: comprobaciones automatizadas sin dependencias externas.
editor-src/: fuentes de compilación y dependencias fijadas del editor.
public/editor-licenses.txt: licencias de las bibliotecas incluidas.

REFERENCIA
Microsoft explica la transformación del HTML por el motor Word de Outlook:
https://learn.microsoft.com/en-us/troubleshoot/outlook/user-interface/formatting-lost-when-editing-the-htmlbody-property
Limitaciones de renderizado de correo en Outlook Classic:
https://learn.microsoft.com/en-us/dynamics365/customer-insights/journeys/email-troubleshoot-rendering
Tipos de relleno VML (tile y frame):
https://learn.microsoft.com/en-us/windows/win32/vml/type-attribute--fill--vml
Editor CodeMirror y sus extensiones:
https://codemirror.net/docs/ref/
