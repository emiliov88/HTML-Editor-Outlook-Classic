import {fail} from './security.mjs';
const uuid=/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
export async function collaborationRoute({path,req,url,store,user,sessionHash,body,json,res,headers}) {
  const c=store.collaboration;
  if(path==='/teams'){
    if(req.method==='GET'){json(200,{teams:await c.listTeams(user.id)});return true;}
    if(req.method==='POST'){json(201,await c.createTeam(user.id,await body(req,4096)));return true;}
  }
  if(path==='/notifications'){
    if(req.method==='GET'){json(200,await c.notifications(user.id));return true;}
    if(req.method==='PATCH'){json(200,await c.markRead(user.id,await body(req,1024)));return true;}
  }
  const team=path.match(/^\/teams\/([a-f\d-]{36})(\/members)?$/i);
  if(team&&uuid.test(team[1])){
    if(!team[2]&&req.method==='GET'){json(200,await c.teamDetails(user.id,team[1]));return true;}
    if(!team[2]&&req.method==='PATCH'){json(200,await c.updateTeam(user.id,team[1],await body(req,4096)));return true;}
    if(team[2]&&req.method==='PUT'){json(200,await c.setMember(user.id,team[1],await body(req,4096)));return true;}
  }
  const project=path.match(/^\/projects\/([a-f\d-]{36})\/(collaboration|metadata|share|access|lock|comments|workflow|activity|cleanup|protect)(?:\/([a-f\d-]{36}))?$/i);
  if(project&&uuid.test(project[1])) {
    const [,id,action,item]=project;
    if(item&&!uuid.test(item))throw fail(400,'Identificador no válido.');
    if(req.method==='GET'){
      if(action==='collaboration'&&!item){json(200,await c.collaboration(user.id,id));return true;}
      if(action==='activity'&&!item){json(200,{activity:await c.activity(user.id,id,url.searchParams.get('before')||undefined)});return true;}
    }
    if(['POST','PATCH','PUT','DELETE'].includes(req.method)){
      const input={...await body(req,16384),sessionHash};
      if(action==='lock'&&!item&&req.method==='POST'){if(!['acquire','renew','release','force','inspect','handoff-request','handoff-ack','handoff-complete','handoff-cancel'].includes(input.action||'acquire'))throw fail(400,'Acción no válida.');json(200,await c.lease(user.id,id,input,sessionHash,input.action||'acquire'));return true;}
      if(action==='metadata'&&req.method==='PATCH'&&!item){json(200,await c.metadata(user.id,id,input));return true;}
      if(action==='share'&&req.method==='POST'&&!item){json(200,await c.share(user.id,id,input));return true;}
      if(action==='access'&&req.method==='PUT'&&!item){json(200,await c.setAccess(user.id,id,input));return true;}
      if(action==='comments'&&req.method==='POST'&&!item){json(201,await c.addComment(user.id,id,input));return true;}
      if(action==='comments'&&req.method==='PATCH'&&item){json(200,await c.resolveComment(user.id,id,item,input));return true;}
      if(action==='workflow'&&req.method==='POST'&&!item){json(200,await c.workflow(user.id,id,input));return true;}
      if(action==='cleanup'&&req.method==='POST'&&!item){json(200,await c.cleanup(user.id,id,input));return true;}
      if(action==='protect'&&req.method==='PATCH'&&item){json(200,await c.protectVersion(user.id,id,item,input));return true;}
    }
    throw fail(405,'Método no permitido.');
  }
  if(path==='/backup'&&req.method==='GET') {
    const teamId=url.searchParams.get('team')||null;if(teamId&&!uuid.test(teamId))throw fail(400,'Equipo no válido.');
    const manifest=await c.backupManifest(user.id,teamId),ids=manifest.projects;delete manifest.projects;
    res.writeHead(200,{...headers,'Content-Disposition':'attachment; filename="classic-lab-backup.json"'});
    const write=async data=>{if(res.destroyed)throw fail(499,'Descarga interrumpida.');if(!res.write(data))await new Promise((resolve,reject)=>{const cleanup=()=>{res.off('drain',drain);res.off('close',close);res.off('error',close);};const drain=()=>{cleanup();resolve();};const close=()=>{cleanup();reject(fail(499,'Descarga interrumpida.'));};res.once('drain',drain);res.once('close',close);res.once('error',close);});};
    await write(JSON.stringify(manifest).slice(0,-1)+',"projects":[');let first=true;
    for(const id of ids){const project=await store.getProject(user.id,id),details=await c.backupDetails(user.id,id);await write((first?'':',')+JSON.stringify({project,...details}).slice(0,-1)+',"versions":[');first=false;let versionFirst=true,cursor=null;
      while(true){const list=await store.versions(user.id,id,0,cursor);for(const item of list){await write((versionFirst?'':',')+JSON.stringify(await store.getVersion(user.id,id,item.id)));versionFirst=false;}if(list.length<50)break;cursor=list.at(-1).cursor;}
      await write(']}');
    }
    res.end(']}');return true;
  }
  return false;
}
