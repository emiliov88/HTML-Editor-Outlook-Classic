import {createCollaborationUI,statusNames} from './collaboration-ui.js?v=2.1.1';
import {imageReferenceWarning} from './image-references.js?v=2.1.7';
import { saveDelay, DEFAULT_VERSION_INTERVAL } from './save-policy.js?v=1.7.0';
import { compareVersions } from './workbench.js?v=1.5.10';

const $ = id => document.getElementById(id);
const element = (tag,text,className) => {const item=document.createElement(tag);if(text!==undefined)item.textContent=text;if(className)item.className=className;return item;};
const date = value => new Date(value).toLocaleString('es-ES');

function draftStorage() {
  let database;
  const open=()=>database ||= new Promise((resolve,reject)=>{
    const request=indexedDB.open('classic-lab-recovery',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('drafts',{keyPath:'key'});
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  });
  async function operation(mode,action) {
    const db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('drafts',mode),request=action(tx.objectStore('drafts'));let result;
      request.onsuccess=()=>{result=request.result;};
      tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
    });
  }
  return {put:doc=>operation('readwrite',store=>store.put(doc)),remove:key=>operation('readwrite',store=>store.delete(key)),
    list:userId=>operation('readonly',store=>store.getAll()).then(items=>items.filter(item=>item.userId===userId).sort((a,b)=>b.time-a.time))};
}

