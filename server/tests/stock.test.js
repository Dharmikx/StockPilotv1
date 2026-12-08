import test from 'node:test';
import assert from 'node:assert/strict';
import {nextQuantity,orderTotal} from '../src/lib/stock.js';
test('positive stock adjustment',()=>assert.equal(nextQuantity(10,5),15));
test('stock cannot go below zero',()=>assert.throws(()=>nextQuantity(2,-3),/Insufficient/));
test('stock uses integer units',()=>assert.throws(()=>nextQuantity(2,0.5),/integers/));
test('purchase order total',()=>assert.equal(orderTotal([{quantity:3,unitCost:12.5},{quantity:2,unitCost:10}]),57.5));
