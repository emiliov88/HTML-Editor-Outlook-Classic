import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {createMySqlStore} from '../online/store.mjs';
import {createCloudApi} from '../online/api.mjs';
import {createServer} from '../server-core.mjs';
import {hashPassword} from '../online/security.mjs';

test('MySQL: traspasos confirmados, actualización, recuperación y exclusión mutua',{skip:process.env.TEST_MYSQL!=='1'},async t=>{
 const mysql=await import('mysql2/promise'),database='hcl_test_'+randomUUID().replaceAll('-','');
 const connection={host:process.env.TEST_DB_HOST||'127.0.0.1',port:Number(process.env.TEST_DB_PORT||13367),user:process.env.TEST_DB_USER||'root',password:process.env.TEST_DB_PASSWORD||'',charset:'utf8mb4',dateStrings:true,timezone:'Z'};
 const admin=await mysql.createConnection(connection);await admin.query('CREATE DATABASE `'+database+'` CHARACTER SET utf8mb4');
 const config={enabled:true,origin:'',secure:false,storageBytes:20*1048576,setupToken:'handoff-test-token-at-least-32-characters',database:{...connection,database}},store=await createMySqlStore(config);await store.migrate();await store.migrate();
 const cloud=createCloudApi({config,store}),server=createServer({cloudApi:cloud,outlookBridge:{available:async()=>false}});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));config.origin='http://127.0.0.1:'+server.address().port;
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));await cloud.close();await admin.query('DROP DATABASE `'+database+'`');await admin.end();});
 async function request(path,session,method='GET',body){const response=await fetch(config.origin+'/api/cloud'+path,{method,headers:{Origin:config.origin,...(session?{Cookie:session.cookie,'X-CSRF-Token':session.csrf}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:response.status,body:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};}
 async function ok(path,session,method='GET',body,status=200){const result=await request(path,session,method,body);assert.equal(result.status,status,JSON.stringify(result.body));return result.body;}
 const setup=await request('/setup',null,'POST',{setupToken:config.setupToken,email:'root@example.test',name:'Ana',password:'Handoff-root-password-123'}),root={...setup.body,cookie:setup.cookie};assert.equal(setup.status,200);
 const users={};for(const [email,name] of [['editor','Pedro'],['reader','Lector']]){await store.createUser({email:email+'@example.test',name,passwordHash:await hashPassword('Handoff-user-password-123'),mustChange:false});const r=await request('/login',null,'POST',{email:email+'@example.test',password:'Handoff-user-password-123'});users[email]={...r.body,cookie:r.cookie};}
 const team=await ok('/teams',root,'POST',{name:'Marketing'},201);for(const role of ['editor','reader'])await ok('/teams/'+team.id+'/members',root,'PUT',{email:role+'@example.test',role});
 let p=await ok('/projects',root,'POST',{name:'Documento',html:'<p>Original</p>',fileName:'doc.html'},201),route='/projects/'+p.id;
 p=await ok(route+'/share',root,'POST',{teamId:team.id,revision:p.revision});let owner=root,token=(await ok(route+'/lock',root,'POST',{})).token,previousAttempt;
 const lock=(session,action,body={})=>ok(route+'/lock',session,'POST',{action,...body});
 const attempt=()=>({id:randomUUID(),newToken:randomBytes(32).toString('hex')});
 const expireGrace=id=>admin.query('UPDATE `'+database+'`.hcl_edit_handoffs SET ready_after=DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 1 SECOND) WHERE id=?',[id]);
 await t.test('la confirmación observa un propietario concreto y una sola solicitud puede estar activa',async()=>{
  const state=await lock(users.editor,'inspect');assert.equal(state.lock.holder,'Ana');assert.equal(state.lock.mine,false);assert.equal('token_hash' in state.lock,false);assert.equal('html' in state,false);
  const a=attempt();assert.equal((await request(route+'/lock',users.reader,'POST',{action:'handoff-request',...a,expectedKey:state.lock.key})).status,403);
  assert.equal((await request(route+'/lock',users.editor,'POST',{action:'handoff-request',...a,expectedKey:null})).status,409);
  await lock(users.editor,'handoff-request',{...a,expectedKey:state.lock.key});
  assert.equal((await request(route+'/lock',root,'POST',{action:'handoff-request',...attempt(),expectedKey:state.lock.key})).status,409);
  assert.equal((await lock(root,'inspect',{token})).handoff.forHolder,true);
  assert.equal((await lock(users.editor,'handoff-complete',a)).phase,'waiting');
  await lock(users.editor,'handoff-cancel',{id:a.id});assert.equal((await lock(root,'inspect',{token})).handoff,null);assert.equal((await lock(root,'inspect',{token})).lock.mine,true);
 });
 await t.test('guarda la sesión anterior, crea recuperación, entrega el documento actualizado y avisa al antiguo editor',async()=>{
  const state=await lock(users.editor,'inspect'),a=attempt();await lock(users.editor,'handoff-request',{...a,expectedKey:state.lock.key});
  p=await ok(route,root);await ok(route,root,'PUT',{...p,html:'<p>Último cambio de Ana</p>',lockToken:token});p=await ok(route,root);
  assert.equal((await request(route+'/lock',users.editor,'POST',{action:'handoff-ack',id:a.id,token,saved:true,revision:p.revision})).status,423);
  await lock(root,'handoff-ack',{id:a.id,token,saved:true,revision:p.revision});const result=await lock(users.editor,'handoff-complete',a);
  assert.equal(result.project.html,p.html);assert.equal(result.phase,'completed');assert.equal(result.recoveryNeeded,false);
  assert.equal((await lock(users.editor,'handoff-complete',a)).token,a.newToken);assert.equal((await lock(users.editor,'handoff-request',{...a,expectedKey:state.lock.key})).phase,'completed');
  const previous=await lock(root,'inspect',{token});assert.equal(previous.lock.holder,'Pedro');assert.equal(previous.lock.mine,false);assert.equal(previous.lost.newOwner,'Pedro');assert.equal(previous.lost.recoveryNeeded,false);
  assert.equal((await lock(users.reader,'inspect')).lost,null);
  assert.equal((await request(route,root,'PUT',{...p,html:'<p>Obsoleto</p>',lockToken:token})).status,423);
  const versions=(await ok(route+'/versions',root)).versions;assert.ok(versions.some(v=>v.label==='Antes del traspaso de edición'&&v.protected));
  owner=users.editor;token=a.newToken;previousAttempt=a;
 });
 await t.test('si no se confirma el guardado se usa el último HTML del servidor y queda registrada la recuperación pendiente',async()=>{
  const s=await lock(root,'inspect'),a=attempt();await lock(root,'handoff-request',{...a,expectedKey:s.lock.key});
  assert.equal((await lock(owner,'handoff-complete',previousAttempt)).phase,'completed');
  await lock(owner,'handoff-ack',{id:a.id,token,saved:false,revision:p.revision});const r=await lock(root,'handoff-complete',a);assert.equal(r.recoveryNeeded,true);assert.equal(r.project.html,p.html);
  assert.equal((await lock(owner,'inspect',{token})).lost.recoveryNeeded,true);owner=root;token=a.newToken;
 });
 await t.test('la sesión desconectada no impide el traspaso después del plazo, y su token deja de servir',async()=>{
  const a=attempt(),s=await lock(users.editor,'inspect');await lock(users.editor,'handoff-request',{...a,expectedKey:s.lock.key});assert.equal((await lock(users.editor,'handoff-complete',a)).phase,'waiting');
  await expireGrace(a.id);const r=await lock(users.editor,'handoff-complete',a);assert.equal(r.phase,'completed');assert.equal(r.recoveryNeeded,true);assert.equal(r.project.html,p.html);
  assert.equal((await request(route+'/lock',owner,'POST',{action:'renew',token})).status,423);owner=users.editor;token=a.newToken;
 });
 await t.test('una confirmación antigua no arrebata un turno nuevo y un traspaso pendiente bloquea adquisiciones paralelas',async()=>{
  const old=await lock(root,'inspect');await lock(owner,'release',{token});const a=attempt();
  assert.equal((await request(route+'/lock',root,'POST',{action:'handoff-request',...a,expectedKey:old.lock.key})).status,409);
  await lock(root,'handoff-request',{...a,expectedKey:null});assert.equal((await request(route+'/lock',users.editor,'POST',{action:'acquire'})).status,423);
  const r=await lock(root,'handoff-complete',a);assert.equal(r.phase,'completed');assert.equal(r.recoveryNeeded,false);owner=root;token=a.newToken;
 });
 await t.test('si falta cuota para la recuperación se cancela sin quitar la edición anterior ni modificar el HTML',async()=>{
  p=await ok(route,root);await ok(route,root,'PUT',{...p,html:p.html.replace('Ana','Eva'),lockToken:token});p=await ok(route,root);
  const usage=(await ok('/teams/'+team.id,root)).used;await admin.query('UPDATE `'+database+'`.hcl_teams SET storage_limit=? WHERE id=?',[usage,team.id]);
  const a=attempt(),s=await lock(users.editor,'inspect');await lock(users.editor,'handoff-request',{...a,expectedKey:s.lock.key});await lock(root,'handoff-ack',{id:a.id,token,saved:true,revision:p.revision});
  const result=await lock(users.editor,'handoff-complete',a);assert.equal(result.phase,'cancelled');assert.match(result.error,/espacio/);assert.equal((await lock(root,'inspect',{token})).lock.mine,true);assert.equal((await ok(route,root)).html,p.html);
  const activity=(await ok(route+'/activity',root)).activity;assert.ok(activity.some(a=>a.action==='Edición tomada'&&a.detail.includes('Pedro')));
 });
});
