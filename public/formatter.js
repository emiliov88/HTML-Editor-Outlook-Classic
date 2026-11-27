import { beautifyHtml } from './formatter-vendor.js?v=1.5.10';
import { htmlParser } from './editor-vendor.js?v=1.5.10';
import { normalizeFormatOptions } from './preferences.js?v=1.5.10';

function protectText(source) {
  let prefix = 'LABFORMAT'; while (source.includes(prefix)) prefix += 'X';
  const ranges = [], values = [];
  htmlParser.configure({dialect:'selfClosing'}).parse(source).iterate({enter(ref) {
    if (!['Text','EntityReference','CharacterReference'].includes(ref.name)) return;
    const raw = source.slice(ref.from,ref.to);
    const leading = raw.match(/^[ \t\r\n]*/)[0].length, trailing = raw.match(/[ \t\r\n]*$/)[0].length;
    if (leading < raw.length) ranges.push({from:ref.from + leading,to:ref.to - trailing,raw:raw.slice(leading,raw.length - trailing)});
  }});
  let previous = 0, html = '';
  for (const range of ranges) {
    if (range.from < previous) continue;
    html += source.slice(previous,range.from) + prefix + '_' + values.length + '_';
    values.push(range.raw); previous = range.to;
  }
  html += source.slice(previous);
  return {html,restore:formatted => formatted.replace(new RegExp(prefix + '_(\\d+)_','g'),(_,id) => values[Number(id)])};
}

function formatAttributes(source, options) {
  const tags = [], rawTags = new Set(['pre','textarea','script','style','xmp']);
  const tagName = element => element?.firstChild?.getChild('TagName');
  htmlParser.configure({dialect:'selfClosing'}).parse(source).iterate({enter(ref) {
    const node = ref.node;
    if (!['OpenTag','SelfClosingTag'].includes(node.name) || !['EndTag','SelfClosingEndTag'].includes(node.lastChild?.name)) return;
    for (let parent = node.parent; parent; parent = parent.parent) {
      if (parent.name !== 'Element') continue;
      const name = tagName(parent);
      if (name && rawTags.has(source.slice(name.from,name.to).toLowerCase())) return;
      const opening = parent.firstChild;
      if (opening && /white-space\s*:\s*(?:pre(?:-wrap|-line)?|break-spaces)|xml:space\s*=\s*["']preserve/i.test(source.slice(opening.from,opening.to))) return;
    }
    const attributes = [];
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if (child.name === 'Attribute') attributes.push(source.slice(child.from,child.to));
      else if (!['StartTag','TagName','EndTag','SelfClosingEndTag'].includes(child.name)) return;
    }
    if (attributes.length) tags.push({from:node.from,to:node.to,nameEnd:node.getChild('TagName').to,closing:source.slice(node.lastChild.from,node.to),attributes});
  }});
  const unit = options.formatIndent === 'tabs' ? '\t' : ' '.repeat(Number(options.formatIndent));
  const columns = text => { let column = 0; for (const char of text) column = char === '\t' ? column + 4 - column % 4 : column + 1; return column; };
  const result = []; let previous = 0, tail = '';
  const append = chunk => { result.push(chunk); const newline = chunk.lastIndexOf('\n'); tail = newline < 0 ? tail + chunk : chunk.slice(newline + 1); };
  for (const tag of tags) {
    append(source.slice(previous,tag.from));
    const line = tail, indent = line.match(/^[ \t]*/)[0];
    let opening = source.slice(tag.from,tag.nameEnd), column = options.formatLineLength ? columns(line + opening) : 0;
    for (const attribute of tag.attributes) {
      const length = options.formatLineLength ? columns(attribute.split('\n')[0]) : 0;
      const separate = options.formatAttributes || options.formatLineLength > 0 && column + 1 + length + tag.closing.length > options.formatLineLength;
      const gap = separate ? '\n' + indent + unit : ' ';
      opening += gap + attribute;
      if (options.formatLineLength) column = attribute.includes('\n') ? columns(attribute.slice(attribute.lastIndexOf('\n') + 1)) : (separate ? columns(indent + unit) : column + 1) + length;
    }
    opening += options.formatAttributes ? '\n' + indent + tag.closing : tag.closing;
    append(opening); previous = tag.to;
  }
  append(source.slice(previous)); return result.join('');
}

export function formatHtml(source, settings = {}) {
  if (!source.trim()) return source;
  const options = normalizeFormatOptions(settings);
  const protectedText = protectText(source);
  const sensitive = [...source.matchAll(/<([a-z][\w:.-]*)\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)]
    .filter(match => /white-space\s*:\s*(?:pre(?:-wrap|-line)?|break-spaces)|xml:space\s*=\s*["']preserve/i.test(match[0])).map(match => match[1].toLowerCase());
  const formatted = protectedText.restore(beautifyHtml(protectedText.html, {
    indent_size:options.formatIndent === 'tabs' ? 4 : Number(options.formatIndent), indent_char:' ', indent_with_tabs:options.formatIndent === 'tabs', indent_inner_html:true,
    preserve_newlines:false, max_preserve_newlines:1, extra_liners:options.formatBlankLines ? ['table','section','article','header','footer','main','aside','nav'] : [],
    wrap_line_length:0, wrap_attributes:'preserve', end_with_newline:true,
    unformatted:[...beautifyHtml.defaultOptions().inline,...sensitive],
    content_unformatted:['pre','textarea','script','style','xmp','p','h1','h2','h3','h4','h5','h6'],
    inline_custom_elements:false
  }));
  return formatAttributes(formatted,options);
}

// Whitespace edits let CodeMirror map the cursor and folded regions without
// treating formatting as a document replacement.
export function formattingChanges(source, formatted) {
  const changes = []; let from = 0, target = 0;
  const whitespace = char => char !== undefined && /[ \t\r\n]/.test(char);
  while (from < source.length || target < formatted.length) {
    if (whitespace(source[from]) || whitespace(formatted[target])) {
      const start = from, targetStart = target;
      while (whitespace(source[from])) from++;
      while (whitespace(formatted[target])) target++;
      const insert = formatted.slice(targetStart,target);
      if (source.slice(start,from) !== insert) changes.push({from:start,to:from,insert});
    }
    if (from === source.length && target === formatted.length) break;
    if (source[from] !== formatted[target]) throw Error('El formato no se ha aplicado porque cambiaría el contenido. Revisa los problemas de sintaxis.');
    from++; target++;
  }
  return changes;
}
