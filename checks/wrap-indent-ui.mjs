// Optional browser regression: soft wraps inherit the source line's indentation,
// including after Format code. Tests actual character positions, not CSS alone.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import {createServer} from '../server-core.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const server=createServer({outlookBridge:{available:async()=>false}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
try {
 browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true});
 const page=await browser.newPage({viewport:{width:1600,height:1100}}),errors=[];
 page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
 await page.goto('http://127.0.0.1:'+server.address().port);await page.locator('.cm-content').waitFor();
 await page.evaluate(async()=>{const {EditorView}=await import('/editor-vendor.js?v=1.5.10');window.__wrapView=()=>EditorView.findFromDOM(document.querySelector('.cm-content'));window.__showLine=n=>{const view=window.__wrapView();view.dispatch({effects:EditorView.scrollIntoView(view.state.doc.line(n).from,{y:'center',x:'start'})});view.scrollDOM.scrollLeft=0;};});
 const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const read=()=>page.evaluate(()=>window.__wrapView().state.doc.toString());
 const wrap=async active=>{if(await page.locator('#wrapToggle').getAttribute('aria-pressed')!==String(active))await page.locator('#wrapToggle').click();await settle();};
 const open=async text=>{await page.locator('#htmlInput').setInputFiles({name:'sangria.html',mimeType:'text/html',buffer:Buffer.from(text)});await page.waitForFunction(text=>window.__wrapView().state.doc.toString()===text,text);await settle();};
 const show=async n=>{await page.evaluate(n=>window.__showLine(n),n);await settle();await page.evaluate(()=>window.__wrapView().scrollDOM.scrollLeft=0);await settle();};
 const metrics=async number=>page.evaluate(number=>{
  const view=window.__wrapView(),line=view.state.doc.line(number),leading=line.text.match(/^[\t ]*/)[0].length,rows=new Map();
  for(let n=leading;n<line.length;n++){
   if(/\s/.test(line.text[n]))continue;const rect=view.coordsForChar(line.from+n);if(!rect)continue;
   const y=Math.round(rect.top),current=rows.get(y);if(current===undefined||rect.left<current)rows.set(y,rect.left);
  }
  const coords=view.coordsForChar(line.from+leading);
  const at=view.domAtPos(line.from+leading),el=(at.node.nodeType===3?at.node.parentElement:at.node).closest('.cm-line'),css=getComputedStyle(el);
  return {rows:[...rows].sort((a,b)=>a[0]-b[0]).map(([top,left])=>({top,left})),first:coords?.left,prefix:line.text.slice(0,leading),text:line.text,charWidth:view.defaultCharacterWidth,tabSize:view.state.tabSize,padding:css.paddingLeft,indent:css.textIndent,font:css.font,prefixBoxes:Array.from({length:leading+1},(_,n)=>view.coordsAtPos(line.from+n)?.left)};
 },number);
 const aligned=async number=>{await show(number);const m=await metrics(number);assert.ok(m.rows.length>1,'La línea se divide visualmente: '+number);for(const row of m.rows)assert.ok(Math.abs(row.left-m.first)<1.5,'La continuación conserva la sangría: '+JSON.stringify(m));return m;};
 const description='Este texto largo permite comprobar que la continuación conserva su sangría original aunque cambie el ancho del panel y las opciones de formato. '.repeat(3);
 for(const [name,indent] of [['espacios',' '.repeat(12)],['tabuladores','\t'.repeat(3)],['mixta','\t  \t '],['sin-sangria','']]){
  const source='<table><tr>\n'+indent+'<td class="tabla_cuerpo_del_contenido" style="padding:30px 20px;background-color:#FFFFFF" data-description="'+description+'">Contenido</td>\n</tr></table>';
  await open(source);await wrap(false);await show(2);const before=await metrics(2);assert.equal(before.rows.length,1);
  await wrap(true);const after=await aligned(2);assert.ok(Math.abs(before.first-after.first)<1.5,'La primera fila no cambia de posición: '+name+' '+JSON.stringify({before,after}));
  assert.equal(await read(),source);
  if(name==='mixta'){
   await page.evaluate(()=>{const view=window.__wrapView();view.focus();view.dispatch({selection:{anchor:view.state.doc.line(2).from+1}});});
   await page.keyboard.insertText(' ');const at=source.indexOf('\n')+2;assert.equal(await read(),source.slice(0,at)+' '+source.slice(at));await aligned(2);
   await page.locator('.cm-content').focus();await page.keyboard.press('Control+z');assert.equal(await read(),source);await aligned(2);
  }
  // Indentation must not depend on the optional vertical guide overlay.
  await page.locator('#structureButton').click();await page.locator('#indentGuides').uncheck();await page.locator('[aria-label="Cerrar árbol de tablas"]').click();
  await aligned(2);assert.equal(await page.locator('.cm-indent-guides').count(),0);
  if(process.env.WRAP_SCREENSHOTS&&name==='espacios'){await mkdir(process.env.WRAP_SCREENSHOTS,{recursive:true});await page.locator('#codeSurface').screenshot({path:path.join(process.env.WRAP_SCREENSHOTS,'alineacion.png')});}
  await page.locator('#structureButton').click();await page.locator('#indentGuides').check();await page.locator('[aria-label="Cerrar árbol de tablas"]').click();
  await wrap(false);assert.equal((await metrics(2)).rows.length,1);await wrap(true);
  const pending=page.waitForEvent('download');await page.locator('#downloadButton').click();const stream=await(await pending).createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);
  assert.equal(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/,''),source,'Ajustar líneas conserva el HTML descargado');
 }
 console.log('PASS continuaciones alineadas con espacios, tabuladores y sangría mixta; primera fila intacta, guías independientes y descarga sin espacios/saltos añadidos.');
 const original='<html><body><table><tr><td class="principal" data-description="'+description+'"><p>Texto</p></td></tr></table></body></html>';
 for(const indent of ['2','4','tabs']){
  await open(original);await page.locator('#formatOptionsButton').click();await page.locator('#formatIndent').selectOption(indent);await page.locator('#formatLineLength').selectOption('0');await page.locator('#formatAttributes').uncheck();await page.locator('#formatOptionsButton').click();
  await page.locator('#formatButton').click();await page.waitForFunction(text=>window.__wrapView().state.doc.toString()!==text,original);await settle();
  const formatted=await read(),number=formatted.split('\n').findIndex(line=>line.includes('data-description'))+1;
  const m=await aligned(number);assert.ok(m.prefix.length>0);if(indent==='tabs')assert.ok(m.prefix.includes('\t'));else assert.ok(!m.prefix.includes('\t')&&m.prefix.length%Number(indent)===0);
  await wrap(false);await wrap(true);assert.equal(await read(),formatted);
  await page.locator('.cm-content').focus();await page.keyboard.press('Control+z');await page.waitForFunction(text=>window.__wrapView().state.doc.toString()===text,original);
  await page.keyboard.press('Control+y');await page.waitForFunction(text=>window.__wrapView().state.doc.toString()===text,formatted);await aligned(number);
 }
 // Attribute-per-line formatting can still leave a long value that wraps.
 await page.locator('#formatOptionsButton').click();await page.locator('#formatAttributes').check();await page.locator('#formatLineLength').selectOption('100');await page.locator('#formatApplyButton').click();await settle();
 const attributes=await read(),attributeLine=attributes.split('\n').findIndex(line=>line.includes('data-description'))+1;await aligned(attributeLine);
 if(process.env.WRAP_SCREENSHOTS)await page.locator('#codeSurface').screenshot({path:path.join(process.env.WRAP_SCREENSHOTS,'formato.png')});
 await page.locator('#fullscreenButton').click();await aligned(attributeLine);await page.locator('#fullscreenButton').click();
 await page.setViewportSize({width:1000,height:900});await aligned(attributeLine);
 await page.setViewportSize({width:390,height:844});await settle();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await open('    <p data-description="'+description+'">Texto</p>');await wrap(true);await aligned(1);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.deepEqual(errors,[]);
 console.log('PASS Formatear código con 2/4 espacios y tabuladores, atributos separados, deshacer/rehacer, pantalla completa, redimensionado y móvil.');
} finally {await browser?.close();await new Promise(resolve=>server.close(resolve));}
