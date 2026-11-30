import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

const envFile = new URL('../.env', import.meta.url);
if (existsSync(envFile)) loadEnvFile(envFile);

export function onlineConfig(env = process.env) {
  const enabled = env.ONLINE_MODE === 'required' || ['DB_NAME','DB_USER','DB_PASSWORD','DB_HOST'].some(key => env[key] !== undefined);
  if (env.ONLINE_MODE === 'off') return { enabled:false };
  if (!enabled) return { enabled:false };
  const missing = ['DB_NAME','DB_USER','DB_PASSWORD','APP_ORIGIN'].filter(key => !env[key]);
  if (missing.length) throw Error(`Faltan variables de configuración: ${missing.join(', ')}`);
  const origin = new URL(env.APP_ORIGIN);
  if (origin.origin !== env.APP_ORIGIN || !['http:','https:'].includes(origin.protocol)
      || (origin.protocol === 'http:' && !['localhost','127.0.0.1','[::1]'].includes(origin.hostname))) {
    throw Error('APP_ORIGIN debe ser el origen HTTPS exacto, sin barra final (HTTP solo en localhost).');
  }
  const storageMB = Number(env.USER_STORAGE_MB || 250);
  const port = Number(env.DB_PORT || 3306);
  const versionMinutes = Number(env.AUTO_VERSION_MINUTES || 5);
  if (!Number.isInteger(versionMinutes) || versionMinutes < 1 || versionMinutes > 1440) throw Error('AUTO_VERSION_MINUTES debe estar entre 1 y 1440.');
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !Number.isInteger(storageMB) || storageMB < 10 || storageMB > 10000) throw Error('DB_PORT o USER_STORAGE_MB no válido.');
  return { enabled:true, origin:origin.origin, secure:origin.protocol === 'https:', storageBytes:storageMB * 1024 * 1024,
    historyIntervalMs:versionMinutes * 60000,
    autoMigrate:env.DB_AUTO_MIGRATE === 'true', setupToken:env.SETUP_TOKEN || '',
    database:{ host:env.DB_HOST || '127.0.0.1', port, user:env.DB_USER, password:env.DB_PASSWORD,
      database:env.DB_NAME, charset:'utf8mb4', timezone:'Z', dateStrings:true,
      connectionLimit:5, waitForConnections:true, queueLimit:25, connectTimeout:10000,
      ...(env.DB_SSL === 'true' ? {ssl:{rejectUnauthorized:true}} : {}) } };
}
