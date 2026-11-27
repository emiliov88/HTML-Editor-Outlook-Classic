import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorState, html, ensureSyntaxTree, CompletionContext } from '../public/editor-vendor.js?v=1.5.0';
import { localCompletions } from '../public/completion.js';

function complete(doc,pos = doc.length) {
  const state = EditorState.create({doc,extensions:[html({selfClosingTags:true})]});
  ensureSyntaxTree(state,doc.length,150);
  return localCompletions(new CompletionContext(state,pos,true));
}
test('sugiere etiquetas y atributos HTML sin modificar el código', () => {
  assert.ok(complete('<ta').options.some(option => option.label === 'table'));
  assert.ok(complete('<td sty').options.some(option => option.label === 'style'));
});
test('sugiere valores CSS dentro de style con la comilla pendiente y conserva el rango', () => {
  const value = complete('<p style="color: re');
  assert.equal(value.from,17);
  assert.ok(value.options.some(option => option.label === 'red'));
});
test('sugiere CSS dentro de atributos cerrados y de hojas de estilos', () => {
  const doc = '<p style="color: re">';
  assert.ok(complete(doc,doc.length - 2).options.some(option => option.label === 'red'));
  assert.ok(complete('<style>p { color: re').options.some(option => option.label === 'red'));
});
