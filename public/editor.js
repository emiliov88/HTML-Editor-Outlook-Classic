import { EditorState, Compartment, EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, highlightSpecialChars, Decoration, ViewPlugin, defaultKeymap, history, historyKeymap, undo, redo, indentWithTab, syntaxHighlighting, HighlightStyle, syntaxTree, ensureSyntaxTree, foldGutter, foldKeymap, foldAll, unfoldAll, unfoldEffect, foldedRanges, codeFolding, foldService, bracketMatching, html, search, searchKeymap, openSearchPanel, lintGutter, setDiagnostics, lintKeymap, tags, placeholder, autocompletion, completionKeymap, startCompletion, acceptCompletion } from './editor-vendor.js?v=1.5.10';
import { syntaxDiagnostics } from './syntax.js?v=1.5.10';
import { localCompletions } from './completion.js?v=1.5.10';
import { formatHtml, formattingChanges } from './formatter.js?v=1.5.10';
import { normalizeFormatOptions } from './preferences.js?v=1.5.10';
import { foldEffect } from './editor-vendor.js?v=1.5.10';
import { isolateHistory } from './editor-vendor.js?v=1.5.10';

const $ = id => document.getElementById(id);
const phrases = { Find:'Buscar', Replace:'Reemplazar', next:'Siguiente', previous:'Anterior', all:'Seleccionar todo', 'match case':'Mayúsculas', regexp:'Expresión regular', 'by word':'Palabra completa', replace:'Reemplazar', 'replace all':'Reemplazar todo', close:'Cerrar', 'No matches found':'Sin coincidencias', 'Go to line':'Ir a la línea', go:'Ir', 'Fold line':'Plegar línea', 'Unfold line':'Desplegar línea', 'folded code':'Código plegado', 'unfold':'Desplegar', 'Diagnostics':'Problemas de sintaxis' };

