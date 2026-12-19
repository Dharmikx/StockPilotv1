import test from 'node:test';
import assert from 'node:assert/strict';
import {
  matchExtractedDocument,
  validateRealDocument,
  validateDocumentBusinessRules,
  isValidGstin,
  buildVendorKey,
} from '../src/lib/docExtractor.js';
import {
  verifyFileSignature,
  computeFileHash,
  reconstructPageLines,
} from '../src/lib/docPreprocess.js';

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

test('validateRealDocument rejects non-invoice photos (e.g. car image) and Generic Limited hallucinations', () => {
  const carCheck = validateRealDocument({
    isValidDocument: false,
    rejectionReason: 'Photo shows a car, not an invoice or bill.',
    items: [],
  });
  assert.equal(carCheck.valid, false);
  assert.match(carCheck.reason, /car/i);

  const genericCheck = validateRealDocument({
    isValidDocument: true,
    seller: { name: 'Generic Limited' },
    buyer: { name: '' },
    grandTotal: 1000,
    items: [{ description: 'Test', quantity: 1, rate: 1000 }],
  });
  assert.equal(genericCheck.valid, false);

  const borderedCommaInvoice = validateRealDocument({
    isValidDocument: true,
    seller: { name: 'Universal Enterprises' },
    buyer: { name: 'Venkateshwara Softwares' },
    grandTotal: '1,39,725.00',
    items: [{ description: 'TVS MSP 245 80 Col Printer', quantity: '12 Nos', rate: '9,100.00' }],
  });
  assert.equal(borderedCommaInvoice.valid, true);
});

test('matchExtractedDocument derives GST/VAT % from bottom tax totals & HSN summary when omitted on item row', () => {
  const result = matchExtractedDocument({
    extracted: {
      isValidDocument: true,
      detectedHeader: 'TAX INVOICE',
      documentNumber: 'INV-100',
      date: '2026-07-31',
      seller: { name: 'Prime Engineering' },
      buyer: { name: 'ABC Industries' },
      gstType: 'intra',
      taxableTotal: 10000,
      cgstTotal: 900,
      sgstTotal: 900,
      grandTotal: 11800,
      hsnSummary: [{ hsnCode: '458756', taxRate: 18 }],
      items: [
        { description: 'Throttle Cable', quantity: '100', unit: 'PCS', rate: '100', gstRate: 0 },
      ],
    },
    products: [{ _id: 'p1', name: 'Throttle Cable', sku: 'TC-1', unit: 'pcs' }],
  });
  assert.equal(result.items[0].hsnCode, '458756');
  assert.equal(result.items[0].quantity, 100);
  assert.equal(result.items[0].rate, 100);
  assert.equal(result.items[0].gstRate, 18);
});

test('docPreprocess verifies magic-byte signatures, computes SHA-256 hash, and aligns table rows', () => {
  const pdfBuf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj');
  const jpgBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 1, 2, 3, 4, 5, 6, 7]);
  const badBuf = Buffer.from('NOT_A_PDF_OR_IMAGE_AT_ALL_123456');

  assert.equal(verifyFileSignature(pdfBuf, 'application/pdf').detectedMime, 'application/pdf');
  assert.equal(verifyFileSignature(jpgBuf, 'image/jpeg').detectedMime, 'image/jpeg');
  assert.equal(verifyFileSignature(badBuf, 'application/pdf').ok, false);
  assert.equal(computeFileHash(pdfBuf).length, 64);

  const aligned = reconstructPageLines([
    { str: 'Cable A', x: 20, y: 500, width: 40 },
    { str: '458756', x: 180, y: 500, width: 35 },
    { str: '100 PCS', x: 280, y: 500, width: 45 },
    { str: 'Next Row', x: 20, y: 480, width: 45 },
  ]);
  assert.match(aligned, /Cable A \| 458756 \| 100 PCS/);
  assert.match(aligned, /Next Row/);
});

test('validateDocumentBusinessRules detects GSTIN format, math mismatch, missing HSN, and duplicate vouchers', () => {
  assert.equal(isValidGstin('24AAACG1234A1Z5'), true);
  assert.equal(isValidGstin('BADGSTIN'), false);

  const matched = matchExtractedDocument({
    extracted: {
      isValidDocument: true,
      documentNumber: 'INV-999',
      seller: { name: 'New Steel Corp', gstin: 'BADGSTIN' },
      grandTotal: 15000,
      items: [{ description: 'MS Flange', quantity: 10, rate: 1000, gstRate: 18, hsnCode: '' }],
    },
  });

  const summary = validateDocumentBusinessRules({
    matched,
    rawExtracted: { grandTotal: 15000 },
    duplicates: { existingVoucher: { voucherNumber: 'INV-999', voucherType: 'Purchase' } },
  });

  assert.equal(summary.overallState, 'NEEDS_REVIEW');
  assert.equal(summary.computedGrand, 11800);
  assert.ok(summary.checks.some((c) => c.code === 'INVALID_GSTIN_FORMAT'));
  assert.ok(summary.checks.some((c) => c.code === 'MISSING_HSN'));
  assert.ok(summary.checks.some((c) => c.code === 'TOTAL_MISMATCH'));
  assert.ok(summary.checks.some((c) => c.code === 'DUPLICATE_INVOICE_NUMBER'));
});
