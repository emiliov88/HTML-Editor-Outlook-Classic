import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const here = path.dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] || path.resolve(here, '../public/editor-vendor.js');
const result = await build({ entryPoints:[path.join(here,'vendor-entry.js')], bundle:true, format:'esm', target:'es2022', outfile:out, minify:true, legalComments:'eof', metafile:true });
const packages = new Set();
for (const input of Object.keys(result.metafile.inputs)) {
  const match = input.replaceAll('\\','/').match(/node_modules\/((?:@[^/]+\/)?[^/]+)/);
  if (match) packages.add(match[1]);
}
let licenses = 'Bibliotecas incluidas en editor-vendor.js\nGenerado desde editor-src/package-lock.json.\n\n';
for (const name of [...packages].sort()) {
  const root = path.join(here,'node_modules',name), metadata = JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
  let license = '';
  for (const file of ['LICENSE','LICENSE.txt','LICENSE.md']) { try { license = await readFile(path.join(root,file),'utf8'); break; } catch {} }
  licenses += `${name} ${metadata.version}\n${license || metadata.license || 'Consultar paquete original'}\n\n`;
}
await writeFile(path.join(path.dirname(out),'editor-licenses.txt'),licenses);
console.log(`Editor compilado: ${out}`);
