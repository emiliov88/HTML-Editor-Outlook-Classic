import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorState } from '../public/editor-vendor.js';
import { formatHtml, formattingChanges } from '../public/formatter.js';

test('separa cierres de tablas y celdas, sangra y elimina líneas vacías sobrantes', () => {
  const source = '<table>\n\n          <tr><td><table><tr><td>Texto</td></tr></table></td></tr>\n\n\n</table>';
  const formatted = formatHtml(source);
  assert.match(formatted,/^<table>\n  <tr>\n    <td>\n      <table>/);
  assert.match(formatted,/      <\/table>\n    <\/td>\n  <\/tr>\n<\/table>/);
  assert.equal(formatHtml(formatted),formatted);
});

test('conserva el texto, entidades y espacios alrededor del formato inline', () => {
  const source = '<table><tr><td><p>  Descubra <strong>IA</strong> &amp; más&nbsp;cosas. </p><div>A  B\n C<a href="x"> enlace </a>fin</div></td></tr></table>';
  const formatted = formatHtml(source);
  assert.ok(formatted.includes('<p>  Descubra <strong>IA</strong> &amp; más&nbsp;cosas. </p>'));
  assert.ok(formatted.includes('<div>A  B\n C<a href="x"> enlace </a>fin</div>'));
  assert.equal(formatHtml(formatted),formatted);
});

test('conserva condicionales MSO, VML, atributos, CSS y contenido con espacios significativos', () => {
  const parts = [
    '<!--[if mso]><v:rect style="width:600px;height:200px" fill="true"><v:fill type="tile" src="imagen.png"/><v:textbox><![endif]-->',
    '<p style="mso-line-height-rule:exactly;color:#333">España → &amp;</p>',
    '<!--[if mso]></v:textbox></v:rect><![endif]-->',
    '<style>p { color: red; }\n.x{margin: 0  2px}</style>',
    '<pre>  A\n B</pre>',
    '<div style="white-space: pre-wrap">A  B\n  C<strong> Z</strong></div>',
    '<td style="white-space: pre">   A\n    B</td>'
  ];
  const source = '<table><tr><td>' + parts.join('') + '</td></tr></table>';
  const formatted = formatHtml(source);
  for (const part of parts) assert.ok(formatted.includes(part),part);
  assert.doesNotThrow(() => formattingChanges(source,formatted));
});

test('los cambios mantienen el cursor en el texto y rechazan cambios de contenido', () => {
  const source = '<table><tr><td><p>Descubra el contenido</p></td></tr></table>';
  const cursor = source.indexOf('Descubra');
  const formatted = formatHtml(source), changes = formattingChanges(source,formatted);
  const transaction = EditorState.create({doc:source,selection:{anchor:cursor}}).update({changes});
  assert.equal(transaction.newDoc.toString(),formatted);
  assert.equal(transaction.newDoc.sliceString(transaction.newSelection.main.head,transaction.newSelection.main.head + 8),'Descubra');
  assert.throws(() => formattingChanges(source,source.replace('Descubra','Cambio')),/cambiaría el contenido/);
  assert.deepEqual(formattingChanges(formatted,formatted),[]);
  assert.equal(formatHtml(''),'');
});

test('no añade cierres ni repara automáticamente etiquetas incompletas', () => {
  const source = '<table><tr><td>Sin cerrar';
  const formatted = formatHtml(source);
  assert.doesNotMatch(formatted,/<\//);
  assert.doesNotThrow(() => formattingChanges(source,formatted));
});

test('el formato no acumula líneas en celdas con texto y comentarios condicionales', () => {
  const source = '<table><tr><td>\n  <!--[if mso]><p>Classic</p><![endif]-->\n  <!--[if !mso]><!--><p>Web</p><!--<![endif]-->\n  ESTUDIO / VERDE &nbsp; · &nbsp; Una idea cada vez.\n  </td></tr></table>';
  const once = formatHtml(source);
  assert.equal(formatHtml(once),once);
  assert.equal(formatHtml(formatHtml(once)),once);
});

test('permite sangría de dos, cuatro espacios y tabuladores', () => {
  const source = '<table><tr><td>Texto</td></tr></table>';
  assert.match(formatHtml(source,{formatIndent:'2'}),/\n  <tr>\n    <td>/);
  assert.match(formatHtml(source,{formatIndent:'4'}),/\n    <tr>\n        <td>/);
  assert.match(formatHtml(source,{formatIndent:'tabs'}),/\n\t<tr>\n\t\t<td>/);
});

test('separa atributos de tablas, párrafos, enlaces e imágenes sin cambiar sus valores', () => {
  const source = '<table width="100%" cellpadding="0"><tr><td><p class="copy" style="color:red">Hola<a href="https://ejemplo.es/?a=1&amp;b=2" target="_blank">enlace</a><img src="foto.jpg" width="100" /></p></td></tr></table>';
  const options = {formatAttributes:true,formatIndent:'4'};
  const result = formatHtml(source,options);
  assert.match(result,/<table\n    width="100%"\n    cellpadding="0"\n>/);
  assert.match(result,/<a\n +href="https:\/\/ejemplo.es\/\?a=1&amp;b=2"\n +target="_blank"\n *>enlace<\/a>/);
  assert.match(result,/<img\n +src="foto.jpg"\n +width="100"\n *\/>/);
  assert.match(result,/<p\n +class="copy"\n +style="color:red"/);
  assert.doesNotThrow(() => formattingChanges(source,result));
  assert.equal(formatHtml(result,options),result);
});

test('limita líneas entre atributos y conserva URLs y valores largos completos', () => {
  const source = '<table width="100%" cellpadding="0" cellspacing="0" border="0" role="presentation" class="tabla_principal_del_documento" align="center"><tr><td><img src="https://ejemplo.es/' + 'ruta-muy-larga-'.repeat(15) + 'foto.jpg" width="500" height="200"></td></tr></table>';
  for (const length of [100,120]) {
    const result = formatHtml(source,{formatLineLength:length});
    assert.ok(result.split('\n').every(line => line.length <= length || line.includes('src="https://ejemplo.es/')));
    assert.ok(result.includes('https://ejemplo.es/' + 'ruta-muy-larga-'.repeat(15) + 'foto.jpg'));
    assert.doesNotThrow(() => formattingChanges(source,result));
    assert.equal(formatHtml(result,{formatLineLength:length}),result);
  }
});

test('separa tablas y secciones con una línea vacía sin acumular separaciones', () => {
  const source = '<table><tr><td>Uno<table><tr><td>Dos</td></tr></table></td></tr></table><section><p>Fin</p></section>';
  const result = formatHtml(source,{formatBlankLines:true});
  assert.match(result,/<\/table>\n\n<section>/);
  assert.match(result,/Uno\n\n +<table>/);
  assert.equal(formatHtml(result,{formatBlankLines:true}),result);
  assert.doesNotMatch(formatHtml(source,{formatBlankLines:false}),/\n\n/);
});
