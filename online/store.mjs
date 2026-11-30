import {createCollaborationStore} from './collaboration.mjs';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { digest, fail } from './security.mjs';

const iso = value => value ? new Date(String(value).replace(' ','T') + (String(value).endsWith('Z') ? '' : 'Z')).toISOString() : null;
const publicUser = row => ({id:row.id,email:row.email,name:row.name,role:row.role,active:Boolean(row.active),mustChange:Boolean(row.must_change),createdAt:iso(row.created_at)});
const documentRow = row => ({id:row.id,name:row.name,fileName:row.file_name,html:row.html,basePath:row.base_path,encoding:row.encoding,
  teamId:row.team_id||null,teamName:row.team_name||'',role:row.effective_role||'admin',folder:row.folder||'',tags:row.tags||'',status:row.status||'draft',assigneeId:row.assignee_id||null,reviewerId:row.reviewer_id||null,dueDate:row.due_date||null,approvedVersion:row.approved_version||null,metaRevision:row.meta_revision||1,author:row.author_name||'Autor anterior a equipos',protected:row.protected==null?true:Boolean(row.protected),approved:Boolean(row.approved),revision:row.revision,archived:Boolean(row.archived),updatedAt:iso(row.updated_at),createdAt:iso(row.created_at),label:row.label});
const documentBytes = doc => [doc.html,doc.name,doc.fileName,doc.basePath,doc.encoding].reduce((size,text)=>size+Buffer.byteLength(text),256);
const fingerprint = doc => digest(JSON.stringify([doc.name,doc.fileName,doc.html,doc.basePath,doc.encoding]));

