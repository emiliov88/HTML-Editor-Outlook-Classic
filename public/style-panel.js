import { describeStyleTarget, changeElementStyles, fontFamilies } from './element-styles.js?v=1.8.0';
const $=id=>document.getElementById(id);
const fields={'styleFont':'font-family','styleSize':'font-size','styleColor':'color','styleBackground':'background-color','styleBold':'font-weight','styleItalic':'font-style','styleUnderline':'text-decoration','styleAlign':'text-align'};
const hex=value=>{const rgb=String(value).match(/^rgba?\(\s*(\d+)[, ]+\s*(\d+)[, ]+\s*(\d+)/);return rgb?'#'+rgb.slice(1).map(n=>Math.min(255,Number(n)).toString(16).padStart(2,'0')).join(''):'#000000';};

export function createStylePanel({editor,getViews,post,enableInspect,prepare,apply,toast}) {
  let selected=null,pending=null;const touched=new Set();
  const panel=$('stylePanel');
  for(const family of fontFamilies){const option=document.createElement('option');option.value=family;option.textContent=family.split(',')[0].replace(/'/g,'');$('styleFont').append(option);}
  function clear(message='Selecciona un elemento en la vista previa.') {
    selected=null;pending=null;touched.clear();$('styleFields').disabled=true;$('styleTarget').textContent=message;$('styleError').textContent='';
  }
  function select(mode,view,entry,details) {
    if(panel.hidden || editor.value!==view.source)return;
    try {
      const description=describeStyleTarget(view.source,entry.start,mode);
      selected={mode,source:view.source,start:entry.start,id:entry.id,description};pending=null;touched.clear();
      $('styleTarget').textContent=`<${description.tag}>${description.block && description.block.tag!==description.tag?' · dentro de <'+description.block.tag+'>':''} · ${mode==='classic'?'Outlook Classic':'Navegador'}`;
      $('styleFields').disabled=false;$('styleError').textContent='';
      const target=$('styleAncestor');target.replaceChildren();
      for(const ancestor of description.ancestors){if(![...view.nodes.values()].some(node=>node.start===ancestor.start))continue;const option=document.createElement('option');option.value=ancestor.start;option.textContent='<'+ancestor.tag+'>';target.append(option);}
      $('styleBlock').disabled=!description.block;$('styleBlock').value=description.block?.tag || '';
      const currentFamily=String(details.fontFamily||'').toLowerCase().replace(/["']/g,'');
      $('styleFont').value=fontFamilies.find(family=>family.toLowerCase().replace(/["']/g,'')===currentFamily) || '';
      const size=Math.round(parseFloat(details.fontSize||'16')*100)/100;
      $('styleSize').value=Number.isFinite(size)&&size>=1&&size<=200?size:'';$('styleUnit').value='px';
      $('styleColor').value=hex(details.color);$('styleBackground').value=hex(details.background);
      $('styleTransparent').checked=details.background==='transparent' || /rgba\([^)]*,\s*0\s*\)/.test(details.background||'');
      $('styleBold').checked=details.fontWeight==='bold' || Number(details.fontWeight)>=600;
      $('styleItalic').checked=details.fontStyle==='italic';$('styleUnderline').checked=String(details.textDecoration).includes('underline');
      $('styleAlign').value=['left','center','right','justify'].includes(details.textAlign)?details.textAlign:'left';
    }catch(error){clear(error.message);}
  }
  $('stylesButton').addEventListener('click',async()=>{
    if(!panel.hidden){panel.hidden=true;$('stylesButton').setAttribute('aria-pressed','false');clear();return;}
    await prepare();panel.hidden=false;$('stylesButton').setAttribute('aria-pressed','true');clear();enableInspect();
  });
  $('closeStyles').addEventListener('click',()=>{panel.hidden=true;$('stylesButton').setAttribute('aria-pressed','false');clear();});
  $('styleAncestor').addEventListener('change',()=>{
    if(!selected)return;const view=getViews().get(selected.mode),entry=[...view.nodes.values()].find(node=>node.start===Number($('styleAncestor').value));
    if(entry && view.source===editor.value)post(selected.mode,'inspect-target',{nodeId:entry.id});
  });
  for(const [id,property] of Object.entries(fields))$(id).addEventListener('input',()=>touched.add(property));
  $('styleBackground').addEventListener('input',()=>{$('styleTransparent').checked=false;});
  $('styleUnit').addEventListener('change',()=>touched.add('font-size'));
  $('styleTransparent').addEventListener('change',()=>touched.add('background-color'));
  $('styleBlock').addEventListener('change',()=>touched.add('block'));
  $('styleForm').addEventListener('submit',event=>{
    event.preventDefault();if(!selected)return;
    if(editor.value!==selected.source){clear('El código cambió. Vuelve a seleccionar el elemento.');return;}
    try {
      const updates={};
      for(const property of touched){
        if(property==='block')continue;
        const id=Object.keys(fields).find(key=>fields[key]===property);
        updates[property]=property==='font-size'?$('styleSize').value+$('styleUnit').value:property==='background-color'&&$('styleTransparent').checked?'transparent':property==='font-weight'?($('styleBold').checked?'bold':'normal'):property==='font-style'?($('styleItalic').checked?'italic':'normal'):property==='text-decoration'?($('styleUnderline').checked?'underline':'none'):$(id).value;
      }
      const result=changeElementStyles(editor.value,selected.start,selected.mode,updates,touched.has('block')?$('styleBlock').value:undefined);
      if(result.html===editor.value){toast('No hay cambios de estilos para aplicar.');return;}
      if(result.html.length>2*1024*1024)throw Error('El HTML supera el límite de 2 MB.');
      const next={mode:selected.mode,start:result.selectedStart};apply(result.changes);pending=next;selected=null;$('styleFields').disabled=true;$('styleTarget').textContent='Actualizando estilos…';toast('Estilos aplicados. Puedes deshacerlos desde el editor.');
    }catch(error){$('styleError').textContent=error.message;}
  });
  return {
    select,
    ready(mode,view){if(panel.hidden||pending?.mode!==mode)return;const entry=[...view.nodes.values()].find(node=>node.start===pending.start);if(entry)post(mode,'inspect-target',{nodeId:entry.id});else clear();},
    invalidate(){if(!panel.hidden)clear('El código cambió. Selecciona el elemento de nuevo cuando se actualice la vista.');},
    reset(){clear();},
    active:()=>!panel.hidden
  };
}
