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
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.locator('.cm-content').waitFor();
  assert.equal(await page.locator('main .notice,#detailsButton').count(),0,'El aviso se ha retirado del área de trabajo');
  assert.equal(await page.locator('#outlookButton').textContent(),'Descargar Outlook Classic ↗');
  await page.locator('#helpButton').click();
  await page.locator('#helpDialog').waitFor({state:'visible'});
  assert.equal(await page.locator('#helpSearch').evaluate(element => element === document.activeElement),true);
  assert.equal(await page.locator('[data-help-topic]').count(),16);
  assert.equal(await page.locator('[data-help-topic]:visible').count(),16);
  const topicIds = await page.locator('[data-help-topic]').evaluateAll(items => items.map(item => item.id));
  assert.equal(new Set(topicIds).size,16);
  const targets = await page.locator('[data-help-target]').evaluateAll(items => items.map(item => item.dataset.helpTarget));
  for (const id of targets) {
    assert.ok(topicIds.includes(id),'El acceso directo tiene un tema: '+id);
    await page.locator('[data-help-target="'+id+'"]').click();
    assert.equal(await page.locator('#'+id).getAttribute('open'),'');
    assert.equal(await page.locator('#'+id+' > summary').evaluate(element => element === document.activeElement),true);
  }
  for (const [query,id] of [['carpeta','helpProjects'],['tomar edicion','helpEditing'],['cuota compartida','helpAccounts'],['aprobaciones','helpReview'],['autoguardado','helpHistory'],['invitado','helpAccounts']]) {
    await page.locator('#helpSearch').fill(query);
    assert.equal(await page.locator('#'+id).isVisible(),true,'La búsqueda encuentra '+query);
    assert.equal(await page.locator('#'+id).getAttribute('open'),'');
  }
  await page.locator('#helpSearch').fill('sangria');
  assert.equal(await page.locator('#helpEditor').isVisible(),true,'La búsqueda encuentra palabras acentuadas');
  assert.equal(await page.locator('#helpEditor').getAttribute('open'),'');
  assert.equal(await page.locator('#helpCompatibility').isVisible(),false);
  await page.locator('#helpSearch').fill('funcion-inexistente-123');
  assert.equal(await page.locator('#helpEmpty').isVisible(),true);
  assert.equal(await page.locator('[data-help-topic]:visible').count(),0);
  await page.locator('[data-help-target="helpCompatibility"]').click();
  assert.equal(await page.locator('#helpSearch').inputValue(),'');
  assert.equal(await page.locator('#helpCompatibility').isVisible(),true);
  assert.equal(await page.locator('#helpCompatibility').getAttribute('open'),'');
  assert.match(await page.locator('#helpCompatibility').innerText(),/Aproximación, no motor de Word/);
  assert.equal(await page.locator('#helpCompatibility').evaluate(element => {
    const box = element.getBoundingClientRect(), area = document.getElementById('helpContent').getBoundingClientRect();
    return box.top >= area.top - 1 && box.top < area.bottom;
  }),true,'El acceso directo desplaza solo el contenido de la ayuda');
  if (process.env.HELP_SCREENSHOT) {
    await page.locator('#helpDialog').screenshot({path:process.env.HELP_SCREENSHOT});
  }
  await page.locator('#helpSearch').fill('Ctrl Enter');
  assert.equal(await page.locator('#helpShortcuts').isVisible(),true);
  await page.keyboard.press('Escape');
  await page.locator('#helpDialog').waitFor({state:'hidden'});
  assert.equal(await page.locator('#helpButton').evaluate(element => element === document.activeElement),true,'El foco vuelve al botón Ayuda');
  await page.locator('.cm-content').focus(); await page.keyboard.press('F1');
  await page.locator('#helpDialog').waitFor({state:'visible'});
  assert.equal(await page.locator('#helpSearch').inputValue(),'');
  await page.locator('#closeHelp').click();
  assert.equal(await page.locator('.cm-content').evaluate(element => element === document.activeElement),true,'F1 conserva el foco del editor al cerrar');
  await page.locator('#helpButton').click(); await page.mouse.click(2,2);
  await page.locator('#helpDialog').waitFor({state:'hidden'});

  const html = '<html><body><p>Comprobación de correo desde el botón renombrado.</p></body></html>';
  await page.locator('#htmlInput').setInputFiles({name:'ayuda.html',mimeType:'text/html',buffer:Buffer.from(html)});
  await page.locator('#outlookButton').click();
  await page.locator('#outlookDialog').waitFor({state:'visible'});
  await page.waitForFunction(() => !document.getElementById('outlookAvailability').textContent.includes('Comprobando'));
  assert.equal(await page.locator('#nativeOutlookButton').isVisible(),false);
  const pending = page.waitForEvent('download'); await page.locator('#emlButton').click();
  const download = await pending; assert.match(download.suggestedFilename(),/\.eml$/);
  const chunks = [], stream = await download.createReadStream();
  for await (const chunk of stream) chunks.push(chunk);
  assert.match(Buffer.concat(chunks).toString('utf8'),/MIME-Version: 1\.0/);
  await page.locator('#outlookDialog').waitFor({state:'hidden'});
  if (process.env.HELP_MAIN_SCREENSHOT) await page.screenshot({path:process.env.HELP_MAIN_SCREENSHOT});
  for (const width of [900,390]) {
    await page.setViewportSize({width,height:850}); await page.locator('#helpButton').click();
    const box = await page.locator('#helpDialog').boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= 850,'La ayuda cabe en la pantalla');
    assert.equal(await page.locator('#helpDialog').evaluate(element => element.scrollWidth <= element.clientWidth),true);
    await page.locator('[data-help-target="helpShortcuts"]').click();
    assert.equal(await page.locator('#helpContent').evaluate(element => element.scrollWidth <= element.clientWidth),true,'La tabla de atajos cabe en móvil');
    await page.locator('[data-help-target="helpProjects"]').click();
    assert.equal(await page.locator('#helpProjects').evaluate(element => {
      const box = element.getBoundingClientRect(), area = document.getElementById('helpContent').getBoundingClientRect();
      return box.top >= area.top - 1 && box.top < area.bottom;
    }),true,'La guía de proyectos se puede consultar en móvil');
    if (width === 390 && process.env.HELP_MOBILE_SCREENSHOT) await page.locator('#helpDialog').screenshot({path:process.env.HELP_MOBILE_SCREENSHOT});
    await page.locator('#closeHelp').click();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true,'Los botones de la pantalla principal caben en el ancho disponible');
  }
  // The contextual folder explanation must remain accessible and fit its form.
  await page.evaluate(() => document.getElementById('collaborationDialog').showModal());
  assert.equal(await page.locator('#collaborationFolder').getAttribute('aria-describedby'),'collaborationFolderHint');
  assert.equal(await page.locator('#collaborationFolderHint').isVisible(),true);
  assert.match(await page.locator('#collaborationFolderHint').innerText(),/No crea carpetas reales ni cambia los permisos/);
  assert.equal(await page.locator('#collaborationDialog').evaluate(element => element.scrollWidth <= element.clientWidth),true);
  if (process.env.HELP_FOLDER_SCREENSHOT) await page.locator('#collaborationDialog').screenshot({path:process.env.HELP_FOLDER_SCREENSHOT});
  await page.locator('#closeCollaboration').click();
  assert.deepEqual(errors,[]);
  console.log('OK: guía con 16 temas, accesos a funciones actuales, búsqueda sin acentos, foco, F1/Escape, ayuda contextual de carpeta, diseño móvil y descarga .eml.');
} finally {
  await browser?.close(); await new Promise(resolve => server.close(resolve));
}
