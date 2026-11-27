// Optional browser regression checks. Install Playwright locally, or point
// PLAYWRIGHT_MODULE at its index.mjs. Production needs no dependencies.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { createServer } from '../server-core.mjs';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const server = createServer({ outlookBridge:{ available:async () => false } });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({ channel:process.env.BROWSER_CHANNEL || 'chrome', headless:true });
  const page = await browser.newPage({ viewport:{ width:1600, height:1000 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => dialog.accept());
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.locator('.cm-content').waitFor();
  const frame = async mode => (await page.locator(`#${mode}Frame`).elementHandle()).contentFrame();
  const token = async mode => (await frame(mode)).evaluate(() => JSON.parse(document.querySelector('script[data-config]').dataset.config).token);
  const position = async mode => (await frame(mode)).evaluate(() => ({ x:scrollX, y:scrollY }));
  const editorGeometry = () => page.locator('#codeSurface').evaluate(element => {
    const box = element.getBoundingClientRect();
    return {x:box.x + scrollX,y:box.y + scrollY,width:box.width,height:box.height};
  });
  const move = async (mode, x, y) => {
    await (await frame(mode)).evaluate(({x,y}) => window.scrollTo(x,y), {x,y});
    await page.waitForTimeout(100); // Deliver sandbox scroll events to the parent.
  };
  const waitReload = async (mode, previous) => {
    await page.waitForFunction(({mode,previous}) => {
      const src = document.getElementById(mode + 'Frame').srcdoc;
      return !src.includes(previous);
    }, {mode,previous});
    await (await frame(mode)).waitForLoadState('load');
    await page.waitForTimeout(100);
  };
  const edit = async () => {
    const previous = await token('classic');
    await page.locator('.cm-content').focus();
    await page.keyboard.press('Control+End');
    await page.keyboard.insertText('\n<!-- Cambio de prueba -->');
    await waitReload('classic',previous);
  };
  const html = '<!doctype html><html><body><div style="width:1200px">' + Array.from({length:80}, (_,i) => `<p id="row-${i}" style="margin:0;height:90px">Componente ${i}</p>`).join('\n') + '</div></body></html>';
  await page.locator('#htmlInput').setInputFiles({ name:'documento-largo.html', mimeType:'text/html', buffer:Buffer.from(html) });
  await (await frame('classic')).locator('#row-20').waitFor({state:'attached'});
  await page.locator('#inspectButton').click();
  const editorBox = await editorGeometry();
  await move('classic',140,1700);
  await (await frame('classic')).locator('#row-20').click({position:{x:200,y:20}});
  await page.locator('#inspectorPanel').waitFor();
  assert.deepEqual(await editorGeometry(), editorBox, 'Seleccionar no cambia la geometría del editor');
  assert.equal(await page.locator('#inspectorBody').isVisible(),false);
  await page.locator('#inspectorToggle').click();
  assert.equal(await page.locator('#inspectorBody').isVisible(),true);
  assert.deepEqual(await editorGeometry(), editorBox, 'Expandir detalles no cambia el editor');
  if (process.env.PREVIEW_SCREENSHOT) await page.screenshot({path:process.env.PREVIEW_SCREENSHOT,fullPage:true});
  await page.locator('#closeInspector').click();
  assert.deepEqual(await editorGeometry(), editorBox, 'Cerrar detalles no cambia el editor');

  await move('classic',140,1700);
  await edit();
  assert.deepEqual(await position('classic'),{x:140,y:1700}, 'La edición conserva ambos ejes');
  await edit();
  assert.deepEqual(await position('classic'),{x:140,y:1700}, 'Las ediciones consecutivas conservan el desplazamiento');
  assert.equal(await (await frame('classic')).evaluate(() => document.documentElement.hasAttribute('data-lab-inspect')),true);

  await page.locator('#compareTab').click();
  await move('browser',200,2600);
  await edit();
  assert.deepEqual(await position('classic'),{x:140,y:1700});
  assert.deepEqual(await position('browser'),{x:200,y:2600}, 'Comparar conserva cada vista por separado');
  const previous = await token('classic');
  await page.locator('#refreshButton').click();
  await waitReload('classic',previous);
  assert.deepEqual(await position('browser'),{x:200,y:2600}, 'Actualizar manualmente conserva el desplazamiento');

  await page.locator('#browserTab').click();
  await edit();
  assert.deepEqual(await position('browser'),{x:200,y:2600}, 'Navegador conserva el desplazamiento');
  await page.locator('#classicTab').click();
  assert.deepEqual(await position('classic'),{x:140,y:1700}, 'La vista oculta también conserva su posición');
  await page.locator('#layoutSelect').selectOption('stacked');
  await edit();
  assert.equal((await position('classic')).y,1700, 'La distribución vertical conserva el desplazamiento');

  await page.locator('#htmlInput').setInputFiles({ name:'otro-documento.html', mimeType:'text/html', buffer:Buffer.from(html.replace('Componente','Otro componente')) });
  await (await frame('classic')).locator('#row-0').waitFor({state:'attached'});
  await page.waitForTimeout(200);
  assert.deepEqual(await position('classic'),{x:0,y:0}, 'Abrir otro documento empieza arriba');

  // An image without a reserved height can make the first layout too short.
  let releaseImage;
  let imageGate = Promise.resolve();
  await page.route('https://preview-check.invalid/image.svg', async route => {
    await imageGate;
    await route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="600" height="4000"><rect width="600" height="4000" fill="#e2eee0"/></svg>'});
  });
  await page.locator('#settingsButton').click();
  await page.locator('#remoteImages').check();
  await page.locator('[aria-label="Cerrar ajustes"]').click();
  const imageHtml = '<html><body><img src="https://preview-check.invalid/image.svg"><p>Final de la imagen</p></body></html>';
  await page.locator('#htmlInput').setInputFiles({name:'imagen-lenta.html',mimeType:'text/html',buffer:Buffer.from(imageHtml)});
  await (await frame('classic')).locator('img').waitFor();
  await (await frame('classic')).waitForLoadState('load');
  await move('classic',0,2200);
  imageGate = new Promise(resolve => { releaseImage = resolve; });
  let previousImage = await token('classic');
  await page.locator('.cm-content').focus();
  await page.keyboard.press('Control+End');
  await page.keyboard.insertText('\n<!-- Imagen pendiente -->');
  await page.waitForFunction(previous => !document.getElementById('classicFrame').srcdoc.includes(previous),previousImage);
  await page.waitForTimeout(150);
  releaseImage();
  await (await frame('classic')).waitForLoadState('load');
  await page.waitForTimeout(150);
  assert.equal((await position('classic')).y,2200,'Recupera el desplazamiento al cargar imágenes tardías');

  // New navigation must not be undone by a later image load.
  imageGate = new Promise(resolve => { releaseImage = resolve; });
  previousImage = await token('classic');
  await page.locator('#refreshButton').click();
  await page.waitForFunction(previous => !document.getElementById('classicFrame').srcdoc.includes(previous),previousImage);
  await page.waitForTimeout(150);
  await (await frame('classic')).evaluate(() => window.dispatchEvent(new WheelEvent('wheel')));
  releaseImage();
  await (await frame('classic')).waitForLoadState('load');
  await page.waitForTimeout(150);
  assert.equal((await position('classic')).y,0,'La navegación del usuario tiene prioridad sobre la restauración pendiente');

  await move('classic',0,2200);
  await page.locator('.cm-content').focus();
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('Control+Shift+End');
  await page.keyboard.insertText('<p>Documento acortado</p>');
  await page.waitForTimeout(800);
  assert.equal((await position('classic')).y,0,'Si el documento se acorta, ajusta la posición al límite disponible');
  await page.locator('#newButton').click();
  await page.waitForTimeout(200);
  assert.deepEqual(await position('classic'),{x:0,y:0});
  assert.deepEqual(errors,[]);
  console.log('OK: inspector estable, scroll X/Y, ediciones consecutivas, Comparar, Navegador, vista oculta, distribución vertical, nuevos documentos, imágenes tardías, navegación durante la carga y documentos acortados.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
