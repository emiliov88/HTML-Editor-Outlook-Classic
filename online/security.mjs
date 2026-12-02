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
  if (input.assets!==undefined && (!Array.isArray(input.assets)||input.assets.length)) throw fail(400,'No se suben archivos de imágenes. Guarda únicamente el HTML con sus referencias.');
  if (input.basePath !== undefined && (typeof input.basePath !== 'string' || input.basePath.length > 1024)) throw fail(400,'Ruta del documento no válida.');
  return { name:cleanName(input.name), fileName:cleanName(input.fileName,'documento.html',190), html:input.html,
    basePath:input.basePath || '', encoding:cleanName(input.encoding,'UTF-8',40) };
}
