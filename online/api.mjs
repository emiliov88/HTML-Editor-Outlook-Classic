import {collaborationRoute} from './collaboration-api.mjs';
import { timingSafeEqual } from 'node:crypto';
import { onlineConfig } from './config.mjs';
import { createMySqlStore } from './store.mjs';
import { opaqueToken,digest,hashPassword,verifyPassword,normalizedEmail,cleanName,validateDocument,fail } from './security.mjs';

const cookieName = 'hcl_session';
const sessionSeconds = 7*24*60*60;
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
export function createCloudApi(options = {}) {
  let config, configurationError, storePromise, closing;
  try { config = options.config || onlineConfig(); } catch (error) { configurationError=error; config={enabled:true}; }
  const getStore = () => {
    if (!storePromise) storePromise = (async()=>{
      const store = options.store || await createMySqlStore(config);
      if (config.autoMigrate) await store.migrate();
      return store;
    })().catch(error=>{storePromise=undefined;throw error;});
    return storePromise;
  };
  const cookie = (token,remove=false) => `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${remove?0:sessionSeconds}${config.secure?'; Secure':''}`;
  async function body(req,limit = 13*1024*1024) {
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw fail(415,'Se requiere application/json.');
    if (Number(req.headers['content-length'] || 0)>limit) throw fail(413,'El contenido supera el tamaño permitido.');
    const chunks=[];let size=0;
    for await (const chunk of req) {size+=chunk.length;if(size>limit)throw fail(413,'El contenido supera el tamaño permitido.');chunks.push(chunk);}
    try {const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!value||typeof value!=='object'||Array.isArray(value))throw Error();return value;} catch {throw fail(400,'Solicitud JSON no válida.');}
  }
  async function signIn(store,user,res,passwordHash) {
    const token=opaqueToken(),csrf=opaqueToken();
    await store.createSession(user.id,digest(token),csrf,passwordHash);
    res.setHeader('Set-Cookie',cookie(token));
    return {enabled:true,user,csrf,historyIntervalMs:config.historyIntervalMs || 300000};
  }
  async function handle(req,res,url,baseHeaders) {
    if (!url.pathname.startsWith('/api/cloud/')) return false;
    const headers={...baseHeaders,'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Cross-Origin-Resource-Policy':'same-origin'};
    const json=(status,value)=>{res.writeHead(status,headers);res.end(JSON.stringify(value));};
    try {
      if (url.pathname==='/api/cloud/session' && req.method==='GET' && !config.enabled) {json(200,{enabled:false});return true;}
      if (!config.enabled) throw fail(503,'El espacio online no está configurado.');
      if (configurationError) throw fail(503,'La configuración online está incompleta. Revisa las variables de entorno del servidor.');
      const mutating=!['GET','HEAD'].includes(req.method);
      if (mutating && (req.headers.origin!==config.origin || (req.headers['sec-fetch-site'] && !['same-origin','none'].includes(req.headers['sec-fetch-site'])))) throw fail(403,'La solicitud debe realizarse desde esta aplicación.');
      const store=await getStore();
      const token=req.headers.cookie?.split(';').map(value=>value.trim()).find(value=>value.startsWith(cookieName+'='))?.slice(cookieName.length+1);
      const tokenHash=token && /^[a-f\d]{64}$/.test(token)?digest(token):null;
      const session=tokenHash?await store.session(tokenHash):null;
      const path=url.pathname.slice('/api/cloud'.length);
      if (path==='/session' && req.method==='GET') {
        json(200,{enabled:true,...(session || {user:null}),historyIntervalMs:config.historyIntervalMs || 300000,setupRequired:!await store.hasUsers()});return true;
      }
      if ((path==='/login' || path==='/setup') && req.method==='POST') {
        const input=await body(req,4096);
        const email=normalizedEmail(input.email);
        const ip=req.socket.remoteAddress || 'unknown'; // Do not trust arbitrary forwarded headers.
        await store.limitLogin([[digest('ip:'+ip),100],[digest('account:'+email),10]]);
        let user,passwordHash;
        if (path==='/setup') {
          const configured=Buffer.from(digest(config.setupToken)),provided=Buffer.from(digest(String(input.setupToken || '')));
          if (config.setupToken.length<32 || !timingSafeEqual(configured,provided)) throw fail(403,'Clave de configuración no válida.');
          passwordHash=await hashPassword(input.password);
          user=await store.bootstrap({email,name:cleanName(input.name,'Administrador'),passwordHash});
        } else {
          const found=await store.findUser(email);
          const valid=await verifyPassword(input.password,found?.password_hash);
          if (!valid || !found?.active) throw fail(401,'Correo o contraseña incorrectos.');
          passwordHash=found.password_hash;
          user={id:found.id,email:found.email,name:found.name,role:found.role,active:true,mustChange:Boolean(found.must_change)};
        }
        json(200,await signIn(store,user,res,passwordHash));return true;
      }
      if (!session) throw fail(401,'Inicia sesión para acceder a tus proyectos.');
      if (mutating && req.headers['x-csrf-token']!==session.csrf) throw fail(403,'La sesión ha cambiado. Recarga la aplicación.');
      const user=session.user;
      if (path==='/logout' && req.method==='POST') {await store.deleteSession(tokenHash);res.setHeader('Set-Cookie',cookie('',true));json(200,{ok:true});return true;}
      if (path==='/password' && req.method==='POST') {
        const input=await body(req,4096),record=await store.findUser(user.email);
        if (!await verifyPassword(input.currentPassword,record?.password_hash)) throw fail(400,'La contraseña actual no es correcta.');
        const passwordHash=await hashPassword(input.password);
        await store.changePassword(user.id,record.password_hash,passwordHash);
        json(200,await signIn(store,{...user,mustChange:false},res,passwordHash));return true;
      }
      if (user.mustChange) throw fail(403,'Cambia tu contraseña temporal para empezar.');
      if (path==='/storage' && req.method==='GET') {json(200,await store.storage(user.id));return true;}
      if (path.startsWith('/users')) {
        if (user.role!=='admin') throw fail(403,'Esta acción requiere una cuenta administradora.');
        if (path==='/users' && req.method==='GET') {json(200,{users:await store.listUsers()});return true;}
        if (path==='/users' && req.method==='POST') {
          const input=await body(req,4096),temporaryPassword='Tmp-'+opaqueToken().slice(0,24);
          const created=await store.createUser({email:normalizedEmail(input.email),name:cleanName(input.name,'Usuario'),passwordHash:await hashPassword(temporaryPassword)});
          json(201,{user:created,temporaryPassword});return true;
        }
        const match=path.match(/^\/users\/([a-f\d-]{36})(\/reset)?$/i);
        if (match && uuid.test(match[1]) && match[1]!==user.id) {
          if (match[2] && req.method==='POST') {
            const temporaryPassword='Tmp-'+opaqueToken().slice(0,24);
            await store.resetPassword(match[1],await hashPassword(temporaryPassword));json(200,{temporaryPassword});return true;
          }
          if (!match[2] && req.method==='PATCH') {
            const input=await body(req,1024);if(typeof input.active!=='boolean')throw fail(400,'Estado de cuenta no válido.');
            await store.setUserActive(match[1],input.active);json(200,{ok:true});return true;
          }
        }
      }
      if(await collaborationRoute({path,req,url,store,user,sessionHash:tokenHash,body,json,res,headers}))return true;
      if (path==='/projects') {
        if(req.method==='GET'){json(200,{projects:await store.listProjects(user.id)});return true;}
        if(req.method==='POST'){json(201,await store.createProject(user.id,validateDocument(await body(req))));return true;}
      }
      const match=path.match(/^\/projects\/([a-f\d-]{36})(?:\/(duplicate|versions|export)(?:\/([a-f\d-]{36})(\/restore)?)?)?$/i);
      if (!match || !uuid.test(match[1])) throw fail(404,'Ruta no encontrada.');
      const [,id,action,versionId,restore]=match;
      if (!action) {
        if(req.method==='DELETE'){json(200,await store.collaboration.deleteProject(user.id,id,await body(req,4096)));return true;}
        if(req.method==='GET'){json(200,await store.getProject(user.id,id));return true;}
        if(req.method==='PUT'){
          const input=await body(req);const label=input.label===undefined?undefined:cleanName(input.label,'Punto de restauración');
          json(200,await store.saveProject(user.id,id,validateDocument(input),input.revision,label,{lockToken:input.lockToken,sessionHash:tokenHash}));return true;
        }
        if(req.method==='PATCH'){
          const input=await body(req,1024);if(typeof input.archived!=='boolean')throw fail(400,'Estado del proyecto no válido.');
          json(200,await store.archiveProject(user.id,id,input.revision,input.archived,{lockToken:input.lockToken,sessionHash:tokenHash}));return true;
        }
      }
      if(action==='duplicate' && !versionId && req.method==='POST'){json(201,await store.duplicateProject(user.id,id));return true;}
      if(action==='versions'){
        if(!versionId && req.method==='GET'){
          const offset=Number(url.searchParams.get('offset') || 0);
          if(!Number.isSafeInteger(offset)||offset<0)throw fail(400,'Paginación no válida.');
          json(200,{versions:await store.versions(user.id,id,offset)});return true;
        }
        if(versionId && uuid.test(versionId)){
          if(!restore && req.method==='GET'){json(200,await store.getVersion(user.id,id,versionId));return true;}
          if(restore && req.method==='POST'){
            const input=await body(req,1024);json(200,await store.restoreVersion(user.id,id,versionId,input.revision,{lockToken:input.lockToken,sessionHash:tokenHash}));return true;
          }
        }
      }
      if(action==='export' && !versionId && req.method==='GET'){
        const project=await store.getProject(user.id,id);
        // Stream one version at a time; exports do not load the whole library into memory.
        res.writeHead(200,{...headers,'Content-Disposition':`attachment; filename="proyecto-${id}.json"`});
        const write=async value=>{
          if(res.destroyed)throw fail(499,'Descarga interrumpida.');
          if(!res.write(value))await new Promise((resolve,reject)=>{
            const cleanup=()=>{res.off('drain',drained);res.off('close',closed);res.off('error',closed);};
            const drained=()=>{cleanup();resolve();};
            const closed=()=>{cleanup();reject(fail(499,'Descarga interrumpida.'));};
            res.once('drain',drained);res.once('close',closed);res.once('error',closed);
          });
        };
        await write(JSON.stringify({format:'classic-lab-project',version:1,exportedAt:new Date().toISOString(),project}).slice(0,-1)+',"versions":[');
        let first=true,cursor=null;
        while(true){
          const list=await store.versions(user.id,id,0,cursor);if(!list.length)break;
          for(const item of list){const saved=await store.getVersion(user.id,id,item.id);await write((first?'':',')+JSON.stringify(saved));first=false;}
          cursor=list.at(-1).cursor;if(list.length<50)break;
        }
        const context=await store.collaboration.backupDetails(user.id,id);res.end('],\"collaboration\":'+JSON.stringify(context)+'}');return true;
      }
      throw fail(405,'Método no permitido.');
    } catch(error) {
      if(res.headersSent){res.destroy();return true;}
      const status=error.status || 503;
      if(error.code==='ER_NO_SUCH_TABLE')error.message='Falta actualizar MySQL. Ejecuta npm run db:migrate o activa DB_AUTO_MIGRATE=true durante un despliegue.';
      if(!error.status) console.error('Servicio de proyectos:',error.code || error.name);
      json(status,{error:error.status||error.code==='ER_NO_SUCH_TABLE'?error.message:'No se pudo acceder al almacenamiento. Tu trabajo sigue en el editor; vuelve a intentar el guardado.'});
    }
    return true;
  }
  return {handle,close(){return closing ||= (async()=>{if(storePromise){const store=await storePromise.catch(()=>null);await store?.close();}})();}};
}
