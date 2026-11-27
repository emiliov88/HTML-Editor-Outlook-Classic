const omitted = new Set('head script style title meta link template noscript svg math'.split(' '));

export function buildStructure(view, mode) {
  const entries = new Map(), byId = new Map();
  for (const entry of view.nodes.values()) {
    const element = view.elements.get(entry.start);
    if (!element || omitted.has(entry.tag)) continue;
    const item = {...entry,...element,from:entry.start,to:element.end,mode};
    entries.set(item.from,item); byId.set(item.id,item);
  }
  return {entries,byId,mode,source:view.source};
}

export function elementPath(model, id) {
  const path = [], seen = new Set(); let entry = model.byId.get(id);
  while (entry && !seen.has(entry.from)) {
    seen.add(entry.from); path.unshift(entry); entry = model.entries.get(entry.parent);
  }
  const content = path.filter(item => !['html','body'].includes(item.tag) && !item.tag.includes(':'));
  return content.length ? content : path;
}

export function tableHierarchy(models) {
  const merged = new Map();
  for (const model of models) for (const item of model.entries.values()) {
    if (item.tag !== 'table') continue;
    let parent = model.entries.get(item.parent); const seen = new Set();
    while (parent && parent.tag !== 'table' && !seen.has(parent.from)) { seen.add(parent.from); parent = model.entries.get(parent.parent); }
    if (!merged.has(item.from)) merged.set(item.from,{...item,parentTable:parent?.tag === 'table' && parent.from < item.from ? parent.from : null,refs:[],children:[]});
    merged.get(item.from).refs.push({mode:model.mode,id:item.id});
  }
  const tables = [...merged.values()].sort((a,b) => a.from - b.from);
  for (const [index,table] of tables.entries()) {
    const parent = merged.get(table.parentTable);
    table.number = index + 1; table.depth = (parent?.depth || 0) + 1;
    table.label = `Tabla ${table.number}${table.htmlId ? ' #' + table.htmlId : table.className ? ' .' + table.className.split(/\s+/)[0] : ''}`;
    if (parent) parent.children.push(table);
  }
  return {tables,roots:tables.filter(table => !merged.has(table.parentTable)),byStart:merged,maxDepth:tables.reduce((max,table) => Math.max(max,table.depth),0)};
}

export function tableFoldRanges(hierarchy, depth) {
  if (!Number.isInteger(depth) || depth < 1) return [];
  return hierarchy.tables.filter(table => table.depth === depth && table.contentEnd > table.openEnd)
    .map(table => ({from:table.openEnd,to:table.contentEnd}));
}
