import { SessionHistory, compareVersions } from './workbench.js?v=1.2.0';
import { editableTextRanges, applyVisualChanges, minimalTextChange, inspectionRange, sourceSelectionCandidates } from './visual.js?v=1.5.10';
import { maskConditionals } from './syntax.js?v=1.5.10';
import { createStylePanel } from './style-panel.js?v=1.8.0';
import { createStructureTools } from './structure-ui.js?v=1.5.10';

const $ = id => document.getElementById(id);
const statusText = { pending:'Comprobando', loaded:'Cargada', blocked:'Bloqueada', missing:'Sin resolver', omitted:'Omitido en Classic', failed:'Error de carga', timeout:'Sin respuesta' };
const modeText = mode => mode === 'classic' ? 'Outlook Classic APROX.' : 'Navegador';
function node(tag, text, className) { const element = document.createElement(tag); if (text !== undefined) element.textContent = text; if (className) element.className = className; return element; }

export function createTools({ editor, state, render, updateEditor, jumpToLine, setMode, toast }) {
  const history = new SessionHistory(); const views = new Map();
  let inspect = false, historyTimer, selectedVersion, resourceTimer, sourceTimer, sourceSelection = false, sourceRequest = 0;
  const sourceRevealModes = new Set();
  let historyInterval=300000,historyPending=false,historyLast=Date.now();const visualWaiters=[];
  let visual = false, visualMode = '', applyingVisual = false, finishingVisual = false, finishTimer, savedVisual = false, focusVisualId;
  const documentCopy = () => ({ html:editor.value, name:state.name, encoding:state.encoding, basePath:state.basePath });
  const checkpoint = (label = 'Versión automática', force = false) => {
    clearTimeout(historyTimer);historyTimer=null;historyPending=false;historyLast=Date.now();
    if (!editor.value && !history.entries.length) return;
    const entry = history.add(documentCopy(), label, force);
    $('historyCount').textContent = history.entries.length;
    return entry;
  };
  const post = (mode, type, payload = {}) => {
    const view = views.get(mode); if (!view) return;
    $(mode + 'Frame').contentWindow.postMessage({ channel:'classic-lab', token:view.token, type, ...payload }, '*');
  };
  const restoreScroll = mode => {
    const scroll = views.get(mode)?.scroll;
    if (scroll && !$(mode + 'Card').hidden) post(mode, 'restore-scroll', scroll);
  };
  const syncSourceSelection = ({reveal = false, mode:onlyMode} = {}) => {
    if (!sourceSelection || visual) return;
    for (const [mode,view] of views) {
      if (onlyMode && onlyMode !== mode || $(mode + 'Card').hidden) continue;
      const nodeIds = editor.value === view.source ? sourceSelectionCandidates(view,{from:editor.selectionStart,to:editor.selectionEnd}) : [];
      const shouldReveal = reveal || sourceRevealModes.has(mode);
      if (shouldReveal) sourceRevealModes.add(mode);
      view.sourceRequest = ++sourceRequest;
      post(mode,'source-selection',{nodeIds,reveal:shouldReveal,request:view.sourceRequest});
    }
    structureUi.fromSource();
  };
  const resetSourceSelection = () => {
    clearTimeout(sourceTimer); sourceSelection = false; sourceRevealModes.clear();
    for (const mode of views.keys()) post(mode,'source-selection',{nodeIds:[],reveal:false});
    structureUi.reset(); styles.reset();
  };
  const onSourceSelection = ({reveal = true} = {}) => {
    if (applyingVisual) return;
    sourceSelection = true; $('inspectorPanel').hidden = true;
    sourceRevealModes.clear();
    for (const [mode,view] of views) { view.sourceRequest = null; if (reveal && !$(mode + 'Card').hidden) sourceRevealModes.add(mode); }
    clearTimeout(sourceTimer);
    if (visual) { finishVisual(); return; }
    sourceTimer = setTimeout(() => syncSourceSelection({reveal}),90);
  };
  const visualUi = () => {
    $('visualButton').setAttribute('aria-pressed',String(visual));
    $('visualButton').textContent = visual ? '✓ Terminar edición' : '✎ Editar texto';
    $('visualHint').hidden = !visual;
  };
  function cancelVisual() {
    clearTimeout(finishTimer); visual = false; finishingVisual = false;
    for (const mode of views.keys()) post(mode,'visual-mode',{active:false});
    visualUi();for(const resolve of visualWaiters.splice(0))resolve();
  }
  function finishVisual() {
    if (!visual || finishingVisual) return;
    finishingVisual = true; post(visualMode,'visual-flush');
    finishTimer = setTimeout(() => { cancelVisual(); render(); toast('Se ha cerrado la edición visual. Revisa el HTML antes de continuar.'); },1800);
  }
  const applyVisual = (view,message) => {
    if (!visual || typeof message.text !== 'string' || !view.texts.has(message.id)) return;
    if (message.text.length > 2 * 1024 * 1024 || editor.value !== view.expectedSource) {
      cancelVisual(); render(); toast('El código ha cambiado o el texto supera el límite. Vuelve a activar la edición visual.'); return;
    }
    if (!savedVisual) { checkpoint('Antes de editar en la vista previa'); savedVisual = true; }
    if (message.restoreOriginal === true) view.changes.delete(message.id); else view.changes.set(message.id,message.text);
    const next = applyVisualChanges(view.source,view.texts,view.changes);
    if (next.length > 2 * 1024 * 1024) { cancelVisual(); render(); toast('El HTML supera el límite de 2 MB.'); return; }
    const change = minimalTextChange(editor.value,next);
    applyingVisual = true;
    try { if (editor.value !== next) editor.applyEdit(change); view.expectedSource = next; }
    finally { applyingVisual = false; }
    $('renderStatus').textContent = 'Texto sincronizado con el código · edición visual activa';
  };
  const showSource = (mode, id) => {
    const entry = views.get(mode)?.nodes.get(id);
    if (!entry) return;
    if (editor.value !== views.get(mode).source) { toast('La vista tiene cambios pendientes. Pulsa Actualizar y vuelve a seleccionar.'); return; }
    clearTimeout(sourceTimer); sourceSelection = false; sourceRevealModes.clear();
    for (const otherMode of views.keys()) if (otherMode !== mode) post(otherMode,'source-selection',{nodeIds:[],reveal:false});
    jumpToLine(entry.line, { fromPreview:true });
    const range = inspectionRange(entry, views.get(mode).texts, views.get(mode).elements);
    editor.selectRange(range.from, range.to, { atStart:true });
    structureUi.setPath(mode,id);
  };
  const navigateStructure = (mode,id) => {
    let view = views.get(mode), entry = view?.nodes.get(id);
    if (!entry || editor.value !== view.source) { toast('La estructura se está actualizando. Vuelve a seleccionar tras la actualización.'); return; }
    cancelVisual(); clearTimeout(sourceTimer); sourceSelection = false; sourceRevealModes.clear();
    if (state.mode !== 'compare' && state.mode !== mode) {
      const current = views.get(state.mode);
      if (current?.source === view.source && current.elements.has(entry.start)) { mode = state.mode; view = current; entry = current.nodes.get(id); }
      else setMode(mode);
    }
    jumpToLine(entry.line,{fromPreview:true}); editor.selectRange(entry.start,entry.end,{atStart:true});
    structureUi.setPath(mode,id); onSourceSelection({reveal:true});
  };
  const structureUi = createStructureTools({editor,state,getViews:() => views,navigate:navigateStructure,busy:() => visual || finishingVisual,prepare:() => { if (visual) { finishVisual(); return true; } return false; }});
  const styles = createStylePanel({editor,getViews:()=>views,post,toast,
    prepare:()=>!visual?Promise.resolve():new Promise(resolve=>{visualWaiters.push(resolve);finishVisual();}),
    enableInspect:()=>{inspect=true;$('inspectButton').setAttribute('aria-pressed','true');$('inspectButton').textContent='✓ Selección activa';for(const mode of views.keys())post(mode,'inspect',{active:true});},
    apply:changes=>{checkpoint('Antes de cambiar estilos');editor.applyStyleEdit(changes);render();}
  });
  function refreshResources() {
    const list = $('resourceList'); list.replaceChildren();
    const filter = $('resourceFilter').value; let count = 0, problems = 0;
    const modes = state.mode === 'compare' ? ['classic','browser'] : [state.mode];
    for (const mode of modes) for (const item of views.get(mode)?.resources || []) {
      count++; if (['blocked','missing','failed','timeout'].includes(item.status)) problems++;
      if (filter === 'problems' && !['blocked','missing','failed','timeout'].includes(item.status)) continue;
      if (filter !== 'all' && filter !== 'problems' && filter !== item.status) continue;
      const row = node('article', undefined, 'resource-row');
      const info = node('div');
      const heading = node('div', undefined, 'resource-row-heading');
      heading.append(node('strong', `${modeText(mode)} · ${item.kind}`), node('span', statusText[item.status], `resource-badge ${item.status}`));
      const displayUrl = item.url.startsWith('data:') ? item.url.slice(0,55) + '… (imagen incorporada)' : item.url;
      info.append(heading, node('code', displayUrl));
      const explanation = item.status === 'blocked' ? 'Activa Imágenes remotas para permitir la carga.' : item.status === 'missing' ? 'Añade la carpeta con la imagen o revisa la ruta y los adjuntos CID.' : item.status === 'omitted' ? 'Esta técnica de fondo no se reproduce en esta vista. Revisa la alternativa VML.' : item.status === 'failed' ? 'No se pudo cargar. Revisa la URL, HTTPS y los permisos del servidor de imágenes.' : item.status === 'timeout' ? 'La comprobación tardó más de 15 segundos. Actualiza para volver a intentarlo.' : item.status === 'loaded' ? `${item.width} × ${item.height} px originales. El diseño puede ocultarla o recortarla.` : 'Verificando disponibilidad del recurso…';
      info.append(node('p', explanation));
      const entry = views.get(mode).nodes.get(item.nodeId);
      const button = node('button', entry ? `L.${entry.line} · Ver código` : 'Ver código', 'line-link');
      button.disabled = !entry; button.addEventListener('click', () => showSource(mode, item.nodeId));
      row.append(info, button); list.append(row);
    }
    $('diagnosticCount').textContent = count;
    $('diagnosticSummary').textContent = `${count} referencias · ${problems} bloqueadas, ausentes o con error. La comprobación verifica los archivos; su visibilidad depende del diseño. Las hojas CSS pueden contener reglas inactivas.`;
    if (!list.children.length) list.append(node('p', count ? 'No hay recursos con este filtro.' : 'Este documento no contiene imágenes o fondos en las comprobaciones incluidas.', 'tools-empty'));
  }
  const scheduleResources = () => { clearTimeout(resourceTimer); resourceTimer = setTimeout(refreshResources, 80); };
  window.addEventListener('message', event => {
    if (!event.data || event.data.channel !== 'classic-lab') return;
    const pair = [...views].find(([mode, view]) => event.source === $(mode + 'Frame').contentWindow && event.data.token === view.token);
    if (!pair) return;
    const [mode, view] = pair, message = event.data;
    if (message.type === 'scroll' && !$(mode + 'Card').hidden && Number.isFinite(message.x) && Number.isFinite(message.y) && message.x >= 0 && message.y >= 0) {
      view.scroll = { x:message.x, y:message.y };
    }
    if (message.type === 'source-highlighted' && sourceSelection && message.request === view.sourceRequest && editor.value === view.source) sourceRevealModes.delete(mode);
    if (message.type === 'source-highlighted' && sourceSelection && message.request === view.sourceRequest && editor.value === view.source && !$(mode + 'Card').hidden && ['top','left','width','height'].every(key => Number.isFinite(message[key]))) {
      const stage = $('previewStage'), area = stage.getBoundingClientRect(), frame = $(mode + 'Frame').getBoundingClientRect(), zoom = Number($('zoom').value);
      const left = frame.left + message.left * zoom, top = frame.top + message.top * zoom;
      const offset = (start,end,near,far) => end - start >= far - near ? (start <= near && end >= far ? 0 : start - near) : start < near ? start - near : end > far ? end - far : 0;
      // A fixed-height frame can itself be clipped by the preview stage. Only
      // move that stage; the code pane and the outer page remain stationary.
      stage.scrollBy({top:offset(top,top + message.height * zoom,area.top + 8,area.bottom - 8),left:state.mode === 'compare' ? 0 : offset(left,left + message.width * zoom,area.left + 8,area.right - 8),behavior:'instant'});
    }
    if (message.type === 'visual-edit' && mode === visualMode) applyVisual(view,message);
    if (message.type === 'visual-empty-paste' && visual && mode === visualMode) toast('Pega contenido de texto. Las imágenes y el formato del portapapeles no se incorporan.');
    if (message.type === 'visual-history' && visual && mode === visualMode && ['undo','redo'].includes(message.action)) {
      applyingVisual = true;
      try { editor[message.action](); } finally { applyingVisual = false; }
      focusVisualId = message.id; render({keepVisual:true});
    }
    if (message.type === 'visual-flushed' && finishingVisual && mode === visualMode) { cancelVisual(); checkpoint('Edición visual terminada'); render(); }
    if (message.type === 'resource' && ['loaded','failed','timeout'].includes(message.status) && Array.isArray(message.ids)) {
      const ids = new Set(message.ids); for (const item of view.resources) if (ids.has(item.id) && item.status === 'pending') Object.assign(item, { status:message.status, width:message.width, height:message.height });
      scheduleResources();
    }
    if (message.type === 'selection' && message.details && view.nodes.has(message.nodeId)) {
      const details = message.details, entry = view.nodes.get(message.nodeId);
      document.dispatchEvent(new CustomEvent('project-element-selected',{detail:{start:entry.start,tag:entry.tag,text:String(details.text||'').slice(0,450),source:view.source}}));
      $('inspectorTitle').textContent = `${modeText(mode)} · <${details.tag}> · línea ${entry.line}`;
      const values = [['Medidas', `${details.width} × ${details.height} px`], ['Margen', details.margin], ['Relleno', details.padding], ['Fuente', details.font], ['Altura de línea', details.lineHeight], ['Color', details.color], ['Fondo', details.background]];
      const grid = $('inspectorValues'); grid.replaceChildren();
      for (const [label, value] of values) grid.append(node('dt', label), node('dd', value));
      $('inspectorText').textContent = details.text;
      $('inspectorPanel').hidden = styles.active();
      if(!styles.active())showSource(mode, message.nodeId);
      styles.select(mode,view,entry,details);
    }
    if (message.type === 'ready') { styles.ready(mode,view); restoreScroll(mode); post(mode, 'inspect', { active:inspect }); post(mode,'visual-mode',{active:visual && mode === visualMode}); syncSourceSelection({mode}); if (finishingVisual && mode === visualMode) post(mode,'visual-flush'); if (visual && mode === visualMode && focusVisualId) { post(mode,'visual-focus',{id:focusVisualId}); focusVisualId = null; } }
  });
  $('inspectButton').addEventListener('click', () => {
    inspect = !inspect; $('inspectButton').setAttribute('aria-pressed', String(inspect));
    $('inspectButton').textContent = inspect ? '✓ Selección activa' : '⌖ Seleccionar elemento';
    $('inspectHint').hidden = !inspect;
    if (visual) { finishVisual(); return; }
    for (const mode of views.keys()) post(mode, 'inspect', { active:inspect });
  });
  $('visualButton').addEventListener('click',() => {
    if (visual) { finishVisual(); return; }
    resetSourceSelection();
    $('stylePanel').hidden=true;$('stylesButton').setAttribute('aria-pressed','false');
    clearTimeout(state.timer); render();
    inspect = false; $('inspectButton').setAttribute('aria-pressed','false'); $('inspectButton').textContent = '⌖ Seleccionar elemento'; $('inspectHint').hidden = true; $('inspectorPanel').hidden = true;
    // One editable document at a time; comparison stays available after finishing.
    visualMode = state.mode === 'classic' ? 'classic' : 'browser';
    visual = true; savedVisual = false; visualUi();
    for (const mode of views.keys()) { post(mode,'inspect',{active:false}); post(mode,'visual-mode',{active:mode === visualMode}); }
    if (state.mode === 'compare') toast('La edición está activa en la vista Navegador.');
  });
  $('closeInspector').addEventListener('click', () => { $('inspectorPanel').hidden = true; });
  $('inspectorToggle').addEventListener('click', () => {
    const expanded = $('inspectorToggle').getAttribute('aria-expanded') !== 'true';
    $('inspectorToggle').setAttribute('aria-expanded', String(expanded));
    $('inspectorBody').hidden = !expanded;
    $('inspectorToggleLabel').textContent = expanded ? 'Ocultar detalles ▴' : 'Ver detalles ▾';
  });
  $('resourceFilter').addEventListener('change', refreshResources);
  $('diagnosticButton').addEventListener('click', () => { if ($('previewSettings').matches(':popover-open')) $('previewSettings').hidePopover(); $('resourceDetails').open = true; $('resourceDetails').scrollIntoView({ behavior:'smooth', block:'start' }); });

  function showVersion(id) {
    const entry = history.entries.find(item => item.id === Number(id)); if (!entry) return;
    selectedVersion = entry.id; $('versionSelect').value = String(entry.id);
    $('savedVersion').value = entry.html; $('currentVersion').value = editor.value;
    $('savedVersionLabel').textContent = `${entry.label} · ${entry.name}`;
    const diff = compareVersions(editor.value, entry.html);
    $('versionComparison').textContent = diff.equal ? 'Esta versión coincide con el HTML actual.' : `Diferencias desde la línea ${diff.line}: bloque de ${diff.savedLines} líneas en la versión guardada y ${diff.currentLines} en la actual.`;
    $('restoreVersion').disabled = diff.equal && entry.name === state.name;
  }
  function refreshHistory(preferred) {
    const select = $('versionSelect'); select.replaceChildren();
    for (const entry of [...history.entries].reverse()) {
      const option = node('option', `${new Date(entry.time).toLocaleTimeString('es-ES')} · ${entry.label} · ${entry.name}`); option.value = entry.id; select.append(option);
    }
    const id = history.entries.some(item => item.id === preferred) ? preferred : history.entries.at(-1)?.id;
    $('versionSelect').disabled = !history.entries.length;
    $('saveVersion').disabled = !history.entries.length && !editor.value;
    if (id) showVersion(id);
    else {
      selectedVersion = undefined; $('savedVersion').value = ''; $('currentVersion').value = editor.value;
      $('savedVersionLabel').textContent = 'Sin versiones guardadas';
      $('versionComparison').textContent = 'El historial empezará cuando escribas o abras un documento.';
      $('restoreVersion').disabled = true;
    }
    $('historyInfo').textContent = `${history.entries.length} de 30 versiones · solo HTML · hasta 12 MB en memoria. Se pierden al cerrar o recargar. Las imágenes locales disponibles se conservan por separado en esta sesión.`;
  }
  function scheduleHistory() {
    if(historyTimer||!historyPending)return;
    historyTimer=setTimeout(()=>{historyTimer=null;if(historyPending){checkpoint();if($('historyDialog').open)refreshHistory(selectedVersion);}},Math.max(0,historyInterval-(Date.now()-historyLast)));
  }
  $('historyButton').addEventListener('click', async () => {
    if(visual)await new Promise(resolve=>{visualWaiters.push(resolve);finishVisual();});
    checkpoint();refreshHistory(selectedVersion);
    const request=new Event('history-open-request',{cancelable:true});
    if(!document.dispatchEvent(request))return;
    $('historyPermanentSection').hidden=true;$('sessionHistoryDetails').open=true;
    $('historyScopeNotice').textContent='Recuperación temporal de esta pestaña. Estos puntos se pierden al cerrar o recargar la aplicación. Descarga tu HTML para conservarlo.';
    $('historyDialog').showModal();
  });
  $('closeHistory').addEventListener('click', () => $('historyDialog').close());
  $('versionSelect').addEventListener('change', event => showVersion(event.target.value));
  $('saveVersion').addEventListener('click', () => {
    const label = $('versionName').value.trim() || 'Punto de restauración';
    const entry = checkpoint(label, true); if (entry) { refreshHistory(entry.id); $('versionName').value = ''; toast('Punto de restauración creado'); }
  });
  $('restoreVersion').addEventListener('click', () => {
    if(editor.readOnly){toast('Este proyecto está en solo lectura. Solicita edición antes de restaurar.');return;}
    const entry = history.entries.find(item => item.id === selectedVersion); if (!entry) return;
    cancelVisual(); resetSourceSelection(); checkpoint('Antes de restaurar');
    editor.value = entry.html; Object.assign(state, { name:entry.name, encoding:entry.encoding, basePath:entry.basePath, dirty:true });
    $('fileName').textContent = state.name; updateEditor(); render(); checkpoint(`Restaurada: ${entry.label}`);
    document.dispatchEvent(new Event('cloud-document-edited'));
    refreshHistory(entry.id); $('historyDialog').close(); toast('Versión restaurada. El HTML anterior permanece en el historial.');
  });
  return {
    clearHistory:() => { clearTimeout(historyTimer);historyTimer=null;historyPending=false;historyLast=Date.now();history.entries.length=0;selectedVersion=undefined;$('historyCount').textContent='0'; },
    prepareSwitch:() => { if(!visual)return Promise.resolve();return new Promise(resolve=>{visualWaiters.push(resolve);finishVisual();}); },
    setHistoryInterval:milliseconds => { historyInterval=milliseconds;clearTimeout(historyTimer);historyTimer=null;scheduleHistory(); },
    captureSession:() => ({entries:history.entries.slice(),sequence:history.sequence,selectedVersion,historyPending,historyLast,scroll:Object.fromEntries([...views].map(([mode,view])=>[mode,{...view.scroll}]))}),
    restoreSession:session => {
      clearTimeout(historyTimer);historyTimer=null;clearTimeout(sourceTimer);resetSourceSelection();
      history.entries=session?.entries?.slice() || [];history.sequence=session?.sequence || 0;selectedVersion=session?.selectedVersion;
      historyPending=Boolean(session?.historyPending);historyLast=session?.historyLast || Date.now();$('historyCount').textContent=history.entries.length;
      for(const [mode,view] of views)view.scroll={...(session?.scroll?.[mode] || {x:0,y:0})};
      scheduleHistory();
    },
    checkpoint, refreshResources, restoreScroll, syncSourceSelection, resetSourceSelection, onSourceSelection, inspecting:() => inspect,
    cancelVisual, applyingVisual:() => applyingVisual,
    deferRender:() => { if (!visual) return false; finishVisual(); return true; },
    onSourceEdit:() => { styles.invalidate(); if (visual && !applyingVisual) cancelVisual(); structureUi.pending(); },
    editingFor:mode => visual && mode === visualMode,
    onModeChange:() => { styles.reset(); if (visual) finishVisual(); },
    onEdit:() => { historyPending=true;scheduleHistory(); },
    resetScroll:() => { for (const view of views.values()) view.scroll = { x:0, y:0 }; },
    beginView:(mode, source) => { const scroll = views.get(mode)?.scroll || { x:0, y:0 }; const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2,'0')).join(''); const elements = new Map(), exclusions = [], masked = maskConditionals(source,mode); const view = { token, scroll, elements, exclusions, masked, nodes:new Map(), texts:editableTextRanges(source,mode,{elements,exclusions,masked}), changes:new Map(), resources:[], source, expectedSource:source }; views.set(mode, view); return view; },
    afterRender:() => { $('inspectorPanel').hidden = true; refreshResources(); structureUi.refresh(); }
  };
}
