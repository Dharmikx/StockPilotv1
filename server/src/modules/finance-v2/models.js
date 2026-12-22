import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const opts = { timestamps: true };
const org = { organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true } };

export const BankImportJobV2 = model(
  'BankImportJobV2',
  new Schema(
    {
      ...org,
      filename: { type: String, trim: true, required: true },
      fileHash: { type: String, trim: true, required: true },
      bankLedgerId: { type: Schema.Types.ObjectId, ref: 'Ledger', default: null },
      openingPaise: { type: Number, default: 0 },
      closingPaise: { type: Number, default: 0 },
      computedClosingPaise: { type: Number, default: 0 },
      balanceMatches: { type: Boolean, default: false },
      rows: [
        {
          date: String,
          narration: String,
          debitPaise: { type: Number, default: 0 },
          creditPaise: { type: Number, default: 0 },
          suggestedLedgerId: { type: Schema.Types.ObjectId, ref: 'Ledger', default: null },
          suggestedLedgerName: { type: String, default: '' },
          confirmed: { type: Boolean, default: false },
          postedVoucherId: { type: Schema.Types.ObjectId, ref: 'Voucher', default: null },
          rowKey: String,
        },
      ],
      status: { type: String, enum: ['review', 'posted'], default: 'review' },
      createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    },
    opts,
  ),
);
BankImportJobV2.schema.index({ organizationId: 1, fileHash: 1 }, { unique: true });

export const BankLedgerRuleV2 = model(
  'BankLedgerRuleV2',
  new Schema(
    {
      ...org,
      narrationPattern: { type: String, trim: true, lowercase: true, required: true },
      ledgerId: { type: Schema.Types.ObjectId, ref: 'Ledger', required: true },
      ledgerName: { type: String, default: '' },
      timesConfirmed: { type: Number, default: 1 },
    },
    opts,
  ),
);
BankLedgerRuleV2.schema.index({ organizationId: 1, narrationPattern: 1 }, { unique: true });

export const ThreeWayMatchV2 = model(
  'ThreeWayMatchV2',
  new Schema(
    {
      ...org,
      purchaseOrderId: { type: Schema.Types.ObjectId, ref: 'PurchaseOrder', default: null },
      voucherId: { type: Schema.Types.ObjectId, ref: 'Voucher', default: null },
      challanRef: { type: String, default: '' },
      poAmountPaise: { type: Number, default: 0 },
      receivedQty: { type: Number, default: 0 },
      billedQty: { type: Number, default: 0 },
      billedAmountPaise: { type: Number, default: 0 },
      differences: { type: [String], default: [] },
      status: { type: String, enum: ['matched', 'mismatch', 'approved'], default: 'matched' },
      approvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    },
    opts,
  ),
);
ThreeWayMatchV2.schema.index({ organizationId: 1, status: 1, createdAt: -1 });

export const GSTR2BRowV2 = model(
  'GSTR2BRowV2',
  new Schema(
    {
      ...org,
      period: { type: String, required: true },
      supplierGstin: { type: String, uppercase: true, trim: true, required: true },
      supplierName: { type: String, default: '' },
      invoiceNo: { type: String, trim: true, required: true },
      invoiceDate: { type: String, default: '' },
      taxablePaise: { type: Number, default: 0 },
      taxPaise: { type: Number, default: 0 },
      matchStatus: { type: String, enum: ['matched', 'tax_mismatch', 'missing_in_books', 'missing_in_2b'], default: 'missing_in_books' },
      matchedVoucherId: { type: Schema.Types.ObjectId, ref: 'Voucher', default: null },
      note: { type: String, default: '' },
    },
    opts,
  ),
);
GSTR2BRowV2.schema.index({ organizationId: 1, supplierGstin: 1, invoiceNo: 1 });

export const MSMEProfileV2 = model(
  'MSMEProfileV2',
  new Schema(
    {
      ...org,
      supplierId: { type: Schema.Types.ObjectId, ref: 'Supplier', required: true },
      msmeCategory: { type: String, enum: ['micro', 'small', 'medium', 'non_msme'], default: 'micro' },
      udyamNumber: { type: String, trim: true, uppercase: true, default: '' },
      agreedDays: { type: Number, min: 0, max: 45, default: 15 },
    },
    opts,
  ),
);
MSMEProfileV2.schema.index({ organizationId: 1, supplierId: 1 }, { unique: true });

export const PaymentReminderV2 = model(
  'PaymentReminderV2',
  new Schema(
    {
      ...org,
      partyLedgerId: { type: Schema.Types.ObjectId, ref: 'Ledger', required: true },
      partyName: { type: String, required: true },
      billRefs: { type: [String], default: [] },
      totalOverduePaise: { type: Number, default: 0 },
      draftText: { type: String, required: true },
      status: { type: String, enum: ['draft', 'sent'], default: 'draft' },
    },
    opts,
  ),
);
PaymentReminderV2.schema.index({ organizationId: 1, status: 1, createdAt: -1 });
