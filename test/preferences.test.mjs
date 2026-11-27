import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PREFERENCES, PREFERENCES_KEY, normalizePreferences, loadPreferences, savePreferences } from '../public/preferences.js';

test('guarda y recupera preferencias, sin guardar el HTML ni campos desconocidos', () => {
  const values = new Map(), storage = {getItem:key => values.get(key),setItem:(key,value) => values.set(key,value)};
  assert.deepEqual(loadPreferences(storage),DEFAULT_PREFERENCES);
  assert.equal(savePreferences({fitPanelWidth:true,remoteImages:true,viewportWidth:950,viewportHeight:900,zoom:1.25,layout:'stacked',editorWidth:58,wrapLines:true,html:'DOCUMENTO PRIVADO'},storage),true);
  const result = loadPreferences(storage);
  assert.equal(result.fitPanelWidth,true); assert.equal(result.remoteImages,true);
  assert.equal(result.viewportWidth,950); assert.equal(result.viewportHeight,900);
  assert.equal(result.editorWidth,58); assert.equal(result.wrapLines,true);
  assert.equal(result.zoom,1.25); assert.equal(result.layout,'stacked');
  assert.doesNotMatch(values.get(PREFERENCES_KEY),/PRIVADO|html/);
});

test('tolera JSON corrupto, valores inválidos y versiones anteriores incompletas', () => {
  assert.deepEqual(loadPreferences({getItem:() => '{malformado'}),DEFAULT_PREFERENCES);
  assert.deepEqual(normalizePreferences(null),DEFAULT_PREFERENCES);
  assert.deepEqual(normalizePreferences([]),DEFAULT_PREFERENCES);
  const value = normalizePreferences({viewportWidth:99999,viewportHeight:-5,editorWidth:99,zoom:99,mode:'desconocido',fitPanelWidth:'true',device:'custom'});
  assert.equal(value.viewportWidth,1600); assert.equal(value.viewportHeight,320);
  assert.equal(value.editorWidth,72); assert.equal(value.zoom,1);
  assert.equal(value.mode,'classic'); assert.equal(value.fitPanelWidth,false);
  assert.equal(value.device,'custom');
  assert.equal(normalizePreferences({viewportWidth:NaN}).viewportWidth,640);
});

test('la app puede continuar cuando el navegador bloquea el almacenamiento', () => {
  const storage = {getItem:() => {throw Error('Denegado');},setItem:() => {throw Error('Cuota o acceso denegado');}};
  assert.deepEqual(loadPreferences(storage),DEFAULT_PREFERENCES);
  assert.equal(savePreferences({remoteImages:true},storage),false);
});

test('recupera las cuatro opciones de formato y descarta valores inválidos', () => {
  let saved;
  const storage = {setItem:(_,value) => {saved = value;},getItem:() => saved};
  savePreferences({formatIndent:'tabs',formatAttributes:true,formatLineLength:120,formatBlankLines:true},storage);
  const value = loadPreferences(storage);
  assert.equal(value.formatIndent,'tabs'); assert.equal(value.formatAttributes,true);
  assert.equal(value.formatLineLength,120); assert.equal(value.formatBlankLines,true);
  const invalid = normalizePreferences({formatIndent:'8',formatAttributes:'true',formatLineLength:999,formatBlankLines:1});
  assert.equal(invalid.formatIndent,'2'); assert.equal(invalid.formatAttributes,false);
  assert.equal(invalid.formatLineLength,0); assert.equal(invalid.formatBlankLines,false);
});

test('las guías de sangría están activadas inicialmente y recuerdan su desactivación', () => {
  assert.equal(loadPreferences({getItem:() => null}).indentGuides,true);
  assert.equal(normalizePreferences({indentGuides:false}).indentGuides,false);
  assert.equal(normalizePreferences({indentGuides:'false'}).indentGuides,true);
});
