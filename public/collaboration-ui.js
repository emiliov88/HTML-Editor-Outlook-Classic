import {createEditControl} from './edit-control.js?v=2.1.1';
import {versionDifference} from './version-diff.js?v=2.0.0';
const $=id=>document.getElementById(id);
const node=(tag,text,className)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(className)el.className=className;return el;};
const date=value=>value?new Date(value).toLocaleString('es-ES'):'';
export const statusNames={draft:'Borrador',review:'En revisión',changes:'Cambios solicitados',approved:'Aprobado'};
const roleNames={admin:'Administrador',editor:'Editor',reviewer:'Revisor',reader:'Lector'};
const option=(value,label)=>{const el=node('option',label);el.value=value;return el;};
const download=path=>{const link=node('a');link.href='/api/cloud'+path;link.download='';document.body.append(link);link.click();link.remove();};

export function createCollaborationUI({api,getUser,getCsrf,getActive,getTabs,flush,flushAll,prepareEditor,persistDraft,preservePending,refreshProjects,openProject,refreshView,setReadonly,toast,discardProject}) {
  let teams=[],details=null,projectId=null,anchor=null,deleteItem=null,activityCursor=null,selectedTeam=null,versionItems=[],selectedVersion=null,polling=false,knownUser,editControl;
  const active=()=>getActive();
  const hasEditRole=tab=>!tab?.project||['admin','editor'].includes(tab.project.role||'admin');
  const writable=tab=>!tab?.project||(!tab.localOnly&&hasEditRole(tab)&&(!tab.project.teamId||(Boolean(tab.leaseToken)&&!tab.editOffline)));
  const run=async(id,action)=>{const box=$(id);box.textContent='';try{return await action();}catch(error){box.textContent=error.message;}};
  const same=()=>active()?.project?.id===projectId;
  function sync(){
    const tab=active(),user=getUser(),shared=Boolean(user&&tab?.project?.teamId&&!tab.localOnly);
    if(knownUser!==user?.id){editControl?.reset();knownUser=user?.id;teams=[];details=projectId=anchor=deleteItem=selectedTeam=selectedVersion=null;versionItems=[];for(const id of ['teamsDialog','collaborationDialog','notificationsDialog','deleteProjectDialog'])if($(id).open)$(id).close();for(const id of ['teamMembers','projectComments','projectActivity','projectAccessList','notificationList'])$(id).replaceChildren();$('commentBody').value=$('commentContextHtml').value='';$('notificationCount').textContent='0';}
    $('teamsButton').hidden=$('notificationsButton').hidden=!user;$('collaborationButton').hidden=!(user&&tab?.project&&!tab.localOnly);$('teamEditBar').hidden=!shared;
    let label='',led='free';
    if(shared){
      if(tab.editOffline){led='offline';label=tab.lockMessage||'Conexión interrumpida · verificando la edición';}
      else if(tab.editBusy||tab.handoffFrozen||tab.takingEdit||tab.editState?.handoff){led='waiting';label=tab.editBusy||'Preparando traspaso de edición…';}
      else if(tab.leaseToken){led='mine';label='Estás editando · '+tab.project.teamName;}
      else if(tab.editState?.lock){led='other';label=tab.editState.lock.holder+' está editando · Solo lectura';}
      else {label='Proyecto disponible'+(!hasEditRole(tab)?' · '+roleNames[tab.project.role]:'');}
    }
    $('teamEditStatus').dataset.state=led;$('teamEditStatus').title=label;
    if($('editStatusLabel').textContent!==label)$('editStatusLabel').textContent=label;
    $('requestEdit').hidden=!shared||!hasEditRole(tab)||Boolean(tab.leaseToken);$('requestEdit').disabled=Boolean(tab?.takingEdit||tab?.editState?.handoff);$('finishEdit').hidden=!shared||!tab.leaseToken;
    $('finishEdit').disabled=$('reloadSharedProject').disabled=Boolean(tab?.handoffFrozen||tab?.takingEdit);
    $('saveProjectButton').disabled=Boolean(tab?.project&&(!writable(tab)||tab.handoffFrozen||tab.takingEdit));$('saveProjectButton').title=$('saveProjectButton').disabled?'Toma la edición del proyecto para poder guardar.':'Guardar los cambios del proyecto';
    $('saveProjectCopy').hidden=!user||!(tab?.conflict||(tab?.error&&tab?.dirty));
    setReadonly(Boolean(tab?.project&&!tab.localOnly&&(!writable(tab)||tab.handoffFrozen||tab.takingEdit||tab.editBusy)));
  }
  async function release(tab){if(!tab?.leaseToken)return;const token=tab.leaseToken;tab.leaseToken=null;tab.editState=null;tab.editOffline=false;tab.editBusy='';clearTimeout(tab.versionTimer);sync();try{await api('/projects/'+tab.project.id+'/lock',{method:'POST',body:{action:'release',token}});}catch{/* Lease expires after 90 seconds even when offline. */}}
  async function acquire(tab){
    if(!tab?.project?.teamId||!hasEditRole(tab)){sync();return;}
    tab.lockMessage='';tab.editBusy='Comprobando la edición…';sync();
    try {
      const lock=await api('/projects/'+tab.project.id+'/lock',{method:'POST',body:{action:'acquire',...(tab.leaseToken?{token:tab.leaseToken}:{})}});
      tab.leaseToken=lock.token;tab.editOffline=false;tab.leaseFreshUntil=Date.now()+80000;tab.lastLeaseRenew=Date.now();
      if(tab!==active()){await release(tab);return;}
      const latest=await api('/projects/'+tab.project.id);
      if(tab.dirty&&latest.revision!==tab.project.revision){tab.conflict=true;await release(tab);throw Error('El documento cambió. Guarda tus cambios como copia antes de volver a abrirlo.');}
      if(!tab.dirty&&latest.revision!==tab.project.revision){tab.project=latest;tab.document={...latest};tab.name=latest.name;tab.view=null;refreshView(tab);}
      else tab.project={...tab.project,...latest};
      tab.lockMessage='';tab.editBusy='';sync();
    }catch(error){tab.lockMessage=error.message;tab.editBusy='';tab.leaseToken=null;if(tab.dirty)tab.conflict=true;sync();}
  }
  async function activate(tab){sync();if(tab?.project?.teamId){await acquire(tab);await editControl.refresh(tab);}sync();}
  async function refreshTeams(){
    const selected=$('projectTeamFilter').value,userId=getUser()?.id,result=await api('/teams');if(getUser()?.id!==userId)return;teams=result.teams;
    $('projectTeamFilter').replaceChildren(option('all','Todos mis espacios'),option('private','Mi espacio privado'),...teams.map(t=>option(t.id,t.name)));
    if([...$('projectTeamFilter').options].some(o=>o.value===selected))$('projectTeamFilter').value=selected;
    $('teamSelect').replaceChildren(...teams.map(t=>option(t.id,t.name)));if(selectedTeam&&teams.some(t=>t.id===selectedTeam))$('teamSelect').value=selectedTeam;
    $('shareProjectTeam').replaceChildren(option('','Mi espacio privado'),...teams.filter(t=>['admin','editor'].includes(t.role)).map(t=>option(t.id,t.name)));
  }
  async function showTeam(){
    selectedTeam=$('teamSelect').value;const has=Boolean(selectedTeam);$('teamSettingsForm').hidden=$('teamMemberForm').hidden=$('teamBackup').hidden=!has;$('teamMembers').replaceChildren();
    if(!has){$('teamUsage').textContent='Crea un equipo para compartir proyectos.';return;}
    const requestedTeam=selectedTeam,userId=getUser()?.id,result=await api('/teams/'+requestedTeam);if(requestedTeam!==$('teamSelect').value||getUser()?.id!==userId)return;
    $('teamUsage').textContent=`${(result.used/1048576).toFixed(2)} de ${result.limit/1048576} MB · cuota compartida · ${roleNames[result.role]}`;
    const manager=result.role==='admin';$('teamSettingsForm').hidden=$('teamMemberForm').hidden=$('teamBackup').hidden=!manager;
    $('teamSettingsName').value=result.name;$('teamStorageMB').value=result.limit/1048576;
    for(const member of result.members){const row=node('article',undefined,'collaboration-row');row.append(node('strong',member.name),node('span',`${member.email} · ${roleNames[member.role]}`));if(manager){const remove=node('button','Retirar','cloud-button');remove.addEventListener('click',()=>void run('teamsError',async()=>{if(!confirm('¿Retirar a '+member.name+' del equipo?'))return;await api('/teams/'+selectedTeam+'/members',{method:'PUT',body:{email:member.email,role:null}});await showTeam();}));row.append(remove);} $('teamMembers').append(row);}
  }
  $('teamsButton').addEventListener('click',()=>{$('teamsDialog').showModal();void run('teamsError',async()=>{await refreshTeams();await showTeam();});});
  $('closeTeams').addEventListener('click',()=>$('teamsDialog').close());$('teamSelect').addEventListener('change',()=>void run('teamsError',showTeam));
  $('createTeamForm').addEventListener('submit',event=>{event.preventDefault();void run('teamsError',async()=>{const t=await api('/teams',{method:'POST',body:{name:$('newTeamName').value}});selectedTeam=t.id;$('newTeamName').value='';await refreshTeams();await showTeam();});});
  $('teamMemberForm').addEventListener('submit',event=>{event.preventDefault();void run('teamsError',async()=>{await api('/teams/'+selectedTeam+'/members',{method:'PUT',body:{email:$('teamMemberEmail').value,role:$('teamMemberRole').value}});$('teamMemberEmail').value='';await showTeam();});});
  $('teamSettingsForm').addEventListener('submit',event=>{event.preventDefault();void run('teamsError',async()=>{await api('/teams/'+selectedTeam,{method:'PATCH',body:{name:$('teamSettingsName').value,storageMB:Number($('teamStorageMB').value)}});await refreshTeams();await showTeam();});});
  $('teamBackup').addEventListener('click',()=>void run('teamsError',async()=>{if(!await flushAll())throw Error('Guarda o descarga los cambios pendientes antes de crear la copia.');await api('/teams/'+selectedTeam);download('/backup?team='+selectedTeam);}));
  $('privateBackup').addEventListener('click',()=>void run('teamsError',async()=>{if(!await flushAll())throw Error('Guarda o descarga los cambios pendientes antes de crear la copia.');download('/backup');}));
  document.addEventListener('project-element-selected',event=>{const tab=active();if(tab?.project)anchor={...event.detail,projectId:tab.project.id};});
  function applyMetadata(project){if(!same()||project.id!==projectId)return;const tab=active(),revision=tab.project.revision;tab.project={...tab.project,...project,...(project.html!==tab.document.html&&project.revision!==revision?{revision}:{})};tab.name=project.name;sync();}
  function showSection(name){document.querySelectorAll('[data-collaboration-section]').forEach(el=>el.hidden=el.dataset.collaborationSection!==name);document.querySelectorAll('[data-collaboration-tab]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.collaborationTab===name)));}
  document.querySelectorAll('[data-collaboration-tab]').forEach(el=>el.addEventListener('click',()=>{showSection(el.dataset.collaborationTab);if(el.dataset.collaborationTab==='activity')void run('collaborationError',()=>showActivity());}));
  async function loadVersions(){const id=projectId,result=await api('/projects/'+id+'/versions');if(id!==projectId||!same())return;versionItems=result.versions;$('commentVersion').replaceChildren(...versionItems.map(v=>option(v.id,`${date(v.createdAt)} · ${v.label} · ${v.author}`)));}
  async function showActivity(append=false){const id=projectId,result=await api('/projects/'+id+'/activity'+(append&&activityCursor?'?before='+activityCursor:''));if(id!==projectId||!same())return;if(!append)$('projectActivity').replaceChildren();for(const entry of result.activity){const row=node('article',undefined,'collaboration-row');row.append(node('strong',entry.action),node('span',entry.actor+' · '+date(entry.createdAt)),node('p',entry.detail));$('projectActivity').append(row);}activityCursor=result.activity.at(-1)?.id;$('moreProjectActivity').hidden=result.activity.length<100;}
  $('moreProjectActivity').addEventListener('click',()=>void run('collaborationError',()=>showActivity(true)));
  async function showProject(){
    const tab=active();if(!tab?.project)return;projectId=tab.project.id;const id=projectId,userId=getUser()?.id,result=await api('/projects/'+id+'/collaboration');if(id!==projectId||!same()||getUser()?.id!==userId)return;details=result;
    const p=details.project;applyMetadata(p);const writer=writable(tab),commenter=p.role!=='reader',manager=p.role==='admin';
    $('collaborationTitle').textContent='Colaboración · '+p.name;$('collaborationSummary').textContent=`${p.teamName||'Mi espacio privado'} · ${roleNames[p.role]} · ${statusNames[p.status]}`;
    $('collaborationFolder').value=p.folder;$('collaborationTags').value=p.tags;$('projectDueDate').value=p.dueDate||'';
    const members=details.members;
    for(const [id,allowed,value] of [['projectAssignee',['admin','editor'],p.assigneeId],['projectReviewer',['admin','reviewer'],p.reviewerId]]){const select=$(id);select.replaceChildren(option('','Sin asignar'),...members.filter(m=>allowed.includes(m.role==='admin'?'admin':m.projectRole||m.role)).map(m=>option(m.id,m.name||getUser().name)));select.value=value||'';}
    $('projectMetadataForm').querySelectorAll('input,select,button').forEach(el=>el.disabled=!writer);
    $('workflowStatus').value=p.status;for(const o of $('workflowStatus').options)o.disabled=['approved','changes'].includes(o.value)?!['admin','reviewer'].includes(p.role):!['admin','editor'].includes(p.role);
    $('workflowForm').querySelector('button').disabled=p.role==='reader';
    $('approvedVersionNotice').textContent=p.approvedVersion?'Hay una versión aprobada protegida. Puedes trabajar en un nuevo borrador conservando ese HTML listo para enviar.':'Todavía no hay una versión aprobada.';$('downloadApproved').hidden=!p.approvedVersion;
    $('shareProjectTeam').value=p.teamId||'';$('shareProjectForm').hidden=!manager||!writer;
    $('forceReleaseEdit').hidden=!manager||!p.teamId||!details.lock;$('cleanupVersionsForm').hidden=!manager||!writer;
    $('commentForm').hidden=!commenter;$('commentCheckpoint').hidden=!writer;
    $('commentAnchor').textContent=anchor?.projectId===id?'Elemento señalado: '+anchor.tag+' · '+anchor.text.slice(0,150):'Comentario general sobre una versión guardada.';
    $('commentMentions').replaceChildren(...members.filter(m=>m.id!==getUser().id).map(m=>option(m.id,m.name)));
    $('projectComments').replaceChildren();
    for(const comment of details.comments){const row=node('article',undefined,'collaboration-row');row.append(node('strong',(comment.resolved?'✓ ':'')+comment.author),node('span',date(comment.createdAt)),node('p',comment.body),node('small',comment.anchorText||'Comentario general'));const view=node('button','Ver contexto de la versión','cloud-button');view.addEventListener('click',()=>void run('collaborationError',async()=>{const v=await api('/projects/'+id+'/versions/'+comment.versionId);if(!same())return;$('commentContext').hidden=false;$('commentContext').open=true;const area=$('commentContextHtml');area.value=v.html;area.focus();const at=Math.min(comment.anchorStart||0,v.html.length);area.setSelectionRange(at,Math.min(at+200,v.html.length));area.scrollTop=Math.max(0,(v.html.slice(0,at).split('\n').length-3)*18);}));row.append(view);if(commenter){const resolve=node('button',comment.resolved?'Reabrir':'Resolver','cloud-button');resolve.addEventListener('click',()=>void run('collaborationError',async()=>{await api('/projects/'+id+'/comments/'+comment.id,{method:'PATCH',body:{resolved:!comment.resolved}});await showProject();}));row.append(resolve);} $('projectComments').append(row);}
    if(!details.comments.length)$('projectComments').append(node('p','Todavía no hay comentarios.'));
    $('projectAccessList').replaceChildren();if(p.teamId)for(const member of members){const row=node('label',member.name+' · '+roleNames[member.role],'collaboration-access');const select=node('select');select.append(option('','Heredar del equipo'),...['editor','reviewer','reader'].map(r=>option(r,roleNames[r])));select.value=member.projectRole||'';select.disabled=!manager||!writer||member.role==='admin';select.addEventListener('change',()=>void run('collaborationError',async()=>{await api('/projects/'+id+'/access',{method:'PUT',body:{userId:member.id,role:select.value||null}});await showProject();}));row.append(select);$('projectAccessList').append(row);}
    await loadVersions();
  }
  $('collaborationButton').addEventListener('click',()=>{$('collaborationDialog').showModal();$('collaborationError').textContent='';showSection('project');$('commentContext').hidden=true;void run('collaborationError',async()=>{const saved=await flush();await refreshTeams();await showProject();if(!saved)$('collaborationError').textContent='Hay cambios pendientes sin guardar. Puedes consultar el historial o liberar espacio; descarga el HTML o guarda una copia antes de sustituir el documento.';});});
  $('closeCollaboration').addEventListener('click',()=>$('collaborationDialog').close());
  $('projectMetadataForm').addEventListener('submit',event=>{event.preventDefault();void run('collaborationError',async()=>{if(!same())return;const p=details.project;applyMetadata(await api('/projects/'+projectId+'/metadata',{method:'PATCH',body:{metaRevision:p.metaRevision,folder:$('collaborationFolder').value,tags:$('collaborationTags').value,assigneeId:$('projectAssignee').value||null,reviewerId:$('projectReviewer').value||null,dueDate:$('projectDueDate').value||null}}));await showProject();toast('Organización actualizada.');});});
  $('shareProjectForm').addEventListener('submit',event=>{event.preventDefault();void run('collaborationError',async()=>{if(!same()||!await flush())throw Error('No se pudo guardar el documento.');const result=await api('/projects/'+projectId+'/share',{method:'POST',body:{teamId:$('shareProjectTeam').value||null,revision:active().project.revision}});active().leaseToken=null;applyMetadata(result);await activate(active());await showProject();await refreshProjects();toast('Espacio actualizado.');});});
  $('workflowForm').addEventListener('submit',event=>{event.preventDefault();void run('collaborationError',async()=>{if(!same()||!await flush())throw Error('No se pudo guardar el documento.');applyMetadata(await api('/projects/'+projectId+'/workflow',{method:'POST',body:{revision:active().project.revision,metaRevision:details.project.metaRevision,status:$('workflowStatus').value,reason:$('workflowReason').value}}));$('workflowReason').value='';await showProject();toast('Estado actualizado.');});});
  $('commentCheckpoint').addEventListener('click',()=>void run('collaborationError',async()=>{if(!same()||!await flush('Revisión para comentarios'))throw Error('No se pudo crear la versión.');await loadVersions();toast('Versión lista para comentar.');}));
  $('clearCommentAnchor').addEventListener('click',()=>{anchor=null;$('commentAnchor').textContent='Comentario general sobre una versión guardada.';});
  $('commentForm').addEventListener('submit',event=>{event.preventDefault();void run('collaborationError',async()=>{if(!same())return;const versionId=$('commentVersion').value;if(!versionId)throw Error('Guarda primero una versión para comentar.');const v=await api('/projects/'+projectId+'/versions/'+versionId);const selected=anchor?.projectId===projectId&&anchor.source===v.html?anchor:null;
      if(anchor?.projectId===projectId&&!selected)throw Error('El elemento señalado pertenece a otro estado del HTML. Guarda una versión para comentar o vuelve a seleccionar el elemento de la versión actual.');
      await api('/projects/'+projectId+'/comments',{method:'POST',body:{versionId,body:$('commentBody').value,anchorText:selected?'<'+selected.tag+'> '+selected.text:'',anchorStart:selected?.start??null,mentions:[...$('commentMentions').selectedOptions].map(o=>o.value)}});$('commentBody').value='';await showProject();toast('Comentario publicado.');});});
  $('downloadApproved').addEventListener('click',()=>void run('collaborationError',async()=>{const v=await api('/projects/'+projectId+'/versions/'+details.project.approvedVersion);const a=node('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+v.html.replace(/<meta\b[^>]*>/gi,tag=>tag.replace(/(charset\s*=\s*["']?)[\w-]+/i,'$1utf-8'))],{type:'text/html;charset=utf-8'}));a.download='aprobado-'+v.fileName;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);}));
  $('forceReleaseEdit').addEventListener('click',()=>void run('collaborationError',async()=>{if(!same()||!confirm('¿Liberar la edición? La otra persona deberá volver a solicitarla antes de guardar.'))return;await api('/projects/'+projectId+'/lock',{method:'POST',body:{action:'force'}});active().leaseToken=null;sync();await showProject();}));
  $('cleanupVersionsForm').addEventListener('submit',event=>{event.preventDefault();void run('collaborationError',async()=>{if(!same()||!confirm('¿Eliminar las versiones antiguas sin protección ni comentarios? Esta acción no se puede deshacer.'))return;const result=await api('/projects/'+projectId+'/cleanup',{method:'POST',body:{keep:Number($('cleanupKeep').value)}});toast(result.removed+' versiones eliminadas.');await showProject();});});
  $('backupCurrentProject').addEventListener('click',()=>{if(same())download('/projects/'+projectId+'/export');});
  $('finishEdit').addEventListener('click',()=>void (async()=>{const tab=active();if(!await flush()){toast('Guarda o descarga los cambios pendientes antes de terminar.');return;}await release(tab);tab.lockMessage='Edición terminada · solo lectura';sync();})());
  $('reloadSharedProject').addEventListener('click',()=>void(async()=>{const tab=active();if(!tab?.project)return;if(!await flush()){toast('Conserva los cambios pendientes antes de actualizar.');return;}try{const latest=await api('/projects/'+tab.project.id);if(tab!==active())return;tab.project=latest;tab.document={...latest};tab.name=latest.name;tab.view=null;tab.status='Guardado · '+latest.name;refreshView(tab);sync();toast('Proyecto actualizado.');}catch(error){toast(error.message);}})());
  $('requestEdit').addEventListener('click',()=>void editControl.take());
  for(const id of ['projectTeamFilter','projectStatusFilter','projectFolderFilter','projectAssignedFilter'])$(id).addEventListener(id==='projectFolderFilter'?'input':'change',()=>document.dispatchEvent(new Event('project-library-filter')));
  async function notifications(show=false){if(!getUser())return;const userId=getUser().id,result=await api('/notifications');if(getUser()?.id!==userId)return;$('notificationCount').textContent=result.unread;if(!show)return;$('notificationList').replaceChildren();for(const item of result.items){const row=node('article',undefined,'collaboration-row'+(item.seen?'':' unread'));row.append(node('p',item.message),node('small',date(item.createdAt)));const read=node('button',item.projectId?'Abrir proyecto':'Marcar leída','cloud-button');read.addEventListener('click',()=>void run('notificationsError',async()=>{await api('/notifications',{method:'PATCH',body:{id:item.id}});if(item.projectId){$('notificationsDialog').close();await openProject(item.projectId);}await notifications(true);}));row.append(read);$('notificationList').append(row);}if(!result.items.length)$('notificationList').append(node('p','No hay notificaciones.'));}
  $('notificationsButton').addEventListener('click',()=>{$('notificationsDialog').showModal();void run('notificationsError',()=>notifications(true));});$('closeNotifications').addEventListener('click',()=>$('notificationsDialog').close());$('readAllNotifications').addEventListener('click',()=>void run('notificationsError',async()=>{await api('/notifications',{method:'PATCH',body:{}});await notifications(true);}));
  $('closeDeleteProject').addEventListener('click',()=>$('deleteProjectDialog').close());
  $('deleteProjectForm').addEventListener('submit',event=>{event.preventDefault();void run('deleteProjectError',async()=>{if(!deleteItem)return;const current=await api('/projects/'+deleteItem.id);if($('deleteProjectName').value!==current.name)throw Error('Escribe el nombre exacto del proyecto para eliminarlo.');const tab=getTabs().find(t=>t.project?.id===deleteItem.id);if(tab?.dirty)throw Error('Guarda el proyecto o conserva una copia antes de eliminarlo.');await release(tab);await api('/projects/'+deleteItem.id,{method:'DELETE',body:{confirmName:$('deleteProjectName').value,revision:current.revision}});discardProject(deleteItem.id);$('deleteProjectDialog').close();await refreshProjects();toast('Proyecto e historial eliminados definitivamente.');});});
  editControl=createEditControl({api,getUser,getActive,getTabs,prepareEditor,flush,persistDraft,preservePending,refreshView,sync,hasEditRole,toast});
  const poll=setInterval(async()=>{if(!getUser()||polling)return;polling=true;try{await notifications();}catch{/* Retry on next interval. */}finally{polling=false;}},25000);
  window.addEventListener('pagehide',()=>{const tab=active();if(tab?.leaseToken&&getUser())void fetch('/api/cloud/projects/'+tab.project.id+'/lock',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':getCsrf()},body:JSON.stringify({action:'release',token:tab.leaseToken}),keepalive:true}).catch(()=>{});});
  return {
    sync,activate,release,writable,hasEditRole,refreshTeams,notifications,leaseRejected:tab=>editControl.refresh(tab),
    changedTab(){anchor=null;if($('collaborationDialog').open)$('collaborationDialog').close();},
    filter(item){const space=$('projectTeamFilter').value,status=$('projectStatusFilter').value,folder=$('projectFolderFilter').value.trim().toLowerCase();return (space==='all'||(space==='private'?!item.teamId:item.teamId===space))&&(!status||item.status===status)&&(!folder||item.folder.toLowerCase().includes(folder))&&(!$('projectAssignedFilter').checked||[item.assigneeId,item.reviewerId].includes(getUser()?.id));},
    async openDelete(item){const tab=getTabs().find(t=>t.project?.id===item.id);if(tab?.dirty)throw Error('Guarda o descarga los cambios pendientes antes de eliminar.');deleteItem=item;$('deleteProjectName').value='';$('deleteProjectError').textContent='';$('deleteProjectWarning').textContent='Se eliminarán «'+item.name+'», todas sus versiones, comentarios y actividad. Las imágenes externas se conservan. Esta acción no se puede deshacer. Escribe su nombre para confirmar.';$('deleteProjectDialog').showModal();},
    versionSelected(saved){selectedVersion=saved;$('projectVersionDiff').textContent=versionDifference(active()?.document?.html||'',saved.html);$('protectProjectVersion').hidden=active()?.project?.role!=='admin'||!writable(active());$('protectProjectVersion').textContent=saved.protected?'Quitar protección':'Proteger versión';$('protectProjectVersion').disabled=Boolean(saved.approved);},
    async protectSelected(){if(!selectedVersion||!active()?.project)return;await api('/projects/'+active().project.id+'/protect/'+selectedVersion.id,{method:'PATCH',body:{protected:!selectedVersion.protected}});selectedVersion.protected=!selectedVersion.protected;this.versionSelected(selectedVersion);},
    async endAll(){for(const tab of getTabs())await release(tab);},
    stop:()=>{clearInterval(poll);editControl.stop();}
  };
}
