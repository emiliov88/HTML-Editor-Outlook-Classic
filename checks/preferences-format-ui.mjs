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
  const errors = [];
  page.on('pageerror',error => errors.push(error.message));
  page.on('dialog',dialog => dialog.accept());
  const origin = `http://127.0.0.1:${server.address().port}`;
  const ready = async () => { await page.locator('.cm-content').waitFor(); await page.waitForFunction(() => document.getElementById('renderStatus').textContent !== 'Preparando vista…'); };
  const frame = async () => (await page.locator('#classicFrame').elementHandle()).contentFrame();
  const download = async () => {
    const pending = page.waitForEvent('download'); await page.locator('#downloadButton').click();
    const stream = await (await pending).createReadStream(), chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    return Buffer.concat(chunks).toString('utf8');
  };
  const reload = async () => { await page.reload(); await ready(); };
  const settings = async () => {
    if (!await page.locator('#previewSettings').evaluate(element => element.matches(':popover-open'))) await page.locator('#settingsButton').click();
    await page.locator('#viewportWidth').waitFor({state:'visible'});
  };
  const closeSettings = () => page.locator('[aria-label="Cerrar ajustes"]').click();
  const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)),PREFERENCES_KEY);
  await page.goto(origin); await ready();
  assert.equal(await page.locator('#editorDivider').getAttribute('aria-valuenow'),'50');
  assert.equal(await page.locator('.editor-shortcut').isVisible(),true);
  assert.match(await page.locator('.editor-shortcut').textContent(),/Alt \+ clic.*seleccionar tabla/);
  const html = '<html><head><style>p{margin:0}</style></head><body><table width="580" cellpadding="0" cellspacing="0"><tbody>' +
    Array.from({length:55},(_,i) => `<tr><td id="row-${i}" style="height:80px"><p id="text-${i}">Descubra <strong>IA &amp; código</strong> ${i}</p></td></tr>`).join('') +
    '</tbody></table><!--[if mso]><v:rect style="width:10px;height:10px"><v:fill src="imagen.png"/></v:rect><![endif]--></body></html>';
  await page.locator('#htmlInput').setInputFiles({name:'sin-formato.html',mimeType:'text/html',buffer:Buffer.from(html)});
  await (await frame()).locator('#row-20').waitFor({state:'attached'});
  const original = await download();
  const geometry = () => frame().then(view => view.evaluate(() => [...document.querySelectorAll('td[id]')].map(element => ({id:element.id,width:element.offsetWidth,height:element.offsetHeight}))));
  const beforeGeometry = await geometry();
  await (await frame()).evaluate(() => scrollTo(0,1600)); await page.waitForTimeout(100);
  const token = await (await frame()).evaluate(() => JSON.parse(document.querySelector('script[data-config]').dataset.config).token);
  await page.locator('#formatButton').click();
  await page.waitForFunction(previous => !document.getElementById('classicFrame').srcdoc.includes(previous),token);
  await (await frame()).waitForLoadState('load');
  assert.equal(await (await frame()).evaluate(() => scrollY),1600,'Formatear conserva el scroll de la vista previa');
  assert.deepEqual(await geometry(),beforeGeometry,'Formatear conserva las medidas de las tablas');
  const formatted = await download();
  assert.match(formatted,/<table[^>]*>\n +<tbody>\n +<tr>\n +<td/);
  assert.match(formatted,/<!--\[if mso\]><v:rect style="width:10px;height:10px"><v:fill src="imagen.png"\/><\/v:rect><!\[endif\]-->/);
  assert.ok(formatted.includes('<p id="text-20">Descubra <strong>IA &amp; código</strong> 20</p>'));
  await page.locator('#historyButton').click();
  assert.ok((await page.locator('#versionSelect option').allTextContents()).some(label => label.includes('Antes de formatear código')));
  await page.locator('#closeHistory').click();
  await page.locator('.cm-content').focus(); await page.keyboard.press('Control+z');
  assert.equal(await download(),original,'Ctrl+Z deshace todo el formato en una sola operación');
  await page.locator('.cm-content').focus(); await page.keyboard.press('Control+y');
  assert.equal(await download(),formatted,'Ctrl+Y recupera todo el formato');
  await page.locator('.cm-content').focus(); await page.keyboard.press('Control+z');
  await page.keyboard.press('Alt+Shift+f');
  assert.equal(await download(),formatted,'Alt+Mayús+F también formatea');
  if (process.env.FORMAT_SCREENSHOT) {
    await page.locator('.cm-content').focus(); await page.keyboard.press('Control+Home');
    await page.locator('.workspace').screenshot({path:process.env.FORMAT_SCREENSHOT});
  }

  await settings();
  await page.locator('#viewportWidth').fill('960'); await page.locator('#viewportWidth').press('Tab');
  await page.locator('#viewportHeight').fill('920'); await page.locator('#viewportHeight').press('Tab');
  await page.locator('#zoom').selectOption('1.25');
  await page.locator('#remoteImages').check(); await page.locator('#fitPanelWidth').check();
  await closeSettings();
  await page.locator('#browserTab').click();
  await page.locator('#wrapToggle').click();
  await page.locator('#editorDivider').focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
  assert.equal((await saved()).viewportWidth,960,'Se conserva el ancho manual al activar Ancho del panel');
  assert.doesNotMatch(JSON.stringify(await saved()),/Descubra|<table|sin-formato/,'Solo se guardan preferencias');
  await reload(); await settings();
  assert.equal(await page.locator('#fitPanelWidth').isChecked(),true);
  assert.equal(await page.locator('#remoteImages').isChecked(),true);
  assert.equal(await page.locator('#viewportHeight').inputValue(),'920');
  assert.equal(await page.locator('#zoom').inputValue(),'1.25');
  assert.equal(await page.locator('#browserTab').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('#editorDivider').getAttribute('aria-valuenow'),'54');
  assert.equal(await page.locator('#wrapToggle').getAttribute('aria-pressed'),'true');
  await page.locator('#fitPanelWidth').uncheck();
  assert.equal(await page.locator('#viewportWidth').inputValue(),'960');
  await closeSettings(); await reload(); await settings();
  assert.equal(await page.locator('#viewportWidth').inputValue(),'960');
  assert.equal(await page.locator('#fitPanelWidth').isChecked(),false);
  await page.locator('#devicePreset').selectOption('mobile'); await page.locator('#rotateDevice').click();
  await closeSettings(); await reload(); await settings();
  assert.equal(await page.locator('#devicePreset').inputValue(),'mobile');
  assert.equal(await page.locator('#rotateDevice').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('#viewportWidth').inputValue(),'844');
  assert.equal(await page.locator('#viewportHeight').inputValue(),'390');
  await closeSettings(); await page.locator('#layoutSelect').selectOption('stacked'); await reload();
  assert.equal(await page.locator('#workGrid').evaluate(element => element.classList.contains('layout-stacked')),true);
  await settings(); assert.equal(await page.locator('#fitPanelWidth').isChecked(),true); await closeSettings();
  await page.locator('#layoutSelect').selectOption('columns'); await page.locator('#resetSplit').click(); await reload();
  assert.equal(await page.locator('#editorDivider').getAttribute('aria-valuenow'),'50');
  assert.deepEqual(errors,[]);

  const blocked = await browser.newPage();
  await blocked.addInitScript(() => Object.defineProperty(window,'localStorage',{get() {throw new DOMException('Storage blocked','SecurityError');}}));
  const blockedErrors = []; blocked.on('pageerror',error => blockedErrors.push(error.message));
  await blocked.goto(origin); await blocked.locator('.cm-content').waitFor();
  await blocked.locator('#settingsButton').click(); await blocked.locator('#fitPanelWidth').check();
  assert.equal(await blocked.locator('#fitPanelWidth').isChecked(),true);
  assert.deepEqual(blockedErrors,[]);
  await blocked.close();
  console.log('OK: ayuda visible, formato y atajo, MSO/VML, medidas y scroll, historial, deshacer/rehacer, preferencias tras recargar, ancho manual, giro, distribución y almacenamiento bloqueado.');
} finally {
  await browser?.close(); await new Promise(resolve => server.close(resolve));
}
