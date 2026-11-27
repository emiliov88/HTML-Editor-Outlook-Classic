import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { syntaxDiagnostics, maskConditionals, decodeCssAttribute } from '../public/syntax.js';

test('la plantilla válida y los atributos MSO no generan errores de sintaxis', async () => {
  const example = await readFile(new URL('../public/ejemplo.html',import.meta.url),'utf8');
  assert.deepEqual(syntaxDiagnostics(example),[]);
  assert.deepEqual(syntaxDiagnostics('<table><tr><td style="mso-line-height-rule:exactly;font:650 24px/32px Arial;height:290;">Hola<br>mundo</td></tr></table>'),[]);
});

test('valida por separado las ramas MSO y conserva offsets y líneas del original', () => {
  const source = '<!--[if mso]>\n<div style="color red">Classic</div>\n<![endif]-->\n<!--[if !mso]><!--><p>Web</p><!--<![endif]-->';
  for (const mode of ['classic','browser']) {
    const masked = maskConditionals(source,mode);
    assert.equal(masked.length,source.length);
    assert.equal(masked.split('\n').length,source.split('\n').length);
  }
  const diagnostics = syntaxDiagnostics(source);
  assert.equal(diagnostics.length,1);
  assert.match(diagnostics[0].message,/Classic/);
  assert.equal(source.slice(0,diagnostics[0].from).split('\n').length,2);
  assert.equal(diagnostics[0].from,source.indexOf('red'));
});

test('admite el rectángulo VML que envuelve contenido fuera de los comentarios', () => {
  const source = '<!--[if gte mso 9]>\n<v:rect xmlns:v="urn:schemas-microsoft-com:vml"><v:fill type="tile" src="imagen.png"/><v:textbox>\n<![endif]-->\n<table><tr><td>Banner</td></tr></table>\n<!--[if gte mso 9]></v:textbox></v:rect><![endif]-->';
  assert.deepEqual(syntaxDiagnostics(source),[]);
});

test('informa comillas, cierres HTML y condicionales incompletos sin ejecutar documentos', () => {
  assert.ok(syntaxDiagnostics('<h1 title="abierto>Hola</h1>').some(item => /comillas/.test(item.message)));
  assert.ok(syntaxDiagnostics('<div><span></div>').some(item => /<\/span>/.test(item.message)));
  assert.ok(syntaxDiagnostics('<!--[if mso]><p>Hola</p>').some(item => /condicional/.test(item.message)));
  assert.ok(syntaxDiagnostics('<![endif]-->').some(item => /sin una apertura/.test(item.message)));
  assert.deepEqual(syntaxDiagnostics('<script>throw new Error("no ejecutar")</script><div><!-- comentario válido --></div>'),[]);
});

test('detecta errores CSS en hojas y atributos, respetando cadenas y comentarios', () => {
  const source = '<style>/* { */ h1 { content:"}"; color:red; }</style><p style="font-family:&quot;Arial&quot;;mso-margin-top-alt:0">Bien</p>';
  assert.deepEqual(syntaxDiagnostics(source),[]);
  assert.ok(syntaxDiagnostics('<style>h1 {color:red</style>').some(item => /cerrar.*\{/.test(item.message)));
  assert.ok(syntaxDiagnostics('<p style="color red">Texto</p>').some(item => /propiedad CSS/.test(item.message)));
  const decoded = decodeCssAttribute('a:&quot;X&quot;;&#32;b');
  assert.equal(decoded.text,'a:"X"; b');
  assert.equal(decoded.offsets[decoded.text.indexOf('b')],'a:&quot;X&quot;;&#32;b'.indexOf('b'));
});

test('los diagnósticos son rangos válidos y no modifican el documento', () => {
  const source = '<style>p{color red</style>\n<div><span></div>';
  const copy = source, diagnostics = syntaxDiagnostics(source);
  assert.equal(source,copy); assert.ok(diagnostics.length);
  for (const diagnostic of diagnostics) {
    assert.ok(diagnostic.from >= 0 && diagnostic.to <= source.length);
    assert.ok(diagnostic.to > diagnostic.from);
  }
});
