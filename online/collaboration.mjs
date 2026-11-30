import {createEditHandoff} from './edit-handoff.mjs';
import {randomUUID} from 'node:crypto';
import {fail,digest,opaqueToken,cleanName,normalizedEmail,validateDocument} from './security.mjs';

const roles=new Set(['admin','editor','reviewer','reader']);
const statusNames={draft:'Borrador',review:'En revisión',changes:'Cambios solicitados',approved:'Aprobado'};
const roleNames={admin:'Administrador',editor:'Editor',reviewer:'Revisor',reader:'Lector'};
const iso=value=>value?new Date(String(value).replace(' ','T')+'Z').toISOString():null;
const text=(value,max=500)=>{if(typeof value!=='string'||value.length>max)throw fail(400,'Texto no válido o demasiado largo.');return value.trim();};
const uuid=value=>typeof value==='string'&&/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(value);
const sqlTime=value=>{if(typeof value!=='string')return null;const time=Date.parse(value.includes('T')?value:value.replace(' ','T')+'Z');return Number.isFinite(time)?new Date(time).toISOString().slice(0,23).replace('T',' '):null;};
const selection=`SELECT p.*,pt.team_id,t.name AS team_name,tm.role AS member_role,
 CASE WHEN pt.team_id IS NULL THEN 'admin' WHEN tm.role='admin' THEN 'admin' ELSE COALESCE(pa.role,tm.role) END AS effective_role,
 COALESCE(pm.folder,'') AS folder,COALESCE(pm.tags,'') AS tags,COALESCE(pm.status,'draft') AS status,
 pm.assignee_id,pm.reviewer_id,pm.due_date,pm.approved_version,COALESCE(pm.meta_revision,1) AS meta_revision
 FROM hcl_projects p LEFT JOIN hcl_project_team pt ON pt.project_id=p.id LEFT JOIN hcl_teams t ON t.id=pt.team_id
 LEFT JOIN hcl_team_members tm ON tm.team_id=t.id AND tm.user_id=?
 LEFT JOIN hcl_project_access pa ON pa.project_id=p.id AND pa.user_id=?
 LEFT JOIN hcl_project_meta pm ON pm.project_id=p.id`;