export async function createMySqlStore(config) {
  const mysql = await import('mysql2/promise');
  const pool = mysql.createPool(config.database);
  pool.on('connection',connection=>connection.query("SET time_zone = '+00:00'"));
  async function tx(action) {
    const connection = await pool.getConnection();
    try { await connection.beginTransaction(); const value = await action(connection); await connection.commit(); return value; }
    catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  }
  async function one(db, sql, values = []) { return (await db.execute(sql,values))[0][0]; }
  async function owned(db, ownerId, id, lock = false) {
    return collaboration.project(db,ownerId,id,lock);
  }
  async function ownerLock(db, userId) {
    const row = await one(db,'SELECT id FROM hcl_users WHERE id=? AND active=1 FOR UPDATE',[userId]);
    if (!row) throw fail(401,'La cuenta no está disponible.');
  }
  async function usage(db,userId) {
    return collaboration.privateUsage(db,userId);
  }
  async function reserve(db,userId,extra,projectId) {
    if(projectId){const shared=await one(db,'SELECT team_id FROM hcl_project_team WHERE project_id=?',[projectId]);if(shared)return collaboration.teamReserve(db,shared.team_id,extra);}
    if(await usage(db,userId)+extra>config.storageBytes)throw fail(413,'Tu espacio de almacenamiento está lleno. Exporta tus proyectos y contacta con el administrador.');
  }
  async function snapshot(db,projectId,doc,label,authorId=null,protectedVersion,approved=false) {
    const id = randomUUID();
    await db.execute(`INSERT INTO hcl_versions(id,project_id,revision,label,name,file_name,html,base_path,encoding,byte_length)
      VALUES(?,?,?,?,?,?,?,?,?,?)`,[id,projectId,doc.revision,label,doc.name,doc.fileName,doc.html,doc.basePath,doc.encoding,documentBytes(doc)]);
    await collaboration.versionInfo(db,id,authorId,protectedVersion ?? !['Versión automática','Documento original'].includes(label),approved);
    return id;
  }
  async function insertProject(db,userId,doc,label='Documento original') {
    await reserve(db,userId,documentBytes(doc)*2);
    const id = randomUUID();
    await db.execute(`INSERT INTO hcl_projects(id,owner_id,name,file_name,html,base_path,encoding,fingerprint)
      VALUES(?,?,?,?,?,?,?,?)`,[id,userId,doc.name,doc.fileName,doc.html,doc.basePath,doc.encoding,fingerprint(doc)]);
    await snapshot(db,id,{...doc,revision:1},label,userId);await collaboration.audit(db,id,userId,'Proyecto creado');
    return documentRow(await owned(db,userId,id));
  }
  function revisionCheck(row,revision) {
    if (!Number.isInteger(revision) || revision !== row.revision) throw fail(409,'El proyecto cambió en otra pestaña o equipo. Guarda tu trabajo como una copia o vuelve a abrir la versión del servidor.');
  }
  const collaboration=createCollaborationStore({pool,tx,one,config,documentRow,documentBytes,snapshot,revisionCheck});
  return {
    collaboration,
    async hasUsers() { return Boolean((await one(pool,'SELECT COUNT(*) AS count FROM hcl_users')).count); },
    async bootstrap({email,name,passwordHash}) {
      const db = await pool.getConnection();
      try {
        if (!(await one(db,"SELECT GET_LOCK('hcl-initial-admin',5) AS acquired")).acquired) throw fail(409,'La configuración inicial está en curso.');
        if ((await one(db,'SELECT COUNT(*) AS count FROM hcl_users')).count) throw fail(409,'La cuenta administradora ya está creada.');
        const id = randomUUID();
        await db.execute("INSERT INTO hcl_users(id,email,name,password_hash,role,must_change) VALUES(?,?,?,?,'admin',0)",[id,email,name,passwordHash]);
        return publicUser(await one(db,'SELECT * FROM hcl_users WHERE id=?',[id]));
      } finally { await db.query("SELECT RELEASE_LOCK('hcl-initial-admin')").catch(()=>{}); db.release(); }
    },
    async migrate() {
      const schema = (await readFile(new URL('./schema.sql',import.meta.url),'utf8'))+'\n'+(await readFile(new URL('./collaboration-schema.sql',import.meta.url),'utf8'));
      for (const sql of schema.split(/;\s*(?:\n|$)/).filter(sql=>sql.trim())) await pool.query(sql);
    },
    close:() => pool.end(),
    async createUser({email,name,passwordHash,role='member',mustChange=true}) {
      const id = randomUUID();
      try { await pool.execute('INSERT INTO hcl_users(id,email,name,password_hash,role,must_change) VALUES(?,?,?,?,?,?)',[id,email,name,passwordHash,role,mustChange?1:0]); }
      catch (error) { if (error.code==='ER_DUP_ENTRY') throw fail(409,'Ya existe una cuenta con ese correo.'); throw error; }
      return publicUser(await one(pool,'SELECT * FROM hcl_users WHERE id=?',[id]));
    },
    findUser:email => one(pool,'SELECT * FROM hcl_users WHERE email=?',[email]),
    async listUsers() { return Promise.all((await pool.execute('SELECT * FROM hcl_users ORDER BY created_at DESC'))[0].map(async row=>({...publicUser(row),storageUsed:await usage(pool,row.id),storageLimit:config.storageBytes}))); },
    async setUserActive(id,active) {return tx(async db=>{
      if(!active){const teams=(await db.execute("SELECT t.id FROM hcl_teams t JOIN hcl_team_members m ON m.team_id=t.id WHERE m.user_id=? AND m.role='admin' ORDER BY t.id FOR UPDATE",[id]))[0];for(const team of teams){const others=await one(db,"SELECT COUNT(*) AS n FROM hcl_team_members m JOIN hcl_users u ON u.id=m.user_id WHERE m.team_id=? AND m.role='admin' AND m.user_id<>? AND u.active=1",[team.id,id]);if(!Number(others.n))throw fail(400,'Asigna otro administrador activo a sus equipos antes de desactivar la cuenta.');}}
      const [result] = await db.execute("UPDATE hcl_users SET active=? WHERE id=? AND role<>'admin'",[active?1:0,id]);
      if (!result.affectedRows) throw fail(404,'Usuario no encontrado o cuenta administradora.');
      if (!active){await db.execute('DELETE FROM hcl_edit_locks WHERE user_id=?',[id]);await db.execute('DELETE FROM hcl_sessions WHERE user_id=?',[id]);}
    });},
    async resetPassword(id,passwordHash) {
      await tx(async db => {
        const [result] = await db.execute("UPDATE hcl_users SET password_hash=?,must_change=1 WHERE id=? AND role<>'admin'",[passwordHash,id]);
        if (!result.affectedRows) throw fail(404,'Usuario no encontrado o cuenta administradora.');
        await db.execute('DELETE FROM hcl_edit_locks WHERE user_id=?',[id]);await db.execute('DELETE FROM hcl_sessions WHERE user_id=?',[id]);
      });
    },
    async changePassword(userId,oldHash,newHash) {
      await tx(async db => {
        const [result] = await db.execute('UPDATE hcl_users SET password_hash=?,must_change=0 WHERE id=? AND password_hash=? AND active=1',[newHash,userId,oldHash]);
        if (!result.affectedRows) throw fail(409,'La contraseña ha cambiado. Vuelve a iniciar sesión.');
        await db.execute('DELETE FROM hcl_edit_locks WHERE user_id=?',[userId]);await db.execute('DELETE FROM hcl_sessions WHERE user_id=?',[userId]);
      });
    },
    async resetAdmin(email,passwordHash) {
      await tx(async db=>{
        const row=await one(db,"SELECT id FROM hcl_users WHERE email=? AND role='admin' FOR UPDATE",[email]);
        if(!row)throw fail(404,'Cuenta administradora no encontrada.');
        await db.execute('UPDATE hcl_users SET password_hash=?,must_change=0,active=1 WHERE id=?',[passwordHash,row.id]);
        await db.execute('DELETE FROM hcl_edit_locks WHERE user_id=?',[row.id]);await db.execute('DELETE FROM hcl_sessions WHERE user_id=?',[row.id]);
      });
    },
    async limitLogin(keys) {
      for (const [bucket,maximum] of keys) {
        await pool.execute(`INSERT INTO hcl_login_limits(bucket,attempts,expires_at) VALUES(?,1,DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 15 MINUTE))
          ON DUPLICATE KEY UPDATE attempts=IF(expires_at<UTC_TIMESTAMP(3),1,LEAST(attempts+1,10000)),
          expires_at=IF(expires_at<UTC_TIMESTAMP(3),DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 15 MINUTE),expires_at)`,[bucket]);
        if ((await one(pool,'SELECT attempts FROM hcl_login_limits WHERE bucket=?',[bucket])).attempts>maximum) throw fail(429,'Demasiados intentos. Espera 15 minutos antes de volver a intentarlo.');
      }
      await pool.execute('DELETE FROM hcl_login_limits WHERE expires_at<UTC_TIMESTAMP(3) LIMIT 100');
    },
    async createSession(userId,tokenHash,csrf,passwordHash) {
      await pool.execute('DELETE FROM hcl_sessions WHERE expires_at<UTC_TIMESTAMP(3) LIMIT 100');
      const [result]=await pool.execute(`INSERT INTO hcl_sessions(token_hash,user_id,csrf,expires_at)
        SELECT ?,id,?,DATE_ADD(UTC_TIMESTAMP(3),INTERVAL 7 DAY) FROM hcl_users WHERE id=? AND active=1 AND password_hash=?`,[tokenHash,csrf,userId,passwordHash]);
      if(!result.affectedRows)throw fail(401,'La cuenta ha cambiado. Vuelve a iniciar sesión.');
    },
    async session(tokenHash) {
      const row = await one(pool,`SELECT u.*,s.csrf FROM hcl_sessions s JOIN hcl_users u ON u.id=s.user_id
        WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP(3) AND u.active=1`,[tokenHash]);
      return row ? {user:publicUser(row),csrf:row.csrf} : null;
    },
    async deleteSession(tokenHash){await pool.execute('DELETE FROM hcl_edit_locks WHERE session_hash=?',[tokenHash]);await pool.execute('DELETE FROM hcl_sessions WHERE token_hash=?',[tokenHash]);},
    async listProjects(userId) {
      return collaboration.listProjects(userId);
    },
    getProject:async (userId,id) => documentRow(await owned(pool,userId,id)),
    createProject:(userId,doc) => tx(async db=>{ await ownerLock(db,userId); return insertProject(db,userId,doc); }),
    duplicateProject:(userId,id) => tx(async db=>{
      await ownerLock(db,userId); const doc = documentRow(await owned(db,userId,id));
      return insertProject(db,userId,{...doc,name:(doc.name+' · copia').slice(0,160)},'Copia del proyecto');
    }),
    async saveProject(userId,id,doc,revision,label,edit={}) {
      return tx(async db=>{
        await ownerLock(db,userId);
        const row = await owned(db,userId,id,true); collaboration.permission(row); await collaboration.assertLease(db,row,userId,edit.lockToken,edit.sessionHash); revisionCheck(row,revision);
            const changed = row.fingerprint !== fingerprint(doc);
        const latest = await one(db,'SELECT * FROM hcl_versions WHERE project_id=? ORDER BY sequence DESC LIMIT 1',[id]);
        const sameVersion = Boolean(latest && fingerprint(documentRow(latest)) === fingerprint(doc));
        const interval = config.historyIntervalMs || 300000;
        const remaining = latest ? Math.max(0, interval - (Date.now()-Date.parse(iso(latest.created_at)))) : 0;
        const takeSnapshot = label ? !(sameVersion && latest.label === label) : !sameVersion && remaining === 0;
        const oldDoc = documentRow(row);
        await reserve(db,row.owner_id,documentBytes(doc)-documentBytes(oldDoc)+(takeSnapshot?documentBytes(doc):0),id);
        const nextRevision = row.revision+(changed?1:0);
        if (changed) await db.execute(`UPDATE hcl_projects SET name=?,file_name=?,html=?,base_path=?,encoding=?,fingerprint=?,revision=?,updated_at=UTC_TIMESTAMP(3)
          WHERE id=? AND owner_id=?`,[doc.name,doc.fileName,doc.html,doc.basePath,doc.encoding,fingerprint(doc),nextRevision,id,row.owner_id]);
        if (takeSnapshot) await snapshot(db,id,{...doc,revision:nextRevision},label || 'Versión automática',userId,Boolean(label));
        if(takeSnapshot)await collaboration.audit(db,id,userId,label?'Versión con nombre':'Versión automática',label||'Cambios de HTML');
        if(changed&&['approved','review'].includes(row.status)){await db.execute("UPDATE hcl_project_meta SET status='draft',meta_revision=meta_revision+1 WHERE project_id=?",[id]);await collaboration.audit(db,id,userId,'Nuevo borrador','Se conserva la versión aprobada anterior.');}
        return {id,revision:nextRevision,updatedAt:iso((await owned(db,userId,id)).updated_at),versionSaved:takeSnapshot,versionUnchanged:sameVersion,nextVersionInMs:takeSnapshot?interval:remaining};
      });
    },
    async archiveProject(userId,id,revision,archived,edit={}) {
      return tx(async db=>{
        await ownerLock(db,userId); const row = await owned(db,userId,id,true); collaboration.permission(row); await collaboration.assertLease(db,row,userId,edit.lockToken,edit.sessionHash); revisionCheck(row,revision);
        await db.execute('UPDATE hcl_projects SET archived=?,revision=revision+1,updated_at=UTC_TIMESTAMP(3) WHERE id=? AND owner_id=?',[archived?1:0,id,row.owner_id]);
        await collaboration.audit(db,id,userId,archived?'Proyecto archivado':'Proyecto desarchivado');
        return documentRow(await owned(db,userId,id));
      });
    },
    async versions(userId,id,offset=0,cursor=null) {
      await owned(pool,userId,id);
      const [rows] = cursor===null
        ? await pool.execute('SELECT v.id,v.label,v.name,v.revision,v.created_at,v.sequence,vi.author_name,vi.protected,vi.approved FROM hcl_versions v LEFT JOIN hcl_version_info vi ON vi.version_id=v.id WHERE v.project_id=? ORDER BY v.sequence DESC LIMIT 50 OFFSET ?',[id,offset])
        : await pool.execute('SELECT v.id,v.label,v.name,v.revision,v.created_at,v.sequence,vi.author_name,vi.protected,vi.approved FROM hcl_versions v LEFT JOIN hcl_version_info vi ON vi.version_id=v.id WHERE v.project_id=? AND v.sequence<? ORDER BY v.sequence DESC LIMIT 50',[id,cursor]);
      return rows.map(row=>({id:row.id,label:row.label,name:row.name,revision:row.revision,createdAt:iso(row.created_at),cursor:String(row.sequence),author:row.author_name||'Autor anterior a equipos',protected:row.protected===null?true:Boolean(row.protected),approved:Boolean(row.approved)}));
    },
    async getVersion(userId,id,versionId) {
      await owned(pool,userId,id);
      const row = await one(pool,'SELECT v.*,vi.author_name,vi.protected,vi.approved FROM hcl_versions v LEFT JOIN hcl_version_info vi ON vi.version_id=v.id WHERE v.project_id=? AND v.id=?',[id,versionId]);
      if (!row) throw fail(404,'Versión no encontrada.');
      return documentRow(row);
    },
    async restoreVersion(userId,id,versionId,revision,edit={}) {
      return tx(async db=>{
        await ownerLock(db,userId); const row = await owned(db,userId,id,true); collaboration.permission(row); await collaboration.assertLease(db,row,userId,edit.lockToken,edit.sessionHash); revisionCheck(row,revision);
        const saved = await one(db,'SELECT * FROM hcl_versions WHERE project_id=? AND id=?',[id,versionId]);
        if (!saved) throw fail(404,'Versión no encontrada.');
        const current = documentRow(row), restored = documentRow(saved);
        await reserve(db,row.owner_id,documentBytes(restored)*2,id);
        await snapshot(db,id,current,'Antes de restaurar',userId);
        await db.execute(`UPDATE hcl_projects SET name=?,file_name=?,html=?,base_path=?,encoding=?,fingerprint=?,revision=revision+1,updated_at=UTC_TIMESTAMP(3)
          WHERE owner_id=? AND id=?`,[restored.name,restored.fileName,restored.html,restored.basePath,restored.encoding,fingerprint(restored),row.owner_id,id]);
        const result = documentRow(await owned(db,userId,id));
        await snapshot(db,id,result,('Restaurada: '+saved.label).slice(0,160),userId);
        await db.execute("UPDATE hcl_project_meta SET status='draft',meta_revision=meta_revision+1 WHERE project_id=?",[id]);
        await collaboration.audit(db,id,userId,'Versión restaurada',saved.label);
        return documentRow(await owned(db,userId,id));
      });
    },
    async storage(userId) {return collaboration.storage(userId);}
  };
}
