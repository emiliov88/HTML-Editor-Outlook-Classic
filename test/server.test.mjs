import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../server-core.mjs';
import { buildEml } from '../public/mail.js';
import { isLocalDesktopRequest, isAllowedOutlookPost } from '../outlook.mjs';

test('sirve la app y limita rutas y métodos sin recibir documentos', async t => {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const home = await fetch(origin); assert.equal(home.status, 200);
  assert.match(home.headers.get('content-security-policy'), /script-src 'self'/);
  const html = await home.text();
  assert.match(html, /sandbox="allow-scripts"/);
  assert.doesNotMatch(html, /allow-same-origin/);
  assert.match(html, /src="boot\.js\?v=[\d.]+"/);
  for (const asset of ['boot.js','app.js','cloud.js','image-references.js','collaboration-ui.js','edit-control.js','version-diff.js','save-policy.js','core.js','mail.js','workbench.js','tools.js','style-panel.js','element-styles.js','preview-bridge.js','editor.js','completion.js','syntax.js','visual.js','editor-vendor.js','formatter.js','formatter-vendor.js','preferences.js','help.js','structure.js','structure-ui.js']) {
    const code = await fetch(origin + '/' + asset + '?v=1.1.2');
    assert.equal(code.status, 200);
    assert.match(code.headers.get('content-type'), /javascript/);
  }
  assert.equal((await fetch(origin + '/health')).status, 200);
  for (const route of ['/server.mjs','/package.json','/.env','/online/schema.sql','/online/collaboration-schema.sql','/online/collaboration.mjs','/online/edit-handoff.mjs','/scripts/restore-backup.mjs','/online/api.mjs','/.git/config','/.openai/hosting.json','/%2e%2e%2fserver.mjs']) assert.equal((await fetch(origin + route)).status, 404, route);
  assert.equal((await fetch(origin, { method:'POST', body:'<html>private</html>' })).status, 405);
  assert.equal((await fetch(origin, { method:'HEAD' })).status, 200);
});

test('la apertura nativa exige servidor loopback, Host local y Origin exacto', () => {
  const req = { socket:{ remoteAddress:'127.0.0.1' }, headers:{ host:'127.0.0.1:3000', origin:'http://127.0.0.1:3000', 'content-type':'message/rfc822', 'sec-fetch-site':'same-origin' } };
  assert.equal(isAllowedOutlookPost(req, { address:'127.0.0.1' }), true);
  assert.equal(isAllowedOutlookPost(req, { address:'0.0.0.0' }), false);
  assert.equal(isAllowedOutlookPost({ ...req, headers:{ ...req.headers, origin:'https://other.invalid' } }, { address:'127.0.0.1' }), false);
  assert.equal(isLocalDesktopRequest({ ...req, headers:{ ...req.headers, host:'rebind.invalid:3000' } }, { address:'127.0.0.1' }), false);
  assert.equal(isAllowedOutlookPost({ ...req, headers:{ ...req.headers, 'content-type':'text/plain' } }, { address:'127.0.0.1' }), false);
});

test('API de Outlook entrega una copia solo tras una solicitud local explícita', async t => {
  let received;
  const server = createServer({ outlookBridge:{ available:async () => true, open:async bytes => { received = bytes; } } });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  assert.deepEqual(await (await fetch(origin + '/api/outlook')).json(), { available:true });
  const body = buildEml({ html:'<p>España</p>', subject:'Prueba local' });
  assert.equal((await fetch(origin + '/api/outlook', { method:'POST', headers:{ 'Content-Type':'message/rfc822', Origin:'https://other.invalid' }, body })).status, 403);
  assert.equal(received, undefined);
  assert.equal((await fetch(origin + '/api/outlook', { method:'POST', headers:{ 'Content-Type':'message/rfc822', Origin:origin }, body:'invalid' })).status, 400);
  assert.equal((await fetch(origin + '/api/outlook', { method:'POST', headers:{ 'Content-Type':'message/rfc822', Origin:origin }, body })).status, 202);
  assert.equal(received.toString('utf8'), body);
});
