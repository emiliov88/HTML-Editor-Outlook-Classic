// Optional browser checks; see README.txt for Playwright setup.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { createServer } from '../server-core.mjs';
import { PREFERENCES_KEY } from '../public/preferences.js';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const server = createServer({outlookBridge:{available:async () => false}});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
let browser;
try {
  browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome',headless:true});
  const page = await browser.newPage({viewport:{width:1600,height:1100}});
  const errors = []; page.on('pageerror',error => errors.push(error.message)); page.on('dialog',dialog => dialog.accept());
  await page.goto(`http://127.0.0.1:${server.address().port}`); await page.locator('.cm-content').waitFor();
  const html = '<table id="outer" width="580" cellpadding="12" cellspacing="0" border="0"><tr><td><h1>Tabla principal</h1><p id="copy" style="color:#333" class="copy">Descubra <strong>IA &amp; código</strong> <a href="https://ejemplo.es/recursos" target="_blank">enlace</a>.</p><table id="inner" width="100%" cellpadding="6"><tr><td>Tabla interior</td></tr></table><img id="picture" width="80" height="60" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII="></td></tr></table><section><p>Fin</p></section>';
  const load = async () => {
    await page.locator('#htmlInput').setInputFiles({name:'tablas.html',mimeType:'text/html',buffer:Buffer.from(html)});
    await page.waitForTimeout(150);
  };
  const download = async () => {
    const pending = page.waitForEvent('download'); await page.locator('#downloadButton').click();
    const stream = await (await pending).createReadStream(), chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    return Buffer.concat(chunks).toString('utf8');
  };
  const options = async () => {
    await page.locator('#formatOptionsButton').click();
    await page.locator('#formatIndent').waitFor({state:'visible'});
    await page.waitForFunction(() => document.getElementById('formatOptionsButton').getAttribute('aria-expanded') === 'true');
  };
  const frame = async () => (await page.locator('#classicFrame').elementHandle()).contentFrame();
  await load();
  const original = await download();
  const before = await (await frame()).evaluate(() => ({text:document.getElementById('copy').textContent,width:document.getElementById('outer').offsetWidth,height:document.getElementById('outer').offsetHeight}));
  const codeHeight = await page.locator('#codeSurface').evaluate(element => element.clientHeight);
  await options();
  assert.equal(await page.locator('#codeSurface').evaluate(element => element.clientHeight),codeHeight,'El panel de opciones no reduce el editor');
  await page.locator('#formatIndent').selectOption('4'); await page.locator('#formatAttributes').check();
  await page.locator('#formatLineLength').selectOption('100'); await page.locator('#formatBlankLines').check();
  if (process.env.FORMAT_OPTIONS_SCREENSHOT) await page.locator('#formatOptions').screenshot({path:process.env.FORMAT_OPTIONS_SCREENSHOT});
  await page.locator('[aria-label="Cerrar opciones de formato"]').click();
  assert.equal(await download(),original,'Cambiar opciones no modifica el documento hasta aplicar');
  await options(); await page.locator('#formatApplyButton').click();
  const formatted = await download();
  assert.match(formatted,/<table\n    id="outer"\n    width="580"/);
  assert.match(formatted,/<a\n +href="https:\/\/ejemplo.es\/recursos"\n +target="_blank"/);
  assert.match(formatted,/<img\n +id="picture"\n +width="80"/);
  assert.match(formatted,/<\/table>\n\n<section>/);
  await page.waitForTimeout(700);
  const after = await (await frame()).evaluate(() => ({text:document.getElementById('copy').textContent,width:document.getElementById('outer').offsetWidth,height:document.getElementById('outer').offsetHeight}));
  assert.deepEqual(after,before,'El formato conserva el texto y las medidas de la vista');
  if (process.env.FORMATTED_CODE_SCREENSHOT) {
    await page.locator('.cm-content').focus(); await page.keyboard.press('Control+Home');
    await page.locator('.workspace').screenshot({path:process.env.FORMATTED_CODE_SCREENSHOT});
  }
  await page.locator('.cm-content').focus(); await page.keyboard.press('Control+z');
  assert.equal(await download(),original,'El formato se deshace en una operación');
  await page.locator('.cm-content').focus(); await page.keyboard.press('Control+y');
  assert.equal(await download(),formatted);
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)),PREFERENCES_KEY);
  assert.equal(saved.formatIndent,'4'); assert.equal(saved.formatAttributes,true);
  assert.equal(saved.formatLineLength,100); assert.equal(saved.formatBlankLines,true);
  await page.reload(); await page.locator('.cm-content').waitFor(); await options();
  assert.equal(await page.locator('#formatIndent').inputValue(),'4');
  assert.equal(await page.locator('#formatAttributes').isChecked(),true);
  assert.equal(await page.locator('#formatLineLength').inputValue(),'100');
  assert.equal(await page.locator('#formatBlankLines').isChecked(),true);
  await page.locator('#formatIndent').selectOption('tabs'); await page.locator('#formatAttributes').uncheck();
  await page.locator('#formatLineLength').selectOption('120'); await page.locator('#formatBlankLines').uncheck();
  await page.locator('[aria-label="Cerrar opciones de formato"]').click(); await load();
  await page.locator('#formatButton').click();
  const tabs = await download(); assert.match(tabs,/\n\t<tr>/);
  assert.doesNotMatch(tabs,/<\/table>\n\n<section>/);
  for (const width of [900,390]) {
    await page.setViewportSize({width,height:850}); await options();
    const box = await page.locator('#formatOptions').boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= 850);
    await page.keyboard.press('Escape');
    await page.locator('#formatOptions').waitFor({state:'hidden'});
  }
  assert.deepEqual(errors,[]);
  console.log('OK: cuatro opciones visibles y persistentes, aplicar desde menú y botón, sangría/tabuladores, atributos de enlaces e imágenes, límite de línea, bloques, texto y medidas, deshacer/rehacer y móvil.');
} finally {
  await browser?.close(); await new Promise(resolve => server.close(resolve));
}
