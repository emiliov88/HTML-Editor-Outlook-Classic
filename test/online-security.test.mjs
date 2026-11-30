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
test('valida límites de HTML y solo admite imágenes con URL externas',()=>{
  assert.throws(()=>validateDocument({html:'é'.repeat(1048577)}),/2 MB/);
  assert.throws(()=>validateDocument({html:'<img src="images/local.png">'}),/URL externas/);
  assert.throws(()=>validateDocument({html:'<img src="data:image/png;base64,aA==">'}),/URL externas/);
  assert.throws(()=>validateDocument({html:'',assets:[{path:'a.png'}]}),/imágenes/);
  assert.equal(validateDocument({html:'<img src="https://example.com/a.png">'}).html,'<img src="https://example.com/a.png">');
});
