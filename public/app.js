import { createCloudWorkspace } from './cloud.js?v=2.1.7';
import { auditHtml, decodeHtml, normalizeAssetPath, processConditionals, deviceViewport, clampViewport, vmlBackgroundProperties, vmlTextBoxInsets } from './core.js?v=2.1.8';
import { prepareMailHtml, buildEml } from './mail.js?v=1.1.2';
import { annotateSource, cssImageUrls } from './workbench.js?v=1.5.10';
import { createTools } from './tools.js?v=2.1.1';
import { createSourceEditor } from './editor.js?v=2.1.6';
import { loadPreferences, savePreferences, normalizePreferences } from './preferences.js?v=1.5.10';
import { setupHelp } from './help.js?v=1.5.10';

const $ = id => document.getElementById(id);
const htmlEncoder = new TextEncoder();
const sizeNumber = new Intl.NumberFormat('es-ES', { maximumFractionDigits:1 });
let preferences = loadPreferences();
function updatePreferences(patch) {
  preferences = normalizePreferences({...preferences,...patch});
  const saved = savePreferences(preferences);
  $('preferenceStatus').textContent = saved ? 'Tus ajustes se guardan automáticamente en este navegador.' : 'Este navegador no permite guardar los ajustes; se aplican durante esta sesión.';
}
const editor = createSourceEditor($('editor'), { onChange:() => onEdit(), onSelectionChange:selection => tools.onSourceSelection(selection), onBeforeReplace:() => tools.checkpoint('Antes de buscar y reemplazar'), onBeforeFormat:() => tools.checkpoint('Antes de formatear código',true), onNotice:message => toast(message), onPreferenceChange:updatePreferences, initialWrap:preferences.wrapLines, initialSplit:preferences.editorWidth, initialFormat:preferences, initialGuides:preferences.indentGuides, onLimit:() => toast('El HTML supera el límite de 2 MB.') });
const state = { name:'documento.html', basePath:'', encoding:'UTF-8', mode:preferences.mode, device:preferences.device, landscape:preferences.landscape, dirty:false, assets:new Map(), audit:[], missing:new Set(), blocked:new Set(), removed:0, vmlBackgrounds:0, vmlBlocked:0, timer:null, loading:false, savedWidth:preferences.viewportWidth };
let cloud;
const MAX_HTML = 2 * 1024 * 1024;
const tools = createTools({ editor, state, render:options => render(options), updateEditor:() => updateEditor(), jumpToLine, setMode:updateMode, toast });
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
let toastTimer;
function toast(message) { $('toast').textContent = message; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 5000); }
function confirmReplace() { return !state.dirty || window.confirm('Hay cambios sin descargar. ¿Quieres reemplazar el documento?'); }
function setDocument(text, name, encoding = 'UTF-8', basePath = '') {
  tools.cancelVisual(); tools.resetSourceSelection();
  if (editor.value) tools.checkpoint('Antes de abrir otro documento');
  editor.value = text; state.name = name; state.encoding = encoding; state.basePath = basePath; state.dirty = false;
  $('fileName').textContent = name; $('modified').hidden = true; updateEditor(); render({resetScroll:true});
  if (text) tools.checkpoint('Documento abierto');
  cloud?.documentReplaced();
}
function updateEditor() {
  const text = editor.value, lines = text.split('\n').length;
  const bytes = htmlEncoder.encode(text).byteLength;
  const size = bytes < 1000 ? `${bytes} B` : bytes < 1000000
    ? `${sizeNumber.format(bytes / 1000)} KB` : `${sizeNumber.format(bytes / 1000000)} MB`;
  $('editorStats').textContent = `${lines.toLocaleString('es-ES')} líneas · ${state.encoding} · ${size}`;
  $('editorStats').title = `Tamaño del código HTML en UTF-8: ${bytes.toLocaleString('es-ES')} bytes. No incluye imágenes externas.`;
  $('modified').hidden = !state.dirty;
}
function onEdit() { cloud?.onEdit(); state.dirty = true; updateEditor(); tools.onEdit(); clearTimeout(state.timer); if (tools.applyingVisual()) return; tools.onSourceEdit(); $('renderStatus').textContent = 'Cambios pendientes…'; state.timer = setTimeout(render, 500); }

