import test from 'node:test';
import assert from 'node:assert/strict';
import { annotateSource } from '../public/workbench.js';
import { editableTextRanges } from '../public/visual.js';
import { buildStructure, elementPath, tableHierarchy, tableFoldRanges } from '../public/structure.js';

function model(source,mode = 'classic') {
  const elements = new Map(); editableTextRanges(source,mode,{elements});
  return buildStructure({source,elements,nodes:annotateSource(source).nodes},mode);
}

test('la ruta conserva todos los contenedores y los identificadores, incluidas imágenes', () => {
  const source = '<html><body><table id="outer" width="600"><tr><td><table id="inner"><tr><td><p id="copy">Hola<img id="pic" src="x.png"/></p></td></tr></table></td></tr></table></body></html>';
  const structure = model(source), image = [...structure.entries.values()].find(item => item.htmlId === 'pic');
  assert.deepEqual(elementPath(structure,image.id).map(item => item.tag),['table','tr','td','table','tr','td','p','img']);
  assert.equal(elementPath(structure,image.id)[0].htmlId,'outer');
  assert.equal(elementPath(structure,image.id)[0].width,'600');
  assert.deepEqual(elementPath(structure,'inexistente'),[]);
});

test('el árbol deduplica vistas, identifica padres y conserva tablas hermanas', () => {
  const source = '<table id="a"><tr><td><table id="b"><tr><td><table id="c"><tr><td>Texto</td></tr></table></td></tr></table></td></tr></table><table class="otra clase"><tr><td>Otra</td></tr></table>';
  const tree = tableHierarchy([model(source,'classic'),model(source,'browser')]);
  assert.equal(tree.tables.length,4); assert.equal(tree.roots.length,2); assert.equal(tree.maxDepth,3);
  assert.deepEqual(tree.tables.map(item => item.depth),[1,2,3,1]);
  assert.equal(tree.roots[0].children[0].htmlId,'b');
  assert.equal(tree.tables[3].label,'Tabla 4 .otra');
  assert.ok(tree.tables.every(item => item.refs.length === 2));
});

test('el plegado por nivel delimita solo el contenido de las tablas, incluso en una línea', () => {
  const source = '<table><tr><td><table><tr><td>Interior</td></tr></table></td></tr></table>';
  const tree = tableHierarchy([model(source)]);
  const outer = tableFoldRanges(tree,1), inner = tableFoldRanges(tree,2);
  assert.equal(source.slice(outer[0].from,outer[0].to),'<tr><td><table><tr><td>Interior</td></tr></table></td></tr>');
  assert.equal(source.slice(inner[0].from,inner[0].to),'<tr><td>Interior</td></tr>');
  assert.deepEqual(tableFoldRanges(tree,0),[]); assert.deepEqual(tableFoldRanges(tree,99),[]);
});

test('el índice reúne ramas MSO sin contar tablas falsas dentro de comentarios o scripts', () => {
  const source = '<!-- <table>Falso</table> --><script>"<table>Falso</table>"</script><!--[if mso]><table id="mso"><tr><td>Classic</td></tr></table><![endif]--><!--[if !mso]><!--><table id="web"><tr><td>Web</td></tr></table><!--<![endif]-->';
  const tree = tableHierarchy([model(source,'classic'),model(source,'browser')]);
  assert.equal(tree.tables.length,2);
  assert.deepEqual(tree.tables.map(item => item.refs.map(ref => ref.mode)),[['classic'],['browser']]);
  assert.deepEqual(tree.tables.map(item => item.htmlId),['mso','web']);
});
