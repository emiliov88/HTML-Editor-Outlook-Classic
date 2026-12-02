import http from 'node:http';
import { createCloudApi } from './online/api.mjs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createOutlookBridge, isLocalDesktopRequest, isAllowedOutlookPost } from './outlook.mjs';

const { version: appVersion } = JSON.parse(await readFile(new URL('./package.json', import.meta.url), 'utf8'));

const root = fileURLToPath(new URL('./public/', import.meta.url));
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/boot.js', ['boot.js', 'text/javascript; charset=utf-8']],
  ['/edit-control.js', ['edit-control.js', 'text/javascript; charset=utf-8']],
  ['/collaboration-ui.js', ['collaboration-ui.js', 'text/javascript; charset=utf-8']],
  ['/version-diff.js', ['version-diff.js', 'text/javascript; charset=utf-8']],
  ['/cloud.js', ['cloud.js', 'text/javascript; charset=utf-8']],
  ['/image-references.js', ['image-references.js', 'text/javascript; charset=utf-8']],
  ['/save-policy.js', ['save-policy.js', 'text/javascript; charset=utf-8']],
  ['/cloud.css', ['cloud.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/core.js', ['core.js', 'text/javascript; charset=utf-8']],
  ['/mail.js', ['mail.js', 'text/javascript; charset=utf-8']],
  ['/workbench.js', ['workbench.js', 'text/javascript; charset=utf-8']],
  ['/style-panel.js', ['style-panel.js', 'text/javascript; charset=utf-8']],
  ['/element-styles.js', ['element-styles.js', 'text/javascript; charset=utf-8']],
  ['/tools.js', ['tools.js', 'text/javascript; charset=utf-8']],
  ['/preview-bridge.js', ['preview-bridge.js', 'text/javascript; charset=utf-8']],
  ['/editor.js', ['editor.js', 'text/javascript; charset=utf-8']],
  ['/formatter.js', ['formatter.js', 'text/javascript; charset=utf-8']],
  ['/formatter-vendor.js', ['formatter-vendor.js', 'text/javascript; charset=utf-8']],
  ['/formatter-license.txt', ['formatter-license.txt', 'text/plain; charset=utf-8']],
  ['/preferences.js', ['preferences.js', 'text/javascript; charset=utf-8']],
  ['/help.js', ['help.js', 'text/javascript; charset=utf-8']],
  ['/structure.js', ['structure.js', 'text/javascript; charset=utf-8']],
  ['/structure-ui.js', ['structure-ui.js', 'text/javascript; charset=utf-8']],
  ['/completion.js', ['completion.js', 'text/javascript; charset=utf-8']],
  ['/syntax.js', ['syntax.js', 'text/javascript; charset=utf-8']],
  ['/visual.js', ['visual.js', 'text/javascript; charset=utf-8']],
  ['/editor-vendor.js', ['editor-vendor.js', 'text/javascript; charset=utf-8']],
  ['/editor-licenses.txt', ['editor-licenses.txt', 'text/plain; charset=utf-8']],
  // Compatibility for an older HTML page still referring to a .mjs URL.
  ['/app.mjs', ['app.js', 'text/javascript; charset=utf-8']],
  ['/core.mjs', ['core.js', 'text/javascript; charset=utf-8']],
  ['/mail.mjs', ['mail.js', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/ejemplo.html', ['ejemplo.html', 'text/html; charset=utf-8']],
  ['/favicon.svg', ['favicon.svg', 'image/svg+xml']]
]);

export function createServer({ outlookBridge = createOutlookBridge(), cloudApi = createCloudApi() } = {}) {
  const server = http.createServer(async (req, res) => {
    const headers = {
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-cache',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https: http:; frame-src 'self' about:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'"
    };
    let pathname, url;
    try { url = new URL(req.url, 'http://localhost'); pathname = url.pathname; }
    catch { res.writeHead(400, headers).end('Solicitud inválida'); return; }
    if (await cloudApi.handle(req, res, url, headers)) return;
    if (pathname === '/api/outlook') {
      const json = (code, value) => res.writeHead(code, { ...headers, 'Content-Type':'application/json', 'Cache-Control':'no-store' }).end(JSON.stringify(value));
      if (req.method === 'GET') {
        const local = isLocalDesktopRequest(req, server.address());
        json(200, { available:local && await outlookBridge.available() }); return;
      }
      if (req.method !== 'POST') { json(405, { error:'Método no permitido' }); return; }
      if (!isAllowedOutlookPost(req, server.address())) { json(403, { error:'La apertura directa solo está disponible desde esta app en un servidor local de Windows.' }); return; }
      try {
        const chunks = []; let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 25 * 1024 * 1024) { json(413, { error:'La copia supera 25 MB. Utiliza Descargar .eml.' }); return; }
          chunks.push(chunk);
        }
        const message = Buffer.concat(chunks);
        const prefix = message.subarray(0, 65536).toString('utf8');
        if (!/^MIME-Version: 1\.0\r?$/mi.test(prefix) || !/^Content-Type: multipart\/related;/mi.test(prefix)) { json(400, { error:'El documento no tiene un formato de correo válido.' }); return; }
        if (!await outlookBridge.available()) { json(409, { error:'Outlook Classic no está instalado. Utiliza Descargar .eml.' }); return; }
        await outlookBridge.open(message); json(202, { status:'requested' });
      } catch { if (!res.headersSent) json(500, { error:'No se ha podido abrir Outlook Classic. Puedes descargar el archivo .eml.' }); }
      return;
    }
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405, { ...headers, Allow: 'GET, HEAD' }).end('Método no permitido'); return;
    }
    if (pathname === '/health') {
      res.writeHead(200, { ...headers, 'Content-Type': 'application/json' });
      res.end(req.method === 'HEAD' ? undefined : '{"status":"ok"}'); return;
    }
    if (pathname === '/favicon.ico') { res.writeHead(204, headers).end(); return; }
    const asset = assets.get(pathname);
    if (!asset) { res.writeHead(404, headers).end('No encontrado'); return; }
    try {
      const file = await readFile(path.join(root, asset[0]));
      // Keep the displayed version in sync with the release metadata.
      const body = asset[0] === 'index.html'
        ? Buffer.from(file.toString('utf8').replaceAll('{{APP_VERSION}}', appVersion))
        : file;
      res.writeHead(200, { ...headers, 'Content-Type': asset[1], 'Content-Length': body.length });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch { res.writeHead(500, headers).end('No se ha podido leer el recurso.'); }
  });
  server.on('close', () => { void cloudApi.close(); });
  return server;
}

export function startServer({ port = process.env.PORT || 3000, host = process.env.HOST || '127.0.0.1' } = {}) {
  port = Number(port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PORT debe ser un puerto válido.');
  const server = createServer();
  server.on('error', error => { console.error(`No se pudo iniciar el servidor: ${error.message}`); process.exitCode = 1; });
  server.listen(port, host, () => console.log(`Visor HTML · Classic: http://${host}:${server.address().port}`));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
  return server;
}
