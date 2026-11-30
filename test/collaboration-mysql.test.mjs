import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createMySqlStore} from '../online/store.mjs';
import {createCloudApi} from '../online/api.mjs';
import {createServer} from '../server-core.mjs';
import {hashPassword} from '../online/security.mjs';

test('MySQL: equipos, permisos, edición exclusiva, revisión, comentarios y administración',{skip:process.env.TEST_MYSQL!=='1'},async t=>{
 const mysql=await import('mysql2/promise'),database='hcl_test_'+randomUUID().replaceAll('-','');
 const connection={host:process.env.TEST_DB_HOST||'127.0.0.1',port:Number(process.env.TEST_DB_PORT||13367),user:process.env.TEST_DB_USER||'root',password:process.env.TEST_DB_PASSWORD||'',charset:'utf8mb4',dateStrings:true,timezone:'Z'};
 const admin=await mysql.createConnection(connection);await admin.query('CREATE DATABASE `'+database+'` CHARACTER SET utf8mb4');
 const config={enabled:true,origin:'',secure:false,storageBytes:20*1048576,historyIntervalMs:60000,setupToken:'test-team-setup-token-at-least-32-characters',database:{...connection,database}},store=await createMySqlStore(config);
 await store.migrate();await store.migrate();const cloud=createCloudApi({config,store}),server=createServer({cloudApi:cloud,outlookBridge:{available:async()=>false}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));config.origin='http://127.0.0.1:'+server.address().port;
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));await cloud.close();await admin.query('DROP DATABASE `'+database+'`');await admin.end();});
 async function request(path,{method='GET',body,session,csrf=session?.csrf}={}){const r=await fetch(config.origin+'/api/cloud'+path,{method,headers:{Origin:config.origin,...(session?{Cookie:session.cookie}:{}),...(csrf?{'X-CSRF-Token':csrf}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};}
 const ok=async(path,session,method='GET',body,expected=200)=>{const result=await request(path,{method,body,session});assert.equal(result.status,expected,JSON.stringify(result.body));return result.body;};
 const setup=await request('/setup',{method:'POST',body:{setupToken:config.setupToken,email:'root@example.test',name:'Root',password:'Test-root-password-123'}}),root={...setup.body,cookie:setup.cookie};assert.equal(setup.status,200);
 const users={};for(const role of ['editor','reviewer','reader','outsider']){await store.createUser({email:role+'@example.test',name:role,passwordHash:await hashPassword('Test-member-password-123'),mustChange:false});const r=await request('/login',{method:'POST',body:{email:role+'@example.test',password:'Test-member-password-123'}});users[role]={...r.body,cookie:r.cookie};}
 const team=await ok('/teams',root,'POST',{name:'Marketing'},201);for(const role of ['editor','reviewer','reader'])await ok('/teams/'+team.id+'/members',root,'PUT',{email:role+'@example.test',role});
 let project=await ok('/projects',root,'POST',{name:'Campaña',fileName:'campaign.html',html:'<h1>Campaña</h1><p>Original</p>'},201);const id=project.id,route='/projects/'+id;
 await t.test('migrar conserva proyectos existentes y trata las versiones sin autoría como históricas protegidas',async()=>{await admin.query('DELETE FROM `'+database+'`.hcl_version_info WHERE version_id IN (SELECT id FROM `'+database+'`.hcl_versions WHERE project_id=?)',[id]);await store.migrate();assert.equal((await ok(route,root)).html,project.html);const list=(await ok(route+'/versions',root)).versions;assert.equal(list[0].protected,true);assert.match(list[0].author,/anterior/);});
 await t.test('la privacidad original y los límites de equipo se aplican en el servidor',async()=>{
  assert.equal((await request(route,{session:users.editor})).status,404);assert.equal((await request('/teams/'+team.id,{session:users.outsider})).status,404);
  assert.equal((await request('/teams/'+team.id+'/members',{method:'PUT',session:users.editor,body:{email:'outsider@example.test',role:'admin'}})).status,403);
  project=await ok(route+'/share',root,'POST',{teamId:team.id,revision:project.revision});assert.equal(project.teamId,team.id);
  assert.equal((await ok('/storage',root)).used,0);assert.ok((await ok('/teams/'+team.id,root)).used>0);
  assert.equal((await request(route,{session:users.outsider})).status,404);assert.equal((await ok(route,users.reader)).role,'reader');
  assert.equal((await request(route,{method:'PUT',session:users.reader,body:{...project,revision:project.revision}})).status,403);
  assert.equal((await request(route,{method:'PUT',session:users.editor,body:{...project,revision:project.revision}})).status,423);
 });
 let editorLock;
 await t.test('solo una persona obtiene edición; otro cliente y tokens falsos no pueden guardar',async()=>{
  const outcomes=await Promise.all([request(route+'/lock',{method:'POST',session:root,body:{}}),request(route+'/lock',{method:'POST',session:users.editor,body:{}})]);assert.deepEqual(outcomes.map(r=>r.status).sort(),[200,423]);
  const winner=outcomes[0].status===200?root:users.editor,token=outcomes.find(r=>r.status===200).body.token;await ok(route+'/lock',winner,'POST',{action:'release',token});
  editorLock=await ok(route+'/lock',users.editor,'POST',{});
  assert.equal((await request(route,{method:'PUT',session:users.editor,body:{...project,html:'<p>Mal</p>',lockToken:'wrong'}})).status,423);
  const result=await ok(route,users.editor,'PUT',{...project,html:'<p>Cambio del editor</p>',lockToken:editorLock.token,label:'Cambio revisable'});project=await ok(route,root);assert.equal(result.revision,project.revision);assert.equal(project.html,'<p>Cambio del editor</p>');
  const versions=await ok(route+'/versions',users.reader);assert.equal(versions.versions[0].author,'editor');
  assert.equal((await request(route+'/lock',{method:'POST',session:users.reviewer,body:{}})).status,403);
  await ok(route+'/lock',users.editor,'POST',{action:'release',token:'wrong'});assert.equal((await request(route+'/lock',{method:'POST',session:root,body:{}})).status,423);
  await admin.query('UPDATE `'+database+'`.hcl_edit_locks SET expires_at=DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 1 SECOND) WHERE project_id=?',[id]);
  assert.equal((await request(route,{method:'PUT',session:users.editor,body:{...project,lockToken:editorLock.token}})).status,423);
  editorLock=await ok(route+'/lock',users.editor,'POST',{});await ok(route+'/lock',root,'POST',{action:'force'});
  assert.equal((await request(route+'/lock',{method:'POST',session:users.editor,body:{action:'renew',token:editorLock.token}})).status,423);
 });
 let rootLock,approvedId,commentId;
 await t.test('responsables, flujo de revisión y versión aprobada permanecen separados del borrador',async()=>{
  rootLock=await ok(route+'/lock',root,'POST',{});let p=await ok(route,root);
  const input={metaRevision:p.metaRevision,folder:'Campañas/Invierno',tags:'Portugal, Webinar',assigneeId:users.editor.user.id,reviewerId:users.reviewer.user.id,dueDate:'2026-12-20',lockToken:rootLock.token};
  p=await ok(route+'/metadata',root,'PATCH',input);assert.equal(p.folder,input.folder);
  assert.equal((await request(route+'/metadata',{method:'PATCH',session:root,body:{...input,metaRevision:p.metaRevision,dueDate:'2026-02-31'}})).status,400);
  assert.equal((await request(route+'/metadata',{method:'PATCH',session:root,body:input})).status,409);
  p=await ok(route+'/workflow',root,'POST',{revision:p.revision,metaRevision:p.metaRevision,status:'review',reason:'Revisar contenido',lockToken:rootLock.token});
  assert.equal((await request(route+'/workflow',{method:'POST',session:users.reviewer,body:{revision:p.revision,metaRevision:p.metaRevision,status:'approved'}})).status,423);
  await ok(route+'/lock',root,'POST',{action:'release',token:rootLock.token});
  p=await ok(route+'/workflow',users.reviewer,'POST',{revision:p.revision,metaRevision:p.metaRevision,status:'approved',reason:'Validado'});approvedId=p.approvedVersion;assert.ok(approvedId);
  const saved=await ok(route+'/versions/'+approvedId,users.reader);assert.equal(saved.html,p.html);assert.equal(saved.author,'reviewer');assert.equal(saved.approved,true);
  editorLock=await ok(route+'/lock',users.editor,'POST',{});await ok(route,users.editor,'PUT',{...p,html:'<p>Nuevo borrador</p>',lockToken:editorLock.token});p=await ok(route,root);assert.equal(p.status,'draft');assert.equal(p.approvedVersion,approvedId);assert.equal((await ok(route+'/versions/'+approvedId,root)).html,saved.html);
  await ok(route+'/lock',users.editor,'POST',{action:'release',token:editorLock.token});
 });
 await t.test('comentarios ligados a versiones, menciones y permisos de lectura',async()=>{
  assert.equal((await request(route+'/comments',{method:'POST',session:users.reader,body:{versionId:approvedId,body:'No permitido'}})).status,403);
  const bad=await request(route+'/comments',{method:'POST',session:users.reviewer,body:{versionId:approvedId,body:'No debe guardarse',mentions:[users.outsider.user.id]}});assert.equal(bad.status,400);
  const comment=await ok(route+'/comments',users.reviewer,'POST',{versionId:approvedId,body:'Revisar CTA',anchorText:'<p> Cambio del editor',anchorStart:0,mentions:[users.editor.user.id]},201);commentId=comment.id;
  let data=await ok(route+'/collaboration',users.reader);assert.equal(data.comments.length,1);assert.equal(data.comments[0].versionId,approvedId);
  await ok(route+'/comments/'+commentId,users.editor,'PATCH',{resolved:true});data=await ok(route+'/collaboration',root);assert.equal(data.comments[0].resolved,true);
  const notifications=await ok('/notifications',users.editor);assert.ok(notifications.unread>0);assert.ok(notifications.items.some(n=>n.message.includes('Revisar CTA')));await ok('/notifications',users.editor,'PATCH',{});assert.equal((await ok('/notifications',users.editor)).unread,0);
 });
 await t.test('permisos por proyecto revocan la edición; las copias completas incluyen contexto y autoría',async()=>{
  rootLock=await ok(route+'/lock',root,'POST',{});await ok(route+'/access',root,'PUT',{userId:users.editor.user.id,role:'reader',lockToken:rootLock.token});
  assert.equal((await ok(route,users.editor)).role,'reader');assert.equal((await request(route+'/lock',{method:'POST',session:users.editor,body:{}})).status,403);
  await ok(route+'/lock',root,'POST',{action:'release',token:rootLock.token});assert.equal((await request(route+'/lock',{method:'POST',session:users.editor,body:{}})).status,403);
  const backup=await ok('/backup?team='+team.id,root);assert.equal(backup.format,'classic-lab-backup');assert.equal(backup.projects[0].project.id,id);assert.ok(backup.projects[0].versions.some(v=>v.id===approvedId));assert.equal(backup.projects[0].comments.length,1);assert.ok(backup.projects[0].activity.some(a=>a.action==='Comentario'));
  const restored=await store.collaboration.restoreBackup(root.user.id,backup);assert.equal(restored.ids.length,1);assert.notEqual(restored.ids[0],id);const recovered=await ok('/projects/'+restored.ids[0],root);assert.equal(recovered.teamId,null);assert.equal(recovered.html,backup.projects[0].project.html);assert.ok(recovered.approvedVersion);const recoveredComments=await ok('/projects/'+restored.ids[0]+'/collaboration',root);assert.equal(recoveredComments.comments[0].body,'Revisar CTA');assert.equal(recoveredComments.comments[0].author,'reviewer');assert.equal((await ok('/projects/'+restored.ids[0]+'/versions/'+recovered.approvedVersion,root)).author,'reviewer');
  const count=(await ok('/projects',root)).projects.length;config.storageBytes=1;await assert.rejects(()=>store.collaboration.restoreBackup(root.user.id,backup),error=>error.status===413);config.storageBytes=20*1048576;assert.equal((await ok('/projects',root)).projects.length,count);
  assert.equal((await request('/backup?team='+team.id,{session:users.reader})).status,403);assert.equal((await ok('/backup',users.reader)).projects.length,0);
  assert.ok((await ok(route+'/activity',users.reader)).activity.some(a=>a.actor==='reviewer'));
 });
 await t.test('reducir la cuota compartida no borra datos; rechaza nuevos guardados mientras se supera',async()=>{
  rootLock=await ok(route+'/lock',root,'POST',{});const large='<p>'+('x'.repeat(1200000))+'</p>';
  for(let i=0;i<9;i++){await admin.query('UPDATE `'+database+'`.hcl_versions SET created_at=DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 5 MINUTE) WHERE project_id=?',[id]);const p=await ok(route,root);await ok(route,root,'PUT',{...p,html:large+i,lockToken:rootLock.token});}
  await ok('/teams/'+team.id,root,'PATCH',{name:'Marketing',storageMB:10});const storage=await ok('/teams/'+team.id,root);assert.ok(storage.used>storage.limit);const before=await ok(route,root),count=(await ok(route+'/versions',root)).versions.length;assert.equal((await request(route,{method:'PUT',session:root,body:{...before,lockToken:rootLock.token}})).status,413);assert.equal((await ok(route,root)).html,before.html);assert.equal((await ok(route+'/versions',root)).versions.length,count);
  await ok('/teams/'+team.id,root,'PATCH',{name:'Marketing',storageMB:20});await ok(route+'/lock',root,'POST',{action:'release',token:rootLock.token});
 });
 await t.test('limpieza conserva aprobaciones y comentarios; eliminar exige nombre exacto y edición libre',async()=>{
  rootLock=await ok(route+'/lock',root,'POST',{});let commented;
  for(let i=0;i<4;i++){await admin.query('UPDATE `'+database+'`.hcl_versions SET created_at=DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 5 MINUTE) WHERE project_id=?',[id]);const p=await ok(route,root);await ok(route,root,'PUT',{...p,html:'<p>Automática '+i+'</p>',lockToken:rootLock.token});if(i===0){commented=(await ok(route+'/versions',root)).versions[0].id;await ok(route+'/comments',users.reviewer,'POST',{versionId:commented,body:'Conservar este contexto'},201);}}
  const cleanup=await ok(route+'/cleanup',root,'POST',{keep:1,lockToken:rootLock.token});assert.ok(cleanup.removed>0);assert.equal((await ok(route+'/versions/'+approvedId,root)).approved,true);assert.equal((await ok(route+'/versions/'+commented,root)).id,commented);
  assert.equal((await request(route+'/protect/'+approvedId,{method:'PATCH',session:root,body:{protected:false,lockToken:rootLock.token}})).status,400);
  project=await ok(route,root);assert.equal((await request(route,{method:'DELETE',session:root,body:{confirmName:project.name,revision:project.revision}})).status,423);
  project=await ok(route,root,'PATCH',{archived:true,revision:project.revision,lockToken:rootLock.token});assert.equal((await request(route,{method:'DELETE',session:root,body:{confirmName:project.name,revision:project.revision}})).status,423);
  await ok(route+'/lock',root,'POST',{action:'release',token:rootLock.token});assert.equal((await request(route,{method:'DELETE',session:root,body:{confirmName:'wrong',revision:project.revision}})).status,400);
  await ok(route,root,'DELETE',{confirmName:project.name,revision:project.revision});assert.equal((await request(route,{session:root})).status,404);assert.equal((await ok('/teams/'+team.id,root)).used,0);
 });
 await t.test('elimina directamente un proyecto activo con autorización, nombre exacto y revisión vigente',async()=>{
  const active=await ok('/projects',root,'POST',{name:'Eliminar activo',fileName:'activo.html',html:'<p>Activo</p>'},201),path='/projects/'+active.id;
  assert.equal(active.archived,false);assert.equal((await request(path,{method:'DELETE',session:users.reader,body:{confirmName:active.name,revision:active.revision}})).status,404);
  assert.equal((await request(path,{method:'DELETE',session:root,body:{confirmName:'nombre incorrecto',revision:active.revision}})).status,400);
  assert.equal((await request(path,{method:'DELETE',session:root,body:{confirmName:active.name,revision:active.revision+1}})).status,409);
  await ok(path,root,'DELETE',{confirmName:active.name,revision:active.revision});assert.equal((await request(path,{session:root})).status,404);
 });
 await t.test('un equipo siempre conserva un administrador y no se borran datos al reducir cuotas',async()=>{
  assert.equal((await request('/teams/'+team.id+'/members',{method:'PUT',session:root,body:{email:'root@example.test',role:null}})).status,400);
  await ok('/teams/'+team.id,root,'PATCH',{name:'Marketing',storageMB:10});assert.equal((await ok('/teams/'+team.id,root)).limit,10*1048576);
  const personalTeam=await ok('/teams',users.editor,'POST',{name:'Equipo personal'},201);assert.equal((await request('/users/'+users.editor.user.id,{method:'PATCH',session:root,body:{active:false}})).status,400);await ok('/teams/'+personalTeam.id+'/members',users.editor,'PUT',{email:'root@example.test',role:'admin'});await ok('/users/'+users.editor.user.id,root,'PATCH',{active:false});
 });
});
