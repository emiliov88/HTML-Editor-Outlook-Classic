import { execFile, spawn } from 'node:child_process';
import { access, writeFile, unlink } from 'node:fs/promises';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const exec = promisify(execFile);
export function isLoopback(address) { return ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(address); }
export function isLocalDesktopRequest(req, serverAddress) {
  if (!isLoopback(serverAddress?.address) || !isLoopback(req.socket.remoteAddress)) return false;
  try { return ['127.0.0.1','localhost','[::1]'].includes(new URL(`http://${req.headers.host}`).hostname); } catch { return false; }
}
export function isAllowedOutlookPost(req, serverAddress) {
  return isLocalDesktopRequest(req, serverAddress)
    && req.headers.origin === `http://${req.headers.host}`
    && req.headers['content-type']?.split(';')[0].trim() === 'message/rfc822'
    && (!req.headers['sec-fetch-site'] || req.headers['sec-fetch-site'] === 'same-origin');
}

async function locateOutlook() {
  if (process.platform !== 'win32') return null;
  const keys = [
    'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\OUTLOOK.EXE',
    'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\App Paths\\OUTLOOK.EXE',
    'HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\OUTLOOK.EXE'
  ];
  const results = await Promise.allSettled(keys.map(key => exec(path.win32.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe'), ['query', key, '/ve'], { timeout:3000, windowsHide:true })));
  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    let candidate = result.value.stdout.match(/\bREG_(?:EXPAND_)?SZ\s+([^\r\n]+)/)?.[1]?.trim().replace(/^"|"$/g, '');
    if (!candidate) continue;
    candidate = candidate.replace(/%([^%]+)%/g, (all, name) => process.env[name] || all);
    if (path.win32.basename(candidate).toUpperCase() !== 'OUTLOOK.EXE') continue;
    try { await access(candidate); return candidate; } catch { /* Try another registration. */ }
  }
  return null;
}

export function createOutlookBridge() {
  let detected;
  async function executable() { if (!detected) detected = locateOutlook(); return detected; }
  return {
    async available() { return Boolean(await executable()); },
    async open(bytes) {
      const outlook = await executable(); if (!outlook) throw Error('Outlook Classic no está disponible en este equipo.');
      const file = path.join(tmpdir(), `visor-outlook-${randomUUID()}.eml`);
      await writeFile(file, bytes, { flag:'wx', mode:0o600 });
      try {
        const child = spawn(outlook, ['/eml', file], { detached:true, stdio:'ignore', windowsHide:false });
        await new Promise((resolve, reject) => { child.once('spawn', resolve); child.once('error', reject); });
        child.unref();
      } catch (error) { await unlink(file).catch(() => {}); throw error; }
      // Keep the file while Outlook reads it; remove only this generated file.
      setTimeout(() => unlink(file).catch(() => {}), 60 * 60 * 1000).unref();
    }
  };
}
