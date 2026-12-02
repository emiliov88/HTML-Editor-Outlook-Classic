// Advisory only: never reject, rewrite or fetch the document's image URLs.
export function imageReferenceWarning(html) {
  let local=false,embedded=false;
  const decode=value=>value.replace(/&#(x[a-f\d]+|\d+);?|&(amp|colon|Tab|NewLine);/gi,(all,numeric,named)=>{
    if(named)return {amp:'&',colon:':',tab:'\t',newline:'\n'}[named.toLowerCase()];
    const point=numeric[0].toLowerCase()==='x'?parseInt(numeric.slice(1),16):Number(numeric);
    return point>0&&point<=0x10ffff?String.fromCodePoint(point):'';
  });
  const inspect=value=>{
    const text=decode(value).trim();if(!text||text.startsWith('#'))return;
    if(/^data:/i.test(text)){embedded=true;return;}
    try {const url=new URL(text.startsWith('//')?'https:'+text:text);if(['http:','https:'].includes(url.protocol)&&url.hostname)return;}catch{}
    local=true;
  };
  const css=text=>{for(const match of text.matchAll(/url\(\s*(?:"([^"\n]*)"|'([^'\n]*)'|([^)]*?))\s*\)/gi))inspect(match[1]??match[2]??match[3]??'');};
  // Keep MSO/VML branches; explanatory comments are not resource references.
  const source=html.replace(/<!--(?!\[if\b|<!\[endif\b)[\s\S]*?-->/gi,'');
  for(const tag of source.matchAll(/<([a-z][\w:-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi)){
    for(const attr of tag[2].matchAll(/(?:^|\s)([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g)){
      const name=attr[1].toLowerCase(),value=attr[2]??attr[3]??attr[4]??'';
      if(name==='background'||(name==='src'&&/^(?:img|v:fill|v:imagedata)$/i.test(tag[1])))inspect(value);
      if(/^(?:href|xlink:href)$/.test(name)&&/^image$/i.test(tag[1]))inspect(value);
      if(name==='srcset'&&/^(?:img|source)$/i.test(tag[1]))for(const candidate of value.split(','))inspect(candidate.trim().split(/\s+/)[0]);
      if(name==='style')css(decode(value));
    }
  }
  for(const style of source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi))css(style[1]);
  return [local?'El HTML conserva referencias locales, relativas, CID, blob: u otros recursos que pueden no estar disponibles al reabrirlo o en otro equipo. Los archivos de imagen no se han subido. Usa URL externas HTTP/HTTPS cuando necesites compartirlos.':'',embedded?'Las imágenes data: se conservan incrustadas en el HTML y cuentan para su tamaño y la cuota de almacenamiento.':''].filter(Boolean).join('\n\n');
}
