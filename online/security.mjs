import { scrypt, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
const derive = promisify(scrypt);
const options = {N:32768,r:8,p:1,maxmem:64 * 1024 * 1024};
export const opaqueToken = () => randomBytes(32).toString('hex');
export const digest = value => createHash('sha256').update(value).digest('hex');
export function fail(status, message) { return Object.assign(Error(message), {status}); }
export function passwordPolicy(password) {
  if (typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password) > 256) throw fail(400,'La contraseña debe tener al menos 12 caracteres y un máximo de 256 bytes.');
}
export async function hashPassword(password) {
  passwordPolicy(password);
  const salt = randomBytes(16).toString('hex');
  const key = await derive(password,salt,64,options);
  return `scrypt$${salt}$${key.toString('hex')}`;
}
export async function verifyPassword(password, encoded) {
  if (typeof password !== 'string' || Buffer.byteLength(password) > 256) return false;
  const [,salt,hex] = String(encoded || '').split('$');
  // Still perform the expensive derivation for unknown users.
  const key = await derive(password,salt || '00000000000000000000000000000000',64,options);
  const expected = Buffer.from(hex || '00'.repeat(64),'hex');
  return expected.length === key.length && timingSafeEqual(key,expected) && Boolean(salt);
}
export function normalizedEmail(value) {
  if (typeof value !== 'string') throw fail(400,'Introduce un correo válido.');
  const email = value.trim().toLowerCase();
  if (email.length > 190 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail(400,'Introduce un correo válido.');
  return email;
}
export function cleanName(value, fallback = 'Sin título', max = 160) {
  if (value !== undefined && typeof value !== 'string') throw fail(400,'Nombre no válido.');
  const name = (value || '').trim() || fallback;
  if (name.length > max || /[\x00-\x1f]/.test(name)) throw fail(400,`El nombre admite hasta ${max} caracteres.`);
  return name;
}
export function validateDocument(input) {
  if (!input || typeof input.html !== 'string' || Buffer.byteLength(input.html) > 2 * 1024 * 1024) throw fail(400,'El HTML debe tener un máximo de 2 MB.');
  if (input.assets!==undefined && (!Array.isArray(input.assets)||input.assets.length)) throw fail(400,'No se almacenan imágenes. Utiliza URL externas en el HTML.');
  validateRemoteImages(input.html);
  if (input.basePath !== undefined && (typeof input.basePath !== 'string' || input.basePath.length > 1024)) throw fail(400,'Ruta del documento no válida.');
  return { name:cleanName(input.name), fileName:cleanName(input.fileName,'documento.html',190), html:input.html,
    basePath:input.basePath || '', encoding:cleanName(input.encoding,'UTF-8',40) };
}
export function validateRemoteImages(html) {
  const decode=value=>value.replace(/&#(x[a-f\d]+|\d+);?|&(amp|colon|Tab|NewLine);/gi,(all,numeric,named)=>{
    if(named)return {amp:'&',colon:':',tab:'\t',newline:'\n'}[named.toLowerCase()];
    const point=numeric[0].toLowerCase()==='x'?parseInt(numeric.slice(1),16):Number(numeric);
    return point>0&&point<=0x10ffff?String.fromCodePoint(point):'';
  });
  const remote=value=>{
    const text=decode(value).trim();if(!text||text.startsWith('#'))return;
    try {const url=new URL(text.startsWith('//')?'https:'+text:text);if(['http:','https:'].includes(url.protocol)&&url.hostname)return;}catch{}
    throw fail(400,'Las imágenes deben usar URL externas http:// o https://. No se guardan imágenes locales, CID, data: ni blob:.');
  };
  const css=text=>{for(const match of text.matchAll(/url\(\s*(?:"([^"\n]*)"|'([^'\n]*)'|([^)]*?))\s*\)/gi))remote(match[1]??match[2]??match[3]??'');};
  if(/data\s*:\s*image\//i.test(decode(html)))throw fail(400,'Las imágenes deben usar URL externas. No se guardan imágenes incrustadas en el HTML.');
  // Include VML/MSO branches, but ignore ordinary explanatory comments.
  const source=html.replace(/<!--(?!\[if\b|<!\[endif\b)[\s\S]*?-->/gi,'');
  for(const tag of source.matchAll(/<([a-z][\w:-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi)){
    for(const attr of tag[2].matchAll(/(?:^|\s)([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g)){
      const name=attr[1].toLowerCase(),value=attr[2]??attr[3]??attr[4]??'';
      if(name==='background'||(name==='src'&&/^(?:img|v:fill|v:imagedata)$/i.test(tag[1])))remote(value);
      if(/^(?:href|xlink:href)$/.test(name)&&/^image$/i.test(tag[1]))remote(value);
      if(name==='srcset'&&/^(?:img|source)$/i.test(tag[1]))for(const candidate of value.split(','))remote(candidate.trim().split(/\s+/)[0]);
      if(name==='style')css(decode(value));
    }
  }
  for(const style of source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi))css(style[1]);
}