export function createSourceEditor(parent, { onChange, onSelectionChange, onBeforeReplace, onBeforeFormat, onNotice, onPreferenceChange, initialWrap = false, initialSplit = 50, initialFormat = {}, initialGuides = true, onLimit, maxLength = 2 * 1024 * 1024 }) {
  const access = new Compartment(), wrap = new Compartment(), tabWidth = new Compartment();let readOnly=false; let formatOptions = normalizeFormatOptions(initialFormat);
  let wrapping = initialWrap, indentGuides = initialGuides, lintTimer, currentText = '', diagnostics = [], selectingProgrammatically = false, sessionEpoch = 0;
  const highlighting = HighlightStyle.define([
    { tag:tags.tagName, color:'#88d4b8' }, { tag:tags.angleBracket, color:'#9bb9b2' },
    { tag:tags.attributeName, color:'#c5b8ff' }, { tag:tags.attributeValue, color:'#ebcc92' },
    { tag:tags.string, color:'#e9c68e' }, { tag:tags.comment, color:'#829d8e', fontStyle:'italic' },
    { tag:tags.propertyName, color:'#9ccfff' }, { tag:tags.number, color:'#eeaf9c' },
    { tag:tags.keyword, color:'#ccb7ff' }, { tag:tags.typeName, color:'#88d4b8' },
    { tag:tags.className, color:'#dfcb91' }, { tag:tags.invalid, color:'#ff9e9e', textDecoration:'underline wavy' }
  ]);
  const theme = EditorView.theme({
    '&':{height:'100%',backgroundColor:'#1d2a28',color:'#d6e4dc',fontSize:'14px'},
    '.cm-scroller':{overflow:'auto',fontFamily:"Consolas,'SFMono-Regular',monospace",lineHeight:'24px'},
    '.cm-content':{padding:'12px 0',caretColor:'#e0ffd3',minHeight:'100%'},
    '.cm-line':{padding:'0 12px'},
    '.cm-line.cm-wrapped-indent':{paddingLeft:'calc(12px + var(--wrap-indent))',textIndent:'calc(-1 * var(--wrap-indent))'},
    '.cm-wrapped-tabs':{display:'inline-block',whiteSpace:'pre',textIndent:'0'},
    '.cm-gutters':{backgroundColor:'#192623',color:'#8a9f93',borderRight:'1px solid #354b40'},
    '.cm-activeLineGutter':{backgroundColor:'#2b4137',color:'#e3f4e8'},
    '.cm-activeLine':{backgroundColor:'#c5edbd09'},
    '.cm-cursor':{borderLeftColor:'#e0ffd3'},
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection':{backgroundColor:'#496a56!important'},
    '.cm-matchingBracket, .cm-pairedTag':{backgroundColor:'#e6c56035',outline:'1px solid #e6c560',color:'#fff3ba!important'},
    '.cm-nonmatchingBracket':{backgroundColor:'#a13d3d60',outline:'1px solid #ff8b8b'},
    '.cm-foldPlaceholder':{backgroundColor:'#344d40',border:'1px solid #79977c',color:'#d5e7c8',padding:'0 5px'},
    '.cm-foldGutter .cm-gutterElement':{cursor:'pointer'},
    '.cm-searchMatch':{backgroundColor:'#8a704e'}, '.cm-searchMatch-selected':{backgroundColor:'#ca8d36',color:'#fff'},
    '.cm-selectionMatch':{backgroundColor:'#cbdc7050',boxShadow:'inset 0 -1px #d6cf77',borderRadius:'2px'},
    '.cm-searchMatch .cm-selectionMatch':{backgroundColor:'transparent'},
    '.cm-color-preview':{position:'fixed',zIndex:'100',display:'flex',alignItems:'center',gap:'9px',maxWidth:'260px',padding:'8px',border:'1px solid #718676',borderRadius:'6px',background:'#17251e',color:'#edf5e9',boxShadow:'0 4px 16px #0005',pointerEvents:'none'},
    '.cm-color-preview code':{font:'12px/1.5 Consolas,monospace',overflowWrap:'anywhere',maxWidth:'180px'},
    '.cm-color-preview-swatch':{display:'block',width:'40px',height:'40px',flexShrink:'0',border:'1px solid #8e9b90',background:'repeating-conic-gradient(#ddd 0% 25%,#fff 0% 50%) 0 0 / 10px 10px'},
    '.cm-color-preview-paint':{display:'block',width:'100%',height:'100%'},
    '.cm-tooltip':{backgroundColor:'#f6faf1',color:'#314a37',border:'1px solid #bbcbb1'},
    '.cm-panels':{backgroundColor:'#263c31',color:'#e4eddf'},
    '.cm-panel.cm-search':{padding:'9px',fontSize:'13px',lineHeight:'1.8'},
    '.cm-panel.cm-search input':{backgroundColor:'#17251e',color:'#e3f0e0',border:'1px solid #69826b',borderRadius:'4px',maxWidth:'100%',padding:'5px'},
    '.cm-panel.cm-search button':{backgroundImage:'none',backgroundColor:'#e7efe0',color:'#2d5037',border:'1px solid #98b18f',borderRadius:'4px',margin:'3px',fontSize:'12px',padding:'3px 7px'},
    '.cm-panel.cm-search label':{marginRight:'8px',whiteSpace:'nowrap'},
    '.cm-diagnosticText':{fontSize:'14px'}, '.cm-lintRange-error':{backgroundPosition:'left bottom'}
  },{dark:true});
  const comments = foldService.of((state, from, to) => {
    let node = syntaxTree(state).resolveInner(to,-1);
    while (node && node.from >= from) {
      if (node.name === 'Comment' && state.doc.lineAt(node.to).number > state.doc.lineAt(node.from).number) return { from:node.from + 4, to:Math.max(node.from + 4,node.to - 3) };
      node = node.parent;
    }
    return null;
  });
  const pairedTags = ViewPlugin.fromClass(class {
    constructor(view) { this.decorations = this.build(view); }
    update(update) { if (update.docChanged || update.selectionSet || syntaxTree(update.startState) !== syntaxTree(update.state)) this.decorations = this.build(update.view); }
    build(view) {
      let tag = syntaxTree(view.state).resolveInner(view.state.selection.main.head,-1);
      while (tag && !['OpenTag','CloseTag'].includes(tag.name)) tag = tag.parent;
      const element = tag?.parent;
      if (element?.name !== 'Element') return Decoration.none;
      const open = element.firstChild, close = element.lastChild;
      if (open?.name !== 'OpenTag' || close?.name !== 'CloseTag') return Decoration.none;
      const first = open.getChild('TagName'), last = close.getChild('TagName');
      if (!first || !last || view.state.sliceDoc(first.from,first.to).toLowerCase() !== view.state.sliceDoc(last.from,last.to).toLowerCase()) return Decoration.none;
      const mark = Decoration.mark({class:'cm-pairedTag'});
      return Decoration.set([mark.range(first.from,first.to),mark.range(last.from,last.to)],true);
    }
  },{decorations:plugin => plugin.decorations});
  const selectionMatches = ViewPlugin.fromClass(class {
    constructor(view) { this.decorations = this.build(view); }
    update(update) { if (update.docChanged || update.selectionSet || update.viewportChanged) this.decorations = this.build(update.view); }
    build(view) {
      const {from,to} = view.state.selection.main;
      if (from === to) return Decoration.none;
      const query = view.state.sliceDoc(from,to);
      if (!query.trim()) return Decoration.none;
      const mark = Decoration.mark({class:'cm-selectionMatch'}), matches = [], seen = new Set();
      // Render visible matches, including blocks crossing viewport boundaries.
      // Searching literal text supports punctuation and multiline HTML without
      // treating the user's selection as a regular expression.
      for (const range of view.visibleRanges) {
        const start = Math.max(0,range.from - query.length + 1);
        const text = view.state.sliceDoc(start,Math.min(view.state.doc.length,range.to + query.length - 1));
        for (let at = text.indexOf(query); at !== -1; at = text.indexOf(query,at + query.length)) {
          const a = start + at, b = a + query.length;
          if (a < range.to && b > range.from && (a >= to || b <= from) && !seen.has(a)) {
            matches.push(mark.range(a,b)); seen.add(a);
          }
        }
      }
      return Decoration.set(matches,true);
    }
  },{decorations:plugin => plugin.decorations});
  const colorPreview = ViewPlugin.fromClass(class {
    constructor(view) { this.view = view; this.tip = null; this.timer = null; this.match = null; }
    hide() { clearTimeout(this.timer); this.timer = null; this.tip?.remove(); this.tip = null; this.match = null; }
    destroy() { this.hide(); }
    update(update) { if (update.docChanged || update.selectionSet || update.viewportChanged || update.geometryChanged) this.hide(); }
    hover(event) {
      if (event.buttons || !event.target.closest('.cm-content')) { this.hide(); return; }
      const pos = this.view.posAtCoords({x:event.clientX,y:event.clientY});
      if (pos == null) { this.hide(); return; }
      const line = this.view.state.doc.lineAt(pos), start = Math.max(line.from,pos - 192);
      const text = this.view.state.sliceDoc(start,Math.min(line.to,pos + 192));
      let found;
      for (const match of text.matchAll(/#[\da-f]+\b|\b(?:rgba?|hsla?)\([^\r\n)]{1,160}\)/gi)) {
        const from = start + match.index, to = from + match[0].length, value = match[0];
        if (pos < from || pos > to || (value[0] === '#' && ![4,5,7,9].includes(value.length)) || !CSS.supports('color',value)) continue;
        found = {from,to,value}; break;
      }
      if (!found) { this.hide(); return; }
      if (this.match?.from === found.from && this.match?.to === found.to) return;
      this.hide(); this.match = found; this.timer = setTimeout(() => this.show(),180);
    }
    show() {
      if (!this.match || !this.view.dom.isConnected) return;
      const box = this.view.coordsAtPos(this.match.from); if (!box) { this.hide(); return; }
      const tip = document.createElement('div'); tip.className = 'cm-color-preview'; tip.setAttribute('role','tooltip');
      const swatch = document.createElement('span'); swatch.className = 'cm-color-preview-swatch'; swatch.setAttribute('aria-hidden','true');
      const paint = document.createElement('span'); paint.className = 'cm-color-preview-paint'; paint.style.backgroundColor = this.match.value; swatch.append(paint);
      const label = document.createElement('code'); label.textContent = this.match.value;
      tip.append(swatch,label); this.view.dom.append(tip); this.tip = tip;
      const size = tip.getBoundingClientRect(), editorBox = this.view.dom.getBoundingClientRect();
      tip.style.left = Math.max(8,Math.min(box.left,editorBox.right - size.width - 4,innerWidth - size.width - 8)) + 'px';
      tip.style.top = Math.max(8,Math.min(box.top - size.height - 8 >= 8 ? box.top - size.height - 8 : box.bottom + 8,innerHeight - size.height - 8)) + 'px';
    }
  },{eventHandlers:{
    mousemove(event) { this.hover(event); },
    mouseleave() { this.hide(); },
    mousedown() { this.hide(); },
    keydown() { this.hide(); }
  }});
  const indentation = ViewPlugin.fromClass(class {
    constructor(view) { this.build(view); }
    update(update) {
      const key = `${indentGuides}/${wrapping}/${formatOptions.formatIndent}/${update.state.tabSize}`;
      if (update.docChanged || update.viewportChanged || update.geometryChanged || key !== this.key) this.build(update.view);
    }
    build(view) {
      this.key = `${indentGuides}/${wrapping}/${formatOptions.formatIndent}/${view.state.tabSize}`;
      if (!indentGuides && !wrapping) { this.decorations = Decoration.none; return; }
      const marks = [], seen = new Set(), step = formatOptions.formatIndent === 'tabs' ? view.state.tabSize : Number(formatOptions.formatIndent);
      const columns = text => { let count = 0; for (const char of text.match(/^[ \t]*/)[0]) count += char === '\t' ? view.state.tabSize - count % view.state.tabSize : 1; return count; };
      const nearby = (number,direction) => {
        for (let offset = 1; offset <= 50; offset++) {
          const index = number + direction * offset; if (index < 1 || index > view.state.doc.lines) return undefined;
          const text = view.state.doc.line(index).text; if (text.trim()) return columns(text);
        }
      };
      for (const range of view.visibleRanges) {
        let line = view.state.doc.lineAt(range.from);
        while (line.from <= range.to) {
          if (!seen.has(line.number)) {
            seen.add(line.number); const prefix = line.text.match(/^[ \t]*/)[0], leading = columns(prefix); let count = leading;
            if (indentGuides && !line.text.trim()) { const before = nearby(line.number,-1), after = nearby(line.number,1); count = before === undefined ? after || 0 : after === undefined ? before : Math.min(before,after); }
            const classes = [], style = [];
            if (indentGuides && count > 0) { classes.push('cm-indent-guides'); style.push(`--indent-columns:${count}`,`--indent-step:${step}`); }
            if (wrapping && leading > 0) {
              // Keep row one in place and align soft wraps with its indentation.
              // Use the same length for padding and text-indent at every width.
              classes.push('cm-wrapped-indent'); style.push(`--wrap-indent:${leading}ch`);
            }
            if (classes.length) marks.push(Decoration.line({class:classes.join(' '),attributes:{style:style.join(';')}}).range(line.from));
            // Give leading tabs their own tab-stop origin: a hanging text-indent
            // would otherwise change how mixed tabs/spaces expand on row one.
            if (wrapping && prefix.includes('\t')) marks.push(Decoration.mark({class:'cm-wrapped-tabs'}).range(line.from,line.from + prefix.length));
          }
          if (line.number >= view.state.doc.lines) break;
          line = view.state.doc.line(line.number + 1);
        }
      }
      this.decorations = Decoration.set(marks,true);
    }
  },{decorations:plugin => plugin.decorations});
  const selectRange = (from, to = from, { atStart = false } = {}) => {
    from = Math.max(0,Math.min(from,view.state.doc.length)); to = Math.max(from,Math.min(to,view.state.doc.length));
    const effects = [];
    foldedRanges(view.state).between(0,view.state.doc.length,(a,b) => { if (a <= to && b >= from) effects.push(unfoldEffect.of({from:a,to:b})); });
    effects.push(EditorView.scrollIntoView(from,{y:'center',x:'nearest'}));
    selectingProgrammatically = true;
    try { view.dispatch({ selection:atStart ? { anchor:to, head:from } : { anchor:from, head:to }, effects }); view.focus(); }
    finally { selectingProgrammatically = false; }
  };
  function showDiagnostics(items) {
    diagnostics = items; $('syntaxCount').textContent = items.length;
    $('syntaxSummary').textContent = items.length ? `${items.length} problemas de sintaxis` : 'Sin problemas en las comprobaciones de sintaxis';
    const list = $('syntaxList'); list.replaceChildren();
    if (!items.length) { const hint = document.createElement('p'); hint.textContent = 'Revisión básica de HTML, CSS y condicionales MSO. Los avisos de compatibilidad con Outlook están en su sección.'; list.append(hint); }
    for (const item of items) {
      const button = document.createElement('button'); button.type = 'button';
      const line = view.state.doc.lineAt(item.from), column = item.from - line.from + 1;
      button.textContent = `L.${line.number}:${column} · ${item.message}`;
      button.addEventListener('click', () => selectRange(item.from,item.to)); list.append(button);
    }
  }
  function checkSyntax() {
    clearTimeout(lintTimer);
    const text = view.state.doc.toString(), items = syntaxDiagnostics(text);
    if (text !== view.state.doc.toString()) return;
    view.dispatch(setDiagnostics(view.state,items)); showDiagnostics(items);
  }
  const scheduleSyntax = () => { clearTimeout(lintTimer); $('syntaxSummary').textContent = 'Revisando sintaxis…'; lintTimer = setTimeout(checkSyntax,650); };
  const status = () => {
    const range = view.state.selection.main, line = view.state.doc.lineAt(range.head);
    $('cursorPosition').textContent = `L.${line.number} · C.${range.head - line.from + 1}`;
  };
  const notifySelection = (reveal = true) => {
    if (selectingProgrammatically || !view.hasFocus) return;
    const range = view.state.selection.main;
    onSelectionChange?.({from:range.from,to:range.to,reveal});
  };
  const formatDocument = () => {
    if(readOnly){onNotice?.('Proyecto en solo lectura. Solicita edición antes de formatear.');return;}
    try {
      const before = view.state.doc.toString();
      if (!before.trim()) { onNotice?.('Abre o escribe un documento para formatearlo.'); return; }
      const formatted = formatHtml(before,formatOptions);
      if (formatted.length > maxLength) { onLimit?.(); return; }
      const changes = formattingChanges(before,formatted);
      if (!changes.length) { onNotice?.('El código ya está formateado.'); return; }
      onBeforeFormat?.();
      view.dispatch({changes,userEvent:'input.format',scrollIntoView:true}); view.focus();
      onNotice?.('Código formateado. Ctrl + Z para deshacer.');
    } catch (error) { onNotice?.(error.message); }
  };
  const extensions = () => [
    access.of([EditorState.readOnly.of(readOnly),EditorView.editable.of(!readOnly)]),lineNumbers(), highlightActiveLineGutter(), highlightSpecialChars(), drawSelection(), history(), indentation, selectionMatches, colorPreview,
    html({selfClosingTags:true,autoCloseTags:true,extraTags:{'v:rect':{attrs:{'xmlns:v':['urn:schemas-microsoft-com:vml'],fill:['true','false'],stroke:['true','false'],style:null}},'v:fill':{attrs:{type:['tile','frame'],src:null,color:null}},'v:textbox':{attrs:{inset:null,style:null}}}}), syntaxHighlighting(highlighting), bracketMatching(), pairedTags, highlightActiveLine(),
    autocompletion({activateOnTyping:true,activateOnTypingDelay:120,defaultKeymap:false,override:[localCompletions]}), placeholder('Escribe o pega tu HTML aquí. Ctrl+Espacio para sugerencias.'),
    foldGutter(), codeFolding({placeholderText:' … '}), comments, lintGutter(), search({top:true}),
    wrap.of(wrapping ? EditorView.lineWrapping : []), EditorState.phrases.of(phrases),
    EditorView.contentAttributes.of({ 'aria-label':'Código HTML', spellcheck:'false', autocapitalize:'off', autocomplete:'off' }),
    tabWidth.of(EditorState.tabSize.of(formatOptions.formatIndent === 'tabs' ? 4 : Number(formatOptions.formatIndent))), theme,
    EditorState.transactionFilter.of(transaction => { if(readOnly&&transaction.docChanged)return []; if (transaction.newDoc.length > maxLength) { onLimit?.(); return []; } return transaction; }),
    EditorView.updateListener.of(update => {
      if (update.docChanged) { currentText = update.state.doc.toString(); scheduleSyntax(); onChange?.(); }
      if (update.selectionSet || update.docChanged) status();
      if (update.selectionSet || update.docChanged) notifySelection(!update.docChanged);
    }),
    EditorView.domEventHandlers({ keydown(event) { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'h') { event.preventDefault(); openSearchPanel(view); return true; } return false; } }),
    keymap.of([{key:'Shift-Alt-f',run:() => { formatDocument(); return true; }},...completionKeymap,{key:'Tab',run:acceptCompletion},...defaultKeymap,...historyKeymap,...searchKeymap,...foldKeymap,...lintKeymap,indentWithTab])
  ];
  const view = new EditorView({ state:EditorState.create({doc:'',extensions:extensions()}), parent });
  parent.addEventListener('pointerup',() => notifySelection());
  // Keep a recoverable session version before bulk replacements from the
  // built-in search panel. CodeMirror's native undo groups each replace-all.
  parent.addEventListener('click',event => { if (event.target.closest('button[name="replace"],button[name="replaceAll"]')) onBeforeReplace?.(); },true);
  $('wrapToggle').addEventListener('click',() => {
    wrapping = !wrapping; view.dispatch({effects:wrap.reconfigure(wrapping ? EditorView.lineWrapping : [])});
    $('wrapToggle').setAttribute('aria-pressed',String(wrapping));
    onPreferenceChange?.({wrapLines:wrapping});
  });
  $('wrapToggle').setAttribute('aria-pressed',String(wrapping));
  $('formatButton').addEventListener('click',formatDocument);
  const optionsPanel = $('formatOptions'), optionsButton = $('formatOptionsButton');
  $('formatIndent').value = formatOptions.formatIndent;
  $('formatAttributes').checked = formatOptions.formatAttributes;
  $('formatLineLength').value = String(formatOptions.formatLineLength);
  $('formatBlankLines').checked = formatOptions.formatBlankLines;
  optionsPanel.addEventListener('change',() => {
    formatOptions = normalizeFormatOptions({formatIndent:$('formatIndent').value,formatAttributes:$('formatAttributes').checked,formatLineLength:Number($('formatLineLength').value),formatBlankLines:$('formatBlankLines').checked});
    view.dispatch({effects:tabWidth.reconfigure(EditorState.tabSize.of(formatOptions.formatIndent === 'tabs' ? 4 : Number(formatOptions.formatIndent)))});
    onPreferenceChange?.(formatOptions);
  });
  const positionOptions = () => {
    if (!optionsPanel.matches(':popover-open')) return;
    const button = optionsButton.getBoundingClientRect(), box = optionsPanel.getBoundingClientRect();
    optionsPanel.style.left = Math.max(12,Math.min($('formatButton').getBoundingClientRect().left,innerWidth - box.width - 12)) + 'px';
    optionsPanel.style.top = Math.max(12,Math.min(button.bottom + 6,innerHeight - box.height - 12)) + 'px';
  };
  optionsPanel.addEventListener('toggle',() => { optionsButton.setAttribute('aria-expanded',String(optionsPanel.matches(':popover-open'))); positionOptions(); });
  optionsPanel.addEventListener('beforetoggle',event => { if (event.newState === 'open') requestAnimationFrame(positionOptions); });
  window.addEventListener('resize',positionOptions);
  window.addEventListener('scroll',positionOptions,{capture:true,passive:true});
  $('formatApplyButton').addEventListener('click',() => { optionsPanel.hidePopover(); formatDocument(); });
  $('foldAllButton').addEventListener('click',() => { ensureSyntaxTree(view.state,view.state.doc.length,200); foldAll(view); view.focus(); });
  $('unfoldAllButton').addEventListener('click',() => { unfoldAll(view); view.focus(); });
  $('completionButton').addEventListener('click',() => { view.focus(); startCompletion(view); });
  $('searchButton').addEventListener('click',() => openSearchPanel(view));
  $('syntaxButton').addEventListener('click',() => { checkSyntax(); $('syntaxDetails').open = !$('syntaxDetails').open; });
  setupSplitter(initialSplit,onPreferenceChange); status(); scheduleSyntax();
  return {
    get readOnly(){return readOnly;},
    setReadOnly(value){readOnly=Boolean(value);view.dispatch({effects:access.reconfigure([EditorState.readOnly.of(readOnly),EditorView.editable.of(!readOnly)])});},
    get value() { return currentText; },
    set value(text) { sessionEpoch++; clearTimeout(lintTimer); view.setState(EditorState.create({doc:String(text),extensions:extensions()})); currentText = view.state.doc.toString(); showDiagnostics([]); status(); scheduleSyntax(); },
    captureSession() { return {state:view.state,text:currentText,scrollTop:view.scrollDOM.scrollTop,scrollLeft:view.scrollDOM.scrollLeft}; },
    restoreSession(session) {
      const epoch=++sessionEpoch;clearTimeout(lintTimer);currentText=session.state.doc.toString();view.setState(session.state);
      view.dispatch({effects:[wrap.reconfigure(wrapping ? EditorView.lineWrapping : []),tabWidth.reconfigure(EditorState.tabSize.of(formatOptions.formatIndent === 'tabs' ? 4 : Number(formatOptions.formatIndent)))]});
      showDiagnostics([]);status();scheduleSyntax();
      requestAnimationFrame(()=>{if(epoch===sessionEpoch)view.scrollDOM.scrollTo({top:session.scrollTop,left:session.scrollLeft});});
    },
    get selectionStart() { return view.state.selection.main.from; },
    get selectionEnd() { return view.state.selection.main.to; },
    selectRange, focus:() => view.focus(),
    get indentGuides() { return indentGuides; },
    setIndentGuides(active) { indentGuides = Boolean(active); view.dispatch({}); onPreferenceChange?.({indentGuides}); },
    foldTables(ranges) { unfoldAll(view); view.dispatch({effects:ranges.filter(range => range.from >= 0 && range.to <= view.state.doc.length && range.to > range.from).map(range => foldEffect.of(range))}); },
    applyEdit:changes => view.dispatch({changes,userEvent:'input.visual'}),
    applyStyleEdit:changes => view.dispatch({changes,userEvent:'input.style',annotations:isolateHistory.of('full')}),
    undo:() => undo(view), redo:() => redo(view),
    jumpToLine(line) { const target = view.state.doc.line(Math.max(1,Math.min(line,view.state.doc.lines))); selectRange(target.from,target.to); },
    checkSyntax,
    get diagnostics() { return diagnostics; }
  };
}

