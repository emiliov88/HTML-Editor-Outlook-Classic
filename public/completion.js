import { EditorState, CompletionContext, css, cssCompletionSource, syntaxTree, ensureSyntaxTree } from './editor-vendor.js?v=1.5.10';

function cssValues(result,state,pos) {
  if (!result || typeof CSS === 'undefined' || !CSS.supports) return result;
  let node = syntaxTree(state).resolveInner(pos,-1);
  while (node && node.name !== 'Declaration') node = node.parent;
  const name = node?.getChild('PropertyName');
  if (!name || pos <= name.to || !/^\s*:/.test(state.sliceDoc(name.to,pos))) return result;
  const property = state.sliceDoc(name.from,name.to);
  if (property.startsWith('--') || !CSS.supports(property,'initial')) return result;
  return {...result,options:result.options.filter(option => typeof option.apply === 'function' || CSS.supports(property,option.label))};
}

// Inline styles use a CSS declaration list rather than a full stylesheet.
// Parse a small local wrapper so property/value completion also works while
// the attribute's closing quote has not yet been typed. No network sources.
export function localCompletions(context) {
  let attribute = syntaxTree(context.state).resolve(context.pos,-1);
  while (attribute && attribute.name !== 'Attribute') attribute = attribute.parent;
  const name = attribute?.getChild('AttributeName');
  const value = attribute?.getChild('AttributeValue') || attribute?.getChild('UnquotedAttributeValue');
  if (name && value && context.state.sliceDoc(name.from,name.to).toLowerCase() === 'style') {
    const raw = context.state.sliceDoc(value.from,value.to), quoted = /^["']/.test(raw);
    const from = value.from + (quoted ? 1 : 0), to = value.to - (quoted && raw.length > 1 && raw.at(-1) === raw[0] ? 1 : 0);
    if (context.pos >= from && context.pos <= to) {
      const declaration = context.state.sliceDoc(from,to), doc = 'x{' + declaration + '}', pos = context.pos - from + 2;
      const state = EditorState.create({doc,extensions:[css()]}); ensureSyntaxTree(state,doc.length,100);
      const result = cssValues(cssCompletionSource(new CompletionContext(state,pos,context.explicit)),state,pos);
      return result ? {...result,from:from + result.from - 2,...(result.to === undefined ? {} : {to:from + result.to - 2})} : null;
    }
  }
  for (const source of context.state.languageDataAt('autocomplete',context.pos)) {
    if (typeof source !== 'function') continue;
    const result = source(context); if (result) return cssValues(result,context.state,context.pos);
  }
  return null;
}
