# HTML Editor · Outlook Classic — 2.1.8

Editor y visor de HTML para correo, con código y vista previa sincronizados.
La vista Classic es una aproximación: no contiene el motor Word de Outlook.

La versión 1.6.0 añadió **Mis proyectos**: cuentas de usuario, espacios privados,
autoguardado, historial permanente, restauración, exportación y recuperación
de borradores. Funciona con **Node.js 22+ y MySQL 5.7+/8.x**; el SQL también se
ha comprobado con MariaDB 11.4. No requiere Supabase ni servicios de terceros.

## Espacio interno de los heroes VML en 2.1.8

La vista Classic conserva el atributo explícito `v:textbox inset` de los
fondos rectangulares VML compatibles. Por ejemplo, `inset="20px,0,20px,0"`
separa el título y el botón 20 px de cada lado sin reducir el fondo del hero.
El orden de los valores es izquierda, arriba, derecha y abajo; admite valores
no negativos en px, pt, in, cm, mm y pc. Las opciones avanzadas de VML siguen
requiriendo una comprobación en Outlook real.

La transformación solo afecta a la simulación Classic. El HTML del editor,
las descargas y la vista Navegador conservan su comportamiento. No requiere
variables, dependencias ni migraciones nuevas. Despliega y recarga con Ctrl+F5.
Comprobación de geometría, selección, edición y exportación:
`node checks/vml-inset-ui.mjs`. Opcionalmente, `VML_HERO_SOURCE` permite
comprobar el HTML del ejemplo; la prueba sustituye las imágenes remotas por
una imagen local y no consulta sus servidores.

