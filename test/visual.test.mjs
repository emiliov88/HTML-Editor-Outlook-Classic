import test from 'node:test';
import assert from 'node:assert/strict';
import { editableTextRanges, applyVisualChanges, escapeVisualText, minimalTextChange, inspectionRange } from '../public/visual.js';
import { annotateSource } from '../public/workbench.js';
import { processConditionals } from '../public/core.js';

test('los fragmentos editables mantienen entidades y formato inline separados', () => {
  const source = '<h1>Hola &amp; adiós<br><b>Negrita</b> final</h1><style>x{content:"falso"}</style><script>prohibido()</script>';
  const ranges = editableTextRanges(source,'classic');
  assert.deepEqual([...ranges.values()].map(item => item.raw),['Hola &amp; adiós','Negrita',' final']);
  assert.ok([...ranges.values()].every(item => source.slice(item.from,item.to) === item.raw));
});

test('edita varios textos sin reescribir tablas, estilos, enlaces ni VML/MSO', () => {
  const prefix = '<table><tr><td style="padding:20px"><!--[if mso]><v:rect><v:fill src="imagen.png" type="tile"/><v:textbox><![endif]-->';
  const suffix = '<!--[if mso]></v:textbox></v:rect><![endif]--></td></tr></table>';
  const source = prefix + '<h1 style="padding:10px;mso-line-height-rule:exactly">Título</h1><a href="https://example.com">Asistir</a>' + suffix;
  const ranges = editableTextRanges(source,'classic');
  const title = [...ranges].find(([,range]) => range.raw === 'Título')[0], link = [...ranges].find(([,range]) => range.raw === 'Asistir')[0];
  const result = applyVisualChanges(source,ranges,new Map([[title,'Título nuevo'],[link,'Ver →']]));
  assert.equal(result,source.replace('Título</h1>','Título nuevo</h1>').replace('Asistir</a>','Ver →</a>'));
});

test('respeta la rama visible de cada vista y permite textos de condicionales directos', () => {
  const source = '<p><!--[if mso]>Classic<![endif]--><!--[if !mso]><!-->Web<!--<![endif]--></p>';
  assert.deepEqual([...editableTextRanges(source,'classic').values()].map(item => item.raw),['Classic']);
  assert.deepEqual([...editableTextRanges(source,'browser').values()].map(item => item.raw),['Web']);
});

test('crea un destino en elementos vacíos y conserva comentarios en destinos ocultos', () => {
  const source = '<p></p><div>   </div><p><!--[if mso]>Solo Classic<![endif]--></p>';
  const ranges = editableTextRanges(source,'browser');
  assert.equal(ranges.size,2);
  assert.equal(applyVisualChanges(source,ranges,new Map([['1','Insertado']])),source.replace('<p></p>','<p>Insertado</p>'));
});

test('el pegado escapa etiquetas y conserva exactamente los saltos de línea', () => {
  assert.equal(escapeVisualText('A & B\r\n<script>texto</script>'),'A &amp; B<br>&lt;script&gt;texto&lt;/script&gt;');
  const source = '<p>Antes</p>', ranges = editableTextRanges(source,'classic');
  assert.equal(applyVisualChanges(source,ranges,new Map([['1','Uno\nDos']])),'<p>Uno<br>Dos</p>');
  assert.throws(() => applyVisualChanges(source,ranges,new Map([['99','Texto']])));
});

test('los marcadores no cambian las coordenadas del inspector ni el texto original', () => {
  const source = '<table><tr><td><h1>Título</h1><p></p></td></tr></table>';
  const ranges = editableTextRanges(source,'classic'), base = annotateSource(source), marked = annotateSource(source,{textRanges:ranges,marker:'abc123'});
  assert.deepEqual([...marked.nodes.values()],[...base.nodes.values()]);
  assert.match(marked.html,/<!--lab-abc123-1-->Título<!--\/lab-abc123-1-->/);
  assert.match(processConditionals(marked.html),/Título/);
  const stripped = marked.html.replace(/<!--\/?lab-abc123-\d+-->/g,'');
  assert.equal(stripped,base.html);
});

test('el cambio mínimo se puede aplicar al editor sin perder el contenido circundante', () => {
  const before = '<h1>Antes</h1><p>Otro</p>', after = '<h1>Después</h1><p>Otro</p>';
  const change = minimalTextChange(before,after);
  assert.equal(before.slice(0,change.from) + change.insert + before.slice(change.to),after);
});

test('permite empezar con un documento vacío o editar texto directo del body', () => {
  assert.equal(applyVisualChanges('',editableTextRanges('','browser'),new Map([['1','Hola']])),'Hola');
  assert.deepEqual([...editableTextRanges('<body>Texto</body>','browser').values()].map(item => item.raw),['Texto']);
  assert.deepEqual([...editableTextRanges('Texto sin etiquetas','browser').values()].map(item => item.raw),['Texto sin etiquetas']);
});

test('el inspector localiza el texto anidado y la apertura exacta de tablas', () => {
  const source = '<table title="a > b"><tr><td><p>  <strong>Descubra, numa sessão prática</strong> el resto.</p><table><tr><td>Interior</td></tr></table></td></tr></table>';
  const elements = new Map(), texts = editableTextRanges(source,'classic',{elements});
  const entries = [...annotateSource(source).nodes.values()];
  for (const tag of ['p','strong']) {
    const range = inspectionRange(entries.find(entry => entry.tag === tag),texts,elements);
    assert.equal(source.slice(range.from,range.to),'Descubra, numa sessão prática');
  }
  for (const entry of entries.filter(entry => entry.tag === 'table' || entry.tag === 'td')) {
    assert.deepEqual(inspectionRange(entry,texts,elements),{from:entry.start,to:entry.end});
  }
});

test('la selección de texto respeta la rama MSO y no salta a otro elemento vacío', () => {
  const source = '<p></p><p><!--[if mso]><strong>Classic</strong><![endif]--><!--[if !mso]><!--><span>Web</span><!--<![endif]--></p>';
  const entries = [...annotateSource(source).nodes.values()];
  for (const mode of ['classic','browser']) {
    const elements = new Map(), texts = editableTextRanges(source,mode,{elements});
    const paragraph = entries.filter(entry => entry.tag === 'p');
    assert.deepEqual(inspectionRange(paragraph[0],texts,elements),{from:paragraph[0].start,to:paragraph[0].end});
    const range = inspectionRange(paragraph[1],texts,elements);
    assert.equal(source.slice(range.from,range.to),mode === 'classic' ? 'Classic' : 'Web');
  }
});
