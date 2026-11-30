import {digest,fail} from './security.mjs';
const uuid=value=>typeof value==='string'&&/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(value);
const tokenOK=value=>typeof value==='string'&&/^[a-f\d]{64}$/i.test(value);
const iso=value=>value?new Date(String(value).replace(' ','T')+'Z').toISOString():null;
const key=lock=>lock?digest(lock.token_hash):null;
const owns=(lock,user,session,token)=>lock&&lock.user_id===user&&lock.session_hash===session&&tokenOK(token)&&digest(token)===lock.token_hash;

export function createEditHandoff({pool,tx,one,project,permission,currentLock,snapshot,reserveSnapshot,documentRow,audit,notify}) {
  const request=(db,id)=>one(db,`SELECT h.*,u.name AS requester_name,h.expires_at>UTC_TIMESTAMP(3) AS alive,h.ready_after<=UTC_TIMESTAMP(3) AS ready_due,
    GREATEST(0,TIMESTAMPDIFF(MICROSECOND,UTC_TIMESTAMP(3),h.ready_after)/1000) AS wait_ms
    FROM hcl_edit_handoffs h JOIN hcl_users u ON u.id=h.requester_id WHERE h.project_id=?`,[id]);
  const active=h=>h&&h.alive&&['pending','ready'].includes(h.phase);
  const mine=(h,user,session)=>h&&h.requester_id===user&&h.requester_session===session;
  const describe=h=>h?{id:h.id,requester:h.requester_name,phase:h.phase,waitMs:Number(h.wait_ms),expiresAt:iso(h.expires_at),saved:h.saved===null?null:Boolean(h.saved)}:null;
  async function inspect(userId,id,input,sessionHash) {
    const row=await project(pool,userId,id,false,true),lock=await currentLock(pool,id),h=await request(pool,id);
    const ownership=Boolean(owns(lock,userId,sessionHash,input.token));
    let lost=null;
    if(tokenOK(input.token)&&!ownership){const event=await one(pool,'SELECT id,new_name,recovery_needed,created_at FROM hcl_edit_events WHERE project_id=? AND old_user_id=? AND old_session=? AND old_token_hash=? ORDER BY created_at DESC LIMIT 1',[id,userId,sessionHash,digest(input.token)]);if(event)lost={id:event.id,newOwner:event.new_name,recoveryNeeded:Boolean(event.recovery_needed)};}
    return {role:row.effective_role,revision:row.revision,teamId:row.team_id,
      lock:lock?{holder:lock.holder,userId:lock.user_id,key:key(lock),mine:ownership,expiresAt:iso(lock.expires_at)}:null,
      handoff:active(h)?{...describe(h),mine:mine(h,userId,sessionHash),forHolder:Boolean(ownership&&h.old_token_hash===lock.token_hash)}:null,lost};
  }
  async function checkpoint(db,row,h,userId) {
    const latest=await one(db,'SELECT * FROM hcl_versions WHERE project_id=? ORDER BY sequence DESC LIMIT 1',[row.id]);
    if(latest&&['name','file_name','html','base_path','encoding'].every(field=>latest[field]===row[field])){
      await db.execute('UPDATE hcl_version_info SET protected=1 WHERE version_id=?',[latest.id]);return latest.id;
    }
    await reserveSnapshot(db,row);
    return snapshot(db,row.id,documentRow(row),'Antes del traspaso de edición',h.old_user_id||userId,true);
  }
  async function handle(userId,id,input,sessionHash,action) {
    if(action==='inspect')return inspect(userId,id,input,sessionHash);
    return tx(async db=>{
      const row=await project(db,userId,id,true);if(!row.team_id)throw fail(400,'El traspaso solo se aplica a proyectos de equipo.');
      const lock=await currentLock(db,id),h=await request(db,id);
      if(action==='handoff-ack'){
        if(!h||h.id!==input.id)throw fail(409,'El traspaso ha cambiado.');
        if(!owns(lock,userId,sessionHash,input.token)||h.old_token_hash!==lock.token_hash)throw fail(423,'Ya no tienes la edición de este proyecto.');
        if(!active(h))return {phase:h.phase};
        if(typeof input.saved!=='boolean')throw fail(400,'Estado de guardado no válido.');
        if(input.saved&&input.revision!==row.revision)throw fail(409,'El guardado cambió. Actualiza el estado del traspaso.');
        await db.execute("UPDATE hcl_edit_handoffs SET phase='ready',saved=? WHERE project_id=? AND id=?",[input.saved?1:0,id,h.id]);
        return {phase:'ready'};
      }
      permission(row);
      if(action==='handoff-request'){
        if(!uuid(input.id)||!tokenOK(input.newToken)||!(input.expectedKey===null||(typeof input.expectedKey==='string'&&/^[a-f\d]{64}$/.test(input.expectedKey))))throw fail(400,'Solicitud de traspaso no válida.');
        if(h?.id===input.id){if(!mine(h,userId,sessionHash)||h.proposed_hash!==digest(input.newToken))throw fail(409,'La solicitud ya existe.');return describe(h);}
        if(active(h))throw fail(409,'Ya se está preparando otro traspaso. Espera y confirma de nuevo.');
        if(key(lock)!==input.expectedKey)throw fail(409,'El editor del proyecto cambió. Revisa quién lo tiene y confirma de nuevo.');
        if(owns(lock,userId,sessionHash,input.token))throw fail(400,'Ya estás editando este proyecto.');
        await db.execute(`INSERT INTO hcl_edit_handoffs(project_id,id,team_id,requester_id,requester_session,proposed_hash,old_user_id,old_session,old_token_hash,old_name,phase,saved,ready_after,expires_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,'pending',NULL,DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 12 SECOND),DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 60 SECOND))
          ON DUPLICATE KEY UPDATE id=VALUES(id),team_id=VALUES(team_id),requester_id=VALUES(requester_id),requester_session=VALUES(requester_session),proposed_hash=VALUES(proposed_hash),old_user_id=VALUES(old_user_id),old_session=VALUES(old_session),old_token_hash=VALUES(old_token_hash),old_name=VALUES(old_name),phase='pending',saved=NULL,ready_after=VALUES(ready_after),expires_at=VALUES(expires_at)`,
          [id,input.id,row.team_id,userId,sessionHash,digest(input.newToken),lock?.user_id||null,lock?.session_hash||null,lock?.token_hash||null,lock?.holder||null]);
        return describe(await request(db,id));
      }
      if(action==='handoff-complete'&&uuid(input.id)&&owns(lock,userId,sessionHash,input.newToken)){
        const finished=await one(db,'SELECT recovery_needed FROM hcl_edit_events WHERE id=? AND project_id=? AND new_token_hash=?',[input.id,id,digest(input.newToken)]);
        if(finished)return {phase:'completed',token:input.newToken,project:documentRow(row),recoveryNeeded:Boolean(finished.recovery_needed)};
      }
      if(!h||!uuid(input.id)||h.id!==input.id||!mine(h,userId,sessionHash))throw fail(409,'El traspaso ya no está disponible.');
      if(action==='handoff-cancel'){
        if(h.phase!=='completed')await db.execute("UPDATE hcl_edit_handoffs SET phase='cancelled' WHERE project_id=? AND id=?",[id,h.id]);
        return {phase:h.phase==='completed'?'completed':'cancelled'};
      }
      if(action!=='handoff-complete')throw fail(400,'Acción no válida.');
      if(!tokenOK(input.newToken)||digest(input.newToken)!==h.proposed_hash)throw fail(403,'La solicitud de edición no coincide con esta sesión.');
      if(h.phase==='completed'){
        if(!owns(lock,userId,sessionHash,input.newToken))throw fail(409,'La edición se ha transferido de nuevo.');
        return {phase:'completed',token:input.newToken,project:documentRow(row),recoveryNeeded:h.old_user_id!==null&&h.saved!==1,previousOwner:h.old_name};
      }
      if(!active(h)||h.team_id!==row.team_id)throw fail(409,'El traspaso caducó o el proyecto cambió de equipo.');
      if(lock&&lock.token_hash!==h.old_token_hash)throw fail(409,'Otra persona ya tiene la edición. Confirma de nuevo.');
      if(lock&&h.phase==='pending'&&!h.ready_due)return {phase:'waiting',waitMs:Number(h.wait_ms)};
      try{await checkpoint(db,row,h,userId);}catch(error){if(error.status!==413)throw error;await db.execute("UPDATE hcl_edit_handoffs SET phase='cancelled' WHERE project_id=? AND id=?",[id,h.id]);return {phase:'cancelled',error:'No hay espacio para conservar el punto de recuperación. Libera espacio antes de tomar la edición.'};}
      const recovery=h.old_user_id!==null&&h.saved!==1;
      await db.execute(`INSERT INTO hcl_edit_locks(project_id,user_id,session_hash,token_hash,expires_at) VALUES(?,?,?,?,DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 90 SECOND))
        ON DUPLICATE KEY UPDATE user_id=VALUES(user_id),session_hash=VALUES(session_hash),token_hash=VALUES(token_hash),expires_at=VALUES(expires_at)`,[id,userId,sessionHash,h.proposed_hash]);
      await db.execute("UPDATE hcl_edit_handoffs SET phase='completed' WHERE project_id=? AND id=?",[id,h.id]);
      await db.execute('INSERT INTO hcl_edit_events(id,project_id,old_user_id,old_session,old_token_hash,new_name,new_token_hash,recovery_needed) VALUES(?,?,?,?,?,?,?,?)',[h.id,id,h.old_user_id,h.old_session,h.old_token_hash,h.requester_name,h.proposed_hash,recovery?1:0]);
      await audit(db,id,userId,'Edición tomada',`${h.requester_name} tomó la edición${h.old_name?' de '+h.old_name:''}.${recovery?' Se utilizó el último HTML guardado; quedan posibles cambios locales en la sesión anterior.':' Documento actualizado antes de entregar la edición.'}`);
      await notify(db,[h.old_user_id],id,h.requester_name+' ha tomado la edición de «'+row.name+'». Ahora estás en solo lectura.',userId);
      return {phase:'completed',token:input.newToken,project:documentRow(row),recoveryNeeded:recovery,previousOwner:h.old_name};
    });
  }
  return {handle,
    async guardAcquire(db,id){if(active(await request(db,id)))throw fail(423,'Se está preparando un traspaso de edición. Espera unos segundos.');},
    async cancel(db,id){await db.execute("UPDATE hcl_edit_handoffs SET phase='cancelled' WHERE project_id=? AND phase IN ('pending','ready')",[id]);}
  };
}
