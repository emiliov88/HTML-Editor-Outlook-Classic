import test from 'node:test';
import assert from 'node:assert/strict';
import { annotateSource, cssImageUrls, compareVersions, SessionHistory } from '../public/workbench.js';
import { processConditionals } from '../public/core.js';

test('las coordenadas conservan líneas y offsets originales en ramas MSO y etiquetas repetidas', () => {
  const source = '<!-- <img src="fake"> -->\n<!--[if mso]><td>MSO</td><![endif]-->\n<!--[if !mso]><!--><td>Web</td><!--<![endif]-->\n<h1 title="a > b">Uno</h1><h1>Dos</h1>';
  const result = annotateSource(source), entries = [...result.nodes.values()];
  assert.equal(entries.length, 4);
  assert.deepEqual(entries.map(item => item.line), [2,3,4,4]);
  assert.equal(source.slice(entries[2].start, entries[2].end), '<h1 title="a > b">');
  assert.match(processConditionals(result.html, 'classic'), /data-lab-id="1"/);
  assert.doesNotMatch(processConditionals(result.html, 'classic'), /data-lab-id="2"/);
  assert.match(processConditionals(result.html, 'browser'), /data-lab-id="2"/);
});

test('el mapeo ignora falsas etiquetas en texto crudo y sustituye atributos internos', () => {
  const source = '<script>"<img>"</script>\n<style>x{content:"<td>"}</style>\n<textarea><h1>falso</h1></textarea>\n<h1 title=\'texto data-lab-id="mantener"\' data-lab-id="99">Real</h1>';
  const { html, nodes } = annotateSource(source);
  assert.equal(nodes.size, 4); assert.equal(nodes.get('4').line, 4);
  assert.match(html, /title='texto data-lab-id="mantener"'/);
  assert.doesNotMatch(html, /data-lab-id="99"/);
  assert.match(html, /data-lab-id="4"/);
});

test('extrae URLs CSS entre comillas y no confunde una cadena vacía', () => {
  assert.deepEqual(cssImageUrls('url("uno (1).png"), url( dos.png )'), ['uno (1).png','dos.png']);
  assert.deepEqual(cssImageUrls('none'), []);
});

test('historial conserva copias, evita duplicados automáticos y limita memoria y número', () => {
  const history = new SessionHistory(3, 1000);
  const source = { html:'antes', name:'correo.html' };
  const first = history.add(source); source.html = 'después';
  assert.equal(first.html, 'antes');
  history.add(source); history.add(source); assert.equal(history.entries.length, 2);
  history.add(source, 'Manual', true); assert.equal(history.entries.length, 3);
  history.add({ html:'última', name:'correo.html' }); assert.equal(history.entries.length, 3);
  assert.equal(history.entries.at(-1).html, 'última');
  const budget = new SessionHistory(30, 20);
  budget.add({ html:'12345' }); budget.add({ html:'678901' });
  assert.equal(budget.entries.length, 1);
});

test('la comparación localiza el bloque cambiado, incluidas inserciones y versiones iguales', () => {
  assert.deepEqual(compareVersions('uno\nnuevo\nfin','uno\nfin'), { equal:false, line:2, currentLines:1, savedLines:0 });
  assert.equal(compareVersions('igual','igual').equal, true);
  assert.deepEqual(compareVersions('a\nc','a\nb'), { equal:false, line:2, currentLines:1, savedLines:1 });
});

test('el inicio vacío no genera versiones y borrar un documento real sí puede guardarse', () => {
  const history = new SessionHistory();
  assert.equal(history.add({html:'',name:'documento.html'}),undefined);
  assert.equal(history.entries.length,0);
  history.add({html:'<p>Documento real</p>',name:'correo.html'});
  history.add({html:'',name:'correo.html'});
  assert.equal(history.entries.length,2);
  assert.equal(history.entries[0].name,'correo.html');
});
