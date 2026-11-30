// Optional browser checks; see README.txt for Playwright setup.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {createServer} from '../server-core.mjs';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const server=createServer({outlookBridge:{available:async()=>false}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try {
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true});
  const page=await browser.newPage({viewport:{width:1600,height:1100}}),errors=[],writes=[];
  page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
  page.on('request',request=>{if(request.method()!=='GET'&&request.url().includes('/api/cloud/'))writes.push(request.url());});
  await page.goto(`http://127.0.0.1:${server.address().port}`);await page.locator('.cm-content').waitFor();
  const html='<html><head><style>h1{color:red!important}</style></head><body><table width="560"><tr><td><h1 id="title" style="font:24px Arial;mso-line-height-rule:exactly">Cabecera</h1><p id="text">Texto <strong>destacado</strong></p></td></tr></table><!--[if mso]><p id="classic">Solo Classic</p><![endif]--><!--[if !mso]><!--><p id="web">Solo Web</p><!--<![endif]--></body></html>';
  await page.locator('#htmlInput').setInputFiles({name:'estilos.html',mimeType:'text/html',buffer:Buffer.from(html)});
  await page.evaluate(async()=>{
    const {EditorView}=await import('/editor-vendor.js?v=1.5.10');
    window.__testView=()=>EditorView.findFromDOM(document.querySelector('.cm-content'));
  });
  const read=()=>page.evaluate(()=>window.__testView().state.doc.toString());
  const codeIs=expected=>page.waitForFunction(html=>window.__testView().state.doc.toString()===html,expected);
  await codeIs(html);await page.locator('#historyButton').click();await page.locator('#historyDialog').waitFor({state:'visible'});
  assert.equal(await page.locator('#projectVersionsButton').count(),0);assert.equal(await page.locator('#historyPermanentSection').isVisible(),false);
  assert.match(await page.locator('#historyScopeNotice').innerText(),/temporal/);assert.equal(await page.locator('#sessionHistoryDetails').getAttribute('open'),'');await page.locator('#closeHistory').click();
  await page.locator('#stylesButton').click();
  const pick=async(selector,mode='classic')=>{
    await page.frameLocator('#'+mode+'Frame').locator(selector).click({position:{x:10,y:10}});
    await page.waitForFunction(()=>!document.getElementById('styleFields').disabled);
  };
  const apply=async()=>{await page.locator('#styleForm button').click();await page.waitForFunction(()=>!document.getElementById('styleFields').disabled);};
  const color=async(id,value)=>page.locator('#'+id).evaluate((element,value)=>{element.value=value;element.dispatchEvent(new Event('input',{bubbles:true}));},value);
  await pick('#title');await page.locator('#styleBlock').selectOption('h2');await page.locator('#styleSize').fill('30');await page.locator('#styleFont').selectOption('Georgia, serif');await color('styleColor','#123456');await color('styleBackground','#e8f2d0');await page.locator('#styleBold').check();await apply();
  const styled=await read();assert.ok(styled.includes('<h2 id="title"'));assert.ok(styled.includes('mso-line-height-rule:exactly'));assert.ok(styled.endsWith(html.slice(html.indexOf('<p id="text">'))));
  assert.equal(await page.frameLocator('#classicFrame').locator('#title').evaluate(el=>getComputedStyle(el).color),'rgb(18, 52, 86)');
  await page.locator('.cm-content').focus();await page.keyboard.press('Control+z');await codeIs(html);await page.keyboard.press('Control+y');await codeIs(styled);
  await page.frameLocator('#classicFrame').locator('h2#title').waitFor();
  await pick('#text strong');await page.locator('#styleBlock').selectOption('h3');await page.locator('#styleItalic').check();await apply();
  const nested=await read();assert.ok(nested.includes('<h3 id="text">Texto <strong style="font-style: italic !important;">destacado</strong></h3>'));
  await page.locator('#styleAncestor').selectOption(String(nested.indexOf('<h3')));await page.waitForFunction(()=>document.getElementById('styleTarget').textContent.startsWith('<h3>'));
  await page.locator('#browserTab').click();await page.waitForFunction(()=>document.getElementById('styleFields').disabled);
  await pick('#web','browser');await color('styleColor','#abcdef');await apply();const branched=await read();assert.ok(branched.includes('<p id="classic">Solo Classic</p>'));assert.ok(branched.includes('<p id="web" style="color: #abcdef !important;">Solo Web</p>'));
  await page.locator('#fullscreenButton').click();assert.equal(await page.locator('#stylePanel').isVisible(),true);await page.locator('#fullscreenButton').click();
  await page.locator('#newButton').click();await page.waitForFunction(()=>document.getElementById('styleFields').disabled);
  await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
  console.log('OK: historial único temporal, estilos, bloques anidados, ramas MSO, deshacer/rehacer, documentos y móvil.');
} finally {await browser?.close();await new Promise(resolve=>server.close(resolve));}
