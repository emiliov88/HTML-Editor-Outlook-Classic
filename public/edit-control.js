const $=id=>document.getElementById(id);
const randomToken=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));

export function createEditControl({api,getUser,getActive,getTabs,prepareEditor,flush,persistDraft,preservePending,refreshView,sync,hasEditRole,toast}) {
  let polling=false,confirmation=null,stopped=false;
  const shown=new Set();
  const call=(tab,action,body={})=>api('/projects/'+tab.project.id+'/lock',{method:'POST',body:{action,...body},timeoutMs:6500});
  function notice(title,message){$('editNoticeTitle').textContent=title;$('editNoticeText').textContent=message;if(!$('editNoticeDialog').open)$('editNoticeDialog').showModal();}
  $('closeEditNotice').addEventListener('click',()=>$('editNoticeDialog').close());
  const resolveConfirmation=value=>{const resolve=confirmation;confirmation=null;if($('takeEditDialog').open)$('takeEditDialog').close();resolve?.(value);};
  $('confirmTakeEdit').addEventListener('click',()=>resolveConfirmation(true));
  $('cancelTakeEdit').addEventListener('click',()=>resolveConfirmation(false));
  $('takeEditDialog').addEventListener('cancel',event=>{event.preventDefault();resolveConfirmation(false);});
  function confirmTake(tab,state){
    $('takeEditText').textContent=state.lock?`${state.lock.holder} está editando «${tab.project.name}». Se guardarán sus cambios y recibirás el proyecto actualizado; esa sesión pasará a solo lectura. Si no responde en unos segundos, se utilizará lo último guardado en el servidor y se avisará de los posibles cambios locales pendientes.`:`Vas a tomar la edición de «${tab.project.name}». Primero se cargará el documento actualizado del servidor y se conservará un punto de recuperación.`;
    if(tab.dirty)$('takeEditText').textContent+=' Tus cambios pendientes de esta pestaña se conservarán en una pestaña temporal de Recuperación antes de cargar el proyecto actualizado.';
    $('takeEditDialog').showModal();return new Promise(resolve=>{confirmation=resolve;});
  }
  function clearFreeze(tab){tab.handoffFrozen=false;tab.handoffFreezeId=null;tab.handoffAckId=null;tab.editBusy='';}
  async function lose(tab,state,message){
    const oldToken=tab.leaseToken,userId=getUser()?.id;if(!oldToken)return;
    if(tab===getActive())await prepareEditor(tab);
    if(getUser()?.id!==userId||!getTabs().includes(tab)||tab.leaseToken!==oldToken)return;
    // Preparation may finish a visual edit and put its final text in the source.
    tab.leaseToken=null;clearFreeze(tab);tab.editOffline=false;tab.editState=state;tab.lockMessage=message||'';
    clearTimeout(tab.saveTimer);clearTimeout(tab.versionTimer);
    if(tab.dirty)tab.conflict=true;
    await persistDraft(tab);if(getUser()?.id!==userId)return;sync();
    const event=state?.lost,id=event?.id||oldToken;
    if(shown.has(id))return;shown.add(id);
    const holder=event?.newOwner||state?.lock?.holder;
    notice(holder?'Otra persona ha tomado la edición':'La edición ha terminado',
      (holder?`${holder} ha tomado la edición de «${tab.project.name}». Ahora estás en modo de solo lectura.`:'Ya no tienes la edición de este proyecto. Ahora estás en modo de solo lectura.')+
      (tab.dirty?' Tus cambios pendientes siguen en esta pestaña: usa Guardar como copia o descarga el HTML para conservarlos.':' Los cambios guardados permanecen en el proyecto.'));
  }
  async function serve(tab,state){
    const h=state.handoff,token=tab.leaseToken;
    if(!h?.forHolder||h.phase!=='pending'||tab.handoffAckId===h.id||tab.servingHandoff)return;
    tab.servingHandoff=true;
    try{
      if(tab===getActive())await prepareEditor(tab);
      if(tab.leaseToken!==token)return;
      tab.handoffFrozen=true;tab.handoffFreezeId=h.id;tab.editBusy='Guardando antes de entregar la edición a '+h.requester;sync();
      const saved=await flush(undefined,tab);await persistDraft(tab);
      if(tab.leaseToken!==token)return;
      await call(tab,'handoff-ack',{id:h.id,token,saved,revision:tab.project.revision});tab.handoffAckId=h.id;
      tab.editBusy='Entregando la edición a '+h.requester;sync();
    }catch{/* The next inspection reconciles completion, cancellation or lost connectivity. */}
    finally{tab.servingHandoff=false;}
  }
  async function adopt(tab,result){
    if(tab!==getActive()){await call(tab,'release',{token:result.token});return;}
    // Do not enable typing until the actual document returned by the transfer
    // transaction has replaced the old view and CodeMirror undo history.
    tab.handoffFrozen=true;sync();
    clearTimeout(tab.saveTimer);clearTimeout(tab.versionTimer);clearTimeout(tab.draftTimer);
    tab.project=result.project;tab.document={...result.project};tab.name=result.project.name;tab.view=null;
    tab.dirty=false;tab.conflict=false;tab.versionDirty=false;tab.edited=false;tab.pendingSince=0;tab.lastSave=Date.now();tab.generation++;
    tab.leaseToken=result.token;tab.leaseFreshUntil=Date.now()+80000;tab.lastLeaseRenew=Date.now();tab.lockMessage='';tab.editOffline=false;
    tab.editState={lock:{mine:true,holder:getUser().name},handoff:null};tab.status='Guardado · '+tab.name;tab.error=false;
    refreshView(tab);clearFreeze(tab);tab.takingEdit=false;tab.unconfirmedTakeover=null;sync();
    if(result.recoveryNeeded)notice('Edición tomada con cambios locales pendientes',`Se ha cargado la última versión guardada de «${tab.name}». No se confirmó el guardado completo de la sesión anterior. Los cambios que solo existan en su navegador deberán recuperarse desde esa sesión.`);
    else toast('Tienes la edición. El proyecto está actualizado.');
  }
  async function refresh(tab=getActive()){
    if(!getUser()||!tab?.project?.teamId||tab.localOnly)return;
    const userId=getUser().id,token=tab.leaseToken,attempt=tab.unconfirmedTakeover;
    try{
      const state=await call(tab,'inspect',{...(token?{token}:attempt?{token:attempt.newToken}:{})});
      if(getUser()?.id!==userId||!getTabs().includes(tab)||tab.leaseToken!==token)return;
      tab.editOffline=false;tab.editState=state;tab.project.role=state.role;
      if(attempt&&!token&&state.lock?.mine){const result=await call(tab,'handoff-complete',attempt);if(result.phase==='completed')await adopt(tab,result);return;}
      if(attempt&&!token&&(!state.handoff?.mine||state.handoff.id!==attempt.id)){tab.unconfirmedTakeover=null;if(state.lost&&!shown.has(state.lost.id)){shown.add(state.lost.id);notice('La edición ha cambiado',state.lost.newOwner+' tiene ahora la edición del proyecto. La pestaña permanece en solo lectura.');}}
      if(token&&!state.lock?.mine){await lose(tab,state);return;}
      if(token){tab.leaseFreshUntil=Date.now()+60000;if(state.handoff?.forHolder)await serve(tab,state);else if(tab.handoffFreezeId){clearFreeze(tab);toast('El traspaso no se completó. Puedes continuar editando.');}}
      sync();
      if(token&&tab.leaseToken===token&&Date.now()-(tab.lastLeaseRenew||0)>23000){
        await call(tab,'renew',{token});if(tab.leaseToken===token){tab.lastLeaseRenew=Date.now();tab.leaseFreshUntil=Date.now()+80000;}
      }
    }catch(error){
      if(getUser()?.id!==userId||!getTabs().includes(tab)||tab.leaseToken!==token)return;
      if([401,403,404].includes(error.status)&&token){await lose(tab,null,error.message);return;}
      // A 423 can be a completed transfer. Re-inspection on the next tick gives
      // its author; do not throw away the token needed to identify that event.
      tab.editOffline=true;tab.lockMessage=error.status===423?'Verificando quién tiene la edición…':error.status?error.message:'Conexión interrumpida · verificando la edición';await persistDraft(tab);sync();
    }
  }
  async function take(){
    const tab=getActive(),userId=getUser()?.id;
    if(!tab?.project?.teamId||!hasEditRole(tab)||tab.takingEdit||confirmation)return;
    tab.takingEdit=true;tab.editBusy='Comprobando quién tiene la edición…';sync();let attempt;
    try{
      const state=await call(tab,'inspect',tab.leaseToken?{token:tab.leaseToken}:{});
      if(tab!==getActive()||getUser()?.id!==userId)return;
      tab.project.role=state.role;tab.editState=state;
      if(!hasEditRole(tab))throw Error('Tu rol no permite tomar la edición.');
      if(state.lock?.mine)return;
      tab.editBusy='';sync();
      if(!await confirmTake(tab,state))return;
      if(tab!==getActive()||getUser()?.id!==userId)return;
      if(tab.dirty){await persistDraft(tab);await preservePending(tab);}
      attempt={id:crypto.randomUUID(),newToken:randomToken()};
      tab.editBusy='Preparando traspaso · guardando el documento…';sync();
      await call(tab,'handoff-request',{...attempt,expectedKey:state.lock?.key||null});
      const deadline=Date.now()+50000;
      while(Date.now()<deadline){
        if(tab!==getActive()||getUser()?.id!==userId)throw Error('Cambió la sesión o el proyecto abierto.');
        let result;
        try{result=await call(tab,'handoff-complete',attempt);}catch(error){if(error.status||Date.now()>deadline)throw error;tab.editOffline=true;sync();await pause(1000);continue;}
        if(result.phase==='completed'){await adopt(tab,result);return;}
        if(result.phase==='cancelled')throw Error(result.error||'El traspaso se ha cancelado.');
        await pause(900);
      }
      throw Error('No se pudo confirmar el traspaso. La edición sigue protegida mientras se verifica la conexión.');
    }catch(error){
      if(attempt&&getUser()?.id===userId){
        try{const cancelled=await call(tab,'handoff-cancel',{id:attempt.id});if(cancelled.phase==='completed'){const result=await call(tab,'handoff-complete',attempt);await adopt(tab,result);return;}}
        catch{tab.unconfirmedTakeover=attempt;tab.editOffline=true;}
      }
      if(getUser()?.id===userId)notice('No se pudo tomar la edición',error.message);
    }finally{tab.takingEdit=false;if(!tab.handoffFrozen)tab.editBusy='';sync();}
  }
  const timer=setInterval(async()=>{
    if(stopped||!getUser()||polling)return;polling=true;
    try{const tabs=new Set([getActive(),...getTabs().filter(tab=>tab.leaseToken)]);for(const tab of tabs)await refresh(tab);}finally{polling=false;}
  },2000);
  const watchdog=setInterval(()=>{const tab=getActive();if(tab?.leaseToken&&tab.leaseFreshUntil&&Date.now()>tab.leaseFreshUntil){tab.editOffline=true;sync();}},1000);
  const wake=()=>{if(!polling)void refresh();};window.addEventListener('online',wake);document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake();});
  return {take,refresh,notice,reset(){resolveConfirmation(false);if($('editNoticeDialog').open)$('editNoticeDialog').close();shown.clear();},stop(){stopped=true;clearInterval(timer);clearInterval(watchdog);resolveConfirmation(false);}};
}
