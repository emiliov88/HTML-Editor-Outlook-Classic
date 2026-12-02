import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createMySqlStore} from '../online/store.mjs';
import {createCloudApi} from '../online/api.mjs';
import {createServer} from '../server-core.mjs';

test('MySQL: cuentas privadas, sesiones, versiones y control de concurrencia',{skip:process.env.TEST_MYSQL!=='1'},async t=>{
  const mysql=await import('mysql2/promise');
  const database='hcl_test_'+randomUUID().replaceAll('-','');
  assert.match(database,/^hcl_test_[a-f0-9]{32}$/);
  const connection={host:process.env.TEST_DB_HOST || '127.0.0.1',port:Number(process.env.TEST_DB_PORT || 13367),user:process.env.TEST_DB_USER || 'root',password:process.env.TEST_DB_PASSWORD || '',charset:'utf8mb4',dateStrings:true,timezone:'Z'};
  const admin=await mysql.createConnection(connection);
  await admin.query('CREATE DATABASE `'+database+'` CHARACTER SET utf8mb4');
  const config={enabled:true,origin:'',secure:false,storageBytes:20*1024*1024,setupToken:'integration-test-token-with-at-least-32-characters',database:{...connection,database}};
  const store=await createMySqlStore(config);
  await store.migrate();await store.migrate();
  const cloud=createCloudApi({config,store});
  const server=createServer({cloudApi:cloud,outlookBridge:{available:async()=>false}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));config.origin='http://127.0.0.1:'+server.address().port;
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));await cloud.close();await admin.query('DROP DATABASE `'+database+'`');await admin.end();});
  const request=async(path,{method='GET',body,session,origin=config.origin,csrf=session?.csrf}={})=>{
    const response=await fetch(config.origin+'/api/cloud'+path,{method,headers:{Origin:origin,...(body!==undefined?{'Content-Type':'application/json'}:{}),...(session?{Cookie:session.cookie}:{}),...(csrf?{'X-CSRF-Token':csrf}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
    return {status:response.status,body:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
  };
  const session=result=>({...result.body,cookie:result.cookie});
  const setup=await request('/setup',{method:'POST',body:{setupToken:config.setupToken,email:'admin@example.test',name:'Admin',password:'Admin-password-test-123'}});
  assert.equal(setup.status,200);const root=session(setup);
  assert.equal((await request('/setup',{method:'POST',body:{setupToken:config.setupToken,email:'second@example.test',name:'Second',password:'Other-password-test-123'}})).status,409);
  let member,other;
  for(const name of ['member','other']){
    const result=await request('/users',{method:'POST',session:root,body:{email:name+'@example.test',name}});
    assert.equal(result.status,201);
    const logged=await request('/login',{method:'POST',body:{email:name+'@example.test',password:result.body.temporaryPassword}});
    assert.equal(logged.status,200);assert.equal(logged.body.user.mustChange,true);
    const temporary=session(logged);
    assert.equal((await request('/projects',{session:temporary})).status,403);
    const changed=await request('/password',{method:'POST',session:temporary,body:{currentPassword:result.body.temporaryPassword,password:name+'-permanent-password-123'}});
    assert.equal(changed.status,200);assert.equal((await request('/projects',{session:temporary})).status,401);
    if(name==='member')member=session(changed);else other=session(changed);
  }
  await t.test('rechaza escritura sin origen, CSRF o permisos de administrador',async()=>{
    assert.equal((await request('/projects',{method:'POST',session:member,origin:'https://other.example',body:{html:''}})).status,403);
    assert.equal((await request('/projects',{method:'POST',session:member,csrf:'wrong',body:{html:''}})).status,403);
    assert.equal((await request('/users',{session:member})).status,403);
    assert.equal((await request('/projects')).status,401);
    assert.equal((await request('/assets',{method:'POST',session:member,body:{dataUrl:'data:image/png;base64,aA=='}})).status,404);
    assert.equal((await request('/projects',{method:'POST',session:member,body:{html:'<img src="data:image/png;base64,aA==">',assets:[{path:'a.png'}]}})).status,400);
  });
  const doc={name:'Proyecto privado',fileName:'campaña.html',html:'<p>Original ñ</p><img src="https://example.com/image.png">'};
  const created=await request('/projects',{method:'POST',session:member,body:doc});assert.equal(created.status,201);
  const id=created.body.id;
  await t.test('aísla proyectos, versiones y exportaciones entre dos usuarios',async()=>{
    const versions=(await request('/projects/'+id+'/versions',{session:member})).body.versions;
    for(const path of ['/projects/'+id,'/projects/'+id+'/versions','/projects/'+id+'/versions/'+versions[0].id,'/projects/'+id+'/export'])assert.equal((await request(path,{session:other})).status,404,path);
    assert.equal((await request('/projects/'+id,{method:'PUT',session:other,body:{...doc,revision:1}})).status,404);
    assert.equal((await request('/projects',{session:other})).body.projects.length,0);
  });
  await t.test('guardados simultáneos aceptan una sola revisión y restaurar conserva el estado anterior',async()=>{
    const results=await Promise.all(['A','B'].map(text=>request('/projects/'+id,{method:'PUT',session:member,body:{...doc,html:'<p>'+text+'</p>',revision:1,label:'Cambio '+text}})));
    assert.deepEqual(results.map(item=>item.status).sort(),[200,409]);
    const current=(await request('/projects/'+id,{session:member})).body;assert.equal(current.revision,2);
    const list=(await request('/projects/'+id+'/versions',{session:member})).body.versions;
    const original=list.find(item=>item.label==='Documento original');
    const restored=await request('/projects/'+id+'/versions/'+original.id+'/restore',{method:'POST',session:member,body:{revision:2}});
    assert.equal(restored.status,200);assert.equal(restored.body.html,doc.html);
    const history=(await request('/projects/'+id+'/versions',{session:member})).body.versions;
    assert.ok(history.some(item=>item.label==='Antes de restaurar'));
    const exported=await request('/projects/'+id+'/export',{session:member});
    assert.equal(exported.status,200);assert.equal(exported.body.project.html,doc.html);assert.equal(exported.body.versions.length,history.length);
    const copied=await request('/projects/'+id+'/duplicate',{method:'POST',session:member,body:{}});assert.equal(copied.status,201);assert.notEqual(copied.body.id,id);
  });
  await t.test('una cuota agotada revierte el guardado sin borrar contenido ni historial',async()=>{
    config.storageBytes=1;
    const current=(await request('/projects/'+id,{session:member})).body;
    const result=await request('/projects/'+id,{method:'PUT',session:member,body:{...current,html:'<p>No debe persistir</p>',label:'Cuota'}});
    assert.equal(result.status,413);assert.equal((await request('/projects/'+id,{session:member})).body.html,current.html);
    config.storageBytes=20*1024*1024;
  });
  await t.test('pagina y exporta historiales de más de 50 versiones sin omitir registros',async()=>{
    const current=(await request('/projects/'+id,{session:member})).body;
    for(let i=0;i<55;i++)assert.equal((await request('/projects/'+id,{method:'PUT',session:member,body:{...current,label:'Punto '+i}})).status,200);
    const first=(await request('/projects/'+id+'/versions',{session:member})).body.versions;
    const second=(await request('/projects/'+id+'/versions?offset=50',{session:member})).body.versions;
    assert.equal(first.length,50);assert.equal(first[0].label,'Punto 54');assert.ok(second.length>0);
    const exported=(await request('/projects/'+id+'/export',{session:member})).body;
    assert.equal(exported.versions.length,first.length+second.length);
    assert.equal(new Set(exported.versions.map(item=>item.id)).size,exported.versions.length);
  });
  await t.test('separa el autoguardado del historial y toma una sola versión tras el intervalo con cambios',async()=>{
    const initial=await request('/projects',{method:'POST',session:member,body:{name:'Intervalos',fileName:'intervalos.html',html:'<p>Original</p>'}});
    const projectId=initial.body.id;
    const content={...initial.body,html:'<p>Trabajo reciente</p>'};
    const first=await request('/projects/'+projectId,{method:'PUT',session:member,body:content});
    assert.equal(first.status,200);assert.equal(first.body.versionSaved,false);
    content.revision=first.body.revision;
    for(let i=0;i<3;i++)assert.equal((await request('/projects/'+projectId,{method:'PUT',session:member,body:content})).body.versionSaved,false);
    assert.equal((await request('/projects/'+projectId+'/versions',{session:member})).body.versions.length,1);
    await admin.execute('UPDATE `'+database+'`.hcl_versions SET created_at=DATE_SUB(UTC_TIMESTAMP(3),INTERVAL 6 MINUTE) WHERE project_id=?',[projectId]);
    const due=await request('/projects/'+projectId,{method:'PUT',session:member,body:content});
    assert.equal(due.body.versionSaved,true);assert.equal(due.body.revision,content.revision);
    assert.equal((await request('/projects/'+projectId+'/versions',{session:member})).body.versions.length,2);
    assert.equal((await request('/projects/'+projectId,{method:'PUT',session:member,body:content})).body.versionUnchanged,true);
    assert.equal((await request('/projects/'+projectId+'/versions',{session:member})).body.versions.length,2);
    for(let i=0;i<2;i++)assert.equal((await request('/projects/'+projectId,{method:'PUT',session:member,body:{...content,label:'Aprobado'}})).status,200);
    assert.equal((await request('/projects/'+projectId+'/versions',{session:member})).body.versions.length,3);
  });
  await t.test('guarda y recupera HTML con imágenes no remotas sin reescribirlo, también en versiones y copias',async()=>{
    const html='<style>.fondo{background:url(../fondo.png)}</style><p>Referencias originales ñ</p>'+['local.png','file:///C:/imagen.png','cid:adjunto','blob:temporal','data:image/png;base64,aA=='].map(src=>'<img src="'+src+'">').join('')+'<!--[if mso]><v:fill src="local-vml.png"/><![endif]-->';
    const before=(await request('/storage',{session:member})).body.used;
    const created=await request('/projects',{method:'POST',session:member,body:{name:'Referencias',fileName:'refs.html',html}});assert.equal(created.status,201);
    const path='/projects/'+created.body.id;assert.equal((await request(path,{session:member})).body.html,html);
    assert.ok((await request('/storage',{session:member})).body.used>=before+Buffer.byteLength(html));
    assert.equal((await request(path,{method:'PUT',session:member,body:{...created.body,html:html+'<p>Cambio</p>',label:'Con referencias'}})).status,200);
    const versions=(await request(path+'/versions',{session:member})).body.versions,original=versions.find(v=>v.label==='Documento original');
    const current=(await request(path,{session:member})).body;
    const restored=await request(path+'/versions/'+original.id+'/restore',{method:'POST',session:member,body:{revision:current.revision}});assert.equal(restored.status,200);assert.equal(restored.body.html,html);
    const exported=(await request(path+'/export',{session:member})).body;assert.equal(exported.project.html,html);assert.ok(exported.versions.some(v=>v.html===html));
    const recovered=await store.collaboration.restoreBackup(member.user.id,exported);assert.equal((await request('/projects/'+recovered.ids[0],{session:member})).body.html,html);
    assert.equal((await request(path,{session:other})).status,404);
  });
  await t.test('desactivar y restablecer contraseña invalidan sesiones',async()=>{
    const reset=await request('/users/'+other.user.id+'/reset',{method:'POST',session:root,body:{}});assert.equal(reset.status,200);
    assert.equal((await request('/projects',{session:other})).status,401);
    const login=await request('/login',{method:'POST',body:{email:other.user.email,password:reset.body.temporaryPassword}});assert.equal(login.status,200);
    assert.equal((await request('/users/'+member.user.id,{method:'PATCH',session:root,body:{active:false}})).status,200);
    assert.equal((await request('/projects',{session:member})).status,401);
    assert.equal((await request('/users/'+root.user.id,{method:'PATCH',session:root,body:{active:false}})).status,404);
  });
  await t.test('limita intentos de acceso también para cuentas que no existen',async()=>{
    let result;
    for(let i=0;i<11;i++)result=await request('/login',{method:'POST',body:{email:'unknown@example.test',password:'incorrect-password-123'}});
    assert.equal(result.status,429);
  });
});
