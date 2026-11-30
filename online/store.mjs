import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { digest, fail } from './security.mjs';

const iso = value => value ? new Date(String(value).replace(' ','T') + (String(value).endsWith('Z') ? '' : 'Z')).toISOString() : null;
const publicUser = row => ({id:row.id,email:row.email,name:row.name,role:row.role,active:Boolean(row.active),mustChange:Boolean(row.must_change),createdAt:iso(row.created_at)});
const documentRow = row => ({id:row.id,name:row.name,fileName:row.file_name,html:row.html,basePath:row.base_path,encoding:row.encoding,
  revision:row.revision,archived:Boolean(row.archived),updatedAt:iso(row.updated_at),createdAt:iso(row.created_at),label:row.label});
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
    const row = await one(db,'SELECT * FROM hcl_projects WHERE owner_id=? AND id=?' + (lock ? ' FOR UPDATE' : ''),[ownerId,id]);
    if (!row) throw fail(404,'Proyecto no encontrado.');
    return row;
  }
  async function ownerLock(db, userId) {
    const row = await one(db,'SELECT id FROM hcl_users WHERE id=? AND active=1 FOR UPDATE',[userId]);
    if (!row) throw fail(401,'La cuenta no está disponible.');
  }
  async function usage(db,userId) {
    const row = await one(db,`SELECT
      (SELECT COALESCE(SUM(OCTET_LENGTH(html)+OCTET_LENGTH(name)+OCTET_LENGTH(file_name)+OCTET_LENGTH(base_path)+OCTET_LENGTH(encoding)+256),0) FROM hcl_projects WHERE owner_id=?) +
      (SELECT COALESCE(SUM(v.byte_length),0) FROM hcl_versions v JOIN hcl_projects p ON p.id=v.project_id WHERE p.owner_id=?) AS used`,[userId,userId]);
    return Number(row.used);
  }
  async function reserve(db,userId,extra) {
    if (await usage(db,userId) + extra > config.storageBytes) throw fail(413,'Tu espacio de almacenamiento está lleno. Exporta tus proyectos y contacta con el administrador.');
  }
  async function snapshot(db,projectId,doc,label) {
    const id = randomUUID();
    await db.execute(`INSERT INTO hcl_versions(id,project_id,revision,label,name,file_name,html,base_path,encoding,byte_length)
      VALUES(?,?,?,?,?,?,?,?,?,?)`,[id,projectId,doc.revision,label,doc.name,doc.fileName,doc.html,doc.basePath,doc.encoding,documentBytes(doc)]);
    return id;
  }
  async function insertProject(db,userId,doc,label='Documento original') {
    await reserve(db,userId,documentBytes(doc)*2);
    const id = randomUUID();
    await db.execute(`INSERT INTO hcl_projects(id,owner_id,name,file_name,html,base_path,encoding,fingerprint)
      VALUES(?,?,?,?,?,?,?,?)`,[id,userId,doc.name,doc.fileName,doc.html,doc.basePath,doc.encoding,fingerprint(doc)]);
    await snapshot(db,id,{...doc,revision:1},label);
    return documentRow(await owned(db,userId,id));
  }
  function revisionCheck(row,revision) {
    if (!Number.isInteger(revision) || revision !== row.revision) throw fail(409,'El proyecto cambió en otra pestaña o equipo. Guarda tu trabajo como una copia o vuelve a abrir la versión del servidor.');
  }
  return {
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
      const schema = await readFile(new URL('./schema.sql',import.meta.url),'utf8');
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
    async listUsers() { return (await pool.execute('SELECT * FROM hcl_users ORDER BY created_at DESC'))[0].map(publicUser); },
    async setUserActive(id,active) {
      const [result] = await pool.execute("UPDATE hcl_users SET active=? WHERE id=? AND role<>'admin'",[active?1:0,id]);
      if (!result.affectedRows) throw fail(404,'Usuario no encontrado o cuenta administradora.');
      if (!active) await pool.execute('DELETE FROM hcl_sessions WHERE user_id=?',[id]);
    },
    async resetPassword(id,passwordHash) {
      await tx(async db => {
        const [result] = await db.execute("UPDATE hcl_users SET password_hash=?,must_change=1 WHERE id=? AND role<>'admin'",[passwordHash,id]);
        if (!result.affectedRows) throw fail(404,'Usuario no encontrado o cuenta administradora.');
        await db.execute('DELETE FROM hcl_sessions WHERE user_id=?',[id]);
      });
    },
    async changePassword(userId,oldHash,newHash) {
      await tx(async db => {
        const [result] = await db.execute('UPDATE hcl_users SET password_hash=?,must_change=0 WHERE id=? AND password_hash=? AND active=1',[newHash,userId,oldHash]);
        if (!result.affectedRows) throw fail(409,'La contraseña ha cambiado. Vuelve a iniciar sesión.');
        await db.execute('DELETE FROM hcl_sessions WHERE user_id=?',[userId]);
      });
    },
    async resetAdmin(email,passwordHash) {
      await tx(async db=>{
        const row=await one(db,"SELECT id FROM hcl_users WHERE email=? AND role='admin' FOR UPDATE",[email]);
        if(!row)throw fail(404,'Cuenta administradora no encontrada.');
        await db.execute('UPDATE hcl_users SET password_hash=?,must_change=0,active=1 WHERE id=?',[passwordHash,row.id]);
        await db.execute('DELETE FROM hcl_sessions WHERE user_id=?',[row.id]);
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
    deleteSession:tokenHash => pool.execute('DELETE FROM hcl_sessions WHERE token_hash=?',[tokenHash]),
    async listProjects(userId) {
      const [rows] = await pool.execute('SELECT id,name,file_name,revision,archived,created_at,updated_at FROM hcl_projects WHERE owner_id=? ORDER BY updated_at DESC',[userId]);
      return rows.map(row=>({id:row.id,name:row.name,fileName:row.file_name,revision:row.revision,archived:Boolean(row.archived),createdAt:iso(row.created_at),updatedAt:iso(row.updated_at)}));
    },
    getProject:async (userId,id) => documentRow(await owned(pool,userId,id)),
    createProject:(userId,doc) => tx(async db=>{ await ownerLock(db,userId); return insertProject(db,userId,doc); }),
    duplicateProject:(userId,id) => tx(async db=>{
      await ownerLock(db,userId); const doc = documentRow(await owned(db,userId,id));
      return insertProject(db,userId,{...doc,name:(doc.name+' · copia').slice(0,160)},'Copia del proyecto');
    }),
    async saveProject(userId,id,doc,revision,label) {
      return tx(async db=>{
        await ownerLock(db,userId);
        const row = await owned(db,userId,id,true); revisionCheck(row,revision);
            const changed = row.fingerprint !== fingerprint(doc);
        const latest = await one(db,'SELECT * FROM hcl_versions WHERE project_id=? ORDER BY sequence DESC LIMIT 1',[id]);
        const sameVersion = Boolean(latest && fingerprint(documentRow(latest)) === fingerprint(doc));
        const interval = config.historyIntervalMs || 300000;
        const remaining = latest ? Math.max(0, interval - (Date.now()-Date.parse(iso(latest.created_at)))) : 0;
        const takeSnapshot = label ? !(sameVersion && latest.label === label) : !sameVersion && remaining === 0;
        const oldDoc = documentRow(row);
        await reserve(db,userId,documentBytes(doc)-documentBytes(oldDoc)+(takeSnapshot?documentBytes(doc):0));
        const nextRevision = row.revision+(changed?1:0);
        if (changed) await db.execute(`UPDATE hcl_projects SET name=?,file_name=?,html=?,base_path=?,encoding=?,fingerprint=?,revision=?,updated_at=UTC_TIMESTAMP(3)
          WHERE id=? AND owner_id=?`,[doc.name,doc.fileName,doc.html,doc.basePath,doc.encoding,fingerprint(doc),nextRevision,id,userId]);
        if (takeSnapshot) await snapshot(db,id,{...doc,revision:nextRevision},label || 'Versión automática');
        return {id,revision:nextRevision,updatedAt:iso((await owned(db,userId,id)).updated_at),versionSaved:takeSnapshot,versionUnchanged:sameVersion,nextVersionInMs:takeSnapshot?interval:remaining};
      });
    },
    async archiveProject(userId,id,revision,archived) {
      return tx(async db=>{
        await ownerLock(db,userId); const row = await owned(db,userId,id,true); revisionCheck(row,revision);
        await db.execute('UPDATE hcl_projects SET archived=?,revision=revision+1,updated_at=UTC_TIMESTAMP(3) WHERE id=? AND owner_id=?',[archived?1:0,id,userId]);
        return documentRow(await owned(db,userId,id));
      });
    },
    async versions(userId,id,offset=0,cursor=null) {
      await owned(pool,userId,id);
      const [rows] = cursor===null
        ? await pool.execute('SELECT id,label,name,revision,created_at,sequence FROM hcl_versions WHERE project_id=? ORDER BY sequence DESC LIMIT 50 OFFSET ?',[id,offset])
        : await pool.execute('SELECT id,label,name,revision,created_at,sequence FROM hcl_versions WHERE project_id=? AND sequence<? ORDER BY sequence DESC LIMIT 50',[id,cursor]);
      return rows.map(row=>({id:row.id,label:row.label,name:row.name,revision:row.revision,createdAt:iso(row.created_at),cursor:String(row.sequence)}));
    },
    async getVersion(userId,id,versionId) {
      await owned(pool,userId,id);
      const row = await one(pool,'SELECT * FROM hcl_versions WHERE project_id=? AND id=?',[id,versionId]);
      if (!row) throw fail(404,'Versión no encontrada.');
      return documentRow(row);
    },
    async restoreVersion(userId,id,versionId,revision) {
      return tx(async db=>{
        await ownerLock(db,userId); const row = await owned(db,userId,id,true); revisionCheck(row,revision);
        const saved = await one(db,'SELECT * FROM hcl_versions WHERE project_id=? AND id=?',[id,versionId]);
        if (!saved) throw fail(404,'Versión no encontrada.');
        const current = documentRow(row), restored = documentRow(saved);
        await reserve(db,userId,documentBytes(restored)*2);
        await snapshot(db,id,current,'Antes de restaurar');
        await db.execute(`UPDATE hcl_projects SET name=?,file_name=?,html=?,base_path=?,encoding=?,fingerprint=?,revision=revision+1,updated_at=UTC_TIMESTAMP(3)
          WHERE owner_id=? AND id=?`,[restored.name,restored.fileName,restored.html,restored.basePath,restored.encoding,fingerprint(restored),userId,id]);
        const result = documentRow(await owned(db,userId,id));
        await snapshot(db,id,result,('Restaurada: '+saved.label).slice(0,160));
        return result;
      });
    },
    async storage(userId) {return {used:await usage(pool,userId),limit:config.storageBytes};}
  };
}
