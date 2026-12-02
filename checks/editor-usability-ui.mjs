// Optional local browser checks. Set PLAYWRIGHT_MODULE when using a bundled runtime.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import {createServer} from '../server-core.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const server=createServer({outlookBridge:{available:async()=>false}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try {
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true});
  const page=await browser.newPage({viewport:{width:1600,height:1100}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
  await page.goto('http://127.0.0.1:'+server.address().port);await page.locator('.cm-content').waitFor();
  await page.evaluate(async()=>{
    const {EditorView}=await import('/editor-vendor.js?v=1.5.10');
    window.__view=()=>EditorView.findFromDOM(document.querySelector('.cm-content'));
    window.__scroll=pos=>window.__view().dispatch({effects:EditorView.scrollIntoView(pos,{y:'center',x:'center'})});
  });
  const read=()=>page.evaluate(()=>window.__view().state.doc.toString());
  const open=async html=>{await page.locator('#htmlInput').setInputFiles({name:'edicion.html',mimeType:'text/html',buffer:Buffer.from(html)});await page.waitForFunction(text=>window.__view().state.doc.toString()===text,html);};
  const select=async query=>page.evaluate(query=>{const view=window.__view(),from=view.state.doc.toString().indexOf(query);if(from<0)throw Error('Texto no encontrado');view.focus();view.dispatch({selection:{anchor:from,head:from+query.length}});window.__scroll(from);},query);
  const shot=async name=>{if(process.env.USABILITY_SCREENSHOTS){await mkdir(process.env.USABILITY_SCREENSHOTS,{recursive:true});await page.locator('#workspace').screenshot({path:path.join(process.env.USABILITY_SCREENSHOTS,name+'.png')});}};
  const repeated='padding:20px;color:#F0F3F4;',html='<html><body>\n'+[1,2,3].map(n=>`<p style="${repeated}">Texto ${n}</p>`).join('\n')+'\n<!-- a.b[0] a.b[0] -->\n</body></html>';
  await open(html);await select(repeated);
  await page.waitForFunction(()=>document.querySelectorAll('.cm-selectionMatch').length===2);
  assert.deepEqual(await page.locator('.cm-selectionMatch').allTextContents(),[repeated,repeated]);
  const selection=await page.evaluate(()=>{const s=window.__view().state.selection.main;return {from:s.from,to:s.to};});
  assert.equal(selection.to-selection.from,repeated.length);assert.equal(await read(),html);
  await shot('coincidencias');
  await select('a.b[0]');await page.waitForFunction(()=>document.querySelector('.cm-selectionMatch')?.textContent==='a.b[0]');
  const block=Array.from({length:6},(_,n)=>`<p style="font:16px/22px Arial;color:#F0F3F4">Bloque ${n}</p>`).join('\n');
  assert.ok(block.length>200);await open('<body>\n'+block+'\n<hr>\n'+block+'\n</body>');await select(block);
  await page.evaluate(block=>window.__scroll(window.__view().state.doc.toString().lastIndexOf(block)),block);
  await page.locator('.cm-selectionMatch').first().waitFor();
  const far='<p>coincidencia-lejana</p>\n'+'\n'.repeat(250)+'<p>coincidencia-lejana</p>';
  await open(far);await select('coincidencia-lejana');
  await page.evaluate(()=>window.__scroll(window.__view().state.doc.length-6));
  await page.waitForFunction(()=>document.querySelector('.cm-selectionMatch')?.textContent==='coincidencia-lejana');
  await page.evaluate(()=>window.__view().dispatch({selection:{anchor:0}}));
  assert.equal(await page.locator('.cm-selectionMatch').count(),0);
  await open('<!-- '+'A '.repeat(180)+'-->');await select('A');
  await page.waitForFunction(()=>document.querySelectorAll('.cm-selectionMatch').length>100);
  console.log('PASS selección literal, puntuación, bloques de varias líneas mayores de 200 caracteres y coincidencias al desplazarse, sin modificar HTML.');
  const colors='<body>\n<p style="color:#F0F3F4">Claro</p>\n<p style="color:#abc">Corto</p>\n<p style="color:#abcd">Alfa corto</p>\n<p style="color:#11223344">Alfa</p>\n<p style="color:rgba(20,40,60,0.5)">RGBA</p>\n<p style="color:hsl(120,50%,50%)">HSL</p>\n<!-- #12345 #1234567 #123456789 #xyz -->\n</body>';
  await open(colors);
  const hover=async value=>{
    await page.evaluate(value=>{const view=window.__view(),pos=view.state.doc.toString().indexOf(value)+2;view.dispatch({selection:{anchor:pos}});window.__scroll(pos);},value);
    await page.waitForTimeout(60);
    const box=await page.evaluate(value=>window.__view().coordsAtPos(window.__view().state.doc.toString().indexOf(value)+2),value);
    await page.mouse.move(box.left+1,(box.top+box.bottom)/2);
  };
  for(const value of ['#F0F3F4','#abc','#abcd','#11223344','rgba(20,40,60,0.5)','hsl(120,50%,50%)']){
    await hover(value);await page.locator('.cm-color-preview').waitFor();assert.equal(await page.locator('.cm-color-preview code').textContent(),value);
    const box=await page.locator('.cm-color-preview').boundingBox();assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=1600&&box.y+box.height<=1100);
  }
  await hover('#F0F3F4');await page.locator('.cm-color-preview').waitFor();
  assert.equal(await page.locator('.cm-color-preview-paint').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(240, 243, 244)');await shot('color');
  for(const value of ['#12345','#1234567','#123456789','#xyz']){await hover(value);await page.waitForTimeout(220);assert.equal(await page.locator('.cm-color-preview').count(),0);}
  await page.locator('#fullscreenButton').click();await hover('#F0F3F4');await page.locator('.cm-color-preview').waitFor();
  await page.mouse.move(0,0);await page.locator('.cm-color-preview').waitFor({state:'hidden'});await page.locator('#fullscreenButton').click();
  assert.equal(await read(),colors);
  console.log('PASS muestras de color HEX de 3/4/6/8 dígitos, RGB/HSL, valores inválidos, limpieza del tooltip y pantalla completa.');
  await page.locator('#outlookButton').click();await page.locator('#outlookDialog').waitFor();
  const pending=page.waitForEvent('download');await page.locator('#emlButton').click();const download=await pending;
  assert.match(download.suggestedFilename(),/\.eml$/);await page.locator('#outlookDialog').waitFor({state:'hidden'});
  const stream=await download.createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);
  assert.match(Buffer.concat(chunks).toString('utf8'),/MIME-Version: 1\.0/);
  // An empty document cannot generate mail; the user must retain the dialog.
  await page.locator('#newButton').click();await page.locator('#outlookButton').click();await page.locator('#emlButton').click();
  assert.equal(await page.locator('#outlookDialog').isVisible(),true);assert.match(await page.locator('#toast').textContent(),/No se pudo generar/);await page.locator('#closeOutlook').click();
  await page.setViewportSize({width:390,height:844});await open(html);await select(repeated);await page.locator('.cm-selectionMatch').first().waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);
  console.log('PASS cierre tras iniciar descarga .eml, ventana conservada si falla, MIME válido y diseño móvil.');
} finally {await browser?.close();await new Promise(resolve=>server.close(resolve));}