[Referencia de Microsoft sobre el atributo inset](https://learn.microsoft.com/en-us/windows/win32/vml/msdn-online-vml-inset-attribute).

## Guardar HTML con cualquier referencia de imagen en 2.1.7

El proyecto guarda el HTML sin rechazar rutas de imagen relativas, locales,
CID, blob:, data: o no válidas. Las referencias se conservan sin reescribir en
el documento, el historial y las copias. Se mantienen los permisos, bloqueos de
edición, control de revisiones, cuotas y el máximo de 2 MB de HTML.

No se suben archivos de imagen ni se habilita un endpoint de adjuntos. Las
referencias locales/CID/blob: pueden no resolverse al reabrir o compartir el
proyecto. Las imágenes data: quedan dentro del HTML y cuentan para su tamaño,
cuota y versiones. El aislamiento de la vista previa y el bloqueo de URLs y
contenido activo se mantienen.

Después de guardar, un indicador **i** ofrece un aviso informativo sobre esas
referencias. No marca el documento como error, no abre ventanas automáticamente,
no muestra Guardar como copia ni cambia la altura de los paneles. Los fallos
reales (cuota, permisos, conexión) siguen siendo errores con su indicador **!**.
El aviso se oculta al sustituir las referencias por URL externas HTTP/HTTPS.

Esta política sustituye la restricción de imágenes de las versiones anteriores.
No requiere dependencias, variables ni migraciones nuevas. Despliega y recarga
con Ctrl+F5. Comprobación: `node checks/image-save-ui.mjs`, con MySQL desechable.

## Sangría de las líneas ajustadas en 2.1.6

Al activar Ajustar líneas, las continuaciones visuales de una línea conservan la
sangría de esa línea. Admite espacios, tabuladores y mezclas, sin desplazar el
inicio del código. Funciona con las guías verticales activadas o desactivadas.
No inserta espacios ni saltos de línea en el documento ni en las descargas.

Se actualiza también después de Formatear código, con sangría de 2/4 espacios o
tabuladores y con atributos separados. Deshacer/rehacer, redimensionar el panel
y entrar en pantalla completa conservan el comportamiento. La ayuda describe
la opción. No hay nuevas dependencias, variables ni migraciones.
Tras desplegar, recarga con Ctrl+F5.

Comprobación de navegador con Playwright: `node checks/wrap-indent-ui.mjs`.

## Selección, colores y descarga en 2.1.5

- Seleccionar texto en el código resalta sus otras coincidencias literales,
  distinguiendo mayúsculas y minúsculas. Funciona con puntuación y bloques de
  varias líneas, incluidos los mayores de 200 caracteres. Solo se dibujan las
  coincidencias visibles y se actualizan al desplazarse. No cambia el HTML ni
  la selección del usuario. Se ignoran selecciones vacías o solo de espacios.
- Al pasar el puntero sobre un color HEX de 3/4/6/8 dígitos o RGB/RGBA/HSL/HSLA,
  aparece una muestra informativa con transparencia y el valor. Se oculta al
  salir, editar, desplazarse o cambiar de documento; funciona en pantalla completa.
- Descargar .eml cierra la ventana de Outlook al iniciar la descarga. Si falla
  la generación, se conserva abierta. La generación del correo no cambia.

La ayuda describe estas funciones. No hay nuevas dependencias, variables ni
migraciones. Tras desplegar, recarga con Ctrl+F5.
Comprobación de navegador con Playwright: `node checks/editor-usability-ui.mjs`.

## Tamaño del documento en 2.1.4

El pie del código muestra el tamaño del HTML actual en B, KB o MB junto a las
líneas y la codificación. Se actualiza al editar, abrir o cambiar de documento,
incluidas las ediciones visuales y las restauraciones. El cálculo usa los bytes
del texto en UTF-8; las unidades KB y MB son decimales (1000 y 1000000 bytes).
El detalle al pasar el puntero muestra los bytes exactos. No incluye el contenido
de las imágenes externas, ni el empaquetado del correo .eml. La ayuda explica
este indicador. No requiere nuevas variables ni migraciones.

## Ayuda revisada en 2.1.2

La guía de Ayuda (F1) tiene 16 temas y accesos a Proyectos, Equipos, Turno de
edición, Revisiones, Guardado e historial y Cuentas y cuotas. Explica las pestañas,
carpetas y etiquetas, permisos, traspasos con LED, aprobaciones, recuperación,
eliminación, copias, cuotas y límites del invitado. Conserva la guía del editor,
los estilos visuales, las imágenes externas y las descargas. El campo Carpeta
incluye una explicación visible y accesible.

Actualizar desde 2.1.1 no requiere nuevas variables ni migraciones.
Despliega y recarga con Ctrl+F5. Comprobación: `node checks/help-ui.mjs`.

## Interfaz y eliminación directa en 2.1.1

- La barra separa documento/distribución, guardado/colaboración y herramientas de
  historial/descarga en grupos alineados. Guardar ahora usa el botón principal verde.
  El LED y los botones de edición quedan alineados y se adaptan al ancho móvil.
- Los selectores, campos y filtros de Mis proyectos, Colaboración y Equipos comparten
  altura, tipografía, bordes y fondo. Los filtros muestran sus etiquetas encima de
  cada campo y las casillas quedan alineadas con su texto.
- **Mis proyectos → Eliminar** aparece en proyectos activos y archivados para su
  propietario privado o un administrador del equipo. No hace falta archivar antes.
  Requiere escribir el nombre exacto, conserva las comprobaciones de permisos y
  no permite eliminar un proyecto que otra sesión está editando. Abrir o cancelar
  la confirmación no libera tu edición. La eliminación borra HTML, versiones,
  comentarios y actividad; las imágenes externas permanecen en sus servidores.
- El espacio reservado para los avisos de guardado y la copia se conserva para
  evitar saltos en la altura del código y la vista previa.

Actualizar desde 2.1.0 no requiere nuevas variables ni migraciones de MySQL.
Despliega el código y recarga con Ctrl+F5. Comprobación de navegador: con MySQL
exclusivo de pruebas y Playwright, `node checks/workspace-layout-ui.mjs`.

## Traspaso de edición e interfaz estable en 2.1.0

- **Tomar edición** abre una confirmación que identifica al editor actual. Al confirmar,
  la sesión anterior guarda automáticamente su código y termina la edición visual activa.
  Se conserva una versión protegida de recuperación (se reutiliza la última si coincide).
  El servidor transfiere el bloqueo y devuelve el documento actualizado en una sola transacción.
  La nueva sesión solo permite escribir después de cargar ese HTML.
- El editor anterior recibe un popup con el nombre de quien ha tomado la edición y pasa
  a solo lectura, sin tener que pulsar Terminar edición. Actividad registra quién tomó el turno.
- El estado se consulta cada **2 segundos**, también para lectores: **LED verde** cuando
  editas tú, **rojo** cuando edita otra persona, **gris** cuando está disponible y **ámbar**
  mientras se prepara el traspaso o no se puede verificar la conexión. El texto identifica
  al editor y complementa el color. Las sesiones activas siguen renovando su bloqueo.
- Si la sesión anterior no responde en **12 segundos**, se puede tomar el último HTML
  guardado en el servidor. Si no pudo guardar (por ejemplo, por cuota o desconexión),
  también se avisa de los posibles cambios locales pendientes. Esos cambios permanecen
  en su pestaña y se intenta guardar un borrador local. No se afirma que se hayan subido.
- Si vuelves a tomar un proyecto teniendo cambios pendientes en la pestaña, la confirmación
  indica que se conservarán en una **pestaña temporal de Recuperación**. Después se carga
  el documento del servidor. Esa copia local no se sube automáticamente; descárgala o
  corrígela y usa Guardar en mi cuenta para conservarla online.
- Las solicitudes simultáneas se serializan. Si cambia el editor durante la confirmación,
  se exige confirmar de nuevo. Los tokens anteriores dejan de servir al completar el
  traspaso. Las solicitudes abandonadas caducan; no dejan a la sesión anterior congelada
  indefinidamente. Un punto de recuperación que no pueda guardarse por cuota cancela
  la transferencia, conservando la edición anterior.
- Los avisos de guardado, incluida la validación de imágenes externas, ocupan un espacio
  fijo de una línea. El botón **!** abre el mensaje completo. El espacio de Guardar como
  copia y la marca de edición también se reserva: aparecer o desaparecer un error no
  cambia la altura del código ni de la vista previa. Se ha comprobado en escritorio,
  pantalla completa y ancho móvil. Las reglas de URL externas se mantienen.

**Actualizar desde 2.0.0:** esta versión añade las tablas `hcl_edit_handoffs` y
`hcl_edit_events` mediante la migración existente. Ejecuta `npm run db:migrate`, o usa
`DB_AUTO_MIGRATE=true` en el primer arranque y vuelve después a `false`. En phpMyAdmin
puedes volver a importar `online/collaboration-schema.sql`, que usa CREATE TABLE IF NOT EXISTS.
No hay variables nuevas ni cambios destructivos sobre proyectos existentes. Tras desplegar,
reinicia la aplicación y recarga **cada sesión de usuario** con Ctrl+F5 para activar los
popups y el guardado previo en todos los navegadores.

Pruebas del protocolo: `TEST_MYSQL=1` y `TEST_DB_*`, después `npm test`. Comprobación
del flujo con tres sesiones y dimensiones de los paneles: `node checks/edit-handoff-ui.mjs`
con la misma configuración de MySQL exclusivo de pruebas y Playwright de los otros checks.

## Colaboración en 2.0.0

Los proyectos existentes siguen siendo privados. No se añaden plantillas ni bloques compartidos.

1. Crea las cuentas desde **Usuarios** (administración general de la aplicación).
2. En **Equipos**, crea un espacio y añade los correos de cuentas existentes.
   No se envían correos; la incorporación genera una notificación dentro de la app.
3. Abre un proyecto y usa **Colaboración → Espacio y permisos** para moverlo al equipo.
   Se comparten el HTML, todo el historial, las aprobaciones, los comentarios y la actividad.
   Un editor o administrador del equipo puede incorporar sus proyectos privados.
4. En **Proyecto**, asigna editor, revisor, fecha de entrega, carpeta y etiquetas.
   Mis proyectos permite buscar y filtrar por espacio, carpeta, estado y asignación.

| Rol del equipo | Acceso |
| --- | --- |
| Administrador | Miembros, cuota, permisos por proyecto, edición, revisión, limpieza y eliminación |
| Editor | Editar con bloqueo, organizar, comentar y enviar a revisión |
| Revisor | Leer, comentar, resolver comentarios, aprobar o solicitar cambios de una revisión |
| Lector | Consultar, ver historial y actividad, descargar o duplicar en su espacio privado |

La administración general de cuentas **no concede acceso a proyectos privados o equipos ajenos**.
Los administradores de un equipo mantienen acceso a sus proyectos. Pueden ajustar por persona
el rol de un proyecto entre editor, revisor y lector, o restablecer el rol heredado.
El equipo debe conservar al menos un administrador activo. Una cuenta puede pertenecer a varios equipos.

### Edición exclusiva y entrega

- Al abrir un proyecto de equipo, un editor solicita un bloqueo en el servidor. Si ya está
  ocupado, abre en solo lectura mostrando quién edita. **Actualizar proyecto** permite
  consultar la última versión guardada sin tomar la edición. Los lectores y revisores abren en solo lectura.
- **Terminar edición** guarda primero y libera el bloqueo; **Tomar edición** permite obtenerlo con confirmación, incluso si otra persona lo tiene.
  Cambiar de pestaña, cerrar el documento o cerrar sesión libera la edición propia después de guardar.
- El bloqueo dura 90 segundos y se renueva cada 25 segundos mientras se mantiene la sesión activa.
  Un cierre abrupto o una desconexión no dejan un bloqueo permanente. El administrador del equipo
  puede liberarlo desde Espacio y permisos.
- El servidor comprueba rol, sesión, token de edición y revisión en cada guardado. La interfaz
  bloquea también código, formato, estilos y restauración cuando no se puede editar.
- Si se pierde la edición con cambios pendientes, **Guardar como copia** conserva el HTML en
  un proyecto privado nuevo. Nunca se fusionan automáticamente dos documentos.
- Los proyectos privados conservan su control de revisiones para detectar ediciones desde otro
  navegador de la misma cuenta. Esta versión no incorpora escritura conjunta en tiempo real.

### Comentarios, revisión y versiones aprobadas

- Selecciona un elemento en la vista previa y abre **Colaboración → Comentarios**. El comentario
  se vincula a una versión guardada, con texto del elemento y posición original. Si el borrador
  no coincide con esa versión, un editor puede **Guardar versión para comentar**; no se adivinan
  posiciones entre versiones distintas. **Ver contexto** muestra el HTML de la versión comentada.
- Se pueden mencionar varias personas, resolver y reabrir comentarios. Las menciones, asignaciones
  y solicitudes de revisión generan notificaciones internas, consultables desde la cabecera.
- Estados: **Borrador**, **En revisión**, **Cambios solicitados** y **Aprobado**. Enviar a revisión
  guarda una versión protegida. Aprobar guarda otra versión protegida con autor y motivo.
  Para aprobar o solicitar cambios, el proyecto debe estar en revisión y otra persona no puede
  mantener una edición activa. Solicitar cambios exige una explicación.
- Al modificar el HTML aprobado o enviado a revisión, se crea un nuevo borrador. El HTML aprobado
  anterior sigue disponible mediante **Descargar HTML aprobado**. Aprobar no impide futuros borradores.
- Historial muestra autoría, protección y comparación de líneas con el documento actual.
  Actividad registra organización, responsables, cambios de estado, versiones, comentarios,
  restauraciones y administración. Las versiones anteriores a equipos muestran autor desconocido.

### Cuotas, eliminación y copias

- `USER_STORAGE_MB` limita el **espacio privado** de cada cuenta. Los proyectos de equipo y su
  historial cuentan únicamente en la cuota compartida del equipo, sin duplicar el consumo privado.
  Cada equipo nuevo toma el valor inicial de `USER_STORAGE_MB`; su administrador puede cambiar
  esa cuota desde Equipos. Cambiar la variable después no modifica las cuotas ya asignadas a equipos.
- Usuarios muestra el consumo privado por cuenta; Equipos muestra consumo y cuota compartidos.
  La medición es una cuota lógica del HTML, datos básicos y versiones, no el tamaño físico de MySQL.
  Reducir una cuota no borra contenido: rechaza guardados cuyo resultado supere el límite.
- **Limpiar versiones antiguas** conserva las últimas N, las protegidas, aprobadas, comentadas y
  las históricas sin metadatos de protección. Los puntos con nombre y las versiones de revisión
  nacen protegidos. Un administrador puede quitar protección a versiones no aprobadas desde Historial.
- **Eliminar** aparece en proyectos activos y archivados para su propietario privado o un
  administrador del equipo. Exige escribir el nombre exacto y no admite una edición activa.
  Elimina HTML, versiones, comentarios y actividad; no elimina imágenes externas.
- Equipos permite descargar una **copia JSON del equipo** (solo administradores) o del espacio privado.
  Incluye documentos, versiones con autoría, comentarios, actividad, aprobaciones y datos del equipo.
  Exportar proyecto e historial incluye también comentarios y actividad. Las imágenes son solo URL;
  no se descargan ni se guardan en el hosting.
- Para recuperar una copia, desde la terminal del servidor:

  ```sh
  node scripts/restore-backup.mjs copia.json cuenta@existente.com
  ```

  Crea proyectos privados nuevos bajo esa cuenta, conserva HTML, versiones, autoría, fechas,
  comentarios y aprobación; no sustituye documentos existentes ni concede permisos de equipo.
  La importación completa se revierte si no hay cuota o los datos no son válidos. Las versiones
  recuperadas quedan protegidas. Las asignaciones deben revisarse antes de volver a compartir.
  Las copias JSON no incluyen contraseñas o sesiones y no sustituyen un respaldo SQL de la base completa.
  La descarga es manual; no se ha configurado ninguna tarea automática en el hosting.

### Actualizar desde 1.8.0

Esta versión necesita **tablas nuevas de MySQL**. La migración es aditiva y no cambia ni borra
los proyectos existentes. Conserva un respaldo de la base y aplica una de estas opciones:

- Ejecuta `npm run db:migrate` con las variables del servidor configuradas.
- O usa `DB_AUTO_MIGRATE=true` durante el primer arranque de la versión 2.0.0. Tras comprobar
  el arranque, vuelve a `DB_AUTO_MIGRATE=false` y reinicia.
- En phpMyAdmin, importa primero `online/schema.sql` y después `online/collaboration-schema.sql`.

No hay variables obligatorias nuevas. Despliega los archivos y recarga con Ctrl+F5.
Prueba completa de navegador con varias cuentas y MySQL exclusivo de pruebas:
`TEST_MYSQL=1` y `TEST_DB_*`, después `node checks/collaboration-ui.mjs` (Playwright como los otros checks).

## Historial unificado y estilos visuales en 1.8.0

- **Historial** es el único acceso a las versiones. En un proyecto guardado,
  muestra primero las versiones permanentes de la cuenta y permite **Crear versión
  con nombre**. **Recuperación de esta sesión** queda como apartado desplegable.
- Para invitados y documentos temporales, ese mismo botón muestra los puntos
  de sesión, con un aviso de que se pierden al cerrar o recargar. No se guardan online.
- En la vista previa, pulsa **Estilos**, selecciona un elemento, cambia sus controles
  y pulsa **Aplicar estilos**. Incluye párrafo/H1–H6, fuente, tamaño en px/pt, color
  de texto y fondo, transparencia, negrita, cursiva, subrayado y alineación.
- **Elemento** permite seleccionar un contenedor (por ejemplo, una celda o tabla).
  El tipo de bloque cambia el párrafo o título más cercano. No convierte tablas o
  celdas en títulos ni aplica estilos a una selección parcial de caracteres.
- Solo se cambian los campos tocados y las etiquetas del bloque elegido. El resto
  del HTML, los comentarios MSO, VML, atributos y CSS se conserva. Los estilos elegidos
  se escriben inline con `!important` para prevalecer sobre reglas existentes.
  No se modifican fondos VML; la vista Classic sigue siendo una aproximación.
- Cada aplicación se deshace en un paso con Ctrl+Z (Ctrl+Y rehace) y participa en
  el autoguardado normal. Cambiar de pestaña, vista o editar el código exige volver
  a seleccionar el elemento, evitando aplicar controles a otro documento.

Actualizar desde 1.7.0 no requiere nuevas variables de entorno ni migraciones de
MySQL. Despliega el código y recarga con Ctrl+F5. Las imágenes siguen usando URL externas.
Comprobación opcional de navegador: `node checks/element-styles-ui.mjs` (configuración
de Playwright como en las otras comprobaciones de `checks/`).

## Pestañas, invitados e historial en 1.7.0

- Abrir un proyecto crea una pestaña dentro del área de trabajo. Si ya está
  abierto, se activa su pestaña existente. Se conservan el código, cursor,
  desplazamiento, plegado y deshacer/rehacer de cada documento.
- Cerrar una pestaña guarda los cambios pendientes del proyecto y no lo borra
  de MySQL. Si falla el guardado, la pestaña permanece abierta. Las pestañas de
  proyectos guardados se recuperan al recargar dentro de la misma sesión del navegador.
- **Continuar como invitado** permite editar, previsualizar y descargar HTML
  sin cuenta. Sus documentos e historial son temporales: no se envían al servidor
  ni se recuperan después de recargar o cerrar el navegador. Al entrar en una cuenta
  se conservan esos documentos abiertos y solo se suben al pulsar **Guardar en mi cuenta**.
- El documento actual se guarda tras unos 3 segundos de pausa, con un mínimo de
  15 segundos entre autoguardados y un máximo de 30 segundos de escritura continua
  antes de intentar guardarlo. Guardar ahora, cambiar de pestaña y cerrar pueden
  guardar inmediatamente los cambios pendientes.
- El historial permanente crea versiones automáticas cada **5 minutos**, solo
  si hay cambios desde la última versión. Cambiar de pestaña, abrir el historial
  o pulsar repetidamente Guardar ahora no añade puntos duplicados.
- **Crear versión con nombre** sigue disponible para conservar hitos con nombre.
  Repetir el mismo nombre con el mismo contenido no duplica esa última versión.
- El intervalo se configura en Hostinger con AUTO_VERSION_MINUTES=5
  (entre 1 y 1440). La variable es opcional; su valor predeterminado es 5 minutos.
  Se aplica a todas las cuentas y no cambia la frecuencia del guardado del documento.

Esta actualización no requiere cambios del esquema de MySQL. Para actualizar desde
1.6.0, conserva las credenciales y DB_AUTO_MIGRATE=false, despliega el código y
recarga con Ctrl+F5. No hace falta volver a configurar el administrador. Las versiones
antiguas permanecen en el historial.

## Qué se guarda

- Cada usuario tiene una biblioteca privada y puede pertenecer a equipos. La administración
  de cuentas no concede acceso a documentos privados; en los equipos se verifican pertenencia y rol.
- Se guardan el HTML, su nombre y sus versiones en MySQL, con sus referencias de
  imagen originales. Se admiten también rutas locales o relativas, CID, data: y
  blob:; ninguna referencia bloquea por sí sola el guardado. No se suben archivos
  de imagen. Las imágenes data: se conservan dentro del HTML y consumen su cuota.
- El navegador carga las imágenes directamente si activas **Imágenes remotas**.
  El historial conserva sus URL, no el contenido histórico de esos servidores.
- El documento actual y las versiones del historial se guardan por separado,
  siguiendo los intervalos descritos arriba. Los puntos manuales y las restauraciones
  conservan hitos adicionales.
- **Historial** reúne las versiones permanentes del proyecto y la
  **Recuperación de esta sesión**, temporal y propia de cada pestaña. Los puntos
  temporales se pierden al cerrar o recargar la aplicación o al cerrar la cuenta.
- No se borran versiones antiguas automáticamente; existe limpieza manual con protección.
  La cuota privada predeterminada es de 250 MB por usuario, contando sus proyectos privados
  y su historial. Cada equipo tiene una cuota compartida independiente. Al agotarla se
  detiene el guardado y se informa del error; no se elimina contenido para liberar sitio.
- Si se pierde la conexión, se intenta conservar un borrador en IndexedDB de ese
  navegador. Al volver a entrar se ofrece recuperarlo. Es una ayuda de recuperación,
  no una copia de seguridad: borrar los datos del sitio elimina esos borradores.
- Un conflicto entre pestañas o equipos detiene el guardado y ofrece **Guardar como
  copia**, conservando ambas variantes. No hay edición simultánea colaborativa.
- **Exportar todo** descarga un JSON con el documento actual y todas sus versiones.
  **Descargar HTML** sigue descargando el HTML actual. Esta versión no importa
  automáticamente los JSON exportados; para una restauración completa del servicio
  se utilizan las copias de MySQL.

## Desplegar en Hostinger

El plan debe permitir la aplicación Node.js, además de la base de datos MySQL.
Conserva todos los archivos del proyecto, incluidos `online/`, `scripts/`,
`package.json`, `package-lock.json` y `public/`.

1. Crea una base de datos MySQL y su usuario en hPanel. Es preferible una base
   dedicada a esta app. Anota el nombre y el usuario completos que indique Hostinger.
2. Despliega el repositorio como aplicación Node.js. Entrada: `server.mjs`.
   Node.js: 22 o 24. Comando de inicio: `npm start`. Las dependencias se instalan
   con `npm ci`; el frontend ya viene compilado y no necesita un build.
3. Configura las variables de entorno siguientes en hPanel, como valores sin
   comillas añadidas. Las contraseñas y `SETUP_TOKEN` deben ser secretos, nunca
   archivos publicados ni valores incluidos en Git.

| Variable | Valor |
| --- | --- |
| `ONLINE_MODE` | `required` |
| `APP_ORIGIN` | URL HTTPS exacta de la app, por ejemplo `https://editor.midominio.com`, sin barra final |
| `DB_HOST` | `127.0.0.1` para MySQL de Hostinger, o el host que indique tu servicio |
| `DB_PORT` | `3306` salvo indicación distinta |
| `DB_NAME` | Nombre completo de la base de datos |
| `DB_USER` | Usuario completo de la base de datos |
| `DB_PASSWORD` | Contraseña de MySQL |
| `HOST` | `0.0.0.0` |
| `PORT` | El puerto proporcionado/configurado por el hosting |
| `USER_STORAGE_MB` | `250` por cuenta privada; cuota inicial de nuevos equipos; de 10 a 10000 |
| `AUTO_VERSION_MINUTES` | `5` por defecto; de 1 a 1440 minutos entre versiones automáticas con cambios |
| `DB_AUTO_MIGRATE` | `true` durante la preparación inicial de las tablas |
| `SETUP_TOKEN` | Una clave aleatoria secreta de al menos 32 caracteres, solo para la primera configuración |

Para generar la clave inicial, puedes ejecutar localmente:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

4. Reinicia o vuelve a desplegar la aplicación. Al abrirla se crearán las tablas
   que falten y aparecerá **Configurar el espacio online**. Introduce la clave
   `SETUP_TOKEN`, tu nombre, correo y una contraseña de al menos 12 caracteres.
   La creación inicial solo funciona mientras no exista ninguna cuenta.
5. Después de crear el administrador, retira `SETUP_TOKEN` del entorno y cambia
   `DB_AUTO_MIGRATE` a `false`. Reinicia otra vez. Las cuentas y proyectos permanecen
   en MySQL; no se vuelven a crear ni se sobrescriben.
6. Desde **Usuarios**, crea las cuentas de tus compañeros y comparte privadamente
   la contraseña temporal que se muestra una sola vez. Deben cambiarla al entrar.
   No se envían correos y no hace falta configurar SMTP.

Si prefieres preparar las tablas manualmente, importa `online/schema.sql` y después `online/collaboration-schema.sql` en
phpMyAdmin o ejecuta `npm run db:migrate` con las variables de entorno configuradas.
Las instrucciones `CREATE TABLE IF NOT EXISTS` no borran los datos existentes.
No guardes las credenciales en `online/schema.sql`.

Hostinger documenta el uso de `127.0.0.1` para evitar que `localhost` se resuelva
como IPv6 en esta conexión: [Conectar MySQL y Node.js](https://www.hostinger.com/support/connecting-a-hostinger-mysql-database-to-a-node-js-application/).

## Administración y recuperación

El administrador puede crear, activar y desactivar usuarios, y restablecer sus
contraseñas temporales. Desactivar una cuenta o restablecer su contraseña cierra
sus sesiones. Los proyectos archivados conservan todo su historial.

Si olvidas la contraseña administradora, desde una terminal privada del servidor
configura temporalmente `ADMIN_EMAIL` y `ADMIN_PASSWORD` y ejecuta:

```sh
npm run admin:reset
```

El comando cambia la contraseña de una cuenta administradora existente y cierra
sus sesiones. Retira después `ADMIN_PASSWORD` y `ADMIN_EMAIL` del entorno. No hay
una ruta pública de recuperación del administrador.

Configura copias de seguridad periódicas de **toda la base de datos MySQL** y
conserva una copia independiente. Incluye todas las tablas con prefijo `hcl_`,
también las de equipos, permisos, comentarios, actividad y aprobaciones. Los datos de los proyectos no
dependen del directorio de despliegue ni de un disco de archivos persistente.
La exportación individual es complementaria a esas copias.

Las contraseñas se guardan con scrypt y sal aleatoria. Las sesiones usan cookies
HttpOnly/SameSite y Secure en HTTPS; MySQL conserva solo el hash del token. Las
escrituras comprueban el origen y un token CSRF, y las consultas verifican el
propietario privado o la pertenencia y el rol del equipo, además del bloqueo para editar. El acceso tiene límites de intentos. El HTML del usuario sigue
renderizándose en los iframes aislados de la app.

## Desarrollo y modo local

```sh
npm ci
npm start
```

Para probar cuentas localmente, copia `.env.example` a `.env`, introduce una base
MySQL de pruebas y usa `APP_ORIGIN=http://127.0.0.1:3000`. `.env` está excluido de Git.
Para una base remota que exija TLS verificado, configura `DB_SSL=true`.

Si no hay variables `DB_*` y `ONLINE_MODE` no es `required`, la app conserva su modo
local sin cuentas. También puedes forzarlo con `ONLINE_MODE=off`. En ese modo el
HTML y el historial de sesión siguen en memoria, y los recursos locales mantienen
el funcionamiento de versiones anteriores. En producción usa siempre
`ONLINE_MODE=required` para detectar una configuración online incompleta.

## Comprobaciones

```sh
npm test
```

La batería base comprueba el editor, servidor y validación del modo online. Las
pruebas de integración necesitan una instancia **exclusiva de pruebas** MySQL o
MariaDB y permiso para crear/eliminar una base de datos de prueba temporal:

```sh
# Variables del entorno de pruebas, nunca las de producción:
# TEST_MYSQL=1 TEST_DB_HOST=127.0.0.1 TEST_DB_PORT=3306
# TEST_DB_USER=... TEST_DB_PASSWORD=...
node --test
```

La integración crea una base aleatoria `hcl_test_<id>` y elimina únicamente esa
base al finalizar. Comprueba autenticación, cambio de contraseña, CSRF, permisos
entre usuarios, referencias de imagen sin rechazar el HTML, revisiones simultáneas,
restauración, exportación, cuota y cierre de sesiones. Sin `TEST_MYSQL=1` se omite
esa integración. Los controles opcionales de navegador anteriores siguen en `checks/`.

Las bibliotecas del editor se recompilan opcionalmente desde `editor-src/` con
`npm ci`, `npm run build` y `npm run build:formatter`. El historial de versiones
anteriores y los detalles del simulador se conservan en `README.txt`.
