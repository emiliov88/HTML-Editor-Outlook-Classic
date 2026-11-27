// Optional browser regression: guides must never cross wrapped source text.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { createServer } from '../server-core.mjs';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const server = createServer({outlookBridge:{available:async () => false}});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
let browser;
try {
  browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome',headless:true});
  const page = await browser.newPage({viewport:{width:1400,height:1100}}), decoder = await browser.newPage();
  const errors = []; page.on('pageerror',error => errors.push(error.message)); page.on('dialog',dialog => dialog.accept());
  await page.goto(`http://127.0.0.1:${server.address().port}`); await page.locator('.cm-content').waitFor();
  await page.locator('#wrapToggle').click();
  const setGuides = async enabled => {
    await page.locator('#structureButton').click();
    await page.locator('#indentGuides').setChecked(enabled);
    await page.locator('[aria-label="Cerrar árbol de tablas"]').click();
    await page.waitForTimeout(80);
  };
  for (const [name,indent] of [['espacios',' '.repeat(32)],['tabuladores','\t'.repeat(8)]]) {
    const source = `<table><tr><td>\n${indent}<p class="texto_footer" style="font:400 12px/16px Arial, Helvetica, sans-serif;color:#606060;text-align:center;margin:0;">De acordo com a <a class="texto_footer" href="https://www.danysoft.com/pt-pt/politica-de-privacidade/" target="_blank" style="font:400 12px/16px Arial, Helvetica, sans-serif;color:#2879FF;text-align:center;text-decoration:none;margin:0;">Política de Privacidade</a> tem o direito de acesso, retificação, cancelamento, limitação, oposição e eliminação dos seus dados pessoais no ficheiro propriedade da Danysoft.</p>\n</td></tr></table>`;
    await page.locator('#htmlInput').setInputFiles({name:`${name}.html`,mimeType:'text/html',buffer:Buffer.from(source)});
    const line = page.locator('.cm-line').filter({hasText:'texto_footer'});
    await line.waitFor();
    await setGuides(true);
    const metrics = await line.evaluate(element => ({height:element.getBoundingClientRect().height,lineHeight:parseFloat(getComputedStyle(element).lineHeight)}));
    assert.ok(metrics.height > metrics.lineHeight * 2,'El caso reproduce una línea larga ajustada');
    const withGuides = (await line.screenshot()).toString('base64');
    if (process.env.INDENT_GUIDES_SCREENSHOT && name === 'espacios') await page.locator('#codeSurface').screenshot({path:process.env.INDENT_GUIDES_SCREENSHOT});
    await setGuides(false);
    const withoutGuides = (await line.screenshot()).toString('base64');
    const difference = await decoder.evaluate(async ({withGuides,withoutGuides,lineHeight}) => {
      const read = async data => {
        const bytes = Uint8Array.from(atob(data),char => char.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes],{type:'image/png'}));
        const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
        const context = canvas.getContext('2d'); context.drawImage(bitmap,0,0); bitmap.close();
        return {width:canvas.width,height:canvas.height,pixels:context.getImageData(0,0,canvas.width,canvas.height).data};
      };
      const a = await read(withGuides), b = await read(withoutGuides);
      if (a.width !== b.width || a.height !== b.height) throw Error('Las guías alteran las medidas de la línea');
      let firstRow = 0, continuation = 0;
      for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) {
        const offset = (y * a.width + x) * 4;
        if (a.pixels.slice(offset,offset + 4).some((value,index) => value !== b.pixels[offset + index])) {
          if (y < Math.ceil(lineHeight)) firstRow++; else continuation++;
        }
      }
      return {firstRow,continuation};
    },{withGuides,withoutGuides,lineHeight:metrics.lineHeight});
    assert.ok(difference.firstRow > 0,`Las guías siguen visibles en la sangría (${name})`);
    assert.equal(difference.continuation,0,`Las guías no atraviesan el texto de continuación (${name})`);
    await setGuides(true);
    await page.locator('#wrapToggle').click();
    assert.equal(await line.evaluate(element => element.getBoundingClientRect().height),metrics.lineHeight,'Sin ajuste se mantiene una fila');
    await page.locator('#wrapToggle').click();
    const pending = page.waitForEvent('download'); await page.locator('#downloadButton').click();
    const stream = await (await pending).createReadStream(), chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    assert.equal(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/,''),source,'Las guías y el ajuste no modifican el documento (la descarga añade su BOM UTF-8 habitual)');
  }
  assert.deepEqual(errors,[]);
  console.log('OK: las guías quedan en la sangría de la primera fila; texto ajustado sin interferencias con espacios y tabuladores; medidas y HTML intactos.');
} finally {
  await browser?.close(); await new Promise(resolve => server.close(resolve));
}
