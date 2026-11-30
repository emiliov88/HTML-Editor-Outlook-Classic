// Only this trusted script runs in the opaque sandbox. Document scripts,
// handlers and nonce attributes have already been removed by the parent.
(() => {
  'use strict';
  const config = JSON.parse(document.currentScript.dataset.config);
  const send = (type, payload) => parent.postMessage({ channel:'classic-lab', token:config.token, type, ...payload }, '*');
  let inspecting = config.inspect, selected, hovered, selectedOrigin = 'preview', editing = false, activeHost;
  const hosts = new Map(), original = new Map(), lastSent = new Map();
  const plainText = node => Array.from(node.childNodes).map(child => child.nodeType === Node.TEXT_NODE ? child.data : child.nodeName === 'BR' ? '\n' : plainText(child)).join('');
  const style = document.createElement('style');
  // Outlines are drawn inside the boxes: no borders, padding or dimensions
  // change, including collapsed tables and tightly nested email layouts.
  style.textContent = `
    html[data-lab-inspect] *{cursor:crosshair!important}
    html[data-lab-inspect] :where([data-lab-id]:not(body,style,br,thead,tbody,tfoot,tr,col,colgroup)){outline:.5px dashed #5989ad99!important;outline-offset:-1px!important}
    html[data-lab-inspect] :where(table[data-lab-id]){outline:.5px dashed #9665afbb!important;outline-offset:-1px!important}
    html[data-lab-inspect] :where(td[data-lab-id],th[data-lab-id]){outline:.5px dashed #358b7e99!important;outline-offset:-2px!important}
    html[data-lab-inspect] [data-lab-hovered]{outline:1px dashed #2563a6!important;outline-offset:-1px!important}
    html[data-lab-inspect] [data-lab-selected],[data-lab-selected]{outline:1px solid #f29d24!important;outline-offset:-1px!important}
    lab-edit{display:inline!important;font:inherit!important;color:inherit!important;background:transparent!important;margin:0!important;padding:0!important;border:0!important}
    lab-edit[contenteditable]{cursor:text!important;outline:1px dashed #76a4a455;outline-offset:2px}
    lab-edit[contenteditable]:focus{outline:2px solid #31867d!important}
    lab-edit[data-empty][contenteditable]{display:inline-block!important;min-width:24px;min-height:1em}
  `;
  document.head.append(style);
  const highlight = (element, origin = 'preview') => {
    selected?.removeAttribute('data-lab-selected'); selected = element; selectedOrigin = origin;
    selected?.setAttribute('data-lab-selected','');
  };
  const clearHover = () => { hovered?.removeAttribute('data-lab-hovered'); hovered = null; };
  const setInspect = active => { inspecting = Boolean(active); document.documentElement.toggleAttribute('data-lab-inspect', inspecting); if (!inspecting) { clearHover(); if (selectedOrigin !== 'source') highlight(null); } };
  const installHosts = () => {
    if (hosts.size) return;
    const walker = document.createTreeWalker(document.body,NodeFilter.SHOW_COMMENT), starts = [], prefix = `lab-${config.marker}-`;
    for (let comment; (comment = walker.nextNode());) if (comment.data.startsWith(prefix)) starts.push(comment);
    for (const start of starts) {
      const id = start.data.slice(prefix.length); if (!/^\d+$/.test(id)) continue;
      const children = []; let end = start.nextSibling;
      while (end && !(end.nodeType === Node.COMMENT_NODE && end.data === '/' + start.data)) { children.push(end); end = end.nextSibling; }
      if (!end || children.some(child => child.nodeType !== Node.TEXT_NODE)) continue;
      const host = document.createElement('lab-edit'); host.dataset.editId = id;
      host.setAttribute('role','textbox'); host.setAttribute('aria-label',`Texto editable ${id}`); host.setAttribute('aria-multiline','true');
      for (const child of children) host.append(child);
      start.replaceWith(host); end.remove(); hosts.set(id,host);
      // HTML indentation is collapsed visually. Do not turn those source-only
      // newlines into visible <br> elements when the user edits the text.
      if (['normal','nowrap'].includes(getComputedStyle(host).whiteSpace)) host.textContent = plainText(host).replace(/[\t\n\r\f ]+/g,' ');
      const text = plainText(host); original.set(id,text); lastSent.set(id,text);
      host.toggleAttribute('data-empty',!text.trim());
    }
  };
  const publish = host => {
    if (!editing || !host) return;
    const id = host.dataset.editId, text = plainText(host).replace(/\r\n?/g,'\n');
    if (text === lastSent.get(id)) return;
    lastSent.set(id,text); host.toggleAttribute('data-empty',!text.trim());
    send('visual-edit',{id,text,restoreOriginal:text === original.get(id)});
  };
  const setEditing = active => {
    if (active) { installHosts(); setInspect(false); highlight(null); }
    editing = Boolean(active);
    for (const host of hosts.values()) {
      if (editing) { host.setAttribute('contenteditable','plaintext-only'); host.setAttribute('tabindex','0'); }
      else { host.removeAttribute('contenteditable'); host.removeAttribute('tabindex'); }
    }
    if (!editing) activeHost = null;
  };
  const insertPlain = (host,text) => {
    const selection = window.getSelection(); if (!host || !selection?.rangeCount) return;
    const range = selection.getRangeAt(0);
    if (!host.contains(range.startContainer) || !host.contains(range.endContainer)) return;
    range.deleteContents();
    const fragment = document.createDocumentFragment(), lines = text.replace(/\r\n?/g,'\n').split('\n');
    lines.forEach((line,index) => { if (index) fragment.append(document.createElement('br')); fragment.append(document.createTextNode(line)); });
    const last = fragment.lastChild; range.insertNode(fragment); range.setStartAfter(last); range.collapse(true); selection.removeAllRanges(); selection.addRange(range);
    publish(host);
  };
  document.addEventListener('focusin',event => { if (editing) activeHost = event.target.closest('lab-edit'); });
  document.addEventListener('input',event => { if (!event.isComposing) publish(event.target.closest('lab-edit')); });
  document.addEventListener('compositionend',event => publish(event.target.closest('lab-edit')));
  document.addEventListener('focusout',event => publish(event.target.closest('lab-edit')));
  document.addEventListener('drop',event => { if (editing) event.preventDefault(); });
  document.addEventListener('beforeinput',event => {
    if (!editing) return;
    if (/^(?:format|insertFromDrop)/.test(event.inputType)) event.preventDefault();
    if (['insertParagraph','insertLineBreak'].includes(event.inputType)) { event.preventDefault(); insertPlain(event.target.closest('lab-edit'),'\n'); }
  });
  document.addEventListener('paste',event => {
    if (!editing) return;
    const host = event.target.closest('lab-edit'); if (!host) return;
    event.preventDefault();
    const text = event.clipboardData?.getData('text/plain');
    if (text) insertPlain(host,text); else send('visual-empty-paste',{});
  });
  document.addEventListener('keydown',event => {
    if (!editing || !(event.ctrlKey || event.metaKey)) return;
    const key = event.key.toLowerCase();
    if (key === 'z' || key === 'y') { event.preventDefault(); publish(activeHost); send('visual-history',{action:key === 'y' || event.shiftKey ? 'redo':'undo',id:activeHost?.dataset.editId}); }
  });
  const select = element => {
    if (!element) return;
    highlight(element);
    const css = getComputedStyle(element), box = element.getBoundingClientRect();
    send('selection', { nodeId:element.dataset.labId, details:{ tag:element.tagName.toLowerCase(), text:element.textContent.trim().slice(0,160), width:Math.round(box.width * 10)/10, height:Math.round(box.height * 10)/10, margin:css.margin, padding:css.padding, font:css.font, lineHeight:css.lineHeight, color:css.color, background:css.backgroundColor, fontFamily:css.fontFamily, fontSize:css.fontSize, fontWeight:css.fontWeight, fontStyle:css.fontStyle, textDecoration:css.textDecorationLine, textAlign:css.textAlign } });
  };
  const inspectionTarget = event => {
    const element = event.target.closest('[data-lab-id]');
    return event.altKey ? element?.closest('table[data-lab-id]') || element : element;
  };
  document.addEventListener('pointermove', event => {
    if (!inspecting) return;
    const element = inspectionTarget(event);
    if (element === hovered) return;
    clearHover(); hovered = element; hovered?.setAttribute('data-lab-hovered','');
  }, { passive:true });
  document.documentElement.addEventListener('pointerleave', clearHover);
  document.addEventListener('click', event => {
    if (inspecting) { event.preventDefault(); event.stopPropagation(); select(inspectionTarget(event)); }
  }, true);
  window.addEventListener('message', event => {
    if (event.source !== parent || event.data?.token !== config.token || event.data?.channel !== 'classic-lab') return;
    if (event.data.type === 'inspect-target' && /^\d+$/.test(event.data.nodeId) && !editing) select(document.querySelector(`[data-lab-id="${event.data.nodeId}"]`));
    if (event.data.type === 'inspect') setInspect(event.data.active);
    if (event.data.type === 'source-selection' && Array.isArray(event.data.nodeIds) && !editing) {
      const element = event.data.nodeIds.slice(0,128).filter(id => /^\d+$/.test(id))
        .map(id => document.querySelector(`[data-lab-id="${id}"]`))
        .find(candidate => {
          if (!candidate) return false;
          const css = getComputedStyle(candidate), box = candidate.getBoundingClientRect();
          return css.visibility !== 'hidden' && css.visibility !== 'collapse' && box.width > 0 && box.height > 0;
        });
      highlight(element,'source');
      if (element && event.data.reveal === true) {
        // Scroll only this sandbox document; never move the outer page or
        // focus the frame, which would interrupt the user's code selection.
        finishScroll();
        const box = element.getBoundingClientRect();
        const offset = (start,end,size) => end - start > size ? (start <= 0 && end >= size ? 0 : start - 12) : start < 0 || end > size ? (start + end - size) / 2 : 0;
        window.scrollTo({left:scrollX + offset(box.left,box.right,innerWidth),top:scrollY + offset(box.top,box.bottom,innerHeight),behavior:'instant'});
        const visible = element.getBoundingClientRect();
        send('source-highlighted',{request:event.data.request,top:visible.top,left:visible.left,width:visible.width,height:visible.height});
      }
      if (!element && event.data.reveal === true) send('source-highlighted',{request:event.data.request});
    }
    if (event.data.type === 'restore-scroll') {
      savedScroll = { x:event.data.x, y:event.data.y };
      restoringScroll = true; scrollResize.observe(document.body); restoreScroll();
      if (document.readyState === 'complete') finishScroll();
    }
    if (event.data.type === 'visual-mode') setEditing(event.data.active);
    if (event.data.type === 'visual-flush') { publish(activeHost); setEditing(false); send('visual-flushed',{}); }
    if (event.data.type === 'visual-focus') {
      const host = hosts.get(event.data.id);
      if (editing && host) { host.focus(); const range = document.createRange(); range.selectNodeContents(host); range.collapse(false); const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range); }
    }
    if (event.data.type === 'select' && /^\d+$/.test(event.data.nodeId)) {
      const element = document.querySelector(`[data-lab-id="${event.data.nodeId}"]`);
      if (element) { select(element); element.scrollIntoView({ block:'center', inline:'nearest' }); }
    }
  });
  setInspect(inspecting);
  setEditing(config.editing);
  // The sandbox has an opaque origin, so its scroll position travels through
  // the same authenticated channel as selections. Retry while images load:
  // the first layout may be shorter than the position we need to restore.
  let savedScroll = config.scroll || { x:0, y:0 };
  let restoringScroll = true;
  const reportScroll = () => send('scroll', { x:window.scrollX, y:window.scrollY });
  const restoreScroll = () => {
    if (restoringScroll) window.scrollTo({ left:savedScroll.x, top:savedScroll.y, behavior:'instant' });
  };
  const scrollResize = new ResizeObserver(restoreScroll);
  scrollResize.observe(document.body);
  const finishScroll = () => { restoringScroll = false; scrollResize.disconnect(); reportScroll(); };
  window.addEventListener('scroll', () => { if (!restoringScroll) reportScroll(); }, { passive:true });
  // A user's navigation always wins over a pending image-load restoration.
  for (const type of ['wheel','touchstart','pointerdown','keydown']) window.addEventListener(type, finishScroll, { passive:true, once:true });
  window.addEventListener('load', () => { restoreScroll(); finishScroll(); }, { once:true });
  restoreScroll();
  // Probe only URLs already approved by the parent's image policy. Reuse the
  // result for duplicate references and never probe blocked/omitted resources.
  const grouped = new Map();
  for (const item of config.resources) { if (!grouped.has(item.url)) grouped.set(item.url, []); grouped.get(item.url).push(item.id); }
  for (const [url, ids] of grouped) {
    const image = new Image(); let done = false;
    const finish = (status) => { if (done) return; done = true; clearTimeout(timeout); send('resource', { ids, status, width:image.naturalWidth, height:image.naturalHeight }); };
    const timeout = setTimeout(() => finish('timeout'), 15000);
    image.onload = () => finish(image.naturalWidth ? 'loaded' : 'failed'); image.onerror = () => finish('failed');
    image.referrerPolicy = 'no-referrer'; image.src = url;
  }
  send('ready', {});
})();
