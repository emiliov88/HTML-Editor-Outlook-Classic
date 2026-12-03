// An explicit, small MSO condition interpreter. Never execute document code.
export function evaluateCondition(condition, mode = 'classic', version = 16) {
  const text = condition.trim().toLowerCase();
  const tokens = text.match(/gte|lte|gt|lt|mso|ie\d*|true|false|\d+|[!&|()]/g) || [];
  if (tokens.join('') !== text.replace(/\s+/g, '')) return false;
  let cursor = 0;
  function atom() {
    const token = tokens[cursor++];
    if (token === '!') return !atom();
    if (token === '(') { const value = or(); if (tokens[cursor++] !== ')') throw Error('condition'); return value; }
    if (['gte', 'lte', 'gt', 'lt'].includes(token)) {
      if (tokens[cursor++] !== 'mso' || !/^\d+$/.test(tokens[cursor] || '')) throw Error('condition');
      const target = Number(tokens[cursor++]);
      if (mode !== 'classic') return false;
      return ({ gte: version >= target, lte: version <= target, gt: version > target, lt: version < target })[token];
    }
    if (token === 'mso') {
      let matches = true;
      if (/^\d+$/.test(tokens[cursor] || '')) matches = Number(tokens[cursor++]) === version;
      return mode === 'classic' && matches;
    }
    if (token === 'true') return true;
    if (token === 'false' || /^ie\d*$/.test(token || '')) return false;
    throw Error('condition');
  }
  function and() { let value = atom(); while (tokens[cursor] === '&') { cursor++; const right = atom(); value = value && right; } return value; }
  function or() { let value = and(); while (tokens[cursor] === '|') { cursor++; const right = and(); value = value || right; } return value; }
  try { const result = or(); return cursor === tokens.length && result; } catch { return false; }
}

export function processConditionals(html, mode = 'classic', version = 16) {
  const marker = /<!--\s*\[if\s+([^\]]+)\]\s*>(?:\s*<!--\s*>)?|<!\s*\[if\s+([^\]]+)\]\s*>|<!--\s*<!\s*\[endif\]\s*-->|<!\s*\[endif\]\s*(?:--\s*)?>/gi;
  const stack = []; let output = ''; let previous = 0;
  for (const match of html.matchAll(marker)) {
    if (stack.every(Boolean)) output += html.slice(previous, match.index);
    if (match[1] || match[2]) stack.push(evaluateCondition(match[1] || match[2], mode, version));
    else if (stack.length) stack.pop();
    previous = match.index + match[0].length;
  }
  if (stack.every(Boolean)) output += html.slice(previous);
  return output;
}

export function decodeHtml(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (data[0] === 0xff && data[1] === 0xfe) return { text: new TextDecoder('utf-16le').decode(data), encoding: 'UTF-16 LE' };
  if (data[0] === 0xfe && data[1] === 0xff) return { text: new TextDecoder('utf-16be').decode(data), encoding: 'UTF-16 BE' };
  if (data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf) return { text: new TextDecoder('utf-8').decode(data), encoding: 'UTF-8' };
  const head = new TextDecoder('windows-1252').decode(data.slice(0, 8192));
  const declared = head.match(/<meta\b[^>]*charset\s*=\s*["'\s]*([\w-]+)/i)?.[1];
  const decodeLegacy = decoder => {
    const result = decoder.decode(data);
    // Some minimal Node/ICU distributions expose the C1 bytes unchanged.
    // Normalize Windows-1252 consistently with browser TextDecoder behavior.
    if (decoder.encoding !== 'windows-1252') return result;
    const c1 = ['€','\u0081','‚','ƒ','„','…','†','‡','ˆ','‰','Š','‹','Œ','\u008d','Ž','\u008f','\u0090','‘','’','“','”','•','–','—','˜','™','š','›','œ','\u009d','ž','Ÿ'];
    return result.replace(/[\u0080-\u009f]/g, char => c1[char.charCodeAt(0) - 0x80]);
  };
  if (declared) {
    try { const decoder = new TextDecoder(declared); return { text: decodeLegacy(decoder), encoding: decoder.encoding.toUpperCase() }; } catch { /* Detect the encoding below. */ }
  }
  try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(data), encoding: 'UTF-8' }; }
  catch { return { text: decodeLegacy(new TextDecoder('windows-1252')), encoding: 'WINDOWS-1252' }; }
}

