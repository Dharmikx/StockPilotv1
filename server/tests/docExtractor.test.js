import test from 'node:test';
import assert from 'node:assert/strict';
import { matchExtractedDocument, buildVendorKey } from '../src/lib/docExtractor.js';

test('matchExtractedDocument prioritizes user preference over printed TAX INVOICE header and detects missing supplier & products', () => {
  const extracted = {
    detectedHeader: 'TAX INVOICE',
    softwareDetected: 'Tally ERP 9',
    documentNumber: '14-15/T-008',
    date: '2026-05-05',
    seller: { name: 'Gujarat Silicon Pvt Ltd', gstin: '24GUJSI1234A1Z5', state: 'Gujarat' },
    buyer: { name: 'ABC India Pvt. Ltd.', gstin: '', state: 'Gujarat' },
    gstType: 'intra',
    items: [
      { description: 'Assembled P7', quantity: 12, unit: 'Box', rate: 30000, gstRate: 18, serialOrNotes: '12433, 12242' },
    ],
  };

  const result = matchExtractedDocument({
    extracted,
    userPreferredType: 'purchase_bill',
    company: { name: 'ABC India Pvt. Ltd.' },
    suppliers: [],
    customers: [],
    ledgers: [],
    products: [],
    learnings: [],
  });

  assert.equal(result.detectedHeader, 'TAX INVOICE');
  assert.equal(result.userDocumentType, 'purchase_bill');
  assert.equal(result.partyKind, 'supplier');
  assert.equal(result.party.matched, false);
  assert.equal(result.party.createParty, true);
  assert.equal(result.items[0].matched, false);
  assert.equal(result.items[0].createProduct, true);
  assert.equal(result.items[0].unit, 'box');
});

test('matchExtractedDocument applies self-learning vendor preference and item SKU aliases on repeat invoices', () => {
  const vendorKey = buildVendorKey('Prime 3.0', '22ELGPS6921F1Z2');
  const extracted = {
    detectedHeader: 'SALES INVOICE',
    softwareDetected: 'Tally Prime 3.0',
    documentNumber: 'inv001',
    date: '2026-07-31',
    seller: { name: 'Prime 3.0', gstin: '22ELGPS6921F1Z2', state: 'Chhattisgarh' },
    buyer: { name: 'ABC DEBTORS', gstin: '22ESGPS6921F1Z2', state: 'Chhattisgarh' },
    gstType: 'intra',
    items: [
      { description: 'CABLE COMP.A THROTTL', hsnCode: '458756', quantity: 100, unit: 'PCS', rate: 100, gstRate: 18 },
    ],
  };

  const result = matchExtractedDocument({
    extracted,
    userPreferredType: '',
    suppliers: [{ _id: 'sup1', name: 'Prime 3.0', gstin: '22ELGPS6921F1Z2' }],
    customers: [],
    ledgers: [{ _id: 'led1', name: 'Prime 3.0', supplierId: 'sup1', gstin: '22ELGPS6921F1Z2' }],
    products: [{ _id: 'prod1', name: 'Throttle Cable Assembly', sku: 'TCA-01', unit: 'pcs' }],
    learnings: [
      {
        _id: 'learn1',
        vendorKey,
        vendorName: 'Prime 3.0',
        vendorGstin: '22ELGPS6921F1Z2',
        preferredDocType: 'purchase_bill',
        supplierId: 'sup1',
        itemAliases: [
          { rawDescription: 'CABLE COMP.A THROTTL', productId: 'prod1', productName: 'Throttle Cable Assembly', sku: 'TCA-01', hsnCode: '458756', unit: 'pcs', gstRate: 18 },
        ],
      },
    ],
  });

  assert.equal(result.learnedApplied, true);
  assert.equal(result.userDocumentType, 'purchase_bill');
  assert.equal(result.party.matched, true);
  assert.equal(result.party.supplierId, 'sup1');
  assert.equal(result.items[0].matched, true);
  assert.equal(result.items[0].learnedAlias, true);
  assert.equal(result.items[0].productId, 'prod1');
});
