# HTML Editor · Outlook Classic — 1.8.0

Editor y visor de HTML para correo, con código y vista previa sincronizados.
La vista Classic es una aproximación: no contiene el motor Word de Outlook.

La versión 1.6.0 añadió **Mis proyectos**: cuentas de usuario, espacios privados,
autoguardado, historial permanente, restauración, exportación y recuperación
de borradores. Funciona con **Node.js 22+ y MySQL 5.7+/8.x**; el SQL también se
ha comprobado con MariaDB 11.4. No requiere Supabase ni servicios de terceros.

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

- Cada usuario tiene una biblioteca privada de proyectos; el administrador
  gestiona las cuentas, pero las rutas de proyectos siguen limitadas al propietario.
- Se guardan el HTML, su nombre y sus versiones en MySQL. **No se suben, descargan
  ni almacenan imágenes en el servidor.** Deben usar URL externas HTTP/HTTPS
  (también se admiten URL de protocolo relativo). Se rechazan imágenes locales,
  CID, `data:` y `blob:` al guardar un proyecto online.
- El navegador carga las imágenes directamente si activas **Imágenes remotas**.
  El historial conserva sus URL, no el contenido histórico de esos servidores.
- El documento actual y las versiones del historial se guardan por separado,
  siguiendo los intervalos descritos arriba. Los puntos manuales y las restauraciones
  conservan hitos adicionales.
- **Historial** reúne las versiones permanentes del proyecto y la
  **Recuperación de esta sesión**, temporal y propia de cada pestaña. Los puntos
  temporales se pierden al cerrar o recargar la aplicación o al cerrar la cuenta.
- No se borran versiones antiguas automáticamente. La cuota predeterminada es de
  250 MB por usuario, contando los proyectos y todo su historial. Al agotarla se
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
| `USER_STORAGE_MB` | `250` inicialmente; configurable de 10 a 10000 |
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

Si prefieres preparar las tablas manualmente, importa `online/schema.sql` en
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
conserva una copia independiente. Incluye las tablas `hcl_users`, `hcl_sessions`,
`hcl_login_limits`, `hcl_projects` y `hcl_versions`. Los datos de los proyectos no
dependen del directorio de despliegue ni de un disco de archivos persistente.
La exportación individual es complementaria a esas copias.

Las contraseñas se guardan con scrypt y sal aleatoria. Las sesiones usan cookies
HttpOnly/SameSite y Secure en HTTPS; MySQL conserva solo el hash del token. Las
escrituras comprueban el origen y un token CSRF, y las consultas verifican el
propietario. El acceso tiene límites de intentos. El HTML del usuario sigue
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
entre usuarios, imágenes exclusivamente externas, revisiones simultáneas,
restauración, exportación, cuota y cierre de sesiones. Sin `TEST_MYSQL=1` se omite
esa integración. Los controles opcionales de navegador anteriores siguen en `checks/`.

Las bibliotecas del editor se recompilan opcionalmente desde `editor-src/` con
`npm ci`, `npm run build` y `npm run build:formatter`. El historial de versiones
anteriores y los detalles del simulador se conservan en `README.txt`.
