import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateCondition, processConditionals, decodeHtml, auditHtml, normalizeAssetPath, deviceViewport, clampViewport, vmlBackgroundProperties, vmlTextBoxInsets } from '../public/core.js';

test('interpreta condiciones MSO sin ejecutar código', () => {
  for (const condition of ['mso','mso 16','gte mso 9','lt mso 17','(gte mso 9)&(lte mso 16)','mso | IE']) assert.equal(evaluateCondition(condition), true, condition);
  for (const condition of ['!mso','mso 15','gt mso 16','IE','mso);globalThis.compromised=true;(','(mso','mso banana']) assert.equal(evaluateCondition(condition), false, condition);
  assert.equal(evaluateCondition('!mso','browser'), true);
  assert.equal(evaluateCondition('gte mso 9','browser'), false);
  assert.equal(evaluateCondition('(!mso)&(true)','browser'), true);
});
test('selecciona ramas ocultas, reveladas y anidadas', () => {
  const html = 'A<!--[if mso]>CLASSIC<!--[if gte mso 16]>16<![endif]--><![endif]--><!--[if !mso]><!-->WEB<!--<![endif]-->Z';
  assert.equal(processConditionals(html, 'classic'), 'ACLASSIC16Z');
  assert.equal(processConditionals(html, 'browser'), 'AWEBZ');
  assert.equal(processConditionals('<![if !mso]>web<![endif]>', 'browser'), 'web');
});
test('respeta BOM y declaración de codificación; preserva caracteres españoles', () => {
  const utf8 = new TextEncoder().encode('<p>España · €</p>');
  assert.equal(decodeHtml(utf8).text, '<p>España · €</p>');
  const bytes = Uint8Array.from([...new TextEncoder().encode('<meta charset="windows-1252"><p>Espa'), 0xf1, ...new TextEncoder().encode('a '), 0x80]);
  assert.equal(decodeHtml(bytes).text, '<meta charset="windows-1252"><p>España €');
  const bom = Uint8Array.from([0xef,0xbb,0xbf,...utf8]); assert.equal(decodeHtml(bom).text, '<p>España · €</p>');
});
test('auditoría informa líneas y coincidencias sin cambiar el original', () => {
  const html = '<html>\n<div style="display:flex;border-radius:8px">\n<div style="display:grid"></div></div>\n<!--[if mso]><p>MSO</p><![endif]--></html>';
  const audit = auditHtml(html);
  assert.equal(audit.find(rule => rule.id === 'layout').line, 2);
  assert.equal(audit.find(rule => rule.id === 'layout').count, 2);
  assert.equal(audit.find(rule => rule.id === 'mso').severity, 'info');
  assert.equal(auditHtml('<p>Un correo simple</p>').length, 0);
  assert.ok(html.includes('display:flex'));
});
test('normaliza rutas de recursos locales', () => {
  assert.equal(normalizeAssetPath('./images/a%20b.png?v=2#x'), 'images/a b.png');
  assert.equal(normalizeAssetPath('folder\\images\\photo.png'), 'folder/images/photo.png');
  assert.equal(normalizeAssetPath('folder/../images/a.png'), 'images/a.png');
});

test('detecta relleno no nulo en títulos sin confundir celdas ni padding cero', () => {
  const html = '<h1 style="padding:40px 0 0;margin:0">Primero</h1>\n<h1 style="padding-bottom:10px;margin:0">Segundo</h1>\n<td style="padding:20px"><p style="padding:0;font-size:18px">Texto</p></td>';
  const issue = auditHtml(html).find(rule => rule.id === 'paragraph-padding');
  assert.equal(issue.count, 2);
  assert.equal(issue.line, 1);
  assert.equal(auditHtml('<td style="padding:20px"><h2 style="padding:0;font-size:24px">Texto</h2></td>').some(rule => rule.id === 'paragraph-padding'), false);
});

test('los perfiles móviles giran el viewport y las medidas personalizadas tienen límites', () => {
  assert.deepEqual(deviceViewport('mobile'), { width:390, height:844 });
  assert.deepEqual(deviceViewport('mobile', true), { width:844, height:390 });
  const original = deviceViewport('compact'); original.width = 999;
  assert.equal(deviceViewport('compact').width, 360);
  assert.equal(deviceViewport('custom'), null);
  assert.equal(clampViewport('100', 640), 320);
  assert.equal(clampViewport('2500', 640), 1600);
  assert.equal(clampViewport('invalid', 640), 640);
});

test('los fondos VML tile y frame conservan tamaño y color sin admitir URLs ejecutables', () => {
  const metadata = { type:'tile', width:'600px', height:'290px', color:'#0068B9' };
  const tile = vmlBackgroundProperties(metadata, 'https://example.invalid/banner.png');
  assert.equal(tile['background-repeat'], 'repeat');
  assert.equal(tile['background-size'], 'auto');
  assert.equal(tile.width, '600px'); assert.equal(tile.height, '290px');
  const blocked = vmlBackgroundProperties(metadata);
  assert.equal(blocked['background-image'], undefined);
  assert.equal(blocked['background-color'], '#0068B9');
  const frame = vmlBackgroundProperties({ ...metadata, type:'frame' }, 'data:image/png;base64,eA==');
  assert.equal(frame['background-size'], '100% 100%');
  assert.equal(frame['background-repeat'], 'no-repeat');
  assert.equal(vmlBackgroundProperties(metadata, 'javascript:alert(1)')['background-image'], undefined);
  assert.equal(vmlBackgroundProperties({ ...metadata, width:'expression(alert(1))' }).width, undefined);
  assert.equal(vmlBackgroundProperties({ type:'gradient' }), null);
});

test('el inset VML respeta el orden izquierda/arriba/derecha/abajo y solo admite medidas seguras',()=>{
  assert.deepEqual(vmlTextBoxInsets('20px,0,20px,0'),{'padding-left':'20px','padding-top':'0px','padding-right':'20px','padding-bottom':'0px'});
  assert.deepEqual(vmlTextBoxInsets('12pt 3mm 0.2in 4px'),{'padding-left':'12pt','padding-top':'3mm','padding-right':'0.2in','padding-bottom':'4px'});
  assert.deepEqual(vmlTextBoxInsets('20px,,20px,'),{'padding-left':'20px','padding-top':'0.05in','padding-right':'20px','padding-bottom':'0.05in'});
  assert.equal(vmlTextBoxInsets('0,0,0,0')['padding-left'],'0px');assert.equal(vmlTextBoxInsets(null),null);
  for(const value of ['url(javascript:alert(1))','20px;position:fixed','1,2,3,4,5','-20px,0,0,0','999999px,0,0,0','10%,0,0,0'])assert.equal(vmlTextBoxInsets(value),null,value);
});
