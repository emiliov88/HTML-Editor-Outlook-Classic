import test from 'node:test';
import assert from 'node:assert/strict';
import { annotateSource } from '../public/workbench.js';
import { maskConditionals } from '../public/syntax.js';
import { editableTextRanges, sourceSelectionCandidates } from '../public/visual.js';

function view(source, mode = 'classic') {
  const elements = new Map(), exclusions = [], masked = maskConditionals(source,mode);
  editableTextRanges(source,mode,{elements,exclusions,masked});
  return {source,masked,elements,exclusions,nodes:annotateSource(source).nodes};
}
const resolve = (target,from,to = from) => sourceSelectionCandidates(target,{from,to}).map(id => target.nodes.get(id));

test('localiza aperturas, atributos, texto, cierres y tablas anidadas por su posición', () => {
  const source = '<table id="outer"><tr><td><p>Texto <strong>IA &amp; código</strong></p><table id="inner"><tr><td>Interior</td></tr></table><img src="foto.png"></td></tr></table>';
  const target = view(source);
  assert.equal(resolve(target,source.indexOf('outer'))[0].start,0);
  assert.equal(resolve(target,source.indexOf('Texto'))[0].tag,'p');
  assert.equal(resolve(target,source.indexOf('IA'))[0].tag,'strong');
  assert.equal(resolve(target,source.indexOf('</strong>') + 3)[0].tag,'strong');
  const nested = source.indexOf('<table id="inner">');
  assert.equal(resolve(target,source.indexOf('inner'))[0].start,nested);
  assert.equal(resolve(target,nested,source.indexOf('</table>',nested) + 8)[0].start,nested);
  assert.equal(resolve(target,source.indexOf('foto.png'))[0].tag,'img');
});

test('seleccionar líneas completas ignora la sangría y usa el contenedor común', () => {
  const source = '<table>\n  <tr><td>\n    <p>Uno</p>\n    <p>Dos</p>\n  </td></tr>\n</table>';
  const target = view(source);
  const first = source.indexOf('    <p>');
  assert.equal(resolve(target,first,source.indexOf('</p>') + 5)[0].tag,'p');
  assert.equal(resolve(target,source.indexOf('Uno'),source.indexOf('Dos') + 3)[0].tag,'td');
  assert.equal(resolve(target,source.indexOf('</table>') + 3)[0].tag,'table');
});

test('distingue etiquetas repetidas y evita CSS, comentarios y selecciones inválidas', () => {
  const source = '<html><head><style>p{color:red}</style></head><body><p>Igual</p><!-- Nota --><p>Igual</p></body></html>';
  const target = view(source);
  assert.equal(resolve(target,source.lastIndexOf('Igual'))[0].start,source.lastIndexOf('<p>'));
  assert.deepEqual(resolve(target,source.indexOf('color')),[]);
  assert.deepEqual(resolve(target,source.indexOf('Nota')),[]);
  assert.deepEqual(resolve(target,-1),[]);
  assert.deepEqual(resolve(target,source.length + 1),[]);
});

test('solo resuelve el contenido visible de cada rama MSO', () => {
  const source = '<table><tr><td><!--[if mso]><p>Classic</p><![endif]--><!--[if !mso]><!--><p>Web</p><!--<![endif]--></td></tr></table>';
  assert.equal(resolve(view(source,'classic'),source.indexOf('Classic'))[0].tag,'p');
  assert.deepEqual(resolve(view(source,'browser'),source.indexOf('Classic')),[]);
  assert.equal(resolve(view(source,'browser'),source.indexOf('Web'))[0].tag,'p');
  assert.deepEqual(resolve(view(source,'classic'),source.indexOf('Web')),[]);
});