export function createCloudWorkspace({editor,state,toast,updateEditor,captureView,activateView,historyIntervalChanged,setReadonly}) {
  const drafts=draftStorage(),tabs=new Map();
  let enabled=false,user=null,csrf='',guest=false,locked=false,activeTab=null,historyInterval=DEFAULT_VERSION_INTERVAL;
  let projects=[],recoverable=[],versionItems=[],selectedVersion,navigation=Promise.resolve();
  const tabLabel=tab=>tab?.name || tab?.document.name || 'Sin título';
  const owns=tab=>Boolean(tab && tabs.get(tab.key)===tab);
  const readDocument=tab=>({name:tab?.name || state.name.replace(/\.(?:html?|xhtml)$/i,'') || 'Sin título',fileName:state.name,html:editor.value,basePath:state.basePath,encoding:state.encoding});
  const enqueue=action=>{const next=navigation.catch(()=>{}).then(action);navigation=next.catch(()=>{});return next;};
  const tabAction=action=>void enqueue(action).catch(error=>toast(error.message));
  function newTab(doc=null,{localOnly=!user,key=crypto.randomUUID()}={}) {
    const tab={key,ownerId:localOnly?null:user?.id,project:doc,name:doc?.name || '',localOnly,document:doc || {name:'Sin título',fileName:'documento.html',html:'',basePath:'',encoding:'UTF-8'},
      view:null,dirty:false,edited:false,conflict:false,generation:0,draftKey:crypto.randomUUID(),saveTimer:null,draftTimer:null,versionTimer:null,saving:null,
      lastSave:0,pendingSince:0,lastChange:0,versionDirty:false,status:localOnly?'Invitado · Documento temporal':'Guardado',error:false};
    tabs.set(key,tab);return tab;
  }
  function updateStatus(tab,text,error=false) {
    tab.status=text;tab.error=error;
    if(owns(tab)){if(tab===activeTab)syncControls();renderTabs();}
  }
  function rememberOpenTabs() {
    if(!user)return;
    try{sessionStorage.setItem('classic-lab-open:'+user.id,JSON.stringify({ids:[...tabs.values()].filter(t=>!t.localOnly&&t.project).map(t=>t.project.id),active:activeTab?.project?.id}));}catch{}
  }
  function renderTabs() {
    $('projectTabsBar').hidden=!enabled;
    if(!enabled)return;
    $('projectTabList').replaceChildren(...[...tabs.values()].map(tab=>{
      const group=element('div',undefined,'project-tab-group'),button=element('button',undefined,'project-tab'),close=element('button','×','project-tab-close');
      const suffix=(tab.localOnly?' · Documento temporal':'')+(tab.conflict?' · Conflicto':tab.dirty?' · Cambios pendientes':tab.saving?' · Guardando':'');
      button.type=close.type='button';button.id='project-tab-'+tab.key;button.dataset.tabKey=tab.key;
      button.setAttribute('role','tab');button.setAttribute('aria-selected',String(tab===activeTab));button.setAttribute('aria-controls','workGrid');
      button.setAttribute('aria-label',tabLabel(tab)+suffix);button.tabIndex=tab===activeTab?0:-1;button.title=tabLabel(tab)+suffix;
      button.append(element('span',tabLabel(tab),'project-tab-name'));
      if(tab.conflict||tab.dirty||tab.saving)button.append(element('span',tab.conflict?'!':tab.saving?'↻':'●','project-tab-state'));
      button.addEventListener('click',()=>tabAction(()=>activateTab(tab)));
      button.addEventListener('keydown',event=>{
        const keys=[...tabs.keys()],index=keys.indexOf(tab.key);let target;
        if(event.key==='ArrowLeft')target=keys[(index+keys.length-1)%keys.length];
        if(event.key==='ArrowRight')target=keys[(index+1)%keys.length];
        if(event.key==='Home')target=keys[0];if(event.key==='End')target=keys.at(-1);
        if(target){event.preventDefault();tabAction(async()=>{await activateTab(tabs.get(target));document.getElementById('project-tab-'+target)?.focus({preventScroll:true});});}
        if(event.key==='Delete'){event.preventDefault();tabAction(()=>closeTab(tab));}
      });
      close.type='button';close.setAttribute('aria-label','Cerrar '+tabLabel(tab));close.title='Cerrar pestaña';close.disabled=Boolean(tab.closing);
      close.addEventListener('click',()=>tabAction(()=>closeTab(tab)));
      group.classList.toggle('active',tab===activeTab);group.append(button,close);return group;
    }));
    $('projectTabsEmpty').hidden=Boolean(tabs.size);
    $('tabsLibraryButton').textContent=user?'Mis proyectos':'Abrir HTML';
    if(activeTab){$('workGrid').setAttribute('role','tabpanel');$('workGrid').setAttribute('aria-labelledby','project-tab-'+activeTab.key);}
    else{$('workGrid').removeAttribute('role');$('workGrid').removeAttribute('aria-labelledby');}
  }
  function syncControls() {
    const tab=activeTab;
    let warning='';
    if(tab?.project&&!tab.localOnly&&!tab.dirty){
      if(tab.warningHtml!==tab.document.html){tab.warningHtml=tab.document.html;tab.imageWarning=imageReferenceWarning(tab.document.html);}
      warning=tab.imageWarning;
    }
    $('projectSaveStatus').hidden=!enabled;$('cloudStatusBox').hidden=!enabled;$('saveCopySlot').hidden=!user;
    $('projectSaveStatus').textContent=tab?.status || (guest?'Invitado · Sesión temporal':'Elige un proyecto o crea uno nuevo');
    $('projectSaveStatus').classList.toggle('cloud-error',Boolean(tab?.error));$('projectSaveStatus').title=[tab?.status,warning].filter(Boolean).join('\n\n');
    $('saveStatusDetails').hidden=!(tab?.error||warning);$('saveStatusDetails').textContent=tab?.error?'!':'i';$('saveStatusDetails').classList.toggle('is-info',!tab?.error);
    $('saveStatusDetails').title=tab?.error?'Ver detalle del aviso de guardado':'HTML guardado · Ver aviso sobre imágenes';$('saveStatusDetails').setAttribute('aria-label',$('saveStatusDetails').title);
    $('saveProjectButton').hidden=!user;$('saveProjectButton').textContent=tab?.localOnly?'Guardar en mi cuenta':'Guardar ahora';

    $('saveProjectCopy').hidden=!user || !tab?.conflict;
    $('guestNotice').hidden=!(guest || (user&&tab?.localOnly));
    $('guestNoticeText').textContent=guest?'Modo invitado: documentos e historial solo durante esta sesión. Descarga el HTML para conservar tu trabajo.':'Este documento es temporal. Usa Guardar en mi cuenta para conservarlo online.';
    $('guestSignIn').hidden=Boolean(user);collaboration.sync();
  }
  function showUser() {
    $('projectsButton').hidden=!user;$('usersButton').hidden=user?.role!=='admin';$('accountButton').hidden=!(user||guest);
    $('accountButton').textContent=user?'Mi cuenta · '+user.name:'Iniciar sesión';
    $('accountIdentity').textContent=user?`${user.name} · ${user.email}`:'';
    $('passwordRequired').hidden=!user?.mustChange;$('closeAccount').hidden=Boolean(user?.mustChange);
    const privacy=document.querySelector('.top-meta .privacy-dot + span');if(privacy)privacy.textContent=user?'Espacios privados y de equipo':'Sesión temporal en este navegador';
    document.querySelector('.local-tag').textContent=user?'ONLINE':'INVITADO';
    $('assetsButton').hidden=true;$('folderInput').disabled=true;
    $('closeAuth').hidden=!guest;$('historyButton').title='Versiones del proyecto y recuperación de esta sesión.';
    syncControls();renderTabs();
  }
  function authLock() {locked=true;document.querySelector('main').inert=true;$('closeAuth').hidden=!guest;if(!$('authDialog').open)$('authDialog').showModal();}
  function unlock() {locked=false;document.querySelector('main').inert=false;if($('authDialog').open)$('authDialog').close();}
  async function api(path,options={}) {
    const requestCsrf=csrf;
    if(options.body&&options.method&&options.method!=='GET'){const match=path.match(/^\/projects\/([a-f\d-]{36})/i),tab=match&&[...tabs.values()].find(t=>t.project?.id===match[1]);if(tab?.leaseToken)options={...options,body:{...options.body,lockToken:tab.leaseToken}};}
    const headers={...(options.body!==undefined?{'Content-Type':'application/json'}:{}),...(csrf?{'X-CSRF-Token':csrf}:{})};
    let response;
    try{response=await fetch('/api/cloud'+path,{method:options.method || 'GET',headers,credentials:'same-origin',cache:'no-store',...(options.body!==undefined?{body:JSON.stringify(options.body)}:{}),signal:AbortSignal.timeout(options.timeoutMs||45000)});}
    catch{throw Error('No se pudo conectar. Los cambios pendientes siguen en este navegador.');}
    const value=await response.json();
    if(!response.ok){
      if(response.status===401&&requestCsrf===csrf&&!['/login','/setup'].includes(path)){authLock();$('authError').textContent='La sesión ha caducado. Vuelve a entrar para guardar los cambios.';}
      throw Object.assign(Error(value.error || 'No se pudo completar la operación.'),{status:response.status});
    }
    return value;
  }
  function setPolicy(value) {
    historyInterval=Number(value.historyIntervalMs)>0?Number(value.historyIntervalMs):DEFAULT_VERSION_INTERVAL;
    historyIntervalChanged(historyInterval);
    $('autoVersionPolicy').textContent=`Las versiones automáticas se agrupan cada ${Math.round(historyInterval/60000)} minutos, solo si hay cambios. El documento actual se guarda por separado.`;
  }
  async function writeDraft(tab=activeTab) {
    if(!tab||tab.localOnly||!tab.dirty||!tab.ownerId)return true;
    const record={key:tab.ownerId+':'+tab.draftKey,userId:tab.ownerId,projectId:tab.project?.id || null,revision:tab.project?.revision || 0,time:Date.now(),document:{...tab.document}};
    try{await drafts.put(record);return true;}catch{updateStatus(tab,'Pendiente de guardar · recuperación local no disponible',true);return false;}
  }
  async function removeDraft(tab){if(tab?.ownerId)await drafts.remove(tab.ownerId+':'+tab.draftKey).catch(()=>{});}
  function captureDocument(tab) {if(tab===activeTab)tab.document=readDocument(tab);}
  function scheduleSave(tab) {
    clearTimeout(tab.saveTimer);
    if(tab.localOnly||tab.conflict||!collaboration.writable(tab))return;
    const delay=saveDelay({now:Date.now(),lastSave:tab.lastSave,pendingSince:tab.pendingSince,lastChange:tab.lastChange});
    tab.saveTimer=setTimeout(()=>void flush(undefined,tab),delay);
  }
  function scheduleVersion(tab,delay=historyInterval) {
    clearTimeout(tab.versionTimer);
    if(tab.localOnly||!tab.versionDirty||tab.conflict||!collaboration.writable(tab))return;
    tab.versionTimer=setTimeout(()=>void flush(undefined,tab,true),Math.max(500,delay));
  }
  function change() {
    if(!enabled||(!user&&!guest))return;
    if(!activeTab){activeTab=newTab();renderTabs();}
    const tab=activeTab,now=Date.now();captureDocument(tab);
    tab.generation++;if(!tab.dirty)tab.pendingSince=now;tab.dirty=true;tab.edited=true;tab.lastChange=now;
    if(!tab.versionDirty){tab.versionDirty=true;scheduleVersion(tab);}
    updateStatus(tab,tab.localOnly?'Documento temporal · cambios sin descargar':tab.conflict?'Conflicto · guarda una copia para conservar tus cambios':'Cambios pendientes…',tab.conflict);
    // The first draft write is not postponed indefinitely during continuous typing.
    if(!tab.draftTimer)tab.draftTimer=setTimeout(()=>{tab.draftTimer=null;void writeDraft(tab);},300);
    scheduleSave(tab);
  }
  async function flush(label,tab=activeTab,checkVersion=false) {
    if(!enabled)return true;
    if(!tab)return true;
    if(tab.localOnly)return true;
    if(!user||locked||user.mustChange||tab.ownerId!==user.id)return false;
    clearTimeout(tab.saveTimer);
    while(tab.saving){if(!await tab.saving)return false;}
    if(!owns(tab)||tab.ownerId!==user?.id)return false;
    if(tab.conflict)return false;
    captureDocument(tab);
    if(!tab.dirty&&!label&&!checkVersion)return true;
    if(!collaboration.writable(tab)){updateStatus(tab,'Solo lectura: solicita edición o guarda tus cambios como copia.',true);return false;}
    if(!tab.project&&!tab.document.html)return true;
    const generation=tab.generation,doc={...tab.document};
    tab.saving=(async()=>{
      updateStatus(tab,'Guardando…');await writeDraft(tab);
      try{
        const result=tab.project
          ? await api('/projects/'+tab.project.id,{method:'PUT',body:{...doc,revision:tab.project.revision,...(label?{label}:{})}})
          : await api('/projects',{method:'POST',body:doc});
        const wasNew=!tab.project;tab.project={...tab.project,...result};tab.name=doc.name;tab.lastSave=Date.now();
        if(generation===tab.generation){
          tab.dirty=false;tab.pendingSince=0;
          if(label||result.versionSaved||result.versionUnchanged||wasNew){tab.versionDirty=false;tab.edited=false;clearTimeout(tab.versionTimer);}
          await removeDraft(tab);
          if(tab===activeTab){state.dirty=false;updateEditor();}
          updateStatus(tab,'Guardado · '+tabLabel(tab));
        }else{updateStatus(tab,'Cambios pendientes…');scheduleSave(tab);}
        if(tab.versionDirty)scheduleVersion(tab,result.nextVersionInMs ?? historyInterval);
        rememberOpenTabs();return true;
      }catch(error){
        if(error.status===409||error.status===423){tab.conflict=true;if(error.status===423){tab.editOffline=true;collaboration.sync();void collaboration.leaseRejected(tab);}}
        updateStatus(tab,error.message,true);await writeDraft(tab);
        if(![400,401,403,409,413,423].includes(error.status))tab.saveTimer=setTimeout(()=>void flush(undefined,tab),8000);
        return false;
      }
    })();
    try{return await tab.saving;}finally{tab.saving=null;if(owns(tab))renderTabs();}
  }
  async function rememberActive() {
    const tab=activeTab;if(!tab)return;
    tab.view=await captureView();captureDocument(tab);
    if(tab.dirty){void writeDraft(tab);if(!tab.localOnly){if(tab.project?.teamId)await flush(undefined,tab);else void flush(undefined,tab);}}
    if(tab.project?.teamId){if(tab.dirty)tab.conflict=true;await collaboration.release(tab);}
  }
  async function activateTab(tab,{capture=true}={}) {
    if(!owns(tab))return;
    if(tab===activeTab)return;
    if(capture)await rememberActive();
    collaboration.changedTab();activeTab=tab;collaboration.sync();activateView({...tab.document,dirty:tab.dirty},tab.view);await collaboration.activate(tab);syncControls();renderTabs();rememberOpenTabs();
    if(tab.dirty&&!tab.localOnly&&!tab.conflict)scheduleSave(tab);
    if(tab.versionDirty&&collaboration.writable(tab))scheduleVersion(tab);
    const node=document.getElementById('project-tab-'+tab.key),list=$('projectTabList');
    if(node){const box=node.getBoundingClientRect(),area=list.getBoundingClientRect();if(box.left<area.left)list.scrollLeft-=area.left-box.left;else if(box.right>area.right)list.scrollLeft+=box.right-area.right;}
  }
  async function openProject(id) {
    return enqueue(async()=>{
      const existing=[...tabs.values()].find(tab=>!tab.localOnly&&tab.project?.id===id);
      if(existing){await activateTab(existing);return existing;}
      const doc=await api('/projects/'+id);const tab=newTab(doc);await activateTab(tab);return tab;
    });
  }
  async function loadProject(doc,{replace=false}={}) {
    return enqueue(async()=>{
      let tab=[...tabs.values()].find(item=>!item.localOnly&&item.project?.id===doc.id);
      if(tab&&replace){
        await rememberActive();tab.project=doc;tab.document={...doc};tab.name=doc.name;tab.view=null;tab.dirty=false;tab.conflict=false;tab.versionDirty=false;
        clearTimeout(tab.saveTimer);clearTimeout(tab.versionTimer);await removeDraft(tab);
        if(tab===activeTab){activeTab=null;await activateTab(tab,{capture:false});}else await activateTab(tab,{capture:false});
      }else{tab ||= newTab(doc);await activateTab(tab);}
      return tab;
    });
  }
  async function beforeReplace() {
    if(!enabled)return true;
    await rememberActive();return true;
  }
  function documentReplaced() {
    if(!enabled||(!user&&!guest))return;
    const tab=newTab();activeTab=tab;tab.document=readDocument(tab);tab.name=tab.document.name;
    activateView({...tab.document,dirty:false},null);syncControls();renderTabs();rememberOpenTabs();
    if(tab.document.html)change();else updateStatus(tab,tab.localOnly?'Invitado · Documento temporal':'Nuevo proyecto · escribe o importa un HTML');
  }
  async function closeTab(tab) {
    if(!owns(tab))return;
    if(tab===activeTab)await rememberActive();
    tab.closing=true;renderTabs();
    try{
      if(tab.localOnly&&tab.dirty&&!window.confirm(`«${tabLabel(tab)}» tiene cambios sin descargar. ¿Cerrar esta pestaña?`))return;
      if(!tab.localOnly){
        do{if(!await flush(undefined,tab))throw Error('No se pudo guardar «'+tabLabel(tab)+'». La pestaña permanece abierta.');}while(tab.dirty||tab.saving);
      }
      await collaboration.release(tab);clearTimeout(tab.saveTimer);clearTimeout(tab.draftTimer);clearTimeout(tab.versionTimer);
      const keys=[...tabs.keys()],index=keys.indexOf(tab.key),next=tabs.get(keys[index+1] || keys[index-1]);tabs.delete(tab.key);
      if(tab===activeTab){activeTab=null;if(next)await activateTab(next,{capture:false});else activateView({html:'',fileName:'documento.html',name:'Sin título',basePath:'',encoding:'UTF-8',dirty:false},null);}
      renderTabs();syncControls();rememberOpenTabs();
    }finally{tab.closing=false;renderTabs();if(activeTab)document.getElementById('project-tab-'+activeTab.key)?.focus({preventScroll:true});}
  }
  function clearEditor() {
    for(const tab of tabs.values()){clearTimeout(tab.saveTimer);clearTimeout(tab.draftTimer);clearTimeout(tab.versionTimer);}
    tabs.clear();activeTab=null;activateView({html:'',fileName:'documento.html',name:'Sin título',basePath:'',encoding:'UTF-8',dirty:false},null);renderTabs();syncControls();
  }
  async function flushAll() {
    if(activeTab){await captureView();captureDocument(activeTab);}
    let ok=true;for(const tab of tabs.values())if(!tab.localOnly&&!await flush(undefined,tab))ok=false;
    return ok;
  }
  async function refreshRecovery() {
    recoverable=(await drafts.list(user.id).catch(()=>[])).filter(draft=>![...tabs.values()].some(tab=>tab.dirty&&tab.ownerId===draft.userId&&tab.ownerId+':'+tab.draftKey===draft.key));$('draftRecovery').hidden=!recoverable.length;
    if(recoverable.length)$('draftRecoveryText').textContent=`Hay un borrador pendiente de «${recoverable[0].document.name}» del ${date(recoverable[0].time)}. Puedes recuperarlo en una pestaña.`;
  }
  function projectCard(item) {
    const card=element('article',undefined,'cloud-project-card'),body=element('div'),actions=element('div',undefined,'cloud-card-actions');
    body.append(element('h3',item.name),element('p',`${item.archived?'Archivado · ':''}${item.fileName} · ${date(item.updatedAt)}`));
    const action=(label,callback,kind='')=>{if(['Renombrar','Archivar','Desarchivar'].includes(label)&&!['admin','editor'].includes(item.role||'admin'))return;const button=element('button',label,'cloud-button'+(kind?' '+kind:''));if(kind==='danger-button')button.title='Eliminar definitivamente el proyecto y su historial';button.addEventListener('click',()=>void run($('projectsError'),callback,button));actions.append(button);};
    const openTab=()=>[...tabs.values()].find(tab=>!tab.localOnly&&tab.project?.id===item.id);
    action('Abrir',async()=>{await openProject(item.id);$('projectsDialog').close();});
    action('Renombrar',async()=>{
      if(!['admin','editor'].includes(item.role||'admin'))throw Error('Tu rol no permite renombrar.');
      if(item.teamId){await openProject(item.id);if(!collaboration.writable(activeTab))throw Error('Solicita edición antes de renombrar.');}
      const name=window.prompt('Nombre del proyecto',item.name);if(name===null)return;if(!name.trim())throw Error('El nombre no puede estar vacío.');
      const tab=openTab();if(tab&&!await flush(undefined,tab))throw Error('No se pudo guardar el proyecto.');
      const doc=await api('/projects/'+item.id),result=await api('/projects/'+item.id,{method:'PUT',body:{...doc,name:name.trim()}});
      if(tab){tab.project={...tab.project,...(tab.project.revision===doc.revision?result:{}),name:name.trim()};tab.name=name.trim();tab.document.name=name.trim();updateStatus(tab,'Guardado · '+tab.name);rememberOpenTabs();}
      await refreshProjects();
    });
    action('Duplicar',async()=>{const tab=openTab();if(tab&&!await flush(undefined,tab))throw Error('No se pudo guardar el proyecto.');await api('/projects/'+item.id+'/duplicate',{method:'POST',body:{}});await refreshProjects();});
    action(item.archived?'Desarchivar':'Archivar',async()=>{
      if(!['admin','editor'].includes(item.role||'admin'))throw Error('Tu rol no permite archivar.');
      if(item.teamId){await openProject(item.id);if(!collaboration.writable(activeTab))throw Error('Solicita edición antes de archivar.');}
      const tab=openTab();if(tab&&!await flush(undefined,tab))throw Error('No se pudo guardar el proyecto.');
      const latest=await api('/projects/'+item.id),result=await api('/projects/'+item.id,{method:'PATCH',body:{revision:latest.revision,archived:!item.archived}});
      if(tab&&tab.project.revision===latest.revision)tab.project=result;await refreshProjects();
    });
    action('Exportar todo',async()=>{
      const tab=openTab();if(tab&&!await flush(undefined,tab))throw Error('No se pudo guardar el proyecto.');
      const link=element('a');link.href='/api/cloud/projects/'+item.id+'/export';link.download='proyecto-'+item.id+'.json';document.body.append(link);link.click();link.remove();
    });
    body.append(element('p',`${item.teamName||'Privado'} · ${statusNames[item.status]||'Borrador'}${item.folder?' · '+item.folder:''}${item.tags?' · #'+item.tags:''}${item.dueDate?' · Entrega '+item.dueDate:''}`));
    if((item.role||'admin')==='admin')action('Eliminar',()=>collaboration.openDelete(item),'danger-button');
    card.append(body,actions);return card;
  }
  function filterProjects() {
    const query=$('projectSearch').value.trim().toLocaleLowerCase('es'),archived=$('showArchived').checked;
    const visible=projects.filter(item=>(archived||!item.archived)&&collaboration.filter(item)&&[item.name,item.folder,item.tags,item.teamName].join(' ').toLocaleLowerCase('es').includes(query));
    $('projectsList').replaceChildren(...visible.map(projectCard));if(!visible.length)$('projectsList').append(element('p','No hay proyectos que mostrar. Crea uno o importa un HTML en el editor.'));
  }
  async function refreshProjects() {
    await collaboration.refreshTeams();projects=(await api('/projects')).projects;filterProjects();const storage=await api('/storage');$('cloudStorage').textContent=`${(storage.used/1048576).toFixed(1)} de ${Math.round(storage.limit/1048576)} MB`;
  }
  async function openProjects() {
    if(!user){authLock();return;}if(locked)return;
    if(!$('projectsDialog').open)$('projectsDialog').showModal();await run($('projectsError'),async()=>{await refreshProjects();await refreshRecovery();});
  }
  async function restoreOpenTabs() {
    if(!user)return;
    let saved;try{saved=JSON.parse(sessionStorage.getItem('classic-lab-open:'+user.id));}catch{return;}
    if(!Array.isArray(saved?.ids))return;
    const initial=activeTab;
    for(const id of new Set(saved.ids)){
      if(typeof id!=='string'||[...tabs.values()].some(tab=>tab.project?.id===id))continue;
      try{newTab(await api('/projects/'+id));}catch(error){if(error.status===401)break;}
    }
    if(initial)await activateTab(initial);else{const selected=[...tabs.values()].find(tab=>tab.project?.id===saved.active) || tabs.values().next().value;if(selected)await activateTab(selected);}
    renderTabs();
  }
  async function afterLogin(value) {
    const previous=user;csrf=value.csrf;user=value.user;enabled=true;setPolicy(value);
    $('loginForm').hidden=false;$('setupForm').hidden=true;
    if(previous&&previous.id!==user.id){for(const tab of tabs.values())await writeDraft(tab);clearEditor();}
    guest=false;unlock();showUser();
    void collaboration.notifications().catch(()=>{});
    if(user.mustChange){$('accountDialog').showModal();return;}
    await restoreOpenTabs();if(activeTab?.dirty&&!activeTab.localOnly)void flush();await openProjects();
  }
  async function run(errorNode,action,button) {
    errorNode.textContent='';if(button)button.disabled=true;
    try{await action();}catch(error){errorNode.textContent=error.message;}finally{if(button)button.disabled=false;}
  }
  async function openDocument(doc) {
    return enqueue(async()=>{
      const tab=newTab();tab.document={name:'Sin título',fileName:'documento.html',html:'',basePath:'',encoding:'UTF-8',...doc};tab.name=tab.document.name;
      await activateTab(tab);if(tab.document.html)change();return tab;
    });
  }
  async function enterGuest() {
    if(user){for(const tab of tabs.values())await writeDraft(tab);clearEditor();}
    user=null;csrf='';guest=true;enabled=true;unlock();showUser();
    if(!tabs.size)await openDocument({});
    toast('Modo invitado: descarga tu HTML antes de cerrar la sesión.');
  }
  function setupAuth(result) {
    $('loginForm').hidden=Boolean(result.setupRequired);$('setupForm').hidden=!result.setupRequired;
    $('authTitle').textContent=result.setupRequired?'Configurar el espacio online':'Tu espacio de trabajo';
    $('authDescription').textContent=result.setupRequired?'Crea la primera cuenta administradora con la clave configurada en el servidor.':'Inicia sesión para acceder a tus proyectos privados o continúa como invitado.';
  }
  async function requestLogin() {
    authLock();await run($('authError'),async()=>{const result=await api('/session');setupAuth(result);setPolicy(result);});
  }
  $('authDialog').addEventListener('cancel',event=>{if(guest)unlock();else event.preventDefault();});
  $('closeAuth').addEventListener('click',unlock);
  $('guestButton').addEventListener('click',()=>void enterGuest());
  $('guestSignIn').addEventListener('click',()=>void requestLogin());
  $('loginForm').addEventListener('submit',event=>{
    event.preventDefault();void run($('authError'),async()=>{
      const result=await api('/login',{method:'POST',body:{email:$('loginEmail').value,password:$('loginPassword').value}});$('loginPassword').value='';await afterLogin(result);
    },event.submitter);
  });
  $('setupForm').addEventListener('submit',event=>{
    event.preventDefault();void run($('authError'),async()=>{
      const result=await api('/setup',{method:'POST',body:{setupToken:$('setupToken').value,name:$('setupName').value,email:$('setupEmail').value,password:$('setupPassword').value}});$('setupForm').reset();await afterLogin(result);
    },event.submitter);
  });
  $('projectsButton').addEventListener('click',()=>void openProjects());
  $('tabsLibraryButton').addEventListener('click',()=>user?void openProjects():$('htmlInput').click());
  $('newProjectTab').addEventListener('click',()=>tabAction(()=>{const tab=newTab();return activateTab(tab);}));
  $('closeProjects').addEventListener('click',()=>$('projectsDialog').close());
  $('projectSearch').addEventListener('input',filterProjects);$('showArchived').addEventListener('change',filterProjects);
  $('newProjectForm').addEventListener('submit',event=>{
    event.preventDefault();void run($('projectsError'),async()=>{
      const doc=await api('/projects',{method:'POST',body:{name:$('newProjectName').value,html:'',fileName:'documento.html'}});
      await loadProject(doc);$('newProjectName').value='';$('projectsDialog').close();
    },event.submitter);
  });
  $('saveProjectButton').addEventListener('click',()=>void (async()=>{
    const tab=activeTab;if(!tab||!user)return;
    captureDocument(tab);if(!tab.project&&!tab.document.html){toast('Escribe o importa HTML antes de guardar.');return;}
    if(tab.localOnly){tab.localOnly=false;tab.ownerId=user.id;tab.dirty=true;tab.pendingSince=Date.now();tab.generation++;showUser();}
    if(await flush(undefined,tab))toast('Proyecto guardado en tu espacio privado.');
  })());
  $('saveProjectCopy').addEventListener('click',()=>void run($('projectsError'),async()=>{
    const tab=activeTab;if(!tab||!user)return;captureDocument(tab);const generation=tab.generation;updateStatus(tab,'Guardando copia…');
    await collaboration.release(tab);
    try{
      const saved=await api('/projects',{method:'POST',body:{...tab.document,name:(tabLabel(tab)+' · copia').slice(0,160)}});
      await removeDraft(tab);tab.project=saved;tab.name=saved.name;tab.document.name=saved.name;tab.conflict=false;tab.draftKey=crypto.randomUUID();
      tab.dirty=generation!==tab.generation;tab.versionDirty=tab.dirty;tab.lastSave=Date.now();
      if(tab===activeTab){state.dirty=tab.dirty;updateEditor();}
      updateStatus(tab,tab.dirty?'Cambios pendientes…':'Guardado · '+tab.name);rememberOpenTabs();if(tab.dirty)scheduleSave(tab);
      toast('Tus cambios se han conservado en un proyecto nuevo.');
    }catch(error){updateStatus(tab,error.message,true);throw error;}
  }));
  $('recoverDraft').addEventListener('click',()=>void run($('projectsError'),async()=>{
    const draft=recoverable[0];if(!draft)return;
    let remote=null;if(draft.projectId)try{remote=await api('/projects/'+draft.projectId);}catch(error){if(error.status!==404)throw error;}
    const existing=[...tabs.values()].find(tab=>tab.project?.id===draft.projectId);
    if(existing?.dirty&&!window.confirm('Este proyecto tiene cambios en otra pestaña de la app. ¿Recuperar el borrador como una copia nueva?'))return;
    const asCopy=Boolean(existing?.dirty);if(existing===activeTab)await rememberActive();
    const tab=existing&&!asCopy?existing:newTab();tab.document={...draft.document};tab.name=tab.document.name;tab.view=null;tab.draftKey=asCopy?crypto.randomUUID():draft.key.slice(user.id.length+1);
    tab.project=asCopy?null:remote?{...remote,revision:draft.revision}:null;tab.dirty=true;tab.edited=true;tab.versionDirty=true;tab.generation++;tab.pendingSince=Date.now();tab.lastChange=Date.now();
    tab.conflict=Boolean(!asCopy&&remote&&remote.revision!==draft.revision);
    if(asCopy)tab.document.name=tab.name=(tab.name+' · borrador').slice(0,160);
    await enqueue(()=>{if(tab===activeTab){activeTab=null;return activateTab(tab,{capture:false});}return activateTab(tab);});$('projectsDialog').close();
    updateStatus(tab,tab.conflict?'Borrador recuperado · guarda una copia para evitar sobrescribir el servidor':'Borrador recuperado · guardando…',tab.conflict);
    if(!tab.conflict)void flush(undefined,tab);
  }));
  $('discardDraft').addEventListener('click',()=>void run($('projectsError'),async()=>{if(recoverable[0]&&window.confirm('¿Descartar este borrador local pendiente?'))await drafts.remove(recoverable[0].key);await refreshRecovery();}));
  $('accountButton').addEventListener('click',()=>{if(!user){void requestLogin();return;}$('accountError').textContent='';$('accountDialog').showModal();});
  $('closeAccount').addEventListener('click',()=>$('accountDialog').close());
  $('accountDialog').addEventListener('cancel',event=>{if(user?.mustChange)event.preventDefault();});
  $('passwordForm').addEventListener('submit',event=>{
    event.preventDefault();void run($('accountError'),async()=>{
      if($('newPassword').value!==$('repeatPassword').value)throw Error('Las contraseñas nuevas no coinciden.');
      if(!user.mustChange&&!await flushAll())throw Error('Guarda o conserva una copia de los proyectos pendientes antes de cambiar la contraseña.');
      await collaboration.endAll();const result=await api('/password',{method:'POST',body:{currentPassword:$('currentPassword').value,password:$('newPassword').value}});
      csrf=result.csrf;user=result.user;showUser();$('passwordForm').reset();$('accountDialog').close();toast('Contraseña actualizada.');await openProjects();
    },event.submitter);
  });
  $('logoutButton').addEventListener('click',()=>void run($('accountError'),async()=>{
    if(!user.mustChange&&!await flushAll())throw Error('No se pudieron guardar todos los proyectos. Revisa las pestañas con cambios pendientes.');
    if([...tabs.values()].some(tab=>tab.localOnly&&tab.dirty)&&!window.confirm('Hay documentos temporales sin descargar. ¿Cerrar sesión y descartar esos documentos?'))return;
    await collaboration.endAll();await api('/logout',{method:'POST',body:{}});
    try{sessionStorage.removeItem('classic-lab-open:'+user.id);}catch{}
    $('accountDialog').close();clearEditor();user=null;guest=false;csrf='';showUser();authLock();
  }));
  window.addEventListener('online',()=>{if(user)void flushAll();});
  window.addEventListener('beforeunload',event=>{
    if(enabled&&[...tabs.values()].some(tab=>tab.dirty)){for(const tab of tabs.values())void writeDraft(tab);event.preventDefault();event.returnValue='';}
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)for(const tab of tabs.values())void writeDraft(tab);});
  document.addEventListener('cloud-document-edited',change);
  document.addEventListener('cloud-document-downloaded',()=>{
    if(activeTab?.localOnly){activeTab.dirty=false;updateStatus(activeTab,'HTML descargado · Documento temporal');}
  });
  async function showVersions(append=false) {
    const tab=activeTab;if(!tab?.project)return;
    $('projectVersionDiff').textContent='';$('protectProjectVersion').hidden=true;
    selectedVersion=null;$('projectVersionSelect').disabled=true;$('restoreProjectVersion').disabled=true;
    $('projectSavedHtml').value='';$('projectCurrentHtml').value=editor.value;$('projectVersionComparison').textContent='Cargando versiones…';
    const list=(await api('/projects/'+tab.project.id+'/versions?offset='+(append?versionItems.length:0))).versions;
    if(tab!==activeTab)return;
    versionItems=append?[...versionItems,...list]:list;
    $('projectVersionSelect').replaceChildren(...versionItems.map(item=>{const option=element('option',`${date(item.createdAt)} · ${item.label} · ${item.author||'Autor anterior a equipos'}${item.approved?' · Aprobada':item.protected?' · Protegida':''}`);option.value=item.id;return option;}));
    $('moreProjectVersions').hidden=list.length<50;$('projectVersionSelect').disabled=false;await selectVersion();
  }
  async function selectVersion() {
    selectedVersion=null;$('restoreProjectVersion').disabled=true;const tab=activeTab,id=$('projectVersionSelect').value;if(!id||!tab?.project)return;
    const saved=await api('/projects/'+tab.project.id+'/versions/'+id);if(tab!==activeTab||$('projectVersionSelect').value!==id)return;
    selectedVersion=saved;$('projectSavedHtml').value=saved.html;$('projectCurrentHtml').value=editor.value;const diff=compareVersions(editor.value,saved.html);
    $('projectVersionComparison').textContent=diff.equal?'El HTML coincide con el documento actual.':`Diferencias desde la línea ${diff.line}. Al restaurar se conserva el documento actual en otra versión.`;
    $('restoreProjectVersion').disabled=!collaboration.writable(activeTab);collaboration.versionSelected(saved);
  }
  document.addEventListener('history-open-request',event=>{
    if(!user || activeTab?.localOnly || !activeTab?.project)return;
    $('projectCheckpointForm').querySelectorAll('input,button').forEach(el=>el.disabled=!collaboration.writable(activeTab));
    event.preventDefault();$('historyPermanentSection').hidden=false;$('sessionHistoryDetails').open=false;
    $('historyScopeNotice').textContent='Versiones de '+activeTab.project.name+' · conservadas en tu cuenta.';
    selectedVersion=null;versionItems=[];$('projectVersionSelect').replaceChildren();$('restoreProjectVersion').disabled=true;$('moreProjectVersions').hidden=true;
    $('projectSavedHtml').value='';$('projectCurrentHtml').value=editor.value;$('projectVersionComparison').textContent='Cargando versiones…';
    $('projectVersionsError').textContent='';$('historyDialog').showModal();
    void run($('projectVersionsError'),async()=>{if(!await flush())throw Error('No se pudo guardar el estado actual. Tu recuperación de sesión sigue disponible debajo.');await showVersions();});
  });
  $('protectProjectVersion').addEventListener('click',()=>void run($('projectVersionsError'),()=>collaboration.protectSelected()));
  document.addEventListener('project-library-filter',filterProjects);
  $('projectVersionSelect').addEventListener('change',()=>void run($('projectVersionsError'),selectVersion));
  $('moreProjectVersions').addEventListener('click',()=>void run($('projectVersionsError'),()=>showVersions(true)));
  $('projectCheckpointForm').addEventListener('submit',event=>{
    event.preventDefault();void run($('projectVersionsError'),async()=>{
      if(!await flush($('projectCheckpointName').value.trim() || 'Punto de restauración'))throw Error('No se pudo guardar el punto de restauración.');
      $('projectCheckpointName').value='';await showVersions();
    },event.submitter);
  });
  $('restoreProjectVersion').addEventListener('click',()=>void run($('projectVersionsError'),async()=>{
    const tab=activeTab;if(!selectedVersion||!tab?.project||!window.confirm('¿Restaurar esta versión? Se guardará una copia del estado actual.'))return;
    const versionId=selectedVersion.id;if(!await flush(undefined,tab))throw Error('No se pudo guardar el documento actual.');
    const saved=await api('/projects/'+tab.project.id+'/versions/'+versionId+'/restore',{method:'POST',body:{revision:tab.project.revision}});
    await loadProject(saved,{replace:true});$('historyDialog').close();toast('Versión restaurada. El estado anterior sigue en el historial.');
  },$('restoreProjectVersion')));
  async function showUsers(){
    const {users}=await api('/users');
    $('usersList').replaceChildren(...users.map(item=>{
      const row=element('article',undefined,'cloud-project-card'),info=element('div'),actions=element('div',undefined,'cloud-card-actions');
      info.append(element('h3',item.name),element('p',`${item.email} · ${item.role==='admin'?'Administrador':item.active?'Activo':'Desactivado'}`));
      info.append(element('p',`Espacio privado: ${(item.storageUsed/1048576).toFixed(2)} de ${item.storageLimit/1048576} MB`));
      if(item.role!=='admin'){
        const active=element('button',item.active?'Desactivar':'Activar','cloud-button');
        active.addEventListener('click',()=>void run($('usersError'),async()=>{await api('/users/'+item.id,{method:'PATCH',body:{active:!item.active}});await showUsers();},active));
        const reset=element('button','Restablecer contraseña','cloud-button');
        reset.addEventListener('click',()=>void run($('usersError'),async()=>{
          if(!window.confirm('¿Restablecer la contraseña y cerrar las sesiones de esta cuenta?'))return;
          const result=await api('/users/'+item.id+'/reset',{method:'POST',body:{}});showCredentials(item.email,result.temporaryPassword);
        },reset));actions.append(active,reset);
      }
      row.append(info,actions);return row;
    }));
  }
  function showCredentials(email,password){$('newUserCredentials').hidden=false;$('newUserCredentialsText').textContent=`Correo: ${email}\nContraseña temporal: ${password}`;}
  $('usersButton').addEventListener('click',()=>{
    $('newUserCredentials').hidden=true;$('newUserCredentialsText').textContent='';$('usersDialog').showModal();void run($('usersError'),showUsers);
  });
  $('closeUsers').addEventListener('click',()=>{$('usersDialog').close();$('newUserCredentialsText').textContent='';});
  $('usersDialog').addEventListener('close',()=>{$('newUserCredentialsText').textContent='';$('newUserCredentials').hidden=true;});
  $('newUserForm').addEventListener('submit',event=>{
    event.preventDefault();void run($('usersError'),async()=>{
      const result=await api('/users',{method:'POST',body:{name:$('newUserName').value,email:$('newUserEmail').value}});
      showCredentials(result.user.email,result.temporaryPassword);$('newUserForm').reset();await showUsers();
    },event.submitter);
  });
  const collaboration=createCollaborationUI({api,getUser:()=>user,getCsrf:()=>csrf,getActive:()=>activeTab,getTabs:()=>[...tabs.values()],preservePending:async tab=>{captureDocument(tab);if(tab.recoveryGeneration===tab.generation&&tabs.has(tab.recoveryTab))return;const copy=newTab(null,{localOnly:true});copy.name=(tabLabel(tab)+' · Recuperación').slice(0,160);copy.document={...tab.document,name:copy.name};copy.dirty=true;copy.edited=true;copy.generation=1;tab.recoveryGeneration=tab.generation;tab.recoveryTab=copy.key;renderTabs();},prepareEditor:async tab=>{if(tab===activeTab)await captureView();},persistDraft:async tab=>{captureDocument(tab);return writeDraft(tab);},flush:async(...args)=>{if(activeTab)await captureView();return flush(...args);},flushAll,refreshProjects,openProject,setReadonly,toast,
    refreshView:tab=>{if(tab===activeTab)activateView({...tab.document,dirty:tab.dirty},tab.view);renderTabs();syncControls();},
    discardProject:id=>{for(const tab of [...tabs.values()])if(tab.project?.id===id){clearTimeout(tab.saveTimer);clearTimeout(tab.versionTimer);clearTimeout(tab.draftTimer);void removeDraft(tab);tabs.delete(tab.key);if(activeTab===tab){activeTab=null;activateView({html:'',fileName:'documento.html',name:'Sin título',basePath:'',encoding:'UTF-8',dirty:false},null);}}renderTabs();syncControls();rememberOpenTabs();}
  });
  $('saveStatusDetails').addEventListener('click',()=>{$('saveNoticeText').textContent=[activeTab?.status,!activeTab?.error&&!activeTab?.dirty?activeTab?.imageWarning:''].filter(Boolean).join('\n\n')||'No hay avisos de guardado.';$('saveNoticeDialog').showModal();});
  $('closeSaveNotice').addEventListener('click',()=>$('saveNoticeDialog').close());
  async function init() {
    try{
      const result=await api('/session');enabled=result.enabled;if(!enabled)return;
      setPolicy(result);$('projectSaveStatus').hidden=false;$('retryCloud').hidden=true;$('authError').textContent='';
      if(result.user){await afterLogin(result);return;}setupAuth(result);authLock();
    }catch(error){enabled=true;authLock();$('loginForm').hidden=true;$('setupForm').hidden=true;$('authError').textContent=error.message;$('retryCloud').hidden=false;}
  }
  $('retryCloud').addEventListener('click',()=>void init());
  return {init,get enabled(){return enabled;},onEdit:change,documentReplaced,beforeReplace,openDocument,flush};
}
