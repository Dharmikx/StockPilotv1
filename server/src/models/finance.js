import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const opts = { timestamps: true };
const str = { type: String, trim: true, required: true };
const ref = (name) => ({ type: Schema.Types.ObjectId, ref: name, required: true });
const org = { organizationId: ref('Organization') };

// Tally-compatible Chart of Accounts: Groups -> Ledgers -> Vouchers
export const AccountGroup = model(
  'AccountGroup',
  new Schema(
    {
      ...org,
      name: str,
      parentGroup: { type: String, trim: true, default: 'Primary' },
      nature: {
        type: String,
        enum: ['assets', 'liabilities', 'income', 'expenses'],
        required: true,
      },
      affectsGrossProfit: { type: Boolean, default: false },
      isPrimary: { type: Boolean, default: false },
    },
    opts,
  ),
);
AccountGroup.schema.index({ organizationId: 1, name: 1 }, { unique: true });

export const Ledger = model(
  'Ledger',
  new Schema(
    {
      ...org,
      name: str,
      alias: { type: String, trim: true, default: '' },
      groupId: ref('AccountGroup'),
      openingBalance: { type: Number, default: 0, min: 0 },
      openingType: { type: String, enum: ['Dr', 'Cr'], default: 'Dr' },
      gstin: { type: String, trim: true, uppercase: true, default: '' },
      pan: { type: String, trim: true, uppercase: true, default: '' },
      state: { type: String, trim: true, default: '' },
      gstRegistrationType: {
        type: String,
        enum: ['Regular', 'Composition', 'Unregistered', 'Consumer', 'NA'],
        default: 'NA',
      },
      taxType: {
        type: String,
        enum: ['none', 'CGST', 'SGST', 'IGST', 'TDS', 'Cess'],
        default: 'none',
      },
      taxRate: { type: Number, default: 0, min: 0, max: 100 },
      tdsSection: { type: String, trim: true, default: '' },
      bankAccountNumber: { type: String, trim: true, default: '' },
      ifsc: { type: String, trim: true, uppercase: true, default: '' },
      bankName: { type: String, trim: true, default: '' },
      creditLimit: { type: Number, default: 0, min: 0 },
      creditDays: { type: Number, default: 0, min: 0 },
      maintainBillByBill: { type: Boolean, default: false },
      partyType: { type: String, enum: ['none', 'customer', 'supplier'], default: 'none' },
      customerId: { type: Schema.Types.ObjectId, ref: 'Customer', default: null },
      supplierId: { type: Schema.Types.ObjectId, ref: 'Supplier', default: null },
      active: { type: Boolean, default: true },
    },
    opts,
  ),
);
Ledger.schema.index({ organizationId: 1, name: 1 }, { unique: true });

export const CostCategory = model(
  'CostCategory',
  new Schema(
    {
      ...org,
      name: str,
      allocateRevenue: { type: Boolean, default: true },
      allocateNonRevenue: { type: Boolean, default: false },
    },
    opts,
  ),
);
CostCategory.schema.index({ organizationId: 1, name: 1 }, { unique: true });

export const CostCentre = model(
  'CostCentre',
  new Schema(
    {
      ...org,
      name: str,
      categoryId: { type: Schema.Types.ObjectId, ref: 'CostCategory', default: null },
      parentName: { type: String, trim: true, default: 'Primary' },
      active: { type: Boolean, default: true },
    },
    opts,
  ),
);
CostCentre.schema.index({ organizationId: 1, name: 1 }, { unique: true });

