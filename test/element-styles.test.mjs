import test from 'node:test';
import assert from 'node:assert/strict';
import {changeElementStyles,describeStyleTarget,fontFamilies} from '../public/element-styles.js';

test('los estilos modifican solo las propiedades elegidas y conservan CSS, entidades, tablas y VML',()=>{
  const source='<!--[if mso]><v:rect fillcolor="#fff"><v:fill src="https://external.test/a.png"/></v:rect><![endif]--><table bgcolor="#fff"><tr><td><p STYLE=\'font:16px Arial; color:red!important; COLOR:blue; mso-line-height-rule:exactly; background:url(&quot;https://img.test/x?a=1&amp;b=2&quot;); /* conservar */ padding:10px\'>España &amp; Portugal</p></td></tr></table>';
  const start=source.indexOf('<p '),result=changeElementStyles(source,start,'classic',{'color':'#123abc','font-family':fontFamilies[3]});
  assert.ok(result.html.startsWith(source.slice(0,start)));
  assert.ok(result.html.endsWith("España &amp; Portugal</p></td></tr></table>"));
  for(const text of ['font:16px Arial;','mso-line-height-rule:exactly;','background:url(&quot;https://img.test/x?a=1&amp;b=2&quot;);','/* conservar */ padding:10px'])assert.ok(result.html.includes(text),text);
  assert.ok(!result.html.includes('color:red')&&!result.html.includes('COLOR:blue'));
  assert.ok(result.html.includes('color: #123abc !important;'));assert.ok(result.html.includes('&#39;Trebuchet MS&#39;'));
});
test('renombra solo el bloque contenedor y conserva el hijo seleccionado y su posición',()=>{
  const source='<p id="a">Uno <strong data-x="b">Dos</strong></p><p>Tres</p>',start=source.indexOf('<strong');
  assert.deepEqual(describeStyleTarget(source,start).block,{tag:'p',start:0});
  const result=changeElementStyles(source,start,'browser',{'font-size':'24pt'},'h2');
  assert.equal(result.html,'<h2 id="a">Uno <strong data-x="b" style="font-size: 24pt !important;">Dos</strong></h2><p>Tres</p>');
  assert.equal(result.selectedStart,result.html.indexOf('<strong'));
  assert.equal(describeStyleTarget(result.html,result.selectedStart).block.tag,'h2');
});
test('respeta ramas MSO y rechaza destinos ocultos, comentarios y texto crudo',()=>{
  const source='<!--[if mso]><h1>Classic</h1><![endif]--><!--[if !mso]><!--><h1>Web</h1><!--<![endif]--><script>"<p>Falso</p>"</script>';
  const classic=source.indexOf('<h1>'),web=source.indexOf('<h1>',classic+1);
  assert.throws(()=>changeElementStyles(source,classic,'browser',{'color':'#ffffff'}));
  const result=changeElementStyles(source,web,'browser',{'background-color':'transparent'},'p');
  assert.ok(result.html.startsWith(source.slice(0,web)));assert.ok(result.html.includes('<p style="background-color: transparent !important;">Web</p>'));
  assert.throws(()=>describeStyleTarget(source,source.indexOf('<p>')));
  assert.throws(()=>describeStyleTarget('<!--<p>Falso</p>-->',4));
});
test('admite atributos sin comillas y elementos vacíos sin reescribir atributos ajenos',()=>{
  assert.equal(changeElementStyles('<p class=x style=color:red>Texto</p>',0,'browser',{'color':'#ffffff'}).html,'<p class=x style="color: #ffffff !important;">Texto</p>');
  assert.equal(changeElementStyles('<img src="https://external.test/x.png"/>',0,'browser',{'background-color':'#abcdef'}).html,'<img src="https://external.test/x.png" style="background-color: #abcdef !important;"/>');
});
test('rechaza valores inyectados, style duplicado, CSS incompleto y conversiones de tablas',()=>{
  for(const update of [{'color':'red;display:none'},{'font-size':'201px'},{'background-image':'url(x)'},{'font-family':'x" onclick="x'}])assert.throws(()=>changeElementStyles('<p>Hola</p>',0,'browser',update));
  assert.throws(()=>changeElementStyles('<p style="color:red" style="color:blue">Hola</p>',0,'browser',{'color':'#ffffff'}));
  assert.throws(()=>changeElementStyles('<p style="color:; invalid">Hola</p>',0,'browser',{'color':'#ffffff'}));
  assert.throws(()=>changeElementStyles('<table><tr><td>Hola</td></tr></table>',0,'browser',{},'h1'));
  assert.throws(()=>changeElementStyles('<p>Hola',0,'browser',{},'h1'));
  assert.throws(()=>changeElementStyles('<p>Hola</p>',0,'browser',{},'script'));
});
test('no acumula declaraciones al aplicar estilos repetidamente',()=>{
  let source='<p style="padding:10px;color:red">Hola</p>';
  source=changeElementStyles(source,0,'browser',{'color':'#123456'}).html;const first=source;
  for(let i=0;i<5;i++)source=changeElementStyles(source,0,'browser',{'color':'#123456'}).html;
  assert.equal(source,first);
  assert.equal((source.match(/color:/g)||[]).length,1);assert.ok(source.includes('padding:10px'));
});
