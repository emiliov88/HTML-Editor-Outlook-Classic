import test from 'node:test';
import assert from 'node:assert/strict';
import {versionDifference} from '../public/version-diff.js';
test('compara versiones con números de línea y acota bloques grandes',()=>{
 assert.equal(versionDifference('igual','igual'),'Sin cambios de HTML.');
 const diff=versionDifference('inicio\nnuevo\nfinal','inicio\nanterior\nfinal');assert.match(diff,/− 2: anterior/);assert.match(diff,/\+ 2: nuevo/);assert.ok(!diff.includes('1: inicio'));
 const large=versionDifference('nuevo\n'.repeat(1000),'anterior\n'.repeat(1000));assert.match(large,/truncado/);assert.ok(large.length<10000);
});
