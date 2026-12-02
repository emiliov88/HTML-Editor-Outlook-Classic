import test from 'node:test';
import assert from 'node:assert/strict';
import { onlineConfig } from '../online/config.mjs';
import { hashPassword,verifyPassword,validateDocument } from '../online/security.mjs';

test('modo online exige configuración completa y origen HTTPS exacto',()=>{
  assert.deepEqual(onlineConfig({}),{enabled:false});
  assert.throws(()=>onlineConfig({DB_NAME:'partial'}),/Faltan variables/);
  const base={DB_NAME:'app',DB_USER:'app',DB_PASSWORD:'test',APP_ORIGIN:'https://editor.example.com'};
  assert.equal(onlineConfig(base).secure,true);
  assert.equal(onlineConfig(base).database.host,'127.0.0.1');
  assert.equal(onlineConfig(base).historyIntervalMs,300000);
  assert.equal(onlineConfig({...base,AUTO_VERSION_MINUTES:'10'}).historyIntervalMs,600000);
  assert.throws(()=>onlineConfig({...base,AUTO_VERSION_MINUTES:'0'}),/AUTO_VERSION_MINUTES/);
  assert.throws(()=>onlineConfig({...base,APP_ORIGIN:'https://editor.example.com/'}),/origen HTTPS/);
  assert.throws(()=>onlineConfig({...base,APP_ORIGIN:'http://editor.example.com'}),/origen HTTPS/);
  assert.equal(onlineConfig({...base,APP_ORIGIN:'http://127.0.0.1:3000'}).secure,false);
});
test('las contraseñas usan sal aleatoria y admiten Unicode sin guardar texto legible',async()=>{
  const password='Contraseña española de prueba 🔒';
  const a=await hashPassword(password),b=await hashPassword(password);
  assert.notEqual(a,b);assert.equal(a.includes(password),false);
  assert.equal(await verifyPassword(password,a),true);
  assert.equal(await verifyPassword('incorrecta',a),false);
  assert.equal(await verifyPassword(password,null),false);
  await assert.rejects(hashPassword('corta'),/12 caracteres/);
});
test('conserva referencias de imagen en el HTML y mantiene tamaño y rechazo de archivos adjuntos',()=>{
  assert.throws(()=>validateDocument({html:'é'.repeat(1048577)}),/2 MB/);
  for(const src of ['images/local.png','/images/a.png','file:///C:/images/a.png','cid:adjunto','data:image/png;base64,aA==','blob:https://example.com/id','javascript:alert(1)','https://example.com/a.png']){
    const html='<img src="'+src+'">';assert.equal(validateDocument({html}).html,html);
  }
  const backgrounds='<style>.a{background:url(../fondo.png)}</style><table background="cid:fondo"><tr><td style="background-image:url(blob:local)"><!--[if mso]><v:fill src="local.png"/><![endif]--></td></tr></table>';
  assert.equal(validateDocument({html:backgrounds}).html,backgrounds);
  assert.throws(()=>validateDocument({html:'',assets:[{path:'a.png'}]}),/imágenes/);
  assert.throws(()=>validateDocument({html:'',assets:{path:'a.png'}}),/imágenes/);
});