function placeholder(label) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="70"><rect width="100%" height="100%" fill="#f0f2eb"/><rect x="12" y="24" width="24" height="20" rx="2" fill="none" stroke="#9aaa91"/><path d="m14 41 6-6 5 4 4-6 5 8" fill="none" stroke="#9aaa91"/><text x="46" y="39" font-family="Arial" font-size="11" fill="#88957e">${escapeHtml(label.slice(0, 30))}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
function findAsset(source) {
  const baseDirectory = state.basePath ? state.basePath.split('/').slice(0, -1).join('/') : '';
  const requested = normalizeAssetPath(source);
  let combined = requested;
  try { combined = normalizeAssetPath(new URL(source, `https://local.invalid/${baseDirectory ? baseDirectory + '/' : ''}`).pathname); } catch { /* Try the normalized name below. */ }
  if (state.assets.has(combined)) return state.assets.get(combined);
  if (state.assets.has(requested)) return state.assets.get(requested);
  const suffix = '/' + requested;
  const candidates = Array.from(state.assets.entries()).filter(([key]) => key.endsWith(suffix));
  if (candidates.length === 1) return candidates[0][1];
  const basename = requested.split('/').pop();
  const byName = Array.from(state.assets.entries()).filter(([key]) => key.split('/').pop() === basename);
  return byName.length === 1 ? byName[0][1] : null;
}
function imageUrl(source, css = false) {
  source = source.trim();
  if (/^data:image\/(?:png|jpe?g|gif|webp|avif|bmp|svg\+xml|x-icon)(?:;|,)/i.test(source)) return source;
  if (/^(?:https?:)?\/\//i.test(source) || /^https?:/i.test(source)) {
    if ($('remoteImages').checked) {
      try { const url = new URL(source, 'https://local.invalid'); if (['http:', 'https:'].includes(url.protocol)) return url.href; } catch { /* Block malformed URLs. */ }
    }
    state.blocked.add(source); return css ? '' : placeholder('Imagen remota bloqueada');
  }
  if (/^cid:/i.test(source)) { state.missing.add(source); return css ? '' : placeholder('Adjunto CID no disponible'); }
  if (source.startsWith('#')) return source;
  const found = findAsset(source);
  if (found) return found;
  if (source) state.missing.add(source);
  return css ? '' : placeholder('Imagen local no disponible');
}
function sanitizeCssUrls(value) {
  return value.replace(/url\(\s*(?:"([^"\n]*)"|'([^'\n]*)'|([^)]*))\s*\)/gi, (all, double, single, bare) => {
    const resolved = imageUrl(double ?? single ?? bare ?? '', true);
    return resolved ? `url("${resolved.replace(/["\n\r\\]/g, char => encodeURIComponent(char))}")` : 'none';
  });
}
const ignoredClassic = /^(?:border(?:-(?:top|bottom)-(?:left|right))?-radius|(?:box|text)-shadow|position|top|right|bottom|left|z-index|transform(?:-.*)?|transition(?:-.*)?|animation(?:-.*)?|float|object-fit|filter|backdrop-filter|gap|row-gap|column-gap|flex(?:-.*)?|grid(?:-.*)?|align-(?:items|self|content)|justify-(?:items|self|content)|order|--.*)$/i;
function cleanDeclaration(style, mode) {
  const result = [];
  for (const property of Array.from(style)) {
    let value = style.getPropertyValue(property);
    const important = style.getPropertyPriority(property) ? ' !important' : '';
    if (mode === 'classic') {
      if (ignoredClassic.test(property) || /\bvar\s*\(/i.test(value)) continue;
      if (property === 'display' && /(?:flex|grid)/i.test(value)) continue;
      if (property === 'background-image') continue;
      if (property === 'background' && /url\s*\(|gradient\s*\(/i.test(value)) {
        const color = style.getPropertyValue('background-color'); if (color) result.push(`background-color:${color}${important}`); continue;
      }
    }
    value = sanitizeCssUrls(value);
    result.push(`${property}:${value}${important}`);
  }
  return result.join(';');
}
function cleanStylesheet(css, mode) {
  try {
    const sheet = new CSSStyleSheet(); sheet.replaceSync(css);
    const serialize = rules => Array.from(rules).map(rule => {
      // Style rules, nested @media and @supports only. No imports or web fonts.
      if (rule.type === 1) return `${rule.selectorText}{${cleanDeclaration(rule.style, mode)}}`;
      if ((rule.type === 4 || rule.type === 12) && mode !== 'classic') return `${rule.cssText.slice(0, rule.cssText.indexOf('{'))}{${serialize(rule.cssRules)}}`;
      return '';
    }).join('\n');
    return serialize(sheet.cssRules);
  } catch { return ''; }
}
function buildPreview(source, mode) {
  const view = tools.beginView(mode, source);
  const annotated = annotateSource(source,{textRanges:view.texts,marker:view.token}); view.nodes = annotated.nodes;
  const html = processConditionals(annotated.html, mode, 16);
  // Template contents remain inert while parsing: images and other resources
  // cannot start requests before URLs and active elements have been removed.
  const template = document.createElement('template'); template.innerHTML = html;
  const fragment = template.content;
  const body = document.createElement('body');
  const bodyMatch = html.match(/<body\b((?:[^>"']|"[^"]*"|'[^']*')*)>/i);
  if (bodyMatch) {
    const attrs = document.createElement('template'); attrs.innerHTML = `<div${bodyMatch[1]}></div>`;
    for (const attr of Array.from(attrs.content.firstElementChild?.attributes || [])) body.setAttribute(attr.name, attr.value);
  }
  body.append(fragment);
  const addResource = (element, kind, url, omitted = false) => {
    if (!url.trim()) return;
    const resolved = omitted ? '' : imageUrl(url, true);
    const remote = /^(?:https?:|\/\/)/i.test(url);
    const status = omitted ? 'omitted' : remote && !$('remoteImages').checked ? 'blocked' : !resolved || resolved.startsWith('#') ? 'missing' : 'pending';
    view.resources.push({ id:String(view.resources.length + 1), nodeId:element.dataset.labId, kind, url, resolved, status });
  };
  for (const element of body.querySelectorAll('*')) {
    const tag = element.tagName.toLowerCase();
    if (tag === 'img' && element.hasAttribute('src')) addResource(element, 'Imagen', element.getAttribute('src'));
    if (element.hasAttribute('background')) addResource(element, 'Atributo background', element.getAttribute('background'));
    for (const url of cssImageUrls(element.style?.backgroundImage || '')) addResource(element, 'Fondo CSS', url, mode === 'classic');
    if (tag === 'style') {
      try {
        const sheet = new CSSStyleSheet(); sheet.replaceSync(element.textContent);
        const walk = rules => { for (const rule of rules) {
          if (rule.type === 1) for (const url of cssImageUrls(rule.style.backgroundImage)) addResource(element, 'Fondo CSS de hoja de estilos', url, mode === 'classic');
          else if ((rule.type === 4 || rule.type === 12) && rule.cssRules) walk(rule.cssRules);
        } };
        walk(sheet.cssRules);
      } catch { /* The compatibility review handles unsupported stylesheet syntax. */ }
    }
  }
  // Capture fills while VML nodes are still present. HTML parsers can move the
  // table out of a v:textbox, so paint the enclosing table cell rather than
  // relying on the unsupported VML node's browser layout.
  const vmlFills = new Map(), vmlTextBoxes = new Map();
  if (mode === 'classic') {
    for (const shape of Array.from(body.querySelectorAll('*')).filter(element => element.tagName.toLowerCase() === 'v:rect')) {
      if (/^(?:false|f|0)$/i.test(shape.getAttribute('fill') || '')) continue;
      const fill = Array.from(shape.querySelectorAll('*')).find(element => element.tagName.toLowerCase() === 'v:fill');
      const cell = shape.closest('td,th');
      if (!fill || !cell || vmlFills.has(cell) || /^(?:false|f|0)$/i.test(fill.getAttribute('on') || '')) continue;
      const metadata = { type:(fill.getAttribute('type') || '').toLowerCase(), color:fill.getAttribute('color') || shape.getAttribute('fillcolor') || '', width:shape.style.width || shape.getAttribute('width'), height:shape.style.height || shape.getAttribute('height'), source:fill.getAttribute('src') || '' };
      if (vmlBackgroundProperties(metadata)) {
        vmlFills.set(cell, metadata);
        const textbox = Array.from(shape.querySelectorAll('*')).find(element => element.tagName.toLowerCase() === 'v:textbox');
        const insets = textbox && vmlTextBoxInsets(textbox.getAttribute('inset'));
        if (insets) vmlTextBoxes.set(textbox, insets);
      }
      if (metadata.source) addResource(fill, 'Fondo VML', metadata.source, !vmlBackgroundProperties(metadata));
    }
  }
  const blockedTags = new Set(['script','iframe','frame','frameset','object','embed','form','input','button','select','textarea','video','audio','source','track','link','meta','base','title','template','noscript','svg','math','applet','portal']);
  const safeAttributes = new Set(['style','class','id','title','alt','width','height','align','valign','bgcolor','background','border','cellpadding','cellspacing','colspan','rowspan','role','lang','dir','color','face','size','type','start','value','nowrap','vspace','hspace','aria-label','src']);
  function cleanElement(element) {
    const name = element.tagName.toLowerCase();
    if (blockedTags.has(name) || (name.startsWith('o:') && name !== 'o:p')) { element.remove(); state.removed++; return; }
    if (vmlTextBoxes.has(element)) {
      // Keep the text frame's inset inside the painted background. This wrapper
      // belongs only to the preview and retains the original annotated children.
      const box = document.createElement('lab-vml-textbox');
      for (const [property,value] of Object.entries({display:'block','box-sizing':'border-box',width:'100%',...vmlTextBoxes.get(element)})) box.style.setProperty(property,value,'important');
      box.append(...element.childNodes); element.replaceWith(box); return;
    }
    if (name.startsWith('v:') || name.startsWith('o:') || name.startsWith('w:')) { element.replaceWith(...element.childNodes); return; }
    for (const attribute of Array.from(element.attributes)) if (!safeAttributes.has(attribute.name.toLowerCase()) && attribute.name !== 'data-lab-id') element.removeAttribute(attribute.name);
    if (name === 'style') { element.textContent = cleanStylesheet(element.textContent, mode); return; }
    if (element.hasAttribute('style')) element.setAttribute('style', cleanDeclaration(element.style, mode));
    // Word imports headings/paragraphs as text paragraphs and can drop their
    // CSS padding. Apply the approximation per element, after the CSS cascade:
    // mixed selectors such as `h1, td` must keep the table cell's padding.
    // Inline !important also covers padding declared in stylesheets/longhands.
    if (mode === 'classic' && /^(?:h[1-6]|p)$/.test(name)) {
      element.style.setProperty('padding', '0', 'important');
    }
    if (element.hasAttribute('background')) {
      const url = imageUrl(element.getAttribute('background'), true); if (url) element.setAttribute('background', url); else element.removeAttribute('background');
    }
    if (element.hasAttribute('src')) {
      if (name === 'img') { element.setAttribute('src', imageUrl(element.getAttribute('src'))); element.setAttribute('referrerpolicy', 'no-referrer'); }
      else element.removeAttribute('src');
    }
  }
  // Descendants first; namespace wrappers can then be unwrapped safely.
  for (const element of Array.from(body.querySelectorAll('*')).reverse()) cleanElement(element);
  cleanElement(body);
  for (const [cell, metadata] of vmlFills) {
    if (!body.contains(cell)) continue;
    const image = metadata.source ? imageUrl(metadata.source, true) : '';
    const properties = vmlBackgroundProperties(metadata, image);
    for (const [property, value] of Object.entries(properties)) {
      if ((property === 'width' || property === 'height') && cell.style.getPropertyValue(property)) continue;
      cell.style.setProperty(property, value);
    }
    state.vmlBackgrounds++;
    if (!image && /^(?:https?:|\/\/)/i.test(metadata.source) && !$('remoteImages').checked) state.vmlBlocked++;
  }
  const allowedImages = $('remoteImages').checked ? 'data: https: http:' : 'data:';
  const csp = `default-src 'none'; script-src 'nonce-${view.token}'; style-src 'unsafe-inline'; img-src ${allowedImages}; font-src 'none'; connect-src 'none'; media-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`;
  const config = { token:view.token, marker:view.token, scroll:view.scroll, inspect:tools.inspecting(), editing:tools.editingFor(mode), resources:view.resources.filter(item => item.status === 'pending').map(item => ({ id:item.id, url:item.resolved })) };
  const bridge = `<script nonce="${view.token}" src="${escapeHtml(location.origin)}/preview-bridge.js?v=2.1.1" data-config="${escapeHtml(JSON.stringify(config))}"></script>`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="${escapeHtml(csp)}"><meta name="viewport" content="width=device-width, initial-scale=1"><style>html{color-scheme:light}body{font-family:Arial,sans-serif;margin:8px}a{cursor:default}img{color:#7a8b70;font:11px Arial}</style></head>${body.outerHTML.replace(/<\/body>$/i, bridge + '</body>')}</html>`;
}
function updateFrames() {
  let width = clampViewport($('viewportWidth').value, 640);
  if ($('fitPanelWidth').checked) {
    const stage = $('previewStage'), css = getComputedStyle(stage);
    const available = stage.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) - 2;
    width = clampViewport(state.mode === 'compare' ? (available - 20) / 2 : available,640);
  } else state.savedWidth = width;
  $('viewportWidth').disabled = $('fitPanelWidth').checked;
  const height = clampViewport($('viewportHeight').value, 780);
  $('viewportWidth').value = width; $('viewportHeight').value = height;
  const zoom = Number($('zoom').value);
  for (const frame of [$('classicFrame'), $('browserFrame')]) {
    frame.style.width = width + 'px'; frame.style.height = height + 'px'; frame.style.transform = `scale(${zoom})`;
    frame.parentElement.style.width = width * zoom + 'px'; frame.parentElement.style.height = height * zoom + 'px';
  }
  updateDeviceHint();
}
function updateDeviceHint() {
  const responsive = state.device !== 'desktop';
  $('deviceNote').hidden = !responsive;
  $('deviceNote').textContent = state.mode === 'classic'
    ? 'Classic con ancho reducido conserva las limitaciones de escritorio. Para revisar el diseño móvil y sus media queries, elige Navegador.'
    : 'Vista responsive por tamaño de pantalla. No emula una aplicación concreta de correo para iOS o Android.';
  $('previewColumns').classList.toggle('device-mobile', responsive);
  $('rotateDevice').disabled = state.device === 'desktop';
  $('rotateDevice').setAttribute('aria-pressed', String(state.landscape));
  $('rotateDevice').textContent = state.landscape ? '↻ Vertical' : '↻ Horizontal';
}
function selectDevice(profile) {
  $('fitPanelWidth').checked = false;
  state.device = profile; state.landscape = false;
  const size = deviceViewport(profile);
  if (size) { $('viewportWidth').value = size.width; $('viewportHeight').value = size.height; }
  if (profile !== 'desktop') updateMode('browser');
  updateFrames(); $('previewStage').scrollTop = 0; $('previewStage').scrollLeft = 0;
}
function updateMode(mode) {
  if (state.mode !== mode) tools.onModeChange();
  state.mode = mode;
  for (const candidate of ['classic','browser','compare']) {
    $(candidate + 'Tab').classList.toggle('active', candidate === mode);
    $(candidate + 'Tab').setAttribute('aria-pressed', String(candidate === mode));
  }
  $('classicCard').hidden = mode === 'browser'; $('browserCard').hidden = mode === 'classic';
  $('previewColumns').classList.toggle('compare', mode === 'compare');
  updateDeviceHint();
  tools.refreshResources();
  if ($('fitPanelWidth').checked) updateFrames();
  for (const candidate of ['classic','browser']) tools.restoreScroll(candidate);
  tools.syncSourceSelection();
}
function jumpToLine(line, { fromPreview = false } = {}) {
  $('workGrid').classList.remove('editor-hidden'); $('editorToggle').setAttribute('aria-label','Ocultar editor');
  editor.jumpToLine(line);
  const stacked = $('workGrid').classList.contains('layout-stacked');
  if (!fromPreview || stacked) (stacked ? document.querySelector('.editor-panel') : $('workGrid')).scrollIntoView({ behavior:fromPreview ? 'instant' : 'smooth', block:fromPreview ? 'nearest' : 'start' });
}
function renderAudit() {
  $('issueCount').textContent = state.audit.length;
  const filter = $('auditFilter').value;
  const issues = state.audit.filter(item => filter === 'all' || item.severity === filter);
  const list = $('auditList'); list.replaceChildren();
  if (!issues.length) {
    const empty = document.createElement('div'); empty.className = 'audit-empty';
    empty.textContent = state.audit.length ? 'No hay avisos con este filtro.' : 'Sin señales en las comprobaciones incluidas. Esto no garantiza compatibilidad con Outlook.';
    list.append(empty);
  }
  for (const item of issues) {
    const card = document.createElement('article'); card.className = `audit-item ${item.severity}`;
    card.innerHTML = `<span class="severity-icon" aria-label="${item.severity === 'risk' ? 'Limitación' : 'Información'}">${item.severity === 'risk' ? '!' : 'i'}</span><div><h3>${escapeHtml(item.title)}${item.count > 1 ? ` <span class="occurrences">(${item.count})</span>` : ''}</h3><p>${escapeHtml(item.description)}</p><p class="tip">${escapeHtml(item.tip)}</p></div><button class="line-link" title="Ir a la primera coincidencia">L.${item.line} ↗</button>`;
    card.querySelector('button').addEventListener('click', () => jumpToLine(item.line)); list.append(card);
  }
  const details = [`${state.assets.size} imágenes locales disponibles`, `${state.blocked.size} referencias remotas bloqueadas`, `${state.missing.size} recursos sin resolver`];
  if (state.vmlBackgrounds) details.push(`${state.vmlBackgrounds} fondos VML aproximados`);
  if (state.vmlBlocked) details.push('Activa Imágenes remotas para ver el fondo VML');
  const summary = $('resourceSummary'); summary.textContent = details.join(' · ');
  if (state.missing.size) summary.textContent += ' — Faltan: ' + Array.from(state.missing).slice(0, 5).join(', ') + (state.missing.size > 5 ? '…' : '');
}
function render(options) {
  if (options?.keepVisual !== true && tools.deferRender()) return;
  clearTimeout(state.timer);
  if (editor.value.length > MAX_HTML) { toast('El HTML supera el límite de 2 MB.'); return; }
  if (options?.resetScroll) {
    tools.resetScroll();
    $('previewStage').scrollTo(0, 0);
  }
  const start = performance.now(); state.missing.clear(); state.blocked.clear(); state.removed = 0; state.vmlBackgrounds = 0; state.vmlBlocked = 0;
  try {
    $('classicFrame').srcdoc = buildPreview(editor.value, 'classic');
    $('browserFrame').srcdoc = buildPreview(editor.value, 'browser');
    state.audit = auditHtml(editor.value); renderAudit(); updateFrames();
    tools.afterRender();
    $('renderStatus').textContent = editor.value.trim() ? `Vista actualizada · ${Math.max(1, Math.round(performance.now() - start))} ms` : 'Escribe, pega HTML o abre un archivo para empezar';
    if (state.vmlBackgrounds) $('renderStatus').textContent += ` · ${state.vmlBackgrounds} fondo(s) VML${state.vmlBlocked ? ' · imagen remota bloqueada' : ''}`;
  } catch (error) { $('renderStatus').textContent = 'No se ha podido actualizar la vista'; toast('Error al interpretar el HTML: ' + error.message); }
}

async function openFile(file, basePath = '', keepAssets = false) {
  if (!/\.(html?|xhtml)$/i.test(file.name)) { toast('Selecciona un archivo .html, .htm o .xhtml.'); return; }
  if (file.size > MAX_HTML) { toast('El archivo supera el límite de 2 MB.'); return; }
  if (!cloud?.enabled && !confirmReplace()) return;
  try {
    const decoded = decodeHtml(await file.arrayBuffer());
    if(cloud?.enabled) await cloud.openDocument({html:decoded.text,fileName:file.name,name:file.name.replace(/\.(?:html?|xhtml)$/i,''),encoding:decoded.encoding,basePath:basePath || file.webkitRelativePath || file.name});
    else setDocument(decoded.text, file.name, decoded.encoding, basePath || file.webkitRelativePath || file.name);
    toast(`${file.name} abierto en este navegador`);
  } catch (error) { toast('No se pudo leer el archivo: ' + error.message); }
}
async function addAssets(files) {
  const images = Array.from(files).filter(file => /\.(png|jpe?g|gif|webp|avif|bmp|svg|ico)$/i.test(file.name));
  if (images.reduce((total, file) => total + file.size, 0) > 60 * 1024 * 1024 || images.length > 400) { toast('Selecciona hasta 400 imágenes y 60 MB por carpeta.'); return false; }
  const records = await Promise.all(images.map(file => new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve([normalizeAssetPath(file.webkitRelativePath || file.name), reader.result]); reader.onerror = () => reject(Error(file.name)); reader.readAsDataURL(file);
  })));
  state.assets = new Map(records);
  const matchingHtml = Array.from(files).find(file => file.name === state.name && /\.(html?|xhtml)$/i.test(file.name));
  if (matchingHtml) state.basePath = matchingHtml.webkitRelativePath || matchingHtml.name;
  return true;
}
async function handleFiles(files, folder = false) {
  try {
    if (cloud?.enabled && !await cloud.beforeReplace()) return;
    const items = Array.from(files); const htmlFiles = items.filter(file => /\.(html?|xhtml)$/i.test(file.name));
    if(cloud?.enabled && (folder || items.length!==1 || !htmlFiles.length)){toast('Abre un HTML con imágenes mediante URL externas. No se cargan archivos de imagen.');return;}
    if (folder || items.length > 1 || !htmlFiles.length) {
      if (!await addAssets(items)) return;
      if (htmlFiles.length === 1 && !state.basePath && !state.dirty && !editor.value) await openFile(htmlFiles[0], '', true);
      else { render(); cloud?.onEdit(); toast(`${state.assets.size} imágenes disponibles. ${htmlFiles.length > 1 ? 'Abre el HTML que quieras revisar.' : 'Las rutas se resuelven en el navegador.'}`); }
    } else await openFile(htmlFiles[0]);
  } catch (error) { toast('No se pudieron cargar los archivos: ' + error.message); }
}
async function newDocument() {
  if(cloud?.enabled){await cloud.openDocument({});return;}
  if(!confirmReplace())return;
  state.assets.clear(); setDocument('','documento.html');
}
function download(content, name, mime = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type:mime }));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; document.body.append(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function downloadHtml() {
  const normalized = editor.value.replace(/<meta\b[^>]*>/gi, tag => tag.replace(/(charset\s*=\s*["']?)[\w-]+/i, '$1utf-8'));
  download('\ufeff' + normalized, state.name.replace(/\.(x?html?)$/i, '') + '.html', 'text/html;charset=utf-8');
  state.dirty = false; $('modified').hidden = true; document.dispatchEvent(new Event('cloud-document-downloaded')); toast('Descarga iniciada. Las imágenes mantienen sus rutas originales.');
}
function emailCopy() {
  if (!editor.value.trim()) throw Error('Abre o pega un documento HTML primero.');
  const prepared = prepareMailHtml(editor.value, findAsset);
  const subject = $('outlookSubject').value.trim() || 'Vista previa HTML';
  return { message:buildEml({ ...prepared, subject }), missing:prepared.missing };
}
async function showOutlookOptions() {
  $('outlookSubject').value = state.name.replace(/\.(?:html?|xhtml)$/i, '') || 'Vista previa HTML';
  $('nativeOutlookButton').hidden = true; $('outlookAvailability').textContent = 'Comprobando la apertura local…'; $('outlookDialog').showModal();
  try {
    const response = await fetch('/api/outlook', { signal:AbortSignal.timeout(6000), cache:'no-store' });
    const result = response.ok ? await response.json() : { available:false };
    $('nativeOutlookButton').hidden = !result.available;
    $('outlookAvailability').textContent = result.available
      ? 'Outlook Classic está disponible en este Windows. Puedes abrir una copia local en modo lectura.'
      : 'Puedes descargar el documento como correo .eml y abrirlo con Outlook Classic en Windows.';
  } catch { $('outlookAvailability').textContent = 'Descarga el archivo .eml y ábrelo con Outlook Classic en Windows.'; }
}
$('outlookButton').addEventListener('click', showOutlookOptions);
$('closeOutlook').addEventListener('click', () => $('outlookDialog').close());
$('emlButton').addEventListener('click', () => {
  try {
    const copy = emailCopy();
    download(copy.message, state.name.replace(/\.(?:html?|xhtml)$/i, '') + '.eml', 'message/rfc822');
    $('outlookDialog').close();
    toast(copy.missing.length ? 'Descarga iniciada. Hay imágenes locales sin resolver; añade su carpeta para incorporarlas.' : 'Descarga iniciada. Abre el archivo con Outlook Classic.');
  } catch (error) { toast('No se pudo generar el correo: ' + error.message); }
});
$('nativeOutlookButton').addEventListener('click', async () => {
  const button = $('nativeOutlookButton'); button.disabled = true; button.textContent = 'Preparando Outlook…';
  try {
    const copy = emailCopy();
    if (new Blob([copy.message]).size > 25 * 1024 * 1024) throw Error('La copia supera 25 MB. Utiliza Descargar .eml.');
    const response = await fetch('/api/outlook', { method:'POST', headers:{ 'Content-Type':'message/rfc822' }, body:copy.message, signal:AbortSignal.timeout(15000) });
    const result = await response.json(); if (!response.ok) throw Error(result.error || 'No se pudo solicitar la apertura.');
    $('outlookDialog').close(); toast('Solicitud enviada a Outlook Classic. No se ha enviado ningún mensaje.');
  } catch (error) { $('outlookAvailability').textContent = error.message; }
  finally { button.disabled = false; button.textContent = 'Abrir en Outlook Classic'; }
});
$('openButton').addEventListener('click', () => $('htmlInput').click());
$('htmlInput').addEventListener('change', async event => { if (event.target.files[0]) await openFile(event.target.files[0]); event.target.value = ''; });
$('assetsButton').addEventListener('click', () => $('folderInput').click());
$('folderInput').addEventListener('change', async event => { await handleFiles(event.target.files, true); event.target.value = ''; });
$('newButton').addEventListener('click', newDocument);
$('downloadButton').addEventListener('click', downloadHtml);
$('refreshButton').addEventListener('click', render);
for (const mode of ['classic','browser','compare']) $(mode + 'Tab').addEventListener('click', () => updateMode(mode));
$('devicePreset').addEventListener('change', event => selectDevice(event.target.value));
$('rotateDevice').addEventListener('click', () => {
  $('fitPanelWidth').checked = false;
  state.landscape = !state.landscape;
  const width = $('viewportWidth').value; $('viewportWidth').value = $('viewportHeight').value; $('viewportHeight').value = width;
  updateFrames();
});
for (const id of ['viewportWidth','viewportHeight']) $(id).addEventListener('change', () => { if (id === 'viewportWidth') $('fitPanelWidth').checked = false; state.device = 'custom'; state.landscape = Number($('viewportWidth').value) > Number($('viewportHeight').value); $('devicePreset').value = 'custom'; updateFrames(); });
$('fitPanelWidth').addEventListener('change',() => { if (!$('fitPanelWidth').checked) $('viewportWidth').value = state.savedWidth; else { state.device = 'custom'; $('devicePreset').value = 'custom'; } updateFrames(); });
$('layoutSelect').addEventListener('change',event => {
  const stacked = event.target.value === 'stacked';
  $('workGrid').classList.toggle('layout-stacked',stacked); $('resetSplit').disabled = stacked;
  if (stacked) { $('fitPanelWidth').checked = true; state.device = 'custom'; $('devicePreset').value = 'custom'; }
  else { $('fitPanelWidth').checked = false; $('viewportWidth').value = state.savedWidth; }
  requestAnimationFrame(updateFrames);
});
let observedWidth = 0, fitResize;
new ResizeObserver(entries => { const width = entries[0]?.contentRect.width || 0; if (Math.abs(width - observedWidth) < 1) return; observedWidth = width; if ($('fitPanelWidth').checked) { cancelAnimationFrame(fitResize); fitResize = requestAnimationFrame(updateFrames); } }).observe($('previewStage'));
$('zoom').addEventListener('change', updateFrames);
const previewSettings = $('previewSettings');
const positionSettings = () => {
  if (!previewSettings.matches(':popover-open')) return;
  const button = $('settingsButton').getBoundingClientRect(), box = previewSettings.getBoundingClientRect();
  previewSettings.style.left = Math.max(12, Math.min(button.right - box.width, innerWidth - box.width - 12)) + 'px';
  previewSettings.style.top = Math.max(12, Math.min(button.bottom + 6, innerHeight - box.height - 12)) + 'px';
};
previewSettings.addEventListener('toggle', () => { $('settingsButton').setAttribute('aria-expanded', String(previewSettings.matches(':popover-open'))); positionSettings(); });
previewSettings.addEventListener('beforetoggle', event => { if (event.newState === 'open') requestAnimationFrame(positionSettings); });
window.addEventListener('resize', positionSettings);
window.addEventListener('scroll', positionSettings, { capture:true, passive:true });
$('remoteImages').addEventListener('change', () => { render(); if ($('remoteImages').checked) toast('Las imágenes remotas pueden contactar con servidores externos.'); });
$('auditFilter').addEventListener('change', renderAudit);
$('editorToggle').addEventListener('click', () => { const hidden = $('workGrid').classList.toggle('editor-hidden'); $('editorToggle').setAttribute('aria-label', hidden ? 'Mostrar editor' : 'Ocultar editor'); });
// Expand the whole document so dialogs, popovers and downloads remain usable.
// CSS also provides a window-sized fallback when native fullscreen is unavailable.
const fullscreenButton = $('fullscreenButton');
let workspaceExpanded = false, nativeWorkspaceFullscreen = false, workspaceScroll;
function setWorkspaceExpanded(expanded) {
  if (workspaceExpanded === expanded) return;
  if (expanded) workspaceScroll = { left:scrollX, top:scrollY };
  workspaceExpanded = expanded;
  document.body.classList.toggle('workspace-expanded', expanded);
  fullscreenButton.setAttribute('aria-pressed', String(expanded));
  fullscreenButton.textContent = expanded ? '⛶ Salir de pantalla completa' : '⛶ Pantalla completa';
  fullscreenButton.title = expanded ? 'Volver al tamaño normal · Escape' : 'Ampliar código y vista previa a pantalla completa';
  // Resize existing panels without reloading the HTML or resetting the editor.
  requestAnimationFrame(() => {
    updateFrames();
    window.dispatchEvent(new Event('resize'));
    if (!workspaceExpanded) {
      fullscreenButton.focus({ preventScroll:true });
      window.scrollTo(workspaceScroll);
    }
  });
}
fullscreenButton.addEventListener('click', async () => {
  fullscreenButton.disabled = true;
  try {
    if (workspaceExpanded) {
      if (nativeWorkspaceFullscreen && document.fullscreenElement) await document.exitFullscreen();
      setWorkspaceExpanded(false);
    } else {
      setWorkspaceExpanded(true);
      if (document.fullscreenEnabled && document.documentElement.requestFullscreen) {
        try { await document.documentElement.requestFullscreen(); nativeWorkspaceFullscreen = document.fullscreenElement === document.documentElement; }
        catch { /* Keep the expanded window layout if native fullscreen is denied. */ }
      }
    }
  } catch { toast('No se pudo salir de pantalla completa. Pulsa Escape para volver.'); }
  finally { fullscreenButton.disabled = false; }
});
document.addEventListener('fullscreenchange', () => {
  if (nativeWorkspaceFullscreen && !document.fullscreenElement) setWorkspaceExpanded(false);
  nativeWorkspaceFullscreen = workspaceExpanded && document.fullscreenElement === document.documentElement;
});
window.addEventListener('keydown', event => {
  if (event.key === 'Escape' && workspaceExpanded && !document.fullscreenElement && !event.defaultPrevented
      && !document.querySelector('dialog[open], [popover]:popover-open')) {
    event.preventDefault(); setWorkspaceExpanded(false);
  }
});
setupHelp();
$('reportButton').addEventListener('click', () => {
  render();
  const report = ['VISOR HTML · CLASSIC — INFORME ORIENTATIVO', '', `Documento: ${state.name}`, `Fecha: ${new Date().toLocaleString('es-ES')}`, 'Esta revisión no utiliza Word y no garantiza compatibilidad con Outlook.', '', ...state.audit.flatMap(item => [`[${item.severity === 'risk' ? 'REVISAR' : 'INFO'}] ${item.title} — línea ${item.line} (${item.count} coincidencias)`, item.description, item.tip, '']), $('resourceSummary').textContent, '', 'Límites: VML, propiedades mso-*, métricas de Word y cambios al enviar necesitan Outlook real.'].join('\n');
  download('\ufeff' + report, 'informe-' + state.name.replace(/\.[^.]+$/, '') + '.txt');
});
let dragDepth = 0;
document.addEventListener('dragenter', event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); dragDepth++; $('dropOverlay').hidden = false; } });
document.addEventListener('dragover', event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); });
document.addEventListener('dragleave', () => { dragDepth--; if (dragDepth <= 0) { dragDepth = 0; $('dropOverlay').hidden = true; } });
document.addEventListener('drop', event => { event.preventDefault(); dragDepth = 0; $('dropOverlay').hidden = true; if (event.dataTransfer.files.length) handleFiles(event.dataTransfer.files); });
window.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); render(); }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); downloadHtml(); }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'o') { event.preventDefault(); $('htmlInput').click(); }
});
window.addEventListener('beforeunload', event => { if (state.dirty) { event.preventDefault(); event.returnValue = ''; } });
function saveViewPreferences() {
  updatePreferences({
    viewportWidth:state.savedWidth, viewportHeight:Number($('viewportHeight').value),
    fitPanelWidth:$('fitPanelWidth').checked, remoteImages:$('remoteImages').checked,
    zoom:Number($('zoom').value), mode:state.mode, device:state.device,
    landscape:state.landscape, layout:$('layoutSelect').value
  });
}
// Listen after the individual controls have applied their derived state.
document.addEventListener('change', event => {
  if (['devicePreset','viewportWidth','viewportHeight','fitPanelWidth','zoom','remoteImages','layoutSelect'].includes(event.target.id)) saveViewPreferences();
});
document.addEventListener('click', event => {
  if (['classicTab','browserTab','compareTab','rotateDevice'].includes(event.target.closest('button')?.id)) saveViewPreferences();
});
$('viewportWidth').value = preferences.viewportWidth; $('viewportHeight').value = preferences.viewportHeight;
$('zoom').value = String(preferences.zoom); $('fitPanelWidth').checked = preferences.fitPanelWidth;
$('remoteImages').checked = preferences.remoteImages; $('devicePreset').value = preferences.device;
$('layoutSelect').value = preferences.layout;
$('workGrid').classList.toggle('layout-stacked',preferences.layout === 'stacked');
$('resetSplit').disabled = preferences.layout === 'stacked';
updateMode(preferences.mode); updateFrames(); updateEditor(); render();

