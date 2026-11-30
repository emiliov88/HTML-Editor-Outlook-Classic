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

export function createCloudWorkspace({editor,state,setDocument,render,updateEditor,toast,clearHistory,cancelVisual}) {
  const drafts=draftStorage();
  let enabled=false,user=null,csrf='',project=null,projectName='',dirty=false,edited=false,suppressed=false,conflict=false,locked=false;
  let generation=0,saveTimer,draftTimer,saving,draftKey=crypto.randomUUID(),projects=[],recoverable=[],versionItems=[],selectedVersion;
  const status=(text,error=false)=>{const node=$('projectSaveStatus');node.hidden=!enabled;node.textContent=text;node.classList.toggle('cloud-error',error);};
  function authLock() {
    locked=true;document.querySelector('main').inert=true;
    if(!$('authDialog').open)$('authDialog').showModal();
  }
  function unlock() {locked=false;document.querySelector('main').inert=false;if($('authDialog').open)$('authDialog').close();}
  async function api(path,options={}) {
    const headers={...(options.body!==undefined?{'Content-Type':'application/json'}:{}),...(csrf?{'X-CSRF-Token':csrf}:{})};
    let response;
    try {response=await fetch('/api/cloud'+path,{method:options.method || 'GET',headers,credentials:'same-origin',cache:'no-store',
      ...(options.body!==undefined?{body:JSON.stringify(options.body)}:{}),signal:AbortSignal.timeout(45000)});}
    catch {throw Error('No se pudo conectar. Los cambios pendientes siguen en este navegador.');}
    const value=await response.json();
    if(!response.ok){
      if(response.status===401 && !['/login','/setup'].includes(path)){authLock();$('authError').textContent='La sesión ha caducado. Vuelve a entrar para guardar los cambios.';}
      throw Object.assign(Error(value.error || 'No se pudo completar la operación.'),{status:response.status});
    }
    return value;
  }
  const snapshot=()=>({name:projectName || state.name.replace(/\.(?:html?|xhtml)$/i,'') || 'Sin título',fileName:state.name,
    html:editor.value,basePath:state.basePath,encoding:state.encoding});
  async function writeDraft() {
    if(!user || !dirty)return;
    const record={key:user.id+':'+draftKey,userId:user.id,projectId:project?.id || null,revision:project?.revision || 0,time:Date.now(),document:snapshot()};
    try {await drafts.put(record);}
    catch {status('Pendiente de guardar · recuperación local no disponible',true);}
  }
  async function removeDraft(key=draftKey,owner=user?.id) {if(owner)await drafts.remove(owner+':'+key).catch(()=>{});}
  function change() {
    if(!enabled || !user || suppressed)return;
    generation++;dirty=true;edited=true;
    status(conflict?'Conflicto · guarda una copia para conservar tus cambios':'Cambios pendientes…',conflict);
    clearTimeout(draftTimer);draftTimer=setTimeout(writeDraft,300);
    clearTimeout(saveTimer);if(!conflict)saveTimer=setTimeout(()=>void flush(),1500);
  }
  async function flush(label) {
    clearTimeout(saveTimer);
    if(!enabled || !user || locked || user.mustChange)return !enabled;
    while(saving){if(!await saving)return false;}
    if(conflict)return false;
    if(!dirty&&!label)return true;
    if(!project&&!editor.value&&!state.assets.size)return true;
    const capturedGeneration=generation,capturedKey=draftKey,doc=snapshot(),owner=user.id;
    saving=(async()=>{
      status('Guardando…');await writeDraft();
      try {
        const payload=doc;
        let result;
        if(project)result=await api('/projects/'+project.id,{method:'PUT',body:{...payload,revision:project.revision,...(label?{label}:{})}});
        else result=await api('/projects',{method:'POST',body:payload});
        project={...project,...result};projectName=doc.name;
        if(generation===capturedGeneration){
          dirty=false;if(label)edited=false;state.dirty=false;updateEditor();await removeDraft(capturedKey,owner);
          status('Guardado · '+projectName);
        } else {status('Cambios pendientes…');clearTimeout(saveTimer);saveTimer=setTimeout(()=>void flush(),500);}
        $('projectVersionsButton').disabled=false;return true;
      } catch(error){
        if(error.status===409){conflict=true;$('saveProjectCopy').hidden=false;}
        status(error.message,true);await writeDraft();
        if(![400,401,403,409,413].includes(error.status)){clearTimeout(saveTimer);saveTimer=setTimeout(()=>void flush(),8000);}
        return false;
      }
    })();
    try {return await saving;}finally {saving=null;}
  }
  async function beforeReplace(){return !enabled || await flush(edited?'Fin de edición':undefined);}
  function documentReplaced(){
    if(!enabled || suppressed)return;
    clearHistory();project=null;projectName='';conflict=false;dirty=false;edited=false;draftKey=crypto.randomUUID();
    $('saveProjectCopy').hidden=true;$('projectVersionsButton').disabled=true;
    if(editor.value||state.assets.size)change();else status('Nuevo proyecto · escribe o importa un HTML');
  }
  async function loadProject(doc) {
    suppressed=true;
    try {cancelVisual();state.assets.clear();setDocument(doc.html,doc.fileName,doc.encoding,doc.basePath);clearHistory();}
    finally {suppressed=false;}
    project=doc;projectName=doc.name;dirty=false;edited=false;conflict=false;draftKey=crypto.randomUUID();generation++;
    $('saveProjectCopy').hidden=true;$('projectVersionsButton').disabled=false;status('Guardado · '+doc.name);
  }
  function clearEditor(){
    suppressed=true;
    try {cancelVisual();state.assets.clear();setDocument('','documento.html');clearHistory();}
    finally {suppressed=false;}
    project=null;projectName='';dirty=false;edited=false;conflict=false;draftKey=crypto.randomUUID();
    $('saveProjectCopy').hidden=true;
  }
  function showUser(){
    for(const id of ['projectsButton','accountButton','saveProjectButton','projectVersionsButton'])$(id).hidden=!user;
    $('usersButton').hidden=user?.role!=='admin';
    $('accountButton').textContent=user?'Mi cuenta · '+user.name:'Mi cuenta';
    $('projectVersionsButton').disabled=!project;
    $('accountIdentity').textContent=user?`${user.name} · ${user.email}`:'';
    $('passwordRequired').hidden=!user?.mustChange;$('closeAccount').hidden=Boolean(user?.mustChange);
    const privacy=document.querySelector('.top-meta .privacy-dot + span');if(privacy)privacy.textContent='Proyectos privados en servidor';
    document.querySelector('.local-tag').textContent='ONLINE';
    $('assetsButton').hidden=true;$('folderInput').disabled=true;
    $('historyButton').title='Historial temporal de esta sesión. Usa Versiones guardadas para el historial permanente.';
  }
  async function refreshRecovery(){
    recoverable=await drafts.list(user.id).catch(()=>[]);
    $('draftRecovery').hidden=!recoverable.length;
    if(recoverable.length)$('draftRecoveryText').textContent=`Hay un borrador pendiente de «${recoverable[0].document.name}» del ${date(recoverable[0].time)}. Puedes recuperarlo antes de continuar.`;
  }
  function projectCard(item){
    const card=element('article',undefined,'cloud-project-card'),body=element('div'),actions=element('div',undefined,'cloud-card-actions');
    body.append(element('h3',item.name),element('p',`${item.archived?'Archivado · ':''}${item.fileName} · ${date(item.updatedAt)}`));
    const action=(label,callback)=>{const button=element('button',label,'cloud-button');button.addEventListener('click',()=>void run($('projectsError'),callback,button));actions.append(button);};
    action('Abrir',async()=>{if(!await beforeReplace())throw Error('Guarda o conserva una copia del proyecto actual antes de abrir otro.');await loadProject(await api('/projects/'+item.id));$('projectsDialog').close();});
    action('Renombrar',async()=>{
      const name=window.prompt('Nombre del proyecto',item.name);if(name===null)return;if(!name.trim())throw Error('El nombre no puede estar vacío.');
      if(!await beforeReplace())throw Error('No se pudo guardar el proyecto actual.');
      const doc=await api('/projects/'+item.id);
      const result=await api('/projects/'+item.id,{method:'PUT',body:{...doc,name:name.trim(),label:'Proyecto renombrado'}});
      if(project?.id===item.id){project={...project,...result};projectName=name.trim();status('Guardado · '+projectName);}
      await refreshProjects();
    });
    action('Duplicar',async()=>{if(!await beforeReplace())throw Error('No se pudo guardar el proyecto actual.');await api('/projects/'+item.id+'/duplicate',{method:'POST',body:{}});await refreshProjects();});
    action(item.archived?'Desarchivar':'Archivar',async()=>{
      if(!await beforeReplace())throw Error('No se pudo guardar el proyecto actual.');
      const latest=await api('/projects/'+item.id);
      const result=await api('/projects/'+item.id,{method:'PATCH',body:{revision:latest.revision,archived:!item.archived}});
      if(project?.id===item.id)project=result;await refreshProjects();
    });
    action('Exportar todo',async()=>{
      if(!await beforeReplace())throw Error('No se pudo guardar el proyecto actual.');
      const link=element('a');link.href='/api/cloud/projects/'+item.id+'/export';link.download='proyecto-'+item.id+'.json';document.body.append(link);link.click();link.remove();
    });
    card.append(body,actions);return card;
  }
  function filterProjects(){
    const query=$('projectSearch').value.trim().toLocaleLowerCase('es'),archived=$('showArchived').checked;
    const visible=projects.filter(item=>(archived||!item.archived)&&item.name.toLocaleLowerCase('es').includes(query));
    $('projectsList').replaceChildren(...visible.map(projectCard));
    if(!visible.length)$('projectsList').append(element('p','No hay proyectos que mostrar. Crea uno o importa un HTML en el editor.'));
  }
  async function refreshProjects(){
    projects=(await api('/projects')).projects;filterProjects();
    const storage=await api('/storage');$('cloudStorage').textContent=`${(storage.used/1048576).toFixed(1)} de ${Math.round(storage.limit/1048576)} MB`;
  }
  async function openProjects(){
    if(locked)return;
    if(!$('projectsDialog').open)$('projectsDialog').showModal();
    await run($('projectsError'),async()=>{await refreshProjects();await refreshRecovery();});
  }
  async function afterLogin(value){
    const previous=user;csrf=value.csrf;user=value.user;enabled=true;
    $('loginForm').hidden=false;$('setupForm').hidden=true;
    if(!previous || previous.id!==user.id)clearEditor();
    unlock();showUser();
    if(user.mustChange){$('accountDialog').showModal();return;}
    if(dirty)void flush();else status(project?'Guardado · '+projectName:'Elige un proyecto o crea uno nuevo');
    await openProjects();
  }
  async function run(errorNode,action,button){
    errorNode.textContent='';if(button)button.disabled=true;
    try {await action();}catch(error){errorNode.textContent=error.message;}
    finally {if(button)button.disabled=false;}
  }

  $('authDialog').addEventListener('cancel',event=>event.preventDefault());
  $('loginForm').addEventListener('submit',event=>{
    event.preventDefault();void run($('authError'),async()=>{
      const result=await api('/login',{method:'POST',body:{email:$('loginEmail').value,password:$('loginPassword').value}});
      $('loginPassword').value='';await afterLogin(result);
    },event.submitter);
  });
  $('setupForm').addEventListener('submit',event=>{
    event.preventDefault();void run($('authError'),async()=>{
      const result=await api('/setup',{method:'POST',body:{setupToken:$('setupToken').value,name:$('setupName').value,email:$('setupEmail').value,password:$('setupPassword').value}});
      $('setupForm').reset();await afterLogin(result);
    },event.submitter);
  });
  $('projectsButton').addEventListener('click',()=>void openProjects());
  $('closeProjects').addEventListener('click',()=>$('projectsDialog').close());
  $('projectSearch').addEventListener('input',filterProjects);$('showArchived').addEventListener('change',filterProjects);
  $('newProjectForm').addEventListener('submit',event=>{
    event.preventDefault();void run($('projectsError'),async()=>{
      if(!await beforeReplace())throw Error('No se pudo guardar el proyecto actual.');
      const doc=await api('/projects',{method:'POST',body:{name:$('newProjectName').value,html:'',fileName:'documento.html'}});
      await loadProject(doc);$('newProjectName').value='';$('projectsDialog').close();
    },event.submitter);
  });
  $('saveProjectButton').addEventListener('click',async()=>{if(await flush('Guardado manual'))toast('Proyecto guardado en tu espacio privado.');});
  $('saveProjectCopy').addEventListener('click',()=>void run($('projectsError'),async()=>{
    const doc=snapshot(),oldKey=draftKey;status('Guardando copia…');
    try {
      const payload={...doc,name:(doc.name+' · copia').slice(0,160)};
      const saved=await api('/projects',{method:'POST',body:payload});
      await loadProject(saved);await removeDraft(oldKey);toast('Tus cambios se han conservado en un proyecto nuevo.');
    }catch(error){status(error.message,true);throw error;}
  }));
  $('recoverDraft').addEventListener('click',()=>void run($('projectsError'),async()=>{
    const draft=recoverable[0];if(!draft)return;
    if(!await beforeReplace())throw Error('No se pudo guardar el documento actual.');
    const doc=draft.document;
    let remote=null;
    if(draft.projectId)try{remote=await api('/projects/'+draft.projectId);}catch(error){if(error.status!==404)throw error;}
    suppressed=true;
    try{state.assets.clear();setDocument(doc.html,doc.fileName,doc.encoding,doc.basePath);clearHistory();}finally{suppressed=false;}
    project=remote?{...remote,revision:draft.revision}:null;projectName=doc.name;draftKey=draft.key.slice(user.id.length+1);
    conflict=Boolean(remote&&remote.revision!==draft.revision);dirty=true;edited=true;generation++;state.dirty=true;updateEditor();
    $('saveProjectCopy').hidden=!conflict;$('projectsDialog').close();
    status(conflict?'Borrador recuperado · guarda una copia para evitar sobrescribir el servidor':'Borrador recuperado · guardando…',conflict);
    if(!conflict)void flush();
  }));
  $('discardDraft').addEventListener('click',()=>void run($('projectsError'),async()=>{
    if(recoverable[0]&&window.confirm('¿Descartar este borrador local pendiente?'))await drafts.remove(recoverable[0].key);
    await refreshRecovery();
  }));

  $('accountButton').addEventListener('click',()=>{$('accountError').textContent='';$('accountDialog').showModal();});
  $('closeAccount').addEventListener('click',()=>$('accountDialog').close());
  $('accountDialog').addEventListener('cancel',event=>{if(user?.mustChange)event.preventDefault();});
  $('passwordForm').addEventListener('submit',event=>{
    event.preventDefault();void run($('accountError'),async()=>{
      if($('newPassword').value!==$('repeatPassword').value)throw Error('Las contraseñas nuevas no coinciden.');
      if(!user.mustChange&&!await beforeReplace())throw Error('Guarda o conserva una copia del proyecto antes de cambiar la contraseña.');
      const result=await api('/password',{method:'POST',body:{currentPassword:$('currentPassword').value,password:$('newPassword').value}});
      csrf=result.csrf;user=result.user;showUser();$('passwordForm').reset();$('accountDialog').close();toast('Contraseña actualizada.');
      await openProjects();
    },event.submitter);
  });
  $('logoutButton').addEventListener('click',()=>void run($('accountError'),async()=>{
    if(!user.mustChange&&!await beforeReplace())throw Error('No se pudo guardar. Conserva una copia del HTML antes de cerrar sesión.');
    await api('/logout',{method:'POST',body:{}});
    clearTimeout(saveTimer);clearTimeout(draftTimer);$('accountDialog').close();clearEditor();user=null;csrf='';showUser();authLock();
  }));
  window.addEventListener('online',()=>{if(dirty&&!conflict)void flush();});
  window.addEventListener('beforeunload',event=>{if(enabled&&dirty){void writeDraft();event.preventDefault();event.returnValue='';}});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&dirty)void writeDraft();});
  document.addEventListener('cloud-document-edited',change);

  // Project history and user management are kept separate from the temporary editor history.
  async function showVersions(append=false){
    if(!project)return;
    selectedVersion=null;$('projectVersionSelect').disabled=true;$('restoreProjectVersion').disabled=true;
    $('projectSavedHtml').value='';$('projectCurrentHtml').value=editor.value;$('projectVersionComparison').textContent='Cargando versiones…';
    const list=(await api('/projects/'+project.id+'/versions?offset='+(append?versionItems.length:0))).versions;
    versionItems=append?[...versionItems,...list]:list;
    $('projectVersionSelect').replaceChildren(...versionItems.map(item=>{const option=element('option',`${date(item.createdAt)} · ${item.label}`);option.value=item.id;return option;}));
    $('moreProjectVersions').hidden=list.length<50;
    $('projectVersionSelect').disabled=false;
    await selectVersion();
  }
  async function selectVersion(){
    selectedVersion=null;$('restoreProjectVersion').disabled=true;
    const id=$('projectVersionSelect').value;if(!id)return;
    const saved=await api('/projects/'+project.id+'/versions/'+id);
    if($('projectVersionSelect').value!==id)return;
    selectedVersion=saved;$('projectSavedHtml').value=saved.html;$('projectCurrentHtml').value=editor.value;
    const diff=compareVersions(editor.value,saved.html);
    $('projectVersionComparison').textContent=diff.equal?'El HTML coincide con el documento actual.':`Diferencias desde la línea ${diff.line}. Al restaurar se conservan el documento actual en otra versión.`;
    $('restoreProjectVersion').disabled=false;
  }
  $('projectVersionsButton').addEventListener('click',()=>void run($('projectVersionsError'),async()=>{
    if(!await beforeReplace()){toast('Guarda o conserva una copia antes de abrir el historial.');return;}
    if(!project)return;$('projectVersionsDialog').showModal();await showVersions();
  }));
  $('closeProjectVersions').addEventListener('click',()=>$('projectVersionsDialog').close());
  $('projectVersionSelect').addEventListener('change',()=>void run($('projectVersionsError'),selectVersion));
  $('moreProjectVersions').addEventListener('click',()=>void run($('projectVersionsError'),()=>showVersions(true)));
  $('projectCheckpointForm').addEventListener('submit',event=>{
    event.preventDefault();void run($('projectVersionsError'),async()=>{
      if(!await flush($('projectCheckpointName').value.trim() || 'Punto de restauración'))throw Error('No se pudo guardar el punto de restauración.');
      $('projectCheckpointName').value='';await showVersions();
    },event.submitter);
  });
  $('restoreProjectVersion').addEventListener('click',()=>void run($('projectVersionsError'),async()=>{
    if(!selectedVersion||!window.confirm('¿Restaurar esta versión? Se guardará una copia del estado actual.'))return;
    const versionId=selectedVersion.id;
    if(!await beforeReplace())throw Error('No se pudo guardar el documento actual.');
    const saved=await api('/projects/'+project.id+'/versions/'+versionId+'/restore',{method:'POST',body:{revision:project.revision}});
    await loadProject(saved);$('projectVersionsDialog').close();toast('Versión restaurada. El estado anterior sigue en el historial.');
  },$('restoreProjectVersion')));
  async function showUsers(){
    const {users}=await api('/users');
    $('usersList').replaceChildren(...users.map(item=>{
      const row=element('article',undefined,'cloud-project-card'),info=element('div'),actions=element('div',undefined,'cloud-card-actions');
      info.append(element('h3',item.name),element('p',`${item.email} · ${item.role==='admin'?'Administrador':item.active?'Activo':'Desactivado'}`));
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
  async function init(){
    try{
      const result=await api('/session');enabled=result.enabled;
      if(!enabled)return;
      $('projectSaveStatus').hidden=false;$('retryCloud').hidden=true;$('authError').textContent='';
      if(result.user){await afterLogin(result);return;}
      $('loginForm').hidden=result.setupRequired;$('setupForm').hidden=!result.setupRequired;
      $('authTitle').textContent=result.setupRequired?'Configurar el espacio online':'Tu espacio de trabajo';
      $('authDescription').textContent=result.setupRequired?'Crea la primera cuenta administradora con la clave configurada en el servidor.':'Inicia sesión para acceder a tus proyectos privados.';
      authLock();
    }catch(error){enabled=true;authLock();$('loginForm').hidden=true;$('setupForm').hidden=true;$('authError').textContent=error.message;$('retryCloud').hidden=false;}
  }
  $('retryCloud').addEventListener('click',()=>void init());
  return {init,get enabled(){return enabled;},onEdit:change,documentReplaced,beforeReplace,flush};
}
