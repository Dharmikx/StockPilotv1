import test from 'node:test';
import assert from 'node:assert/strict';
import {splitQuantities,dispatchable} from '../src/lib/quality.js';
test('manufacturing split OK reject rework',()=>assert.deepEqual(splitQuantities(100,85,5,10),{total:100,ok:85,rejected:5,rework:10}));
test('reject invalid manufacturing split',()=>assert.throws(()=>splitQuantities(100,90,5,10)));
test('dispatchable excludes rework and reject',()=>assert.equal(dispatchable(100,5,10),85));
test('reject impossible dispatchable counts',()=>assert.throws(()=>dispatchable(10,9,3)));
