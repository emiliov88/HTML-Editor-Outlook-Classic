// Keep frequent recovery writes separate from the much slower version history.
export const DEFAULT_VERSION_INTERVAL = 5 * 60000;
export function saveDelay({now,lastSave,pendingSince,lastChange,quiet=3000,minimum=15000,maximum=30000}) {
  return Math.max(0,Math.min(Math.max(lastChange+quiet,lastSave+minimum),pendingSince+maximum)-now);
}
