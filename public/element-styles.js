import { htmlParser, parseCss } from './editor-vendor.js?v=1.5.10';
import { maskConditionals, decodeCssAttribute } from './syntax.js?v=1.5.10';

export const fontFamilies = ['Arial, Helvetica, sans-serif','Verdana, Geneva, sans-serif','Tahoma, Geneva, sans-serif',"'Trebuchet MS', Arial, sans-serif",'Georgia, serif',"'Times New Roman', Times, serif","'Courier New', Courier, monospace"];
const blocks = /^(p|h[1-6])$/;
const forbidden = /^(head|script|style|title|textarea|template|noscript|svg|math|iframe|object|embed)$/;
const tagOf = (node,source) => { const name=node.firstChild?.getChild('TagName');return name ? source.slice(name.from,name.to).toLowerCase() : ''; };

function selectedElement(source,start,mode) {
  const masked=maskConditionals(source,mode),tree=htmlParser.configure({dialect:'selfClosing'}).parse(masked);
  let found;
  tree.iterate({enter(ref){if(ref.node.name==='Element' && ref.node.firstChild?.from===start)found=ref.node;}});
  if(!found || !['OpenTag','SelfClosingTag'].includes(found.firstChild?.name))throw Error('Vuelve a seleccionar el elemento en la vista previa.');
  for(let current=found;current;current=current.parent)if(current.name==='Element' && forbidden.test(tagOf(current,source)))throw Error('Este elemento no admite edición visual de estilos.');
  return found;
}

export function describeStyleTarget(source,start,mode='browser') {
  const selected=selectedElement(source,start,mode),ancestors=[];let block;
  for(let current=selected;current;current=current.parent)if(current.name==='Element') {
    const tag=tagOf(current,source);if(forbidden.test(tag)||tag==='html')break;
    ancestors.push({start:current.firstChild.from,tag});
    if(!block && blocks.test(tag))block={tag,start:current.firstChild.from};
  }
  return {tag:tagOf(selected,source),ancestors,block};
}

function validValue(property,value) {
  const inherit=value===null;
  value=inherit?'':String(value).trim();
  const valid={
    'font-family':()=>fontFamilies.includes(value),
    'font-size':()=>/^(?:\d+(?:\.\d+)?)(px|pt)$/.test(value) && parseFloat(value)>=1 && parseFloat(value)<=200,
    'color':()=>/^#[\da-f]{6}$/i.test(value),
    'background-color':()=>value==='transparent' || /^#[\da-f]{6}$/i.test(value),
    'font-weight':()=>['normal','bold'].includes(value),
    'font-style':()=>['normal','italic'].includes(value),
    'text-decoration':()=>['none','underline'].includes(value),
    'text-align':()=>['left','center','right','justify'].includes(value)
  };
  if(!Object.hasOwn(valid,property)||(!inherit&&!valid[property]()))throw Error('El valor del estilo no es válido.');
  return inherit?null:value;
}
const escapeAttribute = (text,quote) => text.replace(/&/g,'&amp;').replace(quote==='"'?/"/g:/'/g,quote==='"'?'&quot;':'&#39;');

// Only the selected declarations and tag names are patched. Never serialize a
// preview DOM: it has already lost Outlook conditional comments and VML.
export function changeElementStyles(source,start,mode,updates={},blockTag) {
  const selected=selectedElement(source,start,mode),open=selected.firstChild,changes=[];
  const values=Object.entries(updates).map(([property,value])=>[property,validValue(property,value)]);
  if(values.length) {
    for(let child=open.firstChild;child;child=child.nextSibling)if(child.type.isError)throw Error('Corrige primero la etiqueta HTML del elemento.');
    const styles=open.getChildren('Attribute').filter(attribute=>{
      const name=attribute.getChild('AttributeName');return name && source.slice(name.from,name.to).toLowerCase()==='style';
    });
    if(styles.length>1)throw Error('El elemento tiene atributos style duplicados. Corrígelos antes de editar sus estilos.');
    const additions=values.filter(([,value])=>value!==null).map(([property,value])=>`${property}: ${value} !important;`).join(' ');
    if(styles.length) {
      const attribute=styles[0],value=attribute.getChild('AttributeValue') || attribute.getChild('UnquotedAttributeValue');
      if(!value)throw Error('El atributo style está incompleto. Corrígelo antes de continuar.');
      const raw=source.slice(value.from,value.to),quote=/^["']/.test(raw)?raw[0]:'',content=quote?raw.slice(1,-1):raw;
      if(quote && raw.at(-1)!==quote)throw Error('El atributo style está incompleto.');
      const decoded=decodeCssAttribute(content);let invalid=false;
      const css=parseCss(decoded.text,{context:'declarationList',positions:true,parseValue:false,onParseError(){invalid=true;}});
      const removals=[];
      css.children.forEach(declaration=>{
        if(declaration.type!=='Declaration'){invalid=true;return;}
        if(values.some(([property])=>property===declaration.property.toLowerCase())) {
          const end=declaration.loc.end.offset;
          removals.push({from:decoded.offsets[declaration.loc.start.offset],to:decoded.offsets[end+(decoded.text[end]===';'?1:0)]});
        }
      });
      if(invalid)throw Error('El estilo contiene CSS incompleto. Corrígelo antes de usar el editor visual.');
      let next=content;
      for(const removal of removals.sort((a,b)=>b.from-a.from))next=next.slice(0,removal.from)+next.slice(removal.to);
      if(additions){next=next.trimEnd();next+=(next?(next.endsWith(';')?' ':'; '):'')+escapeAttribute(additions,quote||'"');}
      if(next!==content)changes.push({from:value.from,to:value.to,insert:quote?quote+next+quote:'"'+next+'"'});
    } else if(additions) {
      const end=source.slice(open.from,open.to).match(/\/?\s*>$/);if(!end)throw Error('La etiqueta HTML está incompleta.');
      const at=open.to-end[0].length;changes.push({from:at,to:at,insert:` style="${escapeAttribute(additions,'"')}"`});
    }
  }
  if(blockTag!==undefined) {
    if(!blocks.test(blockTag))throw Error('Elige un párrafo o un título de H1 a H6.');
    let block=selected;
    while(block && !(block.name==='Element' && blocks.test(tagOf(block,source))))block=block.parent;
    const opening=block?.firstChild?.getChild('TagName'),closing=block?.lastChild?.name==='CloseTag'?block.lastChild.getChild('TagName'):null;
    if(!opening || !closing || source.slice(closing.from,closing.to).toLowerCase()!==tagOf(block,source))throw Error('Selecciona un párrafo o título con su etiqueta de cierre.');
    if(tagOf(block,source)!==blockTag)for(const name of [opening,closing])changes.push({from:name.from,to:name.to,insert:blockTag});
  }
  changes.sort((a,b)=>a.from-b.from);
  let html=source;for(const change of [...changes].reverse())html=html.slice(0,change.from)+change.insert+html.slice(change.to);
  const selectedStart=start+changes.filter(change=>change.to<=start).reduce((sum,change)=>sum+change.insert.length-(change.to-change.from),0);
  return {html,changes,selectedStart};
}
