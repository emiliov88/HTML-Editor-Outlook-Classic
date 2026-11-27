import { htmlParser } from './editor-vendor.js?v=1.5.10';
import { maskConditionals } from './syntax.js?v=1.5.10';

const textTags = new Set('body h1 h2 h3 h4 h5 h6 p span a b strong i em u s small td th li div blockquote font center'.split(' '));
const forbidden = new Set('head script style textarea title template noscript svg math'.split(' '));
const elementTag = (element, source) => { const name = element?.firstChild?.getChild('TagName'); return name ? source.slice(name.from,name.to).toLowerCase() : ''; };

export function editableTextRanges(source, mode, { elements, exclusions, masked = maskConditionals(source,mode) } = {}) {
  const ranges = [];
  const tree = htmlParser.configure({dialect:'selfClosing'}).parse(masked);
  const eligible = element => {
    let allowed = false;
    for (let parent = element; parent; parent = parent.parent) if (parent.name === 'Element') {
      const tag = elementTag(parent,masked);
      if (forbidden.has(tag)) return false;
      if (textTags.has(tag)) allowed = true;
    }
    return allowed || element?.name === 'Document';
  };
  tree.iterate({enter(ref) {
    const node = ref.node;
    if (exclusions && ['Comment','DoctypeDecl','ProcessingInst'].includes(node.name)) exclusions.push({from:node.from,to:node.to});
    if (elements && node.name === 'Element' && ['OpenTag','SelfClosingTag'].includes(node.firstChild?.name)) {
      const open = node.firstChild, close = node.lastChild;
      let parent = node.parent;
      while (parent && !(parent.name === 'Element' && ['OpenTag','SelfClosingTag'].includes(parent.firstChild?.name))) parent = parent.parent;
      const attributes = new Map(open.getChildren('Attribute').map(attribute => {
        const name = attribute.getChild('AttributeName'), value = attribute.getChild('AttributeValue') || attribute.getChild('UnquotedAttributeValue');
        return [name ? source.slice(name.from,name.to).toLowerCase() : '',value ? source.slice(value.from,value.to).replace(/^(["'])([\s\S]*)\1$/,'$2') : ''];
      }));
      elements.set(open.from, { openEnd:open.to, contentEnd:close?.name === 'CloseTag' ? close.from : node.to, end:node.to, parent:parent?.firstChild.from ?? null, htmlId:attributes.get('id') || '', className:attributes.get('class') || '', width:attributes.get('width') || '' });
    }
    if (['Text','EntityReference','CharacterReference'].includes(node.name) && eligible(node.parent)) {
      let start = null;
      const push = end => { if (start !== null && /\S/.test(source.slice(start,end))) ranges.push({from:start,to:end,parent:node.parent.from}); start = null; };
      for (let i = node.from; i < node.to; i++) {
        if (source[i] === masked[i]) { if (start === null) start = i; }
        else push(i);
      }
      push(node.to);
    }
    if (node.name === 'Element' && textTags.has(elementTag(node,masked)) && eligible(node)) {
      const open = node.firstChild, close = node.lastChild;
      if (open?.name === 'OpenTag' && close?.name === 'CloseTag' && !source.slice(open.to,close.from).trim()) ranges.push({from:open.to,to:close.from,parent:node.from});
    }
  }});
  ranges.sort((a,b) => a.from - b.from);
  if (!source.trim()) ranges.push({from:0,to:source.length,parent:0});
  const merged = [];
  for (const range of ranges) {
    const previous = merged.at(-1);
    if (previous && previous.parent === range.parent && previous.to === range.from) previous.to = range.to;
    else merged.push({...range});
  }
  return new Map(merged.map((range,index) => [String(index + 1),{...range,raw:source.slice(range.from,range.to)}]));
}

// Text clicks should lead to editable text, including nested <strong>/<span>.
// Structural elements retain their opening tag so table/image attributes are
// immediately available. All ranges use the editor's normalized document.
export function inspectionRange(entry, texts, elements) {
  const element = elements.get(entry.start);
  if (element && textTags.has(entry.tag) && !['body','td','th'].includes(entry.tag)) {
    for (const range of texts.values()) {
      if (range.from < element.openEnd || range.to > element.contentEnd) continue;
      const leading = range.raw.search(/\S/);
      if (leading >= 0) return { from:range.from + leading, to:range.to - (range.raw.length - range.raw.trimEnd().length) };
    }
  }
  return { from:entry.start, to:entry.end };
}

const nonRenderedTags = new Set('head script style textarea title template noscript svg math iframe frame frameset object embed form input button select video audio source track link meta base applet portal'.split(' '));

// Innermost enclosing element first; larger containers are fallbacks when a
// VML wrapper or another source node has been unwrapped in the preview.
export function sourceSelectionCandidates(view, selection) {
  const {source,masked,nodes,elements,exclusions = []} = view;
  if (!Number.isInteger(selection.from) || !Number.isInteger(selection.to) || selection.from < 0 || selection.to < selection.from || selection.to > source.length) return [];
  let {from,to} = selection;
  if (from !== to) {
    const raw = source.slice(from,to), leading = raw.match(/^[ \t\r\n]*/)[0].length;
    if (leading === raw.length) return [];
    from += leading; to -= raw.match(/[ \t\r\n]*$/)[0].length;
    if (!/\S/.test(masked.slice(from,to))) return [];
  } else {
    let point = Math.min(from,source.length - 1);
    // On an indented line inspect the next meaningful character on that line.
    while (point < source.length && /[ \t]/.test(source[point])) point++;
    if (source[point] !== masked[point]) return [];
  }
  const caret = from === to;
  if (exclusions.some(range => range.from <= from && (caret ? from < range.to : to <= range.to))) return [];
  const candidates = [...nodes.values()].map(entry => ({entry,end:elements.get(entry.start)?.end ?? entry.end}))
    .filter(({entry,end}) => entry.start <= from && (caret ? from < end : to <= end))
    .sort((a,b) => (a.end - a.entry.start) - (b.end - b.entry.start) || b.entry.start - a.entry.start);
  if (candidates.some(({entry}) => nonRenderedTags.has(entry.tag))) return [];
  return candidates.slice(0,128).map(({entry}) => entry.id);
}

export function escapeVisualText(text) {
  return String(text).replace(/\r\n?/g,'\n').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\n/g,'<br>');
}

export function applyVisualChanges(source, ranges, changes) {
  const patches = [];
  for (const [id, text] of changes) {
    const range = ranges.get(id);
    if (!range || typeof text !== 'string') throw Error('El texto seleccionado ya no pertenece a esta vista.');
    patches.push({...range,replacement:escapeVisualText(text)});
  }
  patches.sort((a,b) => b.from - a.from);
  let previous = source.length + 1, result = source;
  for (const patch of patches) {
    if (patch.from < 0 || patch.to > source.length || patch.to > previous) throw Error('Los fragmentos de texto se solapan.');
    result = result.slice(0,patch.from) + patch.replacement + result.slice(patch.to);
    previous = patch.from;
  }
  return result;
}

export function minimalTextChange(before, after) {
  let from = 0, endBefore = before.length, endAfter = after.length;
  while (from < endBefore && from < endAfter && before[from] === after[from]) from++;
  while (endBefore > from && endAfter > from && before[endBefore - 1] === after[endAfter - 1]) { endBefore--; endAfter--; }
  return {from,to:endBefore,insert:after.slice(from,endAfter)};
}
