export const PREFERENCES_KEY = 'classic-lab.preferences.v1';
export const DEFAULT_FORMAT_OPTIONS = Object.freeze({formatIndent:'2',formatAttributes:false,formatLineLength:0,formatBlankLines:false});
export function normalizeFormatOptions(value = {}) {
  return {
    formatIndent:['2','4','tabs'].includes(value?.formatIndent) ? value.formatIndent : '2',
    formatAttributes:typeof value?.formatAttributes === 'boolean' ? value.formatAttributes : false,
    formatLineLength:[0,100,120].includes(value?.formatLineLength) ? value.formatLineLength : 0,
    formatBlankLines:typeof value?.formatBlankLines === 'boolean' ? value.formatBlankLines : false
  };
}
export const DEFAULT_PREFERENCES = Object.freeze({
  fitPanelWidth:false, remoteImages:false, viewportWidth:640, viewportHeight:780,
  zoom:1, mode:'classic', device:'desktop', landscape:false, layout:'columns',
  editorWidth:50, wrapLines:false, indentGuides:true, ...DEFAULT_FORMAT_OPTIONS
});

export function normalizePreferences(value) {
  const result = {...DEFAULT_PREFERENCES};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return result;
  for (const key of ['fitPanelWidth','remoteImages','landscape','wrapLines','indentGuides']) if (typeof value[key] === 'boolean') result[key] = value[key];
  for (const [key,min,max] of [['viewportWidth',320,1600],['viewportHeight',320,1600],['editorWidth',22,72]]) {
    if (typeof value[key] === 'number' && Number.isFinite(value[key])) result[key] = Math.max(min,Math.min(max,Math.round(value[key])));
  }
  for (const [key,choices] of Object.entries({zoom:[0.75,1,1.25],mode:['classic','browser','compare'],device:['desktop','compact','mobile','large','tablet','custom'],layout:['columns','stacked']})) {
    if (choices.includes(value[key])) result[key] = value[key];
  }
  return {...result,...normalizeFormatOptions(value)};
}

export function loadPreferences(storage) {
  try { return normalizePreferences(JSON.parse((storage ?? globalThis.localStorage)?.getItem(PREFERENCES_KEY) || 'null')); }
  catch { return {...DEFAULT_PREFERENCES}; }
}

export function savePreferences(value, storage) {
  try { const target = storage ?? globalThis.localStorage; if (!target) return false; target.setItem(PREFERENCES_KEY,JSON.stringify(normalizePreferences(value))); return true; }
  catch { return false; }
}
