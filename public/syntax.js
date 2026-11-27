import { htmlParser, parseCss } from './editor-vendor.js?v=1.5.10';
import { evaluateCondition } from './core.js?v=1.1.4';

const marker = /<!--\s*\[if\s+([^\]]+)\]\s*>(?:\s*<!--\s*>)?|<!\s*\[if\s+([^\]]+)\]\s*>|<!--\s*<!\s*\[endif\]\s*-->|<!\s*\[endif\]\s*(?:--\s*)?>/gi;
const blank = text => text.replace(/[^\r\n]/g, ' ');
export function maskConditionals(source, mode) {
  let output = '', previous = 0; const stack = [];
  for (const match of source.matchAll(marker)) {
    const text = source.slice(previous, match.index);
    output += stack.every(Boolean) ? text : blank(text);
    output += blank(match[0]);
    if (match[1] || match[2]) stack.push(evaluateCondition(match[1] || match[2], mode, 16));
    else if (stack.length) stack.pop();
    previous = match.index + match[0].length;
  }
  const tail = source.slice(previous);
  return output + (stack.every(Boolean) ? tail : blank(tail));
}

export function decodeCssAttribute(raw) {
  let text = '', offsets = [], previous = 0;
  for (const match of raw.matchAll(/&(?:quot|apos|amp|lt|gt|#\d+|#x[\da-f]+);/gi)) {
    for (let i = previous; i < match.index; i++) { text += raw[i]; offsets.push(i); }
    const entity = match[0].slice(1,-1).toLowerCase();
    let value = ({quot:'"',apos:"'",amp:'&',lt:'<',gt:'>'})[entity];
    if (!value) { const code = entity.startsWith('#x') ? parseInt(entity.slice(2),16) : Number(entity.slice(1)); value = code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '\ufffd'; }
    text += value; for (let i = 0; i < value.length; i++) offsets.push(match.index);
    previous = match.index + match[0].length;
  }
  for (let i = previous; i < raw.length; i++) { text += raw[i]; offsets.push(i); }
  offsets.push(raw.length); return { text, offsets };
}

function cssDelimiters(source) {
  const stack = []; let quote = '', comment = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i], next = source[i + 1];
    if (comment) { if (char === '*' && next === '/') { comment = false; i++; } continue; }
    if (char === '\\') { i++; continue; }
    if (quote) { if (char === quote) quote = ''; continue; }
    if (char === '/' && next === '*') { comment = true; i++; continue; }
    if (char === '"' || char === "'") { quote = char; continue; }
    if ('{(['.includes(char)) stack.push({ char, offset:i });
    else if ('})]'.includes(char)) { const open = stack.pop(); if (!open || '{(['.indexOf(open.char) !== '})]'.indexOf(char)) return { offset:i, message:`Delimitador CSS «${char}» sin apertura correspondiente.` }; }
  }
  if (stack.length) { const open = stack.at(-1); return { offset:open.offset, message:`Falta cerrar «${open.char}» en CSS.` }; }
  if (quote) return { offset:Math.max(0,source.length - 1), message:'Cadena CSS sin cerrar.' };
  if (comment) return { offset:Math.max(0,source.length - 1), message:'Comentario CSS sin cerrar.' };
  return null;
}

const optionalEnds = new Set('html head body p li dt dd rt rp optgroup option colgroup thead tbody tfoot tr td th'.split(' '));
const voidTags = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const cssMessages = { 'Colon is expected':'Falta «:» entre la propiedad CSS y su valor.', 'Identifier is expected':'Se esperaba un nombre de propiedad o identificador CSS.', 'Unexpected input':'Contenido CSS inesperado.', 'Semicolon or block is expected':'Se esperaba «;» o un bloque CSS.', 'RightParenthesis is expected':'Falta «)» en CSS.' };
export function syntaxDiagnostics(source) {
  const found = new Map();
  const add = (from, to, message, branch = '') => {
    from = Math.max(0,Math.min(from,Math.max(0,source.length - 1))); to = Math.max(from + 1,Math.min(to,source.length));
    const key = `${from}:${to}:${message}`;
    if (!found.has(key)) found.set(key, { from, to, severity:'error', message, source:'Sintaxis', branches:new Set() });
    if (branch) found.get(key).branches.add(branch);
  };
  const conditions = [];
  for (const match of source.matchAll(marker)) {
    if (match[1] || match[2]) conditions.push(match);
    else if (conditions.length) conditions.pop();
    else add(match.index,match.index + match[0].length,'Condicional MSO cerrado sin una apertura correspondiente.');
  }
  for (const match of conditions) add(match.index,match.index + match[0].length,'Falta cerrar el condicional con <![endif]>.');
  const cssCheck = (raw, offset, inline, branch) => {
    const decoded = inline ? decodeCssAttribute(raw) : { text:raw, offsets:null };
    const report = error => {
      const position = Math.max(0,Math.min(error.offset || 0,decoded.text.length));
      const from = offset + (decoded.offsets ? decoded.offsets[position] : position);
      add(from,from + 1,cssMessages[error.message] || `CSS: ${error.message}`,branch);
    };
    try { parseCss(decoded.text,{ context:inline ? 'declarationList':'stylesheet', onParseError:report }); } catch (error) { report(error); }
    const delimiter = cssDelimiters(decoded.text); if (delimiter) report(delimiter);
  };
  for (const mode of ['classic','browser']) {
    const masked = maskConditionals(source,mode), branch = mode === 'classic' ? 'Classic':'Navegador';
    const tree = htmlParser.configure({ dialect:'selfClosing' }).parse(masked);
    tree.iterate({ enter(ref) {
      const node = ref.node;
      if (node.type.isError) {
        let context = node.parent;
        while (context && !['OpenTag','CloseTag','Comment','AttributeValue'].includes(context.name)) context = context.parent;
        const message = context?.name === 'Comment' ? 'Comentario HTML sin cerrar.' : context?.name === 'AttributeValue' ? 'Valor de atributo sin cerrar; revisa las comillas.' : 'Sintaxis HTML incompleta o etiqueta mal cerrada.';
        add(context?.from ?? node.from, context?.to ?? node.to, message, branch);
      }
      if (node.name === 'Element') {
        const open = node.firstChild, close = node.lastChild;
        if (open?.name === 'OpenTag' && close?.name !== 'CloseTag') {
          const nameNode = open.getChild('TagName'), name = nameNode ? masked.slice(nameNode.from,nameNode.to).toLowerCase() : '';
          if (name && !optionalEnds.has(name) && !voidTags.has(name)) add(open.from,open.to,`Falta la etiqueta de cierre </${name}>.`,branch);
        }
      }
      if (node.name === 'StyleText') cssCheck(source.slice(node.from,node.to),node.from,false,branch);
      if (node.name === 'Attribute') {
        const name = node.getChild('AttributeName'), value = node.getChild('AttributeValue');
        if (name && value && masked.slice(name.from,name.to).toLowerCase() === 'style') {
          let from = value.from, to = value.to;
          if (/^["']/.test(source.slice(from,to))) { from++; if (source[to - 1] === source[value.from]) to--; }
          cssCheck(source.slice(from,to),from,true,branch);
        }
      }
    } });
  }
  return [...found.values()].sort((a,b) => a.from - b.from).slice(0,150).map(({ branches,...diagnostic }) => ({ ...diagnostic, message:diagnostic.message + (branches.size === 1 ? ` (${[...branches][0]})` : '') }));
}