const rules = [
  { id:'layout', severity:'risk', pattern:/\bdisplay\s*:\s*(?:inline-)?(?:flex|grid)\b/gi, title:'Distribución con Flexbox o Grid', description:'Classic puede perder la distribución de estas columnas o bloques.', tip:'Usa tablas de presentación para las estructuras esenciales.' },
  { id:'corners', severity:'risk', pattern:/\bborder(?:-(?:top|bottom)-(?:left|right))?-radius\s*:/gi, title:'Esquinas redondeadas', description:'El redondeado CSS no se reproduce de forma fiable en Classic.', tip:'La aproximación omite este estilo. Revisa el botón o contenedor en Outlook real.' },
  { id:'shadow', severity:'risk', pattern:/\b(?:box|text)-shadow\s*:/gi, title:'Sombras decorativas', description:'Estas sombras pueden desaparecer al mostrar el correo.', tip:'Evita depender de una sombra para separar o hacer legible el contenido.' },
  { id:'paragraph-padding', severity:'risk', pattern:/<(?:h[1-6]|p)\b[^>]*\bstyle\s*=\s*["'][^"']*?\bpadding(?:-(?:top|right|bottom|left|block(?:-start|-end)?|inline(?:-start|-end)?))?\s*:\s*[^;"']*[1-9][^;"']*/gi, title:'Relleno en títulos o párrafos', description:'Word puede omitir el padding de estos elementos. Classic lo omite; Navegador lo conserva.', tip:'Para un espaciado más estable en Outlook, coloca el padding en la celda de tabla que contiene el texto.' },
  { id:'background', severity:'risk', pattern:/\bbackground(?:-image)?\s*:[^;}]*?(?:url\s*\(|(?:linear|radial)-gradient\s*\()/gi, title:'Fondos CSS con imagen o degradado', description:'Los fondos en Classic tienen limitaciones y suelen requerir una alternativa VML.', tip:'La aproximación omite fondos CSS. Elige también un color de fondo legible.' },
  { id:'media', severity:'risk', pattern:/@media\b/gi, title:'Media queries', description:'No debes contar con que estas reglas adapten el correo en Classic.', tip:'Esta aproximación las omite; el modo Navegador sí las interpreta.' },
  { id:'font', severity:'risk', pattern:/@font-face\b/gi, title:'Fuentes web', description:'La fuente puede sustituirse por una tipografía del sistema.', tip:'Define una cadena de fuentes alternativas. El visor no descarga fuentes externas.' },
  { id:'position', severity:'risk', pattern:/\bposition\s*:\s*(?:absolute|fixed|sticky)/gi, title:'Elementos posicionados', description:'El posicionamiento web puede alterar el orden y la superposición en Word.', tip:'Esta aproximación omite position. Revisa el flujo del contenido.' },
  { id:'variables', severity:'risk', pattern:/\bvar\s*\(/gi, title:'Variables CSS', description:'Las variables CSS pueden dejar colores y tamaños sin resolver.', tip:'Usa valores explícitos o alternativas compatibles con correo.' },
  { id:'vml', severity:'risk', pattern:/<v:[a-z]+\b/gi, title:'Hay contenido VML', description:'Classic aproxima fondos v:rect con v:fill de tipo tile o frame dentro de celdas de tabla.', tip:'Las demás figuras y opciones avanzadas necesitan Outlook real. Para fondos remotos, activa Imágenes remotas.' },
  { id:'external-css', severity:'risk', pattern:/<link\b[^>]*\brel\s*=\s*["']?stylesheet/gi, title:'Hoja de estilos externa', description:'El visor bloquea hojas externas y muchos correos no las incorporan.', tip:'Incluye los estilos en el documento o en los propios elementos.' },
  { id:'relative', severity:'info', pattern:/\b(?:src|background)\s*=\s*["'](?!https?:|data:|cid:|\/\/|#|file:)[^"']+["']/gi, title:'Recursos con rutas locales', description:'El navegador necesita que selecciones los archivos de esas imágenes.', tip:'Pulsa Añadir carpeta y selecciona la carpeta del HTML con sus recursos.' },
  { id:'remote', severity:'info', pattern:/(?:\b(?:src|background)\s*=\s*["']|url\s*\(\s*["']?)(?:https?:)?\/\//gi, title:'Imágenes de servidores externos', description:'Están bloqueadas por defecto para evitar solicitudes externas.', tip:'Activa Imágenes remotas solo si quieres cargarlas desde su servidor.' },
  { id:'cid', severity:'risk', pattern:/\bcid:/gi, title:'Referencias a adjuntos CID', description:'Un HTML aislado no contiene los adjuntos originales del correo.', tip:'Sustituye el CID por una imagen local o revisa el mensaje original en Outlook.' },
  { id:'mso', severity:'info', pattern:/<!--\s*\[if\s+[^\]]*mso[^\]]*\]/gi, title:'Condicionales de Outlook', description:'El documento contiene ramas específicas de Microsoft Office.', tip:'Classic selecciona las ramas MSO 16. Navegador muestra las ramas alternativas.' },
  { id:'mso-css', severity:'info', pattern:/\bmso-[\w-]+\s*:/gi, title:'Propiedades específicas mso-*', description:'Estas instrucciones están destinadas al motor de Word.', tip:'El navegador no las interpreta; su efecto exacto necesita una prueba en Outlook.' },
  { id:'active', severity:'risk', pattern:/<(?:script|iframe|object|embed|form|input|button|video|audio)\b/gi, title:'Contenido activo o interactivo', description:'Estos elementos no forman parte de una vista de correo segura y fiable.', tip:'El visor los elimina de la previsualización. El código fuente se conserva.' },
  { id:'svg', severity:'risk', pattern:/<svg\b|\bsrc\s*=\s*["'][^"']*\.svg(?:[?#][^"']*)?["']/gi, title:'Imagen SVG', description:'El soporte puede diferir entre el navegador y Outlook Classic.', tip:'Para elementos esenciales, prepara una alternativa PNG o JPEG.' }
];

export function auditHtml(html) {
  return rules.flatMap(({ pattern, ...rule }) => {
    pattern.lastIndex = 0;
    const matches = Array.from(html.matchAll(pattern));
    return matches.length ? [{ ...rule, count: matches.length, line: html.slice(0, matches[0].index).split('\n').length }] : [];
  });
}

export function normalizeAssetPath(value) {
  let decoded;
  try { decoded = decodeURIComponent(value.split(/[?#]/, 1)[0]); } catch { decoded = value; }
  const parts = decoded.replace(/\\/g, '/').replace(/^\.\//, '').split('/');
  const result = [];
  for (const part of parts) { if (!part || part === '.') continue; if (part === '..') result.pop(); else result.push(part); }
  return result.join('/');
}

export const DEVICE_PRESETS = Object.freeze({
  desktop:{ width:640, height:780 }, compact:{ width:360, height:740 },
  mobile:{ width:390, height:844 }, large:{ width:430, height:932 },
  tablet:{ width:768, height:1024 }
});
export function deviceViewport(profile, landscape = false) {
  const preset = DEVICE_PRESETS[profile];
  if (!preset) return null;
  return landscape ? { width:preset.height, height:preset.width } : { ...preset };
}
export function clampViewport(value, fallback) {
  const number = Number(value);
  return Math.min(1600, Math.max(320, Math.round(Number.isFinite(number) && number > 0 ? number : fallback)));
}

// Basic VML fills only. Repetition/stretching follows the documented tile and
// frame types; complex shapes, cropping, origin, opacity and gradients remain
// outside this approximation. URLs must have passed the preview image policy.
export function vmlBackgroundProperties({ type, color, width, height }, image = '') {
  if (!['tile','frame'].includes(String(type).toLowerCase())) return null;
  const properties = {};
  if (color) properties['background-color'] = color;
  for (const [name, value] of Object.entries({ width, height })) {
    const size = String(value || '').match(/^(\d+(?:\.\d+)?)\s*(px|pt|in|cm|mm|pc|em|rem|%)?$/i);
    if (size && Number(size[1]) > 0 && Number(size[1]) <= 20000) properties[name] = size[1] + (size[2] || 'px');
  }
  if (/^(?:https?:\/\/|data:image\/)/i.test(image)) {
    const escaped = image.replace(/["\\\r\n\f]/g, char => encodeURIComponent(char));
    properties['background-image'] = `url("${escaped}")`;
    properties['background-repeat'] = type.toLowerCase() === 'tile' ? 'repeat' : 'no-repeat';
    properties['background-size'] = type.toLowerCase() === 'tile' ? 'auto' : '100% 100%';
    properties['background-position'] = '0 0';
  }
  return properties;
}

// VML inset order is left, top, right, bottom (unlike CSS padding).
// Approximate explicit attributes only; missing components use VML defaults.
export function vmlTextBoxInsets(value) {
  if (value == null) return null;
  const raw = String(value).trim();
  const parts = raw.includes(',') ? raw.split(',').map(part => part.trim()) : raw ? raw.split(/\s+/) : [];
  if (parts.length > 4) return null;
  const defaults = ['0.1in','0.05in','0.1in','0.05in'], values = [];
  for (let i = 0; i < 4; i++) {
    const part = parts[i] || defaults[i];
    const size = part.match(/^(\d+(?:\.\d+)?|\.\d+)\s*(px|pt|in|cm|mm|pc)?$/i);
    if (!size || Number(size[1]) > 20000) return null;
    values.push(size[1] + (size[2] || 'px').toLowerCase());
  }
  return {'padding-left':values[0],'padding-top':values[1],'padding-right':values[2],'padding-bottom':values[3]};
}
