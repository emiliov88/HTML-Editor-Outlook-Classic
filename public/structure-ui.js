import { buildStructure, elementPath, tableHierarchy, tableFoldRanges } from './structure.js?v=1.5.10';
import { sourceSelectionCandidates } from './visual.js?v=1.5.10';

const $ = id => document.getElementById(id);
const make = (tag,text,className) => { const element = document.createElement(tag); if (text !== undefined) element.textContent = text; if (className) element.className = className; return element; };
const normalize = value => value.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();

export function createStructureTools({editor,state,getViews,navigate,prepare,busy}) {
  const panel = $('structurePanel'), button = $('structureButton'), list = $('tableTree'), search = $('tableSearch'), path = $('elementPath');
  let anchor, currentButton, pathKey = '', hierarchy = tableHierarchy([]), foldedLevel = 0;
  const expanded = new Map(), rows = new Map(), buttons = new Map(), branches = new Map();
  const models = () => busy() ? [] : [...getViews()].filter(([,view]) => view.source === editor.value).map(([mode,view]) => view.structure ||= buildStructure(view,mode));
  const modelFor = mode => models().find(model => model.mode === mode);
  const position = () => {
    if (!panel.matches(':popover-open')) return;
    const source = button.getBoundingClientRect(), box = panel.getBoundingClientRect();
    panel.style.left = Math.max(12,Math.min(source.left,innerWidth - box.width - 12)) + 'px';
    panel.style.top = Math.max(12,Math.min(source.bottom + 6,innerHeight - box.height - 12)) + 'px';
  };
  function clearPath(text = 'Selecciona código o un elemento de la vista previa') {
    anchor = undefined; pathKey = ''; path.replaceChildren(make('span',text,'path-empty'));
    currentButton?.removeAttribute('aria-current'); currentButton = undefined;
  }
  function markCurrent(table) {
    currentButton?.removeAttribute('aria-current'); currentButton = undefined;
    if (!table) return;
    const item = buttons.get(table.from); item?.setAttribute('aria-current','true'); currentButton = item;
    if (!panel.matches(':popover-open') || !item) return;
    for (let parent = item.parentElement; parent && parent !== list; parent = parent.parentElement) if (parent.tagName === 'DETAILS') parent.open = true;
    const scroller = list.parentElement, box = item.getBoundingClientRect(), area = scroller.getBoundingClientRect();
    if (box.top < area.top) scroller.scrollTop += box.top - area.top;
    else if (box.bottom > area.bottom) scroller.scrollTop += box.bottom - area.bottom;
  }
  function setPath(mode,id) {
    const model = modelFor(mode), entry = model?.byId.get(id);
    if (!entry) { clearPath(); return; }
    anchor = {mode,id}; const view = getViews().get(mode), key = `${view.token}:${id}`;
    const parts = elementPath(model,id);
    if (key !== pathKey) {
      pathKey = key; path.replaceChildren();
      for (const [index,item] of parts.entries()) {
        if (index) path.append(make('span','›','path-separator'));
        const crumb = make('button',item.tag + (item.htmlId ? '#' + item.htmlId : ''),'path-button');
        crumb.type = 'button'; crumb.title = `${item.tag}${item.htmlId ? '#' + item.htmlId : ''} · línea ${item.line}`;
        crumb.dataset.nodeId = item.id; crumb.dataset.tag = item.tag;
        if (index === parts.length - 1) crumb.setAttribute('aria-current','location');
        crumb.addEventListener('click',() => navigate(mode,item.id)); path.append(crumb);
      }
      const scopes = models().filter(other => other.entries.has(entry.from));
      if (scopes.length === 1) path.append(make('span',mode === 'classic' ? 'Classic' : 'Navegador','path-scope'));
      path.scrollLeft = path.scrollWidth;
    }
    const table = [...parts].reverse().find(item => item.tag === 'table');
    markCurrent(table && hierarchy.byStart.get(table.from));
  }
  function fromSource() {
    const available = models().sort((a,b) => Number(b.mode === state.mode) - Number(a.mode === state.mode));
    for (const model of available) {
      const view = getViews().get(model.mode), ids = sourceSelectionCandidates(view,{from:editor.selectionStart,to:editor.selectionEnd});
      if (ids.length) { setPath(model.mode,ids[0]); return; }
    }
    clearPath('Sin elemento visible en esta selección');
  }
  function filterTree() {
    const terms = normalize(search.value).trim().split(/\s+/).filter(Boolean), kept = new Set(); let matches = 0;
    for (const table of hierarchy.tables) {
      const text = normalize(`${table.label} ${table.className} ${table.width} línea ${table.line} nivel ${table.depth}`);
      if (!terms.every(term => text.includes(term))) continue;
      matches++; let item = table;
      while (item && !kept.has(item.from)) { kept.add(item.from); item = hierarchy.byStart.get(item.parentTable); }
    }
    for (const table of hierarchy.tables) {
      rows.get(table.from).hidden = !kept.has(table.from);
      const branch = branches.get(table.from);
      if (branch) branch.open = terms.length ? kept.has(table.from) : expanded.get(table.id) ?? table.depth === 1;
    }
    $('tableTreeEmpty').hidden = matches > 0;
    $('tableTreeCount').textContent = terms.length ? `${matches} coincidencias · ${hierarchy.tables.length} tablas` : `${hierarchy.tables.length} tablas · ${hierarchy.maxDepth} niveles`;
    $('tableTreeEmpty').textContent = hierarchy.tables.length ? 'No hay tablas con este filtro.' : editor.value.trim() ? 'Este documento no contiene tablas disponibles.' : 'Abre un documento HTML para ver sus tablas.';
  }
  function refresh(force = false) {
    hierarchy = tableHierarchy(models()); list.replaceChildren(); rows.clear(); buttons.clear(); branches.clear();
    if (!force && !panel.matches(':popover-open')) { if (anchor) setPath(anchor.mode,anchor.id); return; }
    const tasks = [{tables:hierarchy.roots,parent:list}];
    while (tasks.length) {
      const {tables,parent} = tasks.pop();
      const ul = make('ul'); parent.append(ul);
      for (const table of tables) {
        const li = make('li'); rows.set(table.from,li); ul.append(li);
        const link = make('button',undefined,'table-link'); link.type = 'button'; link.dataset.tableFrom = String(table.from);
        link.title = `${table.label} · línea ${table.line} · nivel ${table.depth}`;
        link.append(make('span',table.label,'table-label'),make('span',`L.${table.line} · nivel ${table.depth}${table.width ? ' · ancho ' + table.width : ''}${table.refs.length === 1 ? table.refs[0].mode === 'classic' ? ' · Classic' : ' · Navegador' : ''}`,'table-meta'));
        link.addEventListener('click',event => {
          event.preventDefault(); event.stopPropagation();
          const target = table.refs.find(ref => ref.mode === state.mode) || table.refs[0];
          panel.hidePopover(); navigate(target.mode,target.id);
        });
        buttons.set(table.from,link);
        if (table.children.length) {
          const details = make('details'), summary = make('summary');
          details.dataset.tableBranch = String(table.from); details.open = expanded.get(table.id) ?? table.depth === 1;
          summary.append(link); details.append(summary); li.append(details); branches.set(table.from,details);
          details.addEventListener('toggle',() => { if (!search.value.trim()) expanded.set(table.id,details.open); });
          tasks.push({tables:table.children,parent:details});
        } else li.append(link);
      }
    }
    $('foldDepth').replaceChildren(make('option','Todo abierto'));
    $('foldDepth').firstElementChild.value = '0';
    for (let level = 1; level <= hierarchy.maxDepth; level++) {
      const option = make('option',level === 1 ? 'Nivel 1 · Tablas principales' : `Hasta nivel ${level}`); option.value = String(level); $('foldDepth').append(option);
    }
    if (foldedLevel > hierarchy.maxDepth) foldedLevel = 0;
    $('foldDepth').value = String(foldedLevel); updateFoldButtons(); filterTree();
    if (anchor) setPath(anchor.mode,anchor.id);
  }
  function updateFoldButtons() {
    $('foldDepth').disabled = !hierarchy.tables.length;
    $('foldMore').disabled = !hierarchy.tables.length || foldedLevel === 0;
    $('foldLess').disabled = !hierarchy.tables.length || foldedLevel === 1;
  }
  function applyLevel(level) {
    foldedLevel = level; $('foldDepth').value = String(level);
    editor.foldTables(tableFoldRanges(hierarchy,level)); updateFoldButtons();
  }
  function pending() {
    clearPath('Actualizando estructura…'); list.replaceChildren(); rows.clear(); buttons.clear(); branches.clear();
    hierarchy = tableHierarchy([]); $('foldDepth').disabled = true; $('foldMore').disabled = true; $('foldLess').disabled = true;
    $('tableTreeCount').textContent = 'Actualizando índice…'; $('tableTreeEmpty').hidden = false; $('tableTreeEmpty').textContent = 'La estructura estará disponible al actualizarse la vista.';
  }
  $('indentGuides').checked = editor.indentGuides;
  $('indentGuides').addEventListener('change',() => editor.setIndentGuides($('indentGuides').checked));
  $('foldDepth').addEventListener('change',() => applyLevel(Number($('foldDepth').value)));
  $('foldMore').addEventListener('click',() => applyLevel(foldedLevel >= hierarchy.maxDepth ? 0 : foldedLevel + 1));
  $('foldLess').addEventListener('click',() => applyLevel(foldedLevel === 0 ? hierarchy.maxDepth : Math.max(1,foldedLevel - 1)));
  search.addEventListener('input',filterTree);
  panel.addEventListener('beforetoggle',event => {
    if (event.target !== panel) return;
    if (event.newState === 'open') { if (prepare()) pending(); else refresh(true); requestAnimationFrame(position); }
  });
  panel.addEventListener('toggle',event => {
    if (event.target !== panel) return;
    button.setAttribute('aria-expanded',String(panel.matches(':popover-open'))); position();
    if (panel.matches(':popover-open') && anchor) setPath(anchor.mode,anchor.id);
  });
  window.addEventListener('resize',position); window.addEventListener('scroll',position,{capture:true,passive:true});
  clearPath();
  return {refresh,setPath,fromSource,pending,reset:() => {anchor = undefined; pathKey = ''; foldedLevel = 0; expanded.clear(); search.value = ''; clearPath();}};
}