cloud = createCloudWorkspace({editor,state,toast,updateEditor,historyIntervalChanged:tools.setHistoryInterval,
  setReadonly:value=>{const changed=editor.readOnly!==value;editor.setReadOnly(value);for(const id of ['stylesButton','visualButton','formatButton','formatApplyButton'])$(id).disabled=value;if(changed&&value){tools.cancelVisual();tools.resetSourceSelection();$('stylePanel').hidden=true;$('stylesButton').setAttribute('aria-pressed','false');}},
  captureView:async()=>{await tools.prepareSwitch();return {editor:editor.captureSession(),tools:tools.captureSession(),stage:{left:$('previewStage').scrollLeft,top:$('previewStage').scrollTop}};},
  activateView:(doc,session)=>{
    clearTimeout(state.timer);tools.cancelVisual();tools.resetSourceSelection();state.assets.clear();
    if(session?.editor?.text===doc.html)editor.restoreSession(session.editor);else editor.value=doc.html;
    Object.assign(state,{name:doc.fileName,basePath:doc.basePath || '',encoding:doc.encoding || 'UTF-8',dirty:Boolean(doc.dirty)});
    $('fileName').textContent=state.name;tools.restoreSession(session?.tools);if(!session?.tools&&doc.html)tools.checkpoint('Documento abierto');updateEditor();render();
    $('previewStage').scrollTo(session?.stage || {left:0,top:0});
  }
});
void cloud.init();