const budgetEntry = new Schema(
  {
    targetType: { type: String, enum: ['group', 'ledger'], required: true },
    groupId: { type: Schema.Types.ObjectId, ref: 'AccountGroup', default: null },
    ledgerId: { type: Schema.Types.ObjectId, ref: 'Ledger', default: null },
    amount: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

export const FinanceBudget = model(
  'FinanceBudget',
  new Schema(
    {
      ...org,
      name: str,
      periodStart: { type: Date, required: true },
      periodEnd: { type: Date, required: true },
      entries: [budgetEntry],
      notes: { type: String, default: '' },
    },
    opts,
  ),
);
FinanceBudget.schema.index({ organizationId: 1, name: 1 }, { unique: true });

export const Currency = model(
  'Currency',
  new Schema(
    {
      ...org,
      code: { type: String, trim: true, uppercase: true, required: true },
      symbol: { type: String, trim: true, required: true },
      name: str,
      exchangeRate: { type: Number, required: true, min: 0.0001, default: 1 },
      isBase: { type: Boolean, default: false },
    },
    opts,
  ),
);
Currency.schema.index({ organizationId: 1, code: 1 }, { unique: true });

const voucherEntry = new Schema(
  {
    ledgerId: ref('Ledger'),
    type: { type: String, enum: ['Dr', 'Cr'], required: true },
    amount: { type: Number, required: true, min: 0.01 },
    billType: {
      type: String,
      enum: ['New Ref', 'Agst Ref', 'Advance', 'On Account'],
      default: 'On Account',
    },
    billRef: { type: String, trim: true, default: '' },
    dueDate: { type: Date, default: null },
    costCentreId: { type: Schema.Types.ObjectId, ref: 'CostCentre', default: null },
    instrumentNo: { type: String, trim: true, default: '' },
    instrumentDate: { type: Date, default: null },
    bankDate: { type: Date, default: null },
    isReconciled: { type: Boolean, default: false },
  },
  { _id: true },
);

const inventoryLine = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', default: null },
    description: { type: String, trim: true, default: '' },
    hsnCode: { type: String, trim: true, default: '' },
    quantity: { type: Number, required: true, min: 0.001 },
    unit: { type: String, trim: true, default: 'pcs' },
    rate: { type: Number, required: true, min: 0 },
    discountPercent: { type: Number, default: 0, min: 0, max: 100 },
    gstRate: { type: Number, default: 18, min: 0, max: 100 },
    taxableAmount: { type: Number, required: true, min: 0 },
    cgst: { type: Number, default: 0, min: 0 },
    sgst: { type: Number, default: 0, min: 0 },
    igst: { type: Number, default: 0, min: 0 },
    total: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

export const Voucher = model(
  'Voucher',
  new Schema(
    {
      ...org,
      voucherNumber: str,
      voucherType: {
        type: String,
        enum: [
          'Contra',
          'Payment',
          'Receipt',
          'Journal',
          'Sales',
          'Purchase',
          'Credit Note',
          'Debit Note',
          'Memo',
        ],
        required: true,
      },
      date: { type: Date, required: true },
      partyLedgerId: { type: Schema.Types.ObjectId, ref: 'Ledger', default: null },
      referenceNumber: { type: String, trim: true, default: '' },
      referenceDate: { type: Date, default: null },
      placeOfSupply: { type: String, trim: true, default: '' },
      gstType: {
        type: String,
        enum: ['intra', 'inter', 'exempt', 'na'],
        default: 'na',
      },
      currencyCode: { type: String, trim: true, uppercase: true, default: 'INR' },
      exchangeRate: { type: Number, default: 1, min: 0.0001 },
      tdsSection: { type: String, trim: true, default: '' },
      tdsAmount: { type: Number, default: 0, min: 0 },
      narration: { type: String, trim: true, default: '' },
      isOptional: { type: Boolean, default: false },
      status: { type: String, enum: ['posted', 'cancelled'], default: 'posted' },
      entries: { type: [voucherEntry], validate: (v) => v.length >= 2 },
      inventoryLines: { type: [inventoryLine], default: [] },
      linkedPayrollRunId: { type: Schema.Types.ObjectId, default: null },
      linkedPurchaseOrderId: { type: Schema.Types.ObjectId, ref: 'PurchaseOrder', default: null },
      linkedGrnIds: { type: [{ type: Schema.Types.ObjectId, ref: 'GoodsReceipt' }], default: [] },
      linkedSalesOrderId: { type: Schema.Types.ObjectId, ref: 'SalesOrder', default: null },
      linkedDispatchIds: { type: [{ type: Schema.Types.ObjectId, ref: 'Dispatch' }], default: [] },
      createdBy: ref('User'),
    },
    opts,
  ),
);
Voucher.schema.index({ organizationId: 1, voucherType: 1, voucherNumber: 1 }, { unique: true });
Voucher.schema.index({ organizationId: 1, date: -1 });
Voucher.schema.index({ organizationId: 1, status: 1, date: -1 });
Ledger.schema.index({ organizationId: 1, groupId: 1 });
CostCentre.schema.index({ organizationId: 1 });
