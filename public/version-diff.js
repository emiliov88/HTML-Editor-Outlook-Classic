// Bounded source comparison: unchanged prefix/suffix are excluded, keeping the
// view useful even for a multi-megabyte email without a quadratic diff matrix.
export function versionDifference(current,saved){
  const a=saved.split('\n'),b=current.split('\n');let from=0,endA=a.length,endB=b.length;
  while(from<endA&&from<endB&&a[from]===b[from])from++;
  if(from===endA&&from===endB)return 'Sin cambios de HTML.';
  while(endA>from&&endB>from&&a[endA-1]===b[endB-1]){endA--;endB--;}
  const show=(lines,end,prefix)=>lines.slice(from,Math.min(end,from+80)).map((line,i)=>`${prefix} ${from+i+1}: ${line.slice(0,1200)}`).join('\n')+(end-from>80?'\n… bloque truncado; consulta el HTML completo debajo.':'');
  return '− Versión elegida\n'+show(a,endA,'−')+'\n\n+ Documento actual\n'+show(b,endB,'+');
}