export function createCollaborationStore({pool,tx,one,config,documentRow,documentBytes,snapshot,revisionCheck}) {
  async function project(db,userId,id,lock=false,light=false) {
    const row=await one(db,(light?selection.replace('p.*','p.id,p.owner_id,p.name,p.revision'):selection)+' WHERE p.id=? AND ((pt.team_id IS NULL AND p.owner_id=?) OR tm.user_id IS NOT NULL)'+(lock?' FOR UPDATE':''),[userId,userId,id,userId]);
    if(!row)throw fail(404,'Proyecto no encontrado.');return row;
  }
  function permission(row,allowed=['admin','editor']){if(!allowed.includes(row.effective_role))throw fail(403,'Tu rol no permite esta acción.');}
  async function team(db,userId,id,admin=false,lock=false) {
    const row=await one(db,'SELECT t.*,m.role FROM hcl_teams t JOIN hcl_team_members m ON m.team_id=t.id WHERE t.id=? AND m.user_id=?'+(lock?' FOR UPDATE':''),[id,userId]);
    if(!row)throw fail(404,'Equipo no encontrado.');if(admin&&row.role!=='admin')throw fail(403,'Esta acción requiere administrar el equipo.');return row;
  }
  async function teamUsage(db,id) {
    const row=await one(db,`SELECT (SELECT COALESCE(SUM(OCTET_LENGTH(p.html)+OCTET_LENGTH(p.name)+OCTET_LENGTH(p.file_name)+OCTET_LENGTH(p.base_path)+OCTET_LENGTH(p.encoding)+256),0) FROM hcl_projects p JOIN hcl_project_team pt ON pt.project_id=p.id WHERE pt.team_id=?) +
      (SELECT COALESCE(SUM(v.byte_length),0) FROM hcl_versions v JOIN hcl_project_team pt ON pt.project_id=v.project_id WHERE pt.team_id=?) AS used`,[id,id]);return Number(row.used);
  }
  async function privateUsage(db,id){const row=await one(db,`SELECT (SELECT COALESCE(SUM(OCTET_LENGTH(p.html)+OCTET_LENGTH(p.name)+OCTET_LENGTH(p.file_name)+OCTET_LENGTH(p.base_path)+OCTET_LENGTH(p.encoding)+256),0) FROM hcl_projects p LEFT JOIN hcl_project_team pt ON pt.project_id=p.id WHERE p.owner_id=? AND pt.project_id IS NULL)+(SELECT COALESCE(SUM(v.byte_length),0) FROM hcl_versions v JOIN hcl_projects p ON p.id=v.project_id LEFT JOIN hcl_project_team pt ON pt.project_id=p.id WHERE p.owner_id=? AND pt.project_id IS NULL) AS used`,[id,id]);return Number(row.used);}
  async function audit(db,id,actor,action,detail='') {
    const user=await one(db,'SELECT name FROM hcl_users WHERE id=?',[actor]);
    await db.execute('INSERT INTO hcl_activity(project_id,actor_name,action,detail) VALUES(?,?,?,?)',[id,user?.name||'Usuario',action,String(detail).slice(0,500)]);
  }
  async function notify(db,users,id,message,actor) {
    for(const userId of new Set(users.filter(Boolean)))if(userId!==actor)await db.execute('INSERT INTO hcl_notifications(id,user_id,project_id,message) VALUES(?,?,?,?)',[randomUUID(),userId,id,message.slice(0,500)]);
  }
  async function participants(db,row){if(!row.team_id)return [{id:row.owner_id,name:'',role:'admin'}];return (await db.execute(`SELECT u.id,u.name,u.email,m.role,pa.role AS projectRole FROM hcl_team_members m JOIN hcl_users u ON u.id=m.user_id LEFT JOIN hcl_project_access pa ON pa.project_id=? AND pa.user_id=u.id WHERE m.team_id=? AND u.active=1 ORDER BY u.name`,[row.id,row.team_id]))[0];}
  async function meta(db,id){await db.execute('INSERT IGNORE INTO hcl_project_meta(project_id) VALUES(?)',[id]);}
  async function validPerson(db,row,id,allowed) {
    if(id===null||id==='')return null;if(!uuid(id))throw fail(400,'Responsable no válido.');
    const person=(await participants(db,row)).find(p=>p.id===id);const role=person?.role==='admin'?'admin':person?.projectRole||person?.role;
    if(!person||!allowed.includes(role))throw fail(400,'La persona debe tener permisos adecuados en este proyecto.');return id;
  }
  async function currentLock(db,id){return one(db,'SELECT l.*,u.name AS holder FROM hcl_edit_locks l JOIN hcl_users u ON u.id=l.user_id WHERE l.project_id=? AND l.expires_at>UTC_TIMESTAMP(3)',[id]);}
  async function assertLease(db,row,userId,token,sessionHash) {
    permission(row);if(!row.team_id)return;
    const lock=await currentLock(db,row.id);
    if(!lock||lock.user_id!==userId||lock.session_hash!==sessionHash||typeof token!=='string'||digest(token)!==lock.token_hash)throw fail(423,lock?`${lock.holder} está editando. Conserva tus cambios como copia o espera a que termine.`:'La edición ha caducado. Solicita editar de nuevo antes de guardar.');
  }
  async function versionInfo(db,id,userId,protectedVersion=false,approved=false){const user=userId?await one(db,'SELECT name FROM hcl_users WHERE id=?',[userId]):null;await db.execute('INSERT INTO hcl_version_info(version_id,author_id,author_name,protected,approved) VALUES(?,?,?,?,?)',[id,userId||null,user?.name||'Autor anterior a equipos',protectedVersion?1:0,approved?1:0]);}
  async function version(db,row,id){const saved=await one(db,'SELECT * FROM hcl_versions WHERE project_id=? AND id=?',[row.id,id]);if(!saved)throw fail(404,'Versión no encontrada.');return saved;}
  async function teamReserve(db,id,extra){const row=await one(db,'SELECT storage_limit FROM hcl_teams WHERE id=? FOR UPDATE',[id]);if(!row||await teamUsage(db,id)+extra>Number(row.storage_limit))throw fail(413,'El espacio del equipo está lleno. Exporta o limpia versiones antiguas.');}
  const memberList=async(db,id)=>(await db.execute('SELECT u.id,u.name,u.email,m.role FROM hcl_team_members m JOIN hcl_users u ON u.id=m.user_id WHERE m.team_id=? ORDER BY u.name',[id]))[0];
  const handoffs=createEditHandoff({pool,tx,one,project,permission,currentLock,snapshot,reserveSnapshot,documentRow,audit,notify});
  return {
    project,permission,assertLease,audit,versionInfo,teamReserve,privateUsage,
    async listProjects(userId){return (await pool.execute(selection.replace('p.*','p.id,p.owner_id,p.name,p.file_name,p.revision,p.archived,p.updated_at,p.created_at')+' WHERE (pt.team_id IS NULL AND p.owner_id=?) OR tm.user_id IS NOT NULL ORDER BY p.updated_at DESC',[userId,userId,userId]))[0].map(row=>{const doc=documentRow(row);delete doc.html;return doc;});},
    async listTeams(userId){const rows=(await pool.execute('SELECT t.*,m.role FROM hcl_teams t JOIN hcl_team_members m ON m.team_id=t.id WHERE m.user_id=? ORDER BY t.name',[userId]))[0];return Promise.all(rows.map(async row=>({id:row.id,name:row.name,role:row.role,limit:Number(row.storage_limit),used:await teamUsage(pool,row.id)})));},
    async createTeam(userId,input){return tx(async db=>{const id=randomUUID(),name=cleanName(input.name,'Equipo');await db.execute('INSERT INTO hcl_teams(id,name,storage_limit) VALUES(?,?,?)',[id,name,config.storageBytes]);await db.execute('INSERT INTO hcl_team_members(team_id,user_id,role) VALUES(?,?,?)',[id,userId,'admin']);return {id,name,role:'admin',limit:config.storageBytes,used:0};});},
    async teamDetails(userId,id){const row=await team(pool,userId,id);return {...row,limit:Number(row.storage_limit),used:await teamUsage(pool,id),members:await memberList(pool,id)};},
    async updateTeam(userId,id,input){return tx(async db=>{await team(db,userId,id,true,true);const limit=Number(input.storageMB);if(!Number.isInteger(limit)||limit<10||limit>10000)throw fail(400,'La cuota del equipo debe estar entre 10 y 10000 MB.');await db.execute('UPDATE hcl_teams SET name=?,storage_limit=? WHERE id=?',[cleanName(input.name,'Equipo'),limit*1048576,id]);return {ok:true};});},
    async setMember(userId,id,input){return tx(async db=>{
      await team(db,userId,id,true,true);const email=normalizedEmail(input.email),person=await one(db,'SELECT id,active FROM hcl_users WHERE email=?',[email]);if(!person||(!person.active&&input.role!==null))throw fail(400,'Primero crea una cuenta activa para ese correo en Usuarios.');
      if(input.role!==null&&!roles.has(input.role))throw fail(400,'Rol no válido.');
      const previous=await one(db,'SELECT role FROM hcl_team_members WHERE team_id=? AND user_id=?',[id,person.id]);
      if(previous?.role==='admin'&&person.active&&input.role!=='admin'&&Number((await one(db,"SELECT COUNT(*) AS n FROM hcl_team_members m JOIN hcl_users u ON u.id=m.user_id WHERE m.team_id=? AND m.role='admin' AND u.active=1",[id])).n)<2)throw fail(400,'El equipo necesita al menos un administrador activo.');
      if(input.role===null){await db.execute('DELETE pa FROM hcl_project_access pa JOIN hcl_project_team pt ON pt.project_id=pa.project_id WHERE pt.team_id=? AND pa.user_id=?',[id,person.id]);await db.execute('DELETE FROM hcl_team_members WHERE team_id=? AND user_id=?',[id,person.id]);}
      else await db.execute('INSERT INTO hcl_team_members(team_id,user_id,role) VALUES(?,?,?) ON DUPLICATE KEY UPDATE role=VALUES(role)',[id,person.id,input.role]);
      await db.execute('DELETE l FROM hcl_edit_locks l JOIN hcl_project_team pt ON pt.project_id=l.project_id WHERE pt.team_id=? AND l.user_id=?',[id,person.id]);
      await notify(db,[person.id],null,input.role===null?'Se retiró tu acceso a un equipo.':'Se actualizó tu acceso a un equipo: '+roleNames[input.role],userId);return {ok:true};
    });},
    async metadata(userId,id,input){return tx(async db=>{
      const row=await project(db,userId,id,true);permission(row);await assertLease(db,row,userId,input.lockToken,input.sessionHash);await meta(db,id);
      if(input.metaRevision!==row.meta_revision)throw fail(409,'Los datos del proyecto cambiaron. Vuelve a abrir Colaboración.');
      const folder=text(input.folder,160),tags=[...new Set(text(input.tags,500).split(',').map(t=>t.trim()).filter(Boolean))].slice(0,20).join(', ');
      const due=input.dueDate||null;if(due&&(!/^\d{4}-\d\d-\d\d$/.test(due)||Number(due.slice(0,4))<1000||Number.isNaN(Date.parse(due))||new Date(due).toISOString().slice(0,10)!==due))throw fail(400,'Fecha no válida.');
      const assignee=await validPerson(db,row,input.assigneeId,['admin','editor']),reviewer=await validPerson(db,row,input.reviewerId,['admin','reviewer']);
      await db.execute('UPDATE hcl_project_meta SET folder=?,tags=?,assignee_id=?,reviewer_id=?,due_date=?,meta_revision=meta_revision+1 WHERE project_id=?',[folder,tags,assignee,reviewer,due,id]);
      const editorName=assignee?(await one(db,'SELECT name FROM hcl_users WHERE id=?',[assignee])).name:'sin asignar',reviewerName=reviewer?(await one(db,'SELECT name FROM hcl_users WHERE id=?',[reviewer])).name:'sin asignar';
      await audit(db,id,userId,'Organización y responsables',`${folder} · ${tags} · entrega ${due||'sin fecha'} · editor ${editorName} · revisor ${reviewerName}`);
      await notify(db,[assignee,reviewer],id,'Tienes una asignación en «'+row.name+'».',userId);return documentRow(await project(db,userId,id));
    });},
    async share(userId,id,input){return tx(async db=>{
      const row=await project(db,userId,id,true);permission(row,['admin']);await assertLease(db,row,userId,input.lockToken,input.sessionHash);revisionCheck(row,input.revision);
      if(input.teamId===row.team_id||(!input.teamId&&!row.team_id))return documentRow(row);
      const bytes=documentBytes(documentRow(row))+Number((await one(db,'SELECT COALESCE(SUM(byte_length),0) AS n FROM hcl_versions WHERE project_id=?',[id])).n);
      if(input.teamId){if(!uuid(input.teamId))throw fail(400,'Equipo no válido.');const target=await team(db,userId,input.teamId,false,true);if(!['admin','editor'].includes(target.role))throw fail(403,'Tu rol no permite crear proyectos en este equipo.');await teamReserve(db,input.teamId,bytes);await db.execute('INSERT INTO hcl_project_team(project_id,team_id) VALUES(?,?) ON DUPLICATE KEY UPDATE team_id=VALUES(team_id)',[id,input.teamId]);}
      else {if(row.owner_id!==userId)throw fail(403,'Solo el propietario original puede devolverlo a su espacio privado.');if(await privateUsage(db,userId)+bytes>config.storageBytes)throw fail(413,'Tu espacio privado no tiene capacidad suficiente.');await db.execute('DELETE FROM hcl_project_team WHERE project_id=?',[id]);}
      await db.execute('DELETE FROM hcl_project_access WHERE project_id=?',[id]);await db.execute('DELETE FROM hcl_edit_locks WHERE project_id=?',[id]);await meta(db,id);
      await db.execute('UPDATE hcl_project_meta SET assignee_id=NULL,reviewer_id=NULL,meta_revision=meta_revision+1 WHERE project_id=?',[id]);
      await db.execute('UPDATE hcl_projects SET revision=revision+1,updated_at=UTC_TIMESTAMP(3) WHERE id=?',[id]);await audit(db,id,userId,input.teamId?'Compartido con equipo':'Devuelto a privado');return documentRow(await project(db,userId,id));
    });},
    async setAccess(userId,id,input){return tx(async db=>{const row=await project(db,userId,id,true);permission(row,['admin']);if(!row.team_id)throw fail(400,'Comparte primero el proyecto con un equipo.');await assertLease(db,row,userId,input.lockToken,input.sessionHash);if(!uuid(input.userId)||!await one(db,'SELECT user_id FROM hcl_team_members WHERE team_id=? AND user_id=?',[row.team_id,input.userId]))throw fail(400,'La persona debe pertenecer al equipo.');if(input.role!==null&&!roles.has(input.role))throw fail(400,'Rol no válido.');if(input.role==='admin')throw fail(400,'La administración se asigna desde el equipo.');if(input.role===null)await db.execute('DELETE FROM hcl_project_access WHERE project_id=? AND user_id=?',[id,input.userId]);else await db.execute('INSERT INTO hcl_project_access(project_id,user_id,role) VALUES(?,?,?) ON DUPLICATE KEY UPDATE role=VALUES(role)',[id,input.userId,input.role]);await db.execute('DELETE FROM hcl_edit_locks WHERE project_id=? AND user_id=?',[id,input.userId]);const person=await one(db,'SELECT name FROM hcl_users WHERE id=?',[input.userId]);await audit(db,id,userId,'Permiso de proyecto',person.name+' · '+(roleNames[input.role]||'Heredado del equipo'));return {ok:true};});},
    async lease(userId,id,input,sessionHash,action='acquire'){if(['inspect','handoff-request','handoff-ack','handoff-complete','handoff-cancel'].includes(action))return handoffs.handle(userId,id,input,sessionHash,action);return tx(async db=>{
      const row=await project(db,userId,id,true);if(!row.team_id)return {required:false};
      const existing=await currentLock(db,id);
      if(action==='release'){if(existing&&existing.user_id===userId&&existing.session_hash===sessionHash&&typeof input.token==='string'&&digest(input.token)===existing.token_hash)await db.execute('DELETE FROM hcl_edit_locks WHERE project_id=?',[id]);return {ok:true};}
      if(action==='force'){permission(row,['admin']);await handoffs.cancel(db,id);await db.execute('DELETE FROM hcl_edit_locks WHERE project_id=?',[id]);await audit(db,id,userId,'Edición liberada por administrador');return {ok:true};}
      permission(row);
      const same=existing&&existing.user_id===userId&&existing.session_hash===sessionHash&&typeof input.token==='string'&&digest(input.token)===existing.token_hash;
      if(existing&&!same)throw fail(423,existing.holder+' está editando este proyecto.');
      if(action==='renew'&&!same)throw fail(423,'La edición ha caducado. Solicítala de nuevo.');
      if(!same)await handoffs.guardAcquire(db,id);
      const token=same?input.token:opaqueToken();
      await db.execute('INSERT INTO hcl_edit_locks(project_id,user_id,session_hash,token_hash,expires_at) VALUES(?,?,?,?,DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 90 SECOND)) ON DUPLICATE KEY UPDATE user_id=VALUES(user_id),session_hash=VALUES(session_hash),token_hash=VALUES(token_hash),expires_at=VALUES(expires_at)',[id,userId,sessionHash,digest(token)]);
      return {required:true,token,expiresIn:90,holder:(await one(db,'SELECT name FROM hcl_users WHERE id=?',[userId])).name};
    });},
    async collaboration(userId,id){const row=await project(pool,userId,id),lock=await currentLock(pool,id);return {project:documentRow(row),members:await participants(pool,row),lock:lock?{holder:lock.holder,userId:lock.user_id,expiresAt:iso(lock.expires_at)}:null,
      comments:(await pool.execute(`SELECT c.id,c.version_id AS versionId,c.body,c.anchor_text AS anchorText,c.anchor_start AS anchorStart,c.resolved,c.created_at AS createdAt,c.author_id AS authorId,COALESCE(c.author_name,u.name) AS author FROM hcl_comments c JOIN hcl_users u ON u.id=c.author_id WHERE c.project_id=? ORDER BY c.created_at DESC LIMIT 200`,[id]))[0].map(c=>({...c,createdAt:iso(c.createdAt),resolved:Boolean(c.resolved)}))};},
    async addComment(userId,id,input){return tx(async db=>{const row=await project(db,userId,id,true);permission(row,['admin','editor','reviewer']);const body=text(input.body,4000);if(!body)throw fail(400,'Escribe un comentario.');await version(db,row,input.versionId);const anchor=text(input.anchorText||'',500),at=input.anchorStart??null;if(at!==null&&(!Number.isInteger(at)||at<0||at>2*1024*1024))throw fail(400,'Ancla no válida.');const commentId=randomUUID();await db.execute('INSERT INTO hcl_comments(id,project_id,version_id,author_id,body,anchor_text,anchor_start) VALUES(?,?,?,?,?,?,?)',[commentId,id,input.versionId,userId,body,anchor,at]);
      const people=await participants(db,row),mentioned=Array.isArray(input.mentions)?input.mentions:[];if(mentioned.length>30||mentioned.some(id=>!people.some(p=>p.id===id)))throw fail(400,'La mención debe ser a una persona del proyecto.');
      await notify(db,[...mentioned,row.owner_id,row.assignee_id,row.reviewer_id],id,'Nuevo comentario en «'+row.name+'»: '+body.slice(0,120),userId);await audit(db,id,userId,'Comentario',anchor?'Sobre: '+anchor:'Comentario general');return {id:commentId};});},
    async resolveComment(userId,id,commentId,input){return tx(async db=>{const row=await project(db,userId,id,true);permission(row,['admin','editor','reviewer']);if(typeof input.resolved!=='boolean')throw fail(400,'Estado no válido.');const [result]=await db.execute('UPDATE hcl_comments SET resolved=? WHERE id=? AND project_id=?',[input.resolved?1:0,commentId,id]);if(!result.affectedRows&&!await one(db,'SELECT id FROM hcl_comments WHERE id=? AND project_id=?',[commentId,id]))throw fail(404,'Comentario no encontrado.');await audit(db,id,userId,input.resolved?'Comentario resuelto':'Comentario reabierto');return {ok:true};});},
    async workflow(userId,id,input){return tx(async db=>{
      const row=await project(db,userId,id,true);revisionCheck(row,input.revision);await meta(db,id);if(input.metaRevision!==row.meta_revision)throw fail(409,'El estado ha cambiado. Actualiza el proyecto.');
      if(!['draft','review','changes','approved'].includes(input.status))throw fail(400,'Estado no válido.');
      permission(row,input.status==='approved'||input.status==='changes'?['admin','reviewer']:['admin','editor']);
      if(row.status===input.status)throw fail(400,'El proyecto ya está en ese estado.');
      if(['approved','changes'].includes(input.status)&&row.status!=='review')throw fail(400,'Envía primero el proyecto a revisión.');
      const lock=await currentLock(db,id);if(lock&&!(lock.user_id===userId&&lock.session_hash===input.sessionHash&&digest(String(input.lockToken||''))===lock.token_hash))throw fail(423,'Espera a que '+lock.holder+' termine de editar.');
      const reason=text(input.reason||'',500);if(input.status==='changes'&&!reason)throw fail(400,'Indica los cambios solicitados.');
      let approved=row.approved_version;
      if(['review','approved'].includes(input.status)){await reserveSnapshot(db,row);const saved=await snapshot(db,id,documentRow(row),((input.status==='approved'?'Aprobada':'Enviada a revisión')+(reason?' · '+reason:'')).slice(0,160),userId,true,input.status==='approved');if(input.status==='approved')approved=saved;}
      await db.execute('UPDATE hcl_project_meta SET status=?,approved_version=?,meta_revision=meta_revision+1 WHERE project_id=?',[input.status,approved,id]);await audit(db,id,userId,'Estado: '+statusNames[input.status],reason);
      const people=await participants(db,row);await notify(db,people.filter(p=>input.status==='review'?['admin','reviewer'].includes(p.role==='admin'?'admin':p.projectRole||p.role):[row.owner_id,row.assignee_id].includes(p.id)).map(p=>p.id),id,'«'+row.name+'»: '+statusNames[input.status]+(reason?' · '+reason:''),userId);return documentRow(await project(db,userId,id));
    });},
    async activity(userId,id,before){await project(pool,userId,id);if(before!==undefined&&!/^\d+$/.test(String(before)))throw fail(400,'Cursor no válido.');return (await pool.execute('SELECT id,actor_name AS actor,action,detail,created_at AS createdAt FROM hcl_activity WHERE project_id=?'+(before?' AND id<?':'')+' ORDER BY id DESC LIMIT 100',before?[id,before]:[id]))[0].map(row=>({...row,createdAt:iso(row.createdAt)}));},
    async notifications(userId){const rows=(await pool.execute('SELECT n.*,p.name AS projectName FROM hcl_notifications n LEFT JOIN hcl_projects p ON p.id=n.project_id WHERE n.user_id=? ORDER BY n.created_at DESC LIMIT 100',[userId]))[0];const result=[];for(const row of rows){let projectId=row.project_id;if(projectId)try{await project(pool,userId,projectId);}catch{projectId=null;}result.push({id:row.id,projectId,message:projectId||!row.project_id?row.message:'Se actualizó un proyecto al que ya no tienes acceso.',seen:Boolean(row.seen),createdAt:iso(row.created_at)});}return {items:result,unread:Number((await one(pool,'SELECT COUNT(*) AS n FROM hcl_notifications WHERE user_id=? AND seen=0',[userId])).n)};},
    async markRead(userId,input){if(input.id&&!uuid(input.id))throw fail(400,'Notificación no válida.');await pool.execute('UPDATE hcl_notifications SET seen=1 WHERE user_id=?'+(input.id?' AND id=?':''),input.id?[userId,input.id]:[userId]);return {ok:true};},
    async cleanup(userId,id,input){return tx(async db=>{const row=await project(db,userId,id,true);permission(row,['admin']);await assertLease(db,row,userId,input.lockToken,input.sessionHash);const keep=Number(input.keep);if(!Number.isInteger(keep)||keep<1||keep>500)throw fail(400,'Conserva entre 1 y 500 versiones recientes.');const recent=(await db.execute('SELECT id FROM hcl_versions WHERE project_id=? ORDER BY sequence DESC LIMIT ?',[id,keep]))[0].map(v=>v.id);const [result]=await db.execute(`DELETE v FROM hcl_versions v LEFT JOIN hcl_version_info vi ON vi.version_id=v.id LEFT JOIN hcl_comments c ON c.version_id=v.id WHERE v.project_id=? AND COALESCE(vi.protected,1)=0 AND c.id IS NULL AND v.id<>COALESCE(?, '') AND v.id NOT IN (${recent.map(()=>'?').join(',')})`,[id,row.approved_version,...recent]);await audit(db,id,userId,'Limpieza de versiones',result.affectedRows+' eliminadas; conservadas las protegidas y comentadas');return {removed:result.affectedRows};});},
    async protectVersion(userId,id,versionId,input){return tx(async db=>{const row=await project(db,userId,id,true);permission(row,['admin']);await assertLease(db,row,userId,input.lockToken,input.sessionHash);const saved=await version(db,row,versionId);if(typeof input.protected!=='boolean')throw fail(400,'Estado no válido.');const info=await one(db,'SELECT approved FROM hcl_version_info WHERE version_id=?',[versionId]);if(!input.protected&&(info?.approved||row.approved_version===versionId))throw fail(400,'Las versiones aprobadas permanecen protegidas.');if(!info)await versionInfo(db,versionId,null,true);await db.execute('UPDATE hcl_version_info SET protected=? WHERE version_id=?',[input.protected?1:0,versionId]);await audit(db,id,userId,input.protected?'Versión protegida':'Protección retirada',saved.label);return {ok:true};});},
    async deleteProject(userId,id,input){return tx(async db=>{const row=await project(db,userId,id,true);permission(row,['admin']);if(!row.archived)throw fail(400,'Archiva primero el proyecto.');if(input.confirmName!==row.name)throw fail(400,'Escribe el nombre exacto del proyecto para eliminarlo.');revisionCheck(row,input.revision);const lock=await currentLock(db,id);if(lock)throw fail(423,'Libera la edición antes de eliminar el proyecto.');await db.execute('DELETE FROM hcl_comments WHERE project_id=?',[id]);await db.execute('DELETE FROM hcl_versions WHERE project_id=?',[id]);await db.execute('DELETE FROM hcl_projects WHERE id=?',[id]);return {ok:true};});},
    async storage(userId){return {used:await privateUsage(pool,userId),limit:config.storageBytes,teams:await this.listTeams(userId)};},
    async backupDetails(userId,id){await project(pool,userId,id);return {comments:(await pool.execute('SELECT c.*,COALESCE(c.author_name,u.name) AS author FROM hcl_comments c JOIN hcl_users u ON u.id=c.author_id WHERE c.project_id=? ORDER BY c.created_at',[id]))[0],activity:(await pool.execute('SELECT actor_name,action,detail,created_at FROM hcl_activity WHERE project_id=? ORDER BY id',[id]))[0],access:(await pool.execute('SELECT user_id,role FROM hcl_project_access WHERE project_id=?',[id]))[0]};},
    async restoreBackup(userId,data){
      const items=data?.format==='classic-lab-backup'&&data.version===2?data.projects:data?.format==='classic-lab-project'?[{project:data.project,versions:data.versions,...data.collaboration}]:null;
      if(!Array.isArray(items)||!items.length||items.length>1000)throw fail(400,'La copia debe contener entre 1 y 1000 proyectos.');
      return tx(async db=>{
        if(!await one(db,'SELECT id FROM hcl_users WHERE id=? AND active=1 FOR UPDATE',[userId]))throw fail(400,'La cuenta de destino debe estar activa.');
        const ids=[];
        for(const item of items){
          const doc=validateDocument({...item.project,name:('Recuperado · '+String(item.project?.name||'Proyecto')).slice(0,160)}),versions=Array.isArray(item.versions)&&item.versions.length?item.versions:[{...doc,label:'Recuperada',id:randomUUID()}];
          let bytes=documentBytes(doc);const prepared=versions.map(v=>{const document=validateDocument(v);bytes+=documentBytes(document);return {source:v,document};});
          if(await privateUsage(db,userId)+bytes>config.storageBytes)throw fail(413,'La copia supera el espacio privado disponible. No se importó ningún proyecto.');
          const id=randomUUID(),hash=digest(JSON.stringify([doc.name,doc.fileName,doc.html,doc.basePath,doc.encoding]));
          await db.execute('INSERT INTO hcl_projects(id,owner_id,name,file_name,html,base_path,encoding,fingerprint,archived) VALUES(?,?,?,?,?,?,?,?,?)',[id,userId,doc.name,doc.fileName,doc.html,doc.basePath,doc.encoding,hash,item.project.archived?1:0]);
          const mapping=new Map();let approved=null;
          for(const {source:v,document:d} of prepared){const vid=await snapshot(db,id,{...d,revision:Number.isInteger(v.revision)&&v.revision>0&&v.revision<4294967295?v.revision:1},text(v.label||'Recuperada',160),null,true,Boolean(v.approved));mapping.set(v.id,vid);await db.execute('UPDATE hcl_version_info SET author_name=? WHERE version_id=?',[text(v.author||'Autor de la copia',160),vid]);if(v.createdAt){const time=Date.parse(v.createdAt);if(Number.isFinite(time))await db.execute('UPDATE hcl_versions SET created_at=? WHERE id=?',[new Date(time).toISOString().slice(0,23).replace('T',' '),vid]);}if(v.id===item.project.approvedVersion)approved=vid;}
          await meta(db,id);const status=Object.hasOwn(statusNames,item.project.status)&&!(item.project.status==='approved'&&!approved)?item.project.status:'draft';
          await db.execute('UPDATE hcl_project_meta SET folder=?,tags=?,status=?,approved_version=? WHERE project_id=?',[text(item.project.folder||'',160),text(item.project.tags||'',512),status,approved,id]);
          for(const comment of item.comments||[]){const versionId=mapping.get(comment.version_id||comment.versionId);if(!versionId)continue;await db.execute('INSERT INTO hcl_comments(id,project_id,version_id,author_id,author_name,body,anchor_text,anchor_start,resolved,created_at) VALUES(?,?,?,?,?,?,?,?,?,COALESCE(?,UTC_TIMESTAMP(3)))',[randomUUID(),id,versionId,userId,text(comment.author_name||comment.author||'Copia importada',160),text(String(comment.body||''),4000),text(comment.anchor_text||comment.anchorText||'',500),Number.isInteger(comment.anchor_start??comment.anchorStart)?comment.anchor_start??comment.anchorStart:null,comment.resolved?1:0,sqlTime(comment.created_at||comment.createdAt)]);}
          for(const entry of item.activity||[])await db.execute('INSERT INTO hcl_activity(project_id,actor_name,action,detail,created_at) VALUES(?,?,?,?,COALESCE(?,UTC_TIMESTAMP(3)))',[id,text(entry.actor_name||entry.actor||'Copia importada',160),text(entry.action||'Actividad importada',60),text(entry.detail||'',500),sqlTime(entry.created_at||entry.createdAt)]);
          await audit(db,id,userId,'Copia recuperada','Proyecto privado nuevo; no se sustituyen documentos ni se conceden permisos de equipo.');ids.push(id);
        }
        return {ids};
      });
    },
    async backupManifest(userId,teamId){if(teamId)await team(pool,userId,teamId,true);const projects=await this.listProjects(userId);return {format:'classic-lab-backup',version:2,exportedAt:new Date().toISOString(),scope:teamId?'team':'private',team:teamId?await this.teamDetails(userId,teamId):null,projects:projects.filter(p=>teamId?p.teamId===teamId:!p.teamId).map(p=>p.id)};}
  };
  async function reserveSnapshot(db,row){if(row.team_id)await teamReserve(db,row.team_id,documentBytes(documentRow(row)));else if(await privateUsage(db,row.owner_id)+documentBytes(documentRow(row))>config.storageBytes)throw fail(413,'Tu espacio está lleno.');}
}
