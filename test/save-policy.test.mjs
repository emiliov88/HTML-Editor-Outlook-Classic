import test from 'node:test';
import assert from 'node:assert/strict';
import {saveDelay,DEFAULT_VERSION_INTERVAL} from '../public/save-policy.js';
test('el primer autoguardado espera una pausa y las escrituras siguientes respetan el mínimo',()=>{
  assert.equal(saveDelay({now:100000,lastSave:0,pendingSince:100000,lastChange:100000}),3000);
  assert.equal(saveDelay({now:102000,lastSave:100000,pendingSince:101000,lastChange:102000}),13000);
  assert.equal(DEFAULT_VERSION_INTERVAL,300000);
});
test('la escritura continua no pospone el autoguardado más de treinta segundos',()=>{
  assert.equal(saveDelay({now:129000,lastSave:100000,pendingSince:100000,lastChange:129000}),1000);
  assert.equal(saveDelay({now:131000,lastSave:100000,pendingSince:100000,lastChange:131000}),0);
});
