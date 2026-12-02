// Requires a disposable MySQL instance and Playwright, like collaboration-ui.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {createServer} from '../server-core.mjs';
import {createCloudApi} from '../online/api.mjs';
import {createMySqlStore} from '../online/store.mjs';
if(process.env.TEST_MYSQL!=='1')throw Error('Usa TEST_MYSQL=1 y TEST_DB_* con una instancia exclusiva de pruebas.');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:'playwright');
const mysql=await import('mysql2/promise'),connection={host:process.env.TEST_DB_HOST||'127.0.0.1',port:Number(process.env.TEST_DB_PORT||13367),user:process.env.TEST_DB_USER||'root',password:process.env.TEST_DB_PASSWORD||'',charset:'utf8mb4',dateStrings:true,timezone:'Z'};
const database='hcl_test_'+randomUUID().replaceAll('-',''),admin=await mysql.createConnection(connection);await admin.query('CREATE DATABASE `'+database+'` CHARACTER SET utf8mb4');
const config={enabled:true,origin:'',secure:false,storageBytes:20*1048576,setupToken:'handoff-ui-setup-token-at-least-32-characters',database:{...connection,database}},store=await createMySqlStore(config);await store.migrate();
const cloud=createCloudApi({config,store}),server=createServer({cloudApi:cloud,outlookBridge:{available:async()=>false}});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin=config.origin='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true});
 const errors=[],rootCtx=await browser.newContext({viewport:{width:1800,height:1100}}),editorCtx=await browser.newContext({viewport:{width:1800,height:1100}}),readerCtx=await browser.newContext({viewport:{width:1800,height:1100}});
 async function request(ctx,path,method='GET',body){const session=await (await ctx.request.get(origin+'/api/cloud/session')).json();const r=await ctx.request.fetch(origin+'/api/cloud'+path,{method,headers:{Origin:origin,...(session.csrf?{'X-CSRF-Token':session.csrf}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{data:body}:{})});const value=await r.json();assert.ok(r.ok(),JSON.stringify(value));return value;}
 await request(rootCtx,'/setup','POST',{setupToken:config.setupToken,email:'root@example.test',name:'Ana',password:'Handoff-root-password-123'});
 for(const [ctx,role,name] of [[editorCtx,'editor','Pedro'],[readerCtx,'reader','Lector']]){const u=await request(rootCtx,'/users','POST',{email:role+'@example.test',name});await request(ctx,'/login','POST',{email:role+'@example.test',password:u.temporaryPassword});await request(ctx,'/password','POST',{currentPassword:u.temporaryPassword,password:'Handoff-user-password-123'});}
 const team=await request(rootCtx,'/teams','POST',{name:'Marketing'});for(const role of ['editor','reader'])await request(rootCtx,'/teams/'+team.id+'/members','PUT',{email:role+'@example.test',role});
 const original='<h1>Proyecto compartido</h1>\n<p>Versión inicial</p>';let project=await request(rootCtx,'/projects','POST',{name:'Prueba de traspaso',html:original,fileName:'doc.html'});const id=project.id;
 project=await request(rootCtx,'/projects/'+id+'/share','POST',{teamId:team.id,revision:project.revision});
 async function open(ctx){const page=await ctx.newPage();page.setDefaultTimeout(18000);page.on('pageerror',e=>errors.push(e.message));await page.goto(origin);await page.locator('#projectsDialog').waitFor({state:'visible'});await page.locator('.cloud-project-card').filter({has:page.getByRole('heading',{name:project.name,exact:true})}).getByRole('button',{name:'Abrir',exact:true}).click();await page.locator('#projectsDialog').waitFor({state:'hidden'});return page;}
 const root=await open(rootCtx),editor=await open(editorCtx),reader=await open(readerCtx);
 const read=p=>p.evaluate(async()=>{const {EditorView}=await import('/editor-vendor.js?v=1.5.10');return EditorView.findFromDOM(document.querySelector('.cm-content')).state.doc.toString();});
 const edit=(p,html)=>p.evaluate(async html=>{const {EditorView}=await import('/editor-vendor.js?v=1.5.10');const v=EditorView.findFromDOM(document.querySelector('.cm-content'));v.dispatch({changes:{from:0,to:v.state.doc.length,insert:html},userEvent:'input.type'});},html);
 const state=(p,value)=>p.waitForFunction(value=>document.getElementById('teamEditStatus').dataset.state===value,value);
 const confirmTake=async p=>{await p.locator('#requestEdit').click();await p.locator('#takeEditDialog').waitFor({state:'visible'});await p.locator('#confirmTakeEdit').click();};
 const closeNotice=async p=>{await p.locator('#editNoticeDialog').waitFor({state:'visible'});await p.locator('#closeEditNotice').click();};
 await state(root,'mine');await state(editor,'other');await state(reader,'other');assert.match(await editor.locator('#teamEditStatus').innerText(),/Ana/);assert.equal(await reader.locator('#requestEdit').isVisible(),false);
 await editor.locator('#requestEdit').click();await editor.locator('#takeEditDialog').waitFor({state:'visible'});assert.match(await editor.locator('#takeEditText').innerText(),/Ana/);await editor.locator('#cancelTakeEdit').click();await state(root,'mine');assert.equal((await request(editorCtx,'/projects/'+id+'/lock','POST',{action:'inspect'})).handoff,null);
 console.log('PASS confirmation can be cancelled without changing ownership; readers cannot take editing');
 let changed=original+'\n<p>Cambio pendiente de Ana</p>';await edit(root,changed);assert.equal((await request(rootCtx,'/projects/'+id)).html,original);
 await confirmTake(editor);await state(editor,'mine');assert.equal(await read(editor),changed);assert.equal((await request(editorCtx,'/projects/'+id)).html,changed);await root.locator('#editNoticeDialog').waitFor({state:'visible'});assert.match(await root.locator('#editNoticeText').innerText(),/Pedro ha tomado/);assert.equal(await root.locator('.cm-content').getAttribute('contenteditable'),'false');await state(root,'other');await state(reader,'other');assert.match(await reader.locator('#teamEditStatus').innerText(),/Pedro/);await closeNotice(root);
 console.log('PASS automatic save and refresh before delivery, previous editor popup, read-only and live LED changes');
 await editor.locator('#visualButton').click();await editor.frameLocator('#classicFrame').locator('lab-edit').filter({hasText:'Versión inicial'}).fill('Texto visual pendiente');await editor.waitForFunction(()=>document.querySelector('.cm-content').textContent.includes('Texto visual pendiente'));const visualSource=await read(editor);
 await confirmTake(root);await state(root,'mine');assert.equal(await read(root),visualSource);assert.equal(await editor.locator('#visualButton').getAttribute('aria-pressed'),'false');await closeNotice(editor);
 await confirmTake(editor);await state(editor,'mine');assert.equal(await read(editor),visualSource);await closeNotice(root);changed=visualSource;
 console.log('PASS handoff flushes the active visual editor before freezing and saving');

 const dimensions=p=>p.evaluate(()=>{const box=id=>document.getElementById(id).getBoundingClientRect();const w=box('workspace'),grid=box('workGrid');return {toolbar:document.querySelector('.workspace-toolbar').getBoundingClientRect().height,grid:grid.height,top:grid.top-w.top,code:document.querySelector('.editor-panel').getBoundingClientRect().height,preview:document.querySelector('.preview-panel').getBoundingClientRect().height};});
 const withReferences=changed+'\n<img src="data:image/png;base64,AAAA">';
 const stable=(a,b)=>{for(const key of Object.keys(a))assert.ok(Math.abs(a[key]-b[key])<1,`${key}: ${a[key]} → ${b[key]}`);};
 async function imageWarningStable(page,fullscreen=false){
  if(fullscreen){await page.locator('#fullscreenButton').click();await page.waitForFunction(()=>document.body.classList.contains('workspace-expanded'));}
  const before=await dimensions(page);await edit(page,withReferences);await page.locator('#saveProjectButton').click();await page.locator('#saveStatusDetails').waitFor({state:'visible'});assert.match(await page.locator('#projectSaveStatus').textContent(),/^Guardado/);assert.equal(await page.locator('#projectSaveStatus').evaluate(el=>el.classList.contains('cloud-error')),false);assert.equal(await page.locator('#saveStatusDetails').textContent(),'i');stable(before,await dimensions(page));
  await page.locator('#saveStatusDetails').click();await page.locator('#saveNoticeDialog').waitFor({state:'visible'});assert.match(await page.locator('#saveNoticeText').innerText(),/incrustadas/);await page.locator('#closeSaveNotice').click();stable(before,await dimensions(page));
  await edit(page,changed);await page.locator('#saveProjectButton').click();await page.waitForFunction(()=>document.getElementById('projectSaveStatus').textContent.startsWith('Guardado ·'));stable(before,await dimensions(page));
  if(fullscreen){await page.locator('#fullscreenButton').click();await page.waitForFunction(()=>!document.body.classList.contains('workspace-expanded'));}
 }
 await imageWarningStable(editor);await imageWarningStable(editor,true);await editor.setViewportSize({width:390,height:844});await imageWarningStable(editor);await editor.setViewportSize({width:1800,height:1100});
 console.log('PASS image alert and recovery keep toolbar, source and preview dimensions fixed on desktop, fullscreen and mobile');
 const blockedSaves=route=>route.request().method()==='PUT'?route.fulfill({status:413,contentType:'application/json',body:JSON.stringify({error:'Cuota de prueba agotada. El HTML pendiente se conserva.'})}):route.continue();
 await editor.route(origin+'/api/cloud/projects/'+id,blockedSaves);
 await edit(editor,withReferences);await root.locator('#requestEdit').click();await root.locator('#takeEditDialog').waitFor({state:'visible'});await root.locator('#confirmTakeEdit').click();await state(root,'mine');assert.equal(await read(root),changed);await root.locator('#editNoticeDialog').waitFor({state:'visible'});assert.match(await root.locator('#editNoticeTitle').innerText(),/pendientes/);await closeNotice(root);await editor.locator('#editNoticeDialog').waitFor({state:'visible'});assert.match(await editor.locator('#editNoticeText').innerText(),/pendientes/);assert.equal(await read(editor),withReferences);await closeNotice(editor);
 await confirmTake(editor);await state(editor,'mine');assert.equal(await read(editor),changed);const recovery=editor.locator('.project-tab').filter({hasText:'Recuperación'});await recovery.waitFor({state:'visible'});await recovery.click();await editor.waitForFunction(()=>document.querySelector('.project-tab[aria-selected=true] .project-tab-name')?.textContent.includes('Recuperación'));assert.equal(await read(editor),withReferences);assert.equal(await editor.locator('.cm-content').getAttribute('contenteditable'),'true');assert.equal((await request(editorCtx,'/projects')).projects.length,1);await closeNotice(root);
 await editor.unroute(origin+'/api/cloud/projects/'+id,blockedSaves);
 console.log('PASS failed previous save keeps pending HTML and retaking creates a separate local recovery tab without uploading it');
 await editor.locator('.project-tab').filter({has:editor.getByText(project.name,{exact:true})}).click();await state(editor,'mine');await editorCtx.setOffline(true);
 await confirmTake(root);await state(root,'mine');await closeNotice(root);await editorCtx.setOffline(false);await editor.locator('#editNoticeDialog').waitFor({state:'visible'});assert.match(await editor.locator('#editNoticeText').innerText(),/Ana ha tomado/);await closeNotice(editor);await state(editor,'other');assert.equal(await read(root),changed);
 const history=await request(rootCtx,'/projects/'+id+'/activity');assert.ok(history.activity.some(a=>a.action==='Edición tomada'));assert.deepEqual(errors,[]);
 if(process.env.HANDOFF_SCREENSHOT)await root.screenshot({path:process.env.HANDOFF_SCREENSHOT});
 console.log('PASS offline owner fallback, eventual popup, activity and no browser errors');
}catch(error){if(process.env.HANDOFF_SCREENSHOT&&browser){let index=0;for(const context of browser.contexts())for(const page of context.pages())await page.screenshot({path:process.env.HANDOFF_SCREENSHOT.replace(/\.png$/,'-failure-'+(++index)+'.png'),fullPage:true});}throw error;}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));await cloud.close();await admin.query('DROP DATABASE `'+database+'`');await admin.end();}
