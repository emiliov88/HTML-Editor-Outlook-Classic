// Optional browser checks; see README.txt for Playwright setup.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { createServer } from '../server-core.mjs';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const server = createServer({outlookBridge:{available:async () => false}});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
let browser;
try {
  browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome',headless:true});
  const page = await browser.newPage({viewport:{width:1600,height:1100}});
  const errors = []; page.on('pageerror',error => errors.push(error.message));
  page.on('dialog',dialog => dialog.accept());
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.locator('.cm-content').waitFor();
  const lines = [
    '<html>',
    '<head><style>p { color: #333; }</style></head>',
    '<body>',
    '<div style="height:1800px">Inicio</div>',
    '<table id="outer" width="560">',
    '  <tr><td>',
    '    <p id="first">Texto repetido</p>',
    '    <table id="inner" width="500">',
    '      <tr><td id="cell">',
    '        <p id="target">Descubra <strong id="bold">IA</strong></p>',
    '        <img id="picture" width="80" height="60" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=">',
    '      </td></tr>',
    '    </table>',
    '    <p id="second">Texto repetido</p>',
    '    <!--[if mso]><p id="mso">Solo Classic</p><![endif]-->',
    '    <!--[if !mso]><!--><p id="web">Solo Web</p><!--<![endif]-->',
    '  </td></tr>',
    '</table>',
    '<div style="height:1700px">Final</div>',
    '</body>',
    '</html>'
  ];
  const html = lines.join('\n');
  await page.locator('#htmlInput').setInputFiles({name:'seleccion-inversa.html',mimeType:'text/html',buffer:Buffer.from(lines.join('\r\n'))});
  const frame = async mode => (await page.locator(`#${mode}Frame`).elementHandle()).contentFrame();
  await (await frame('classic')).locator('#target').waitFor({state:'attached'});
  const sourceSelect = async (needle,length = 0) => {
    const at = html.indexOf(needle); assert.ok(at >= 0,needle);
    const prefix = html.slice(0,at), row = prefix.split('\n').length - 1, column = at - (html.lastIndexOf('\n',at - 1) + 1);
    await page.locator('.cm-content').focus(); await page.keyboard.press('Control+Home');
    for (let i = 0; i < row; i++) await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Home'); await page.keyboard.press('Home');
    for (let i = 0; i < column; i++) await page.keyboard.press('ArrowRight');
    for (let i = 0; i < length; i++) await page.keyboard.press('Shift+ArrowRight');
    await page.waitForTimeout(160);
  };
  const selected = async mode => (await frame(mode)).evaluate(() => document.querySelector('[data-lab-selected]')?.id || null);
  const codeFocused = () => page.locator('.cm-content').evaluate(element => element === document.activeElement);
  const top = await page.evaluate(() => scrollY);
  assert.equal(await page.locator('#inspectButton').getAttribute('aria-pressed'),'false');
  await sourceSelect('id="inner"');
  assert.equal(await selected('classic'),'inner','El cursor en un atributo selecciona su tabla sin activar las guías');
  assert.equal(await codeFocused(),true);
  assert.equal(await page.evaluate(() => scrollY),top,'La página no se desplaza al revelar el componente');
  assert.ok(await (await frame('classic')).evaluate(() => scrollY > 1000),'La vista se desplaza hasta la tabla');
  await sourceSelect('Descubra',8);
  assert.equal(await selected('classic'),'target');
  assert.equal(await page.evaluate(() => getSelection().toString()),'Descubra','La respuesta de la vista no modifica la selección de código');
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => getSelection().toString()),'Descubra');
  const targetBox = await (await frame('classic')).locator('#target').boundingBox(), stageBox = await page.locator('#previewStage').boundingBox();
  assert.ok(targetBox.y >= stageBox.y && targetBox.y + targetBox.height <= stageBox.y + stageBox.height,'El texto queda visible dentro del área de vista previa');
  await sourceSelect('IA</strong>'); assert.equal(await selected('classic'),'bold');
  await sourceSelect('id="picture"'); assert.equal(await selected('classic'),'picture');
  await sourceSelect('</table>'); assert.equal(await selected('classic'),'inner','El cierre corresponde a la tabla anidada');
  await sourceSelect('id="second"'); assert.equal(await selected('classic'),'second','Distingue párrafos con el mismo texto');

  await sourceSelect('<table id="inner"');
  await page.keyboard.press('Home');
  for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+End'); await page.waitForTimeout(160);
  assert.equal(await selected('classic'),'inner','Seleccionar el bloque completo conserva la tabla contenedora');
  await sourceSelect('color:'); assert.equal(await selected('classic'),null,'Los estilos no señalan un elemento equivocado');
  await page.locator('#compareTab').click();
  await sourceSelect('Descubra');
  assert.equal(await selected('classic'),'target'); assert.equal(await selected('browser'),'target');
  await sourceSelect('Solo Classic');
  assert.equal(await selected('classic'),'mso'); assert.equal(await selected('browser'),null);
  await sourceSelect('Solo Web');
  assert.equal(await selected('classic'),null); assert.equal(await selected('browser'),'web');
  await page.locator('#browserTab').click();
  await sourceSelect('Descubra',8); assert.equal(await selected('browser'),'target');
  await page.locator('#settingsButton').click(); await page.locator('#zoom').selectOption('1.25');
  await page.locator('[aria-label="Cerrar ajustes"]').click();
  await sourceSelect('id="picture"');
  const zoomedBox = await (await frame('browser')).locator('#picture').boundingBox(), zoomedStage = await page.locator('#previewStage').boundingBox();
  assert.ok(zoomedBox.y >= zoomedStage.y && zoomedBox.y + zoomedBox.height <= zoomedStage.y + zoomedStage.height,'El desplazamiento también tiene en cuenta el zoom');
  await page.locator('#settingsButton').click(); await page.locator('#zoom').selectOption('1');
  await page.locator('[aria-label="Cerrar ajustes"]').click();

  await page.locator('#inspectButton').click();
  await (await frame('browser')).locator('#first').click();
  assert.equal(await selected('browser'),'first','La selección desde la vista sigue funcionando');
  assert.equal(await page.evaluate(() => getSelection().toString()),'Texto repetido');
  await page.waitForTimeout(250);
  assert.equal(await selected('browser'),'first','No hay bucles entre vista y código');
  await page.locator('#inspectButton').click();
  await page.locator('#visualButton').click();
  await (await frame('browser')).waitForFunction(() => document.querySelector('lab-edit[contenteditable]'));
  await sourceSelect('Descubra',8);
  assert.equal(await selected('browser'),'target','Seleccionar código termina la edición visual y revela el componente');
  assert.equal(await page.locator('#visualButton').getAttribute('aria-pressed'),'false');
  await (await frame('browser')).evaluate(() => scrollTo(0,0));
  await page.locator('#previewStage').evaluate(element => element.scrollTo(0,0));
  await page.waitForTimeout(100);
  const beforeRefresh = await (await frame('browser')).evaluate(() => JSON.parse(document.querySelector('script[data-config]').dataset.config).token);
  await page.locator('#refreshButton').click();
  await page.waitForFunction(token => !document.getElementById('browserFrame').srcdoc.includes(token),beforeRefresh);
  await (await frame('browser')).waitForLoadState('load'); await page.waitForTimeout(100);
  assert.equal(await (await frame('browser')).evaluate(() => scrollY),0,'Actualizar no vuelve a desplazar hacia una selección antigua');
  await sourceSelect('Descubra',8);
  await page.keyboard.insertText('Descubra más');
  await page.waitForTimeout(800);
  assert.equal(await selected('browser'),'target','Recalcula las posiciones después de editar');
  assert.equal(await codeFocused(),true);
  const position = await (await frame('browser')).evaluate(() => scrollY);
  await page.keyboard.insertText(' contenido'); await page.waitForTimeout(800);
  assert.equal(await (await frame('browser')).evaluate(() => scrollY),position,'Escribir conserva la posición de la vista');
  if (process.env.SOURCE_SELECTION_SCREENSHOT) await page.locator('.workspace').screenshot({path:process.env.SOURCE_SELECTION_SCREENSHOT});
  await page.locator('#htmlInput').setInputFiles({name:'otro.html',mimeType:'text/html',buffer:Buffer.from('<p>Otro documento</p>')});
  await (await frame('browser')).getByText('Otro documento').waitFor();
  assert.equal(await selected('browser'),null,'Un documento nuevo no conserva selecciones antiguas');
  assert.deepEqual(errors,[]);
  console.log('OK: código → vista sin activar guías, cursor/texto/imagen/tablas/cierres, scroll y foco, selección íntegra, Comparar y MSO, sincronización inversa sin bucles, edición y documentos nuevos.');
} finally {
  await browser?.close(); await new Promise(resolve => server.close(resolve));
}
