import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const entry = new URL('../server.mjs', import.meta.url);

async function verifyStartup(t, args) {
  const child = spawn(process.execPath, args, { cwd:tmpdir(), env:{ ...process.env, HOST:'127.0.0.1', PORT:'0' }, stdio:['ignore','pipe','pipe'] });
  let output = ''; let errors = '';
  child.stderr.on('data', chunk => { errors += chunk; });
  t.after(async () => { if (child.exitCode === null) { const exited = once(child, 'exit'); child.kill(); await exited; } });
  const url = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('listen() no se llamó en menos de 3 segundos. ' + errors)), 2900);
    child.stdout.on('data', chunk => {
      output += chunk;
      const match = output.match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) { clearTimeout(timeout); resolve(match[0]); }
    });
    child.once('error', error => { clearTimeout(timeout); reject(error); });
    child.once('exit', code => { clearTimeout(timeout); reject(Error(`El servidor terminó antes de escuchar (${code}): ${errors}`)); });
  });
  assert.deepEqual(await (await fetch(url + '/health')).json(), { status:'ok' });
  assert.equal((await fetch(url)).status, 200);
}

test('server.mjs inicia al ejecutarse directamente fuera de la carpeta del proyecto', { timeout:7000 }, async t => {
  await verifyStartup(t, [fileURLToPath(entry)]);
});
test('server.mjs llama a listen() al ser importado por un cargador de hosting', { timeout:7000 }, async t => {
  await verifyStartup(t, ['--input-type=module', '-e', `await import(${JSON.stringify(entry.href)})`]);
});
test('app.cjs también arranca cuando el hosting lo carga con require()', { timeout:7000 }, async t => {
  const alternative = fileURLToPath(new URL('../app.cjs', import.meta.url));
  await verifyStartup(t, ['-e', `require(${JSON.stringify(alternative)})`]);
});
