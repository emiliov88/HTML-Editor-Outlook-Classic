import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareMailHtml, buildEml } from '../public/mail.js';

test('el correo conserva Unicode, MSO y el HTML original sin destinatarios', () => {
  const html = '<html><body>España · €<!--[if mso]><p>Solo Word</p><![endif]--></body></html>';
  const eml = buildEml({ html, subject:'Prueba España · €', boundary:'test-boundary' });
  const headers = eml.split('\r\n\r\n')[0];
  assert.doesNotMatch(headers, /^(?:To|Cc|Bcc|X-Unsent):/mi);
  const body = eml.split('Content-Transfer-Encoding: base64\r\n\r\n')[1].split('\r\n--test-boundary')[0];
  assert.equal(Buffer.from(body.replace(/\s/g, ''), 'base64').toString('utf8'), html);
  assert.ok(eml.endsWith('--test-boundary--\r\n'));
});
test('incorpora recursos locales y data como CID, sin descargar imágenes remotas', () => {
  const image = 'data:image/png;base64,aGVsbG8=';
  const source = '<!--[if mso]><v:fill src="images/a.png"/><![endif]--><img src="images/a.png"><div style="background:url(images/a.png)"></div><img src="https://example.invalid/remote.png"><img src="missing.png">';
  const prepared = prepareMailHtml(source, path => path === 'images/a.png' ? image : null);
  assert.equal(prepared.images.length, 1);
  assert.equal((prepared.html.match(/cid:image-1@visor.invalid/g) || []).length, 3);
  assert.ok(prepared.html.includes('<!--[if mso]>'));
  assert.ok(prepared.html.includes('https://example.invalid/remote.png'));
  assert.deepEqual(prepared.missing, ['missing.png']);
  assert.match(buildEml({ ...prepared, boundary:'test-boundary' }), /Content-ID: <image-1@visor.invalid>/);
  assert.equal(prepareMailHtml(`<img src="${image}">`).images.length, 1);
});
test('el asunto se codifica y pliega sin permitir nuevas cabeceras', () => {
  const subject = 'España € 😀 '.repeat(20) + '\r\nTo: other@example.invalid';
  const eml = buildEml({ html:'<p>Prueba</p>', subject, boundary:'test-boundary' });
  const header = eml.split('\r\n\r\n')[0];
  assert.doesNotMatch(header, /^To:/m);
  const words = Array.from(header.matchAll(/=\?UTF-8\?B\?([^?]*)\?=/g), match => match[1]);
  assert.equal(words.map(word => Buffer.from(word, 'base64').toString('utf8')).join(''), subject.replace(/[\r\n]/g, ' '));
  assert.ok(header.split('\r\n').every(line => line.length < 100));
  assert.throws(() => buildEml({ html:'x', images:[{ cid:'bad\r\nTo:x', contentType:'image/png', base64:'eA==' }] }));
});
