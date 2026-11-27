// Optional browser regression checks; see README.txt for Playwright setup.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { createServer } from '../server-core.mjs';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const server = createServer({ outlookBridge:{ available:async () => false } });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome',headless:true});
  const page = await browser.newPage({viewport:{width:1600,height:1100}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.locator('.cm-content').waitFor();
  const frame = async mode => (await page.locator(`#${mode}Frame`).elementHandle()).contentFrame();
  const html = (Array.from({length:165},(_,i) => `<!-- Línea ${i} -->`).join('\r\n') + `\r\n<!doctype html><html><body style="background:white">
    <h1 id="title">Un correo con límites visibles</h1>
    <p id="paragraph" style="outline:3px dotted rgb(70,70,70)">Párrafo de introducción</p>
    <table id="outer" width="560" cellspacing="0" cellpadding="18" style="background:white;border-collapse:collapse"><tbody><tr>
      <td id="content" width="360"><h2 id="subtitle">Contenido principal</h2><p id="text"><strong>Descubra, numa sessão prática, como desenvolver mais rapidamente.</strong></p><img id="picture" width="80" height="60" alt="Imagen de prueba" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII="></td>
      <td id="empty" width="200" style="height:160px"></td>
    </tr><tr><td colspan="2"><table id="inner" width="100%" cellpadding="12"><tr><th id="heading">Cabecera de tabla anidada</th><td id="nested">Celda interior</td></tr></table></td></tr></tbody></table>
    </body></html>`).replace(/\r?\n/g,'\r\n');
  await page.locator('#htmlInput').setInputFiles({name:'seleccion.html',mimeType:'text/html',buffer:Buffer.from(html)});
  await (await frame('classic')).locator('#outer').waitFor({state:'attached'});
  await page.locator('#compareTab').click();
  const stageHeight = await page.locator('#previewStage').evaluate(element => element.clientHeight);
  assert.ok(stageHeight > 550,'Los controles compactos dejan más de 550 px de lienzo');
  await page.locator('#settingsButton').click();
  await page.locator('#viewportWidth').waitFor({state:'visible'});
  assert.equal(await page.locator('#previewStage').evaluate(element => element.clientHeight),stageHeight,'Ajustes no reduce el lienzo');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('previewSettings').matches(':popover-open'));
  await page.locator('#wrapToggle').click();
  const outlines = async mode => (await frame(mode)).evaluate(() => Object.fromEntries(
    ['title','paragraph','outer','content','empty','picture','inner','heading','nested'].map(id => {
      const css = getComputedStyle(document.getElementById(id));
      return [id,{style:css.outlineStyle,width:css.outlineWidth,color:css.outlineColor}];
    })
  ));
  const geometry = async mode => (await frame(mode)).evaluate(() => [...document.querySelectorAll('[id]')].map(element => {
    const box = element.getBoundingClientRect();
    return {id:element.id,x:box.x + scrollX,y:box.y + scrollY,width:box.width,height:box.height};
  }));
  const baseline = {}, originalOutlines = {};
  for (const mode of ['classic','browser']) {
    baseline[mode] = await geometry(mode);
    originalOutlines[mode] = await outlines(mode);
  }
  await page.locator('#inspectButton').click();
  for (const mode of ['classic','browser']) {
    await (await frame(mode)).waitForFunction(() => document.documentElement.hasAttribute('data-lab-inspect'));
    const guides = await outlines(mode);
    assert.ok(Object.values(guides).every(value => value.style === 'dashed'),`${mode}: guías en títulos, párrafos, imágenes, tablas y celdas vacías`);
    assert.ok(parseFloat(guides.outer.width) <= 1,'Contornos finos');
    assert.equal(guides.outer.color,'rgba(150, 101, 175, 0.733)');
    assert.equal(guides.content.color,'rgba(53, 139, 126, 0.6)');
    assert.equal(guides.empty.color,guides.content.color);
    assert.deepEqual(await geometry(mode),baseline[mode],`${mode}: las guías no cambian el diseño`);
  }

  const classic = await frame('classic');
  await classic.locator('#empty').hover({position:{x:20,y:20}});
  assert.equal(await classic.locator('#empty').getAttribute('data-lab-hovered'),'');
  assert.equal((await outlines('classic')).empty.width,'1px','El objetivo bajo el puntero destaca sin engrosar las líneas');
  await classic.locator('#empty').click({position:{x:20,y:20}});
  await page.waitForFunction(() => document.getElementById('inspectorTitle').textContent.includes('<td>'));
  let guides = await outlines('classic');
  assert.equal(guides.empty.style,'solid');
  assert.equal(guides.empty.color,'rgb(242, 157, 36)');
  await classic.locator('#text strong').click();
  await page.waitForFunction(() => document.getElementById('inspectorTitle').textContent.includes('<strong>'));
  assert.equal(await page.evaluate(() => window.getSelection().toString()),'Descubra, numa sessão prática, como desenvolver mais rapidamente.','El editor selecciona el texto correcto incluso con CRLF y negrita anidada');
  await classic.locator('#text').click({modifiers:['Alt']});
  await page.waitForFunction(() => document.getElementById('inspectorTitle').textContent.includes('<table>'));
  assert.equal(await classic.locator('#outer').getAttribute('data-lab-selected'),'','Alt + clic selecciona la tabla desde el párrafo');
  assert.equal(await page.evaluate(() => window.getSelection().toString()),'<table id="outer" width="560" cellspacing="0" cellpadding="18" style="background:white;border-collapse:collapse">','Alt + clic selecciona la apertura exacta en el editor');
  await classic.locator('#nested').click({modifiers:['Alt']});
  await classic.waitForFunction(() => document.getElementById('inner').hasAttribute('data-lab-selected'));
  assert.equal(await classic.locator('#inner').getAttribute('data-lab-selected'),'','Alt + clic respeta la tabla anidada más cercana');
  assert.equal(await page.evaluate(() => window.getSelection().toString()),'<table id="inner" width="100%" cellpadding="12">');
  await classic.locator('#picture').click();
  await page.waitForFunction(() => document.getElementById('inspectorTitle').textContent.includes('<img>'));
  assert.equal(await classic.locator('#picture').getAttribute('data-lab-selected'),'');

  // These preview-only attributes must never reach the user's HTML.
  const downloadReady = page.waitForEvent('download');
  await page.locator('#downloadButton').click();
  const stream = await (await downloadReady).createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const downloaded = Buffer.concat(chunks).toString('utf8');
  assert.doesNotMatch(downloaded,/data-lab-|lab-edit|data-lab-inspect/);
  assert.match(downloaded,/id="outer"/);

  await page.locator('#inspectButton').click();
  for (const mode of ['classic','browser']) {
    await (await frame(mode)).waitForFunction(() => !document.documentElement.hasAttribute('data-lab-inspect'));
    assert.deepEqual(await outlines(mode),originalOutlines[mode],`${mode}: desactivar restaura los contornos originales`);
    assert.deepEqual(await geometry(mode),baseline[mode]);
    assert.equal(await (await frame(mode)).locator('[data-lab-hovered],[data-lab-selected]').count(),0);
  }
  await page.locator('#inspectButton').click();
  const previousToken = await classic.evaluate(() => JSON.parse(document.querySelector('script[data-config]').dataset.config).token);
  await page.locator('.cm-content').focus();
  await page.keyboard.press('Control+End');
  await page.keyboard.insertText('\n<!-- Cambio para actualizar -->');
  await page.waitForFunction(token => !document.getElementById('classicFrame').srcdoc.includes(token),previousToken);
  await (await frame('classic')).waitForFunction(() => document.documentElement.hasAttribute('data-lab-inspect'));
  assert.equal((await outlines('classic')).outer.style,'dashed','Las guías permanecen tras editar');
  if (process.env.SELECTION_SCREENSHOT) {
    await page.locator('#classicTab').click();
    await (await frame('classic')).locator('#content').click({modifiers:['Alt'],position:{x:8,y:8}});
    await page.locator('.panel-heading').hover();
    await page.locator('.workspace').screenshot({path:process.env.SELECTION_SCREENSHOT});
  }
  for (const width of [1200,900,390]) {
    await page.setViewportSize({width,height:1000});
    await page.locator('#settingsButton').click();
    await page.locator('#viewportWidth').waitFor({state:'visible'});
    await page.waitForFunction(() => document.getElementById('settingsButton').getAttribute('aria-expanded') === 'true');
    const settingsBox = await page.locator('#previewSettings').boundingBox();
    assert.ok(settingsBox.x >= 0 && settingsBox.x + settingsBox.width <= width,`Los ajustes caben a ${width}px: ${JSON.stringify(settingsBox)}`);
    assert.ok(settingsBox.y >= 0 && settingsBox.y + settingsBox.height <= 1000);
    const available = await page.locator('#previewStage').evaluate(element => element.clientHeight);
    await page.locator('[aria-label="Cerrar ajustes"]').click();
    assert.equal(await page.locator('#previewStage').evaluate(element => element.clientHeight),available,'Los ajustes no cambian la altura del lienzo');
  }
  await page.locator('#visualButton').click();
  await (await frame('browser')).waitForFunction(() => !document.documentElement.hasAttribute('data-lab-inspect'));
  assert.equal((await outlines('browser')).outer.style,'none','Editar texto desactiva las guías');
  assert.deepEqual(errors,[]);
  console.log('OK: guías finas, selección exacta de texto y tablas con CRLF, tablas anidadas, descarga limpia, controles compactos, ajustes sin cambios de altura a 1600/1200/900/390 px y actualización.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
