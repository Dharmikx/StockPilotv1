import test from 'node:test';
import assert from 'node:assert/strict';
import {availableToTransfer,validatePartialTransfer,setupTotals} from '../src/lib/routing.js';
test('20 OK pieces may transfer before remaining batch completes',()=>assert.equal(validatePartialTransfer(20,0,20),true));
test('only 5 additional OK pieces may transfer after 15 moved',()=>{assert.equal(availableToTransfer(20,15),5);assert.throws(()=>validatePartialTransfer(20,15,6))});
test('reject and rework cannot be transferred as OK',()=>{const t=setupTotals([{quantity:30,okQuantity:10,rejectedQuantity:10,reworkQuantity:10}]);assert.equal(availableToTransfer(t.ok,0),10)});
test('rework resolution converts pending rework into OK or reject without changing processed',()=>{const t=setupTotals([{quantity:30,okQuantity:10,rejectedQuantity:10,reworkQuantity:10}],[{recoveredOk:8,rejected:2}]);assert.deepEqual(t,{processed:30,ok:18,rejected:12,rework:0})});
test('over-resolution is rejected',()=>assert.throws(()=>setupTotals([{quantity:2,okQuantity:1,rejectedQuantity:0,reworkQuantity:1}],[{recoveredOk:2,rejected:0}])));
