// Optional browser regression for VML textbox margins. No production data/network.
import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';
import {readFile,mkdir} from 'node:fs/promises';import path from 'node:path';
import {createServer} from '../server-core.mjs';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const server=createServer({outlookBridge:{available:async()=>false}});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;let browser;
try{
 browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true});const page=await browser.newPage({viewport:{width:1700,height:1100}}),errors=[];
 page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
 // Remote image URLs in an optional supplied document are fulfilled locally.
 const image='<svg xmlns="http://www.w3.org/2000/svg" width="600" height="290"><rect width="600" height="290" fill="#0068b9"/><text x="330" y="70" fill="white" font-family="Arial" font-size="24">600 × 290</text></svg>';
 await page.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.fulfill({contentType:'image/svg+xml',body:image}));
 await page.goto(origin);await page.locator('.cm-content').waitFor();
 const read=()=>page.evaluate(async()=>{const{EditorView}=await import('/editor-vendor.js?v=1.5.10');return EditorView.findFromDOM(document.querySelector('.cm-content')).state.doc.toString();});
 const open=async html=>{await page.locator('#htmlInput').setInputFiles({name:'hero.html',mimeType:'text/html',buffer:Buffer.from(html)});await page.waitForFunction(async html=>{const{EditorView}=await import('/editor-vendor.js?v=1.5.10');return EditorView.findFromDOM(document.querySelector('.cm-content')).state.doc.toString()===html;},html);await page.frameLocator('#classicFrame').locator('h1').first().waitFor();};
 const sample=({inset='20px,0,20px,0',fullHeight=true}={})=>'<!doctype html><html><body style="margin:0"><table width="600" border="0" cellspacing="0" cellpadding="0" style="width:600px"><tr><td id="hero" height="290" valign="'+(fullHeight?'middle':'top')+'" style="height:290px;padding:0;background:#0068b9">'+
 '<!--[if mso]><v:rect style="width:600px;height:290px;v-text-anchor:middle" fill="true"><v:fill type="frame" color="#0068b9" src="https://hero.invalid/bg.svg"/><v:textbox'+(inset===null?'':' inset="'+inset+'"')+'><![endif]-->'+
 '<table id="inner" width="100%" '+(fullHeight?'height="290"':'')+' border="0" cellspacing="0" cellpadding="0"><tr><!--[if mso]><td id="classicCell" '+(fullHeight?'height="290" valign="middle"':'valign="top"')+' style="padding:0"><![endif]--><!--[if !mso]><!--><td id="browserCell" style="padding:0 20px" '+(fullHeight?'height="290" valign="middle"':'valign="top"')+'><!--<![endif]-->'+
 '<h1 id="title" style="margin:0;color:white;font:28px/32px Arial">Título del hero</h1><p style="margin:0 0 20px;color:white;font:16px/20px Arial">Subtítulo</p><table id="cta" border="0" cellspacing="0" cellpadding="0"><tr><td style="padding:10px 25px;background:white"><a href="https://example.invalid/">Texto</a></td></tr></table></td></tr></table>'+
 '<!--[if mso]></v:textbox></v:rect><![endif]--></td></tr><tr><td id="after" style="padding:30px 20px">Contenido posterior</td></tr></table></body></html>';
 const metrics=mode=>page.frameLocator('#'+mode+'Frame').locator('#hero').evaluate(hero=>{
  const doc=hero.ownerDocument,r=hero.getBoundingClientRect(),title=doc.getElementById('title').getBoundingClientRect(),cta=doc.getElementById('cta').getBoundingClientRect(),inner=doc.getElementById('inner').getBoundingClientRect();
  return {left:title.left-r.left,top:title.top-r.top,button:cta.left-r.left,width:r.width,height:r.height,inner:inner.width,after:doc.getElementById('after').getBoundingClientRect().width,wrappers:hero.querySelectorAll('lab-vml-textbox').length,background:getComputedStyle(hero).backgroundSize};
 });
 await open(sample({inset:'0,0,0,0'}));await page.locator('#compareTab').click();const zero=await metrics('classic');assert.equal(zero.left,0);assert.equal(zero.button,0);assert.equal(zero.width,600);assert.equal(zero.height,290);
 const html=sample();await open(html);let classic=await metrics('classic'),web=await metrics('browser');
 assert.equal(classic.left,20);assert.equal(classic.button,20);assert.equal(classic.inner,560);assert.equal(classic.width,600);assert.equal(classic.height,290);assert.equal(classic.top,zero.top);assert.equal(classic.after,600);
 assert.equal(web.left,20);assert.equal(web.button,20);assert.equal(web.wrappers,0);assert.equal(await read(),html);
 await page.locator('#settingsButton').click();await page.locator('#remoteImages').check();await page.getByRole('button',{name:'Cerrar ajustes',exact:true}).click();await page.frameLocator('#classicFrame').locator('#title').waitFor();assert.equal((await metrics('classic')).left,20);assert.equal((await metrics('classic')).background,'100% 100%');
 if(process.env.VML_SCREENSHOTS){await mkdir(process.env.VML_SCREENSHOTS,{recursive:true});await page.frameLocator('#classicFrame').locator('#hero').screenshot({path:path.join(process.env.VML_SCREENSHOTS,'hero.png')});}
 await open(sample({inset:'12px,8px,30px,16px',fullHeight:false}));classic=await metrics('classic');assert.equal(classic.left,12);assert.equal(classic.top,8);assert.equal(classic.button,12);assert.equal(classic.inner,558);assert.equal(classic.height,290);
 await open(sample({inset:'12pt,0,0.25in,0'}));classic=await metrics('classic');assert.equal(classic.left,16);assert.equal(classic.button,16);assert.equal(classic.inner,560);
 for(const inset of [null,'20px;position:fixed','-20px,0,0,0']){await open(sample({inset}));classic=await metrics('classic');assert.equal(classic.left,0);assert.equal(classic.wrappers,0);}
 await open(html);await page.locator('#inspectButton').click();await page.frameLocator('#classicFrame').locator('#title').click();await page.locator('#inspectorPanel').waitFor();
 assert.ok(await page.evaluate(async()=>{const{EditorView}=await import('/editor-vendor.js?v=1.5.10');const v=EditorView.findFromDOM(document.querySelector('.cm-content')),s=v.state.selection.main;return v.state.sliceDoc(s.from,s.to).includes('Título del hero');}));
 await page.locator('#classicTab').click();await page.locator('#visualButton').click();await page.frameLocator('#classicFrame').locator('#title lab-edit').fill('Título editado');await page.waitForFunction(()=>document.querySelector('.cm-content').textContent.includes('Título editado'));
 assert.equal(await read(),html.replace('Título del hero','Título editado'));await page.locator('#visualButton').click();
 await page.locator('.cm-content').focus();await page.keyboard.press('Control+z');await page.waitForFunction(async html=>{const{EditorView}=await import('/editor-vendor.js?v=1.5.10');return EditorView.findFromDOM(document.querySelector('.cm-content')).state.doc.toString()===html;},html);
 const pending=page.waitForEvent('download');await page.locator('#downloadButton').click();const stream=await(await pending).createReadStream(),chunks=[];for await(const chunk of stream)chunks.push(chunk);assert.equal(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/,''),html);
 console.log('PASS inset VML en título y botón, orden de los cuatro márgenes, px/pt/in, fondo y tamaño intactos, Navegador independiente, selección, edición visual, deshacer y HTML original.');
 if(process.env.VML_HERO_SOURCE){
  const supplied=(await readFile(process.env.VML_HERO_SOURCE,'utf8')).replace(/^\uFEFF/,'');await open(supplied);await page.locator('#compareTab').click();
  for(const mode of ['classic','browser']){
   const m=await page.frameLocator('#'+mode+'Frame').locator('h1').filter({hasText:/^Titulo\.$/}).evaluate(title=>{
    const hero=title.closest('td[background]'),r=hero.getBoundingClientRect(),button=title.parentElement.querySelector('table').getBoundingClientRect();return {left:title.getBoundingClientRect().left-r.left,button:button.left-r.left,width:r.width,height:r.height};
   });assert.equal(m.left,20,'HTML adjunto, '+mode);assert.equal(m.button,20);assert.equal(m.width,600);assert.equal(m.height,290);
  }
  assert.equal(await read(),supplied);
  if(process.env.VML_SCREENSHOTS)await page.frameLocator('#classicFrame').locator('h1').filter({hasText:/^Titulo\.$/}).evaluate(el=>el.closest('td[background]').setAttribute('data-test-hero',''));
  if(process.env.VML_SCREENSHOTS)await page.frameLocator('#classicFrame').locator('[data-test-hero]').screenshot({path:path.join(process.env.VML_SCREENSHOTS,'hero-adjunto.png')});
  console.log('PASS HTML adjunto: hero 600×290 con 20px para el título y el botón en Classic y Navegador, sin modificar el código del documento.');
 }
 assert.deepEqual(errors,[]);
}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