function setupSplitter(initialSplit,onPreferenceChange) {
  const divider = $('editorDivider'), grid = $('workGrid'); let ratio = 50, dragging = false;
  const set = (value,persist = true) => { ratio = Math.max(22,Math.min(72,Math.round(value))); grid.style.setProperty('--editor-width',`${ratio}%`); divider.setAttribute('aria-valuenow',String(ratio)); divider.setAttribute('aria-valuetext',`Código fuente ${ratio} por ciento`); if (persist) onPreferenceChange?.({editorWidth:ratio}); };
  const move = event => { if (!dragging) return; const box = grid.getBoundingClientRect(); set((event.clientX - box.left) / box.width * 100); };
  const stop = () => { dragging = false; document.body.classList.remove('resizing-editor'); };
  divider.addEventListener('pointerdown',event => { if (event.button !== 0) return; event.preventDefault(); divider.setPointerCapture(event.pointerId); dragging = true; document.body.classList.add('resizing-editor'); });
  divider.addEventListener('pointermove',move); divider.addEventListener('pointerup',stop); divider.addEventListener('pointercancel',stop); divider.addEventListener('lostpointercapture',stop);
  divider.addEventListener('dblclick',() => set(50));
  divider.addEventListener('keydown',event => { if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return; event.preventDefault(); set(event.key === 'Home' ? 50 : event.key === 'End' ? 72 : ratio + (event.key === 'ArrowLeft' ? -2 : 2)); });
  $('resetSplit').addEventListener('click',() => set(50)); set(initialSplit,false);
}
