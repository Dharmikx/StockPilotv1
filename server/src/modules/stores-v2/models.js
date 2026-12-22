import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const opts = { timestamps: true };
const org = { organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true } };

export const StockLotHold = model(
  'StockLotHold',
  new Schema(
    {
      ...org,
      productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
      warehouseId: { type: Schema.Types.ObjectId, ref: 'Warehouse', required: true },
      lotNo: { type: String, trim: true, required: true },
      qty: { type: Number, min: 0, required: true },
      holdStatus: { type: String, enum: ['on_hold', 'released', 'rejected'], default: 'on_hold' },
      reason: { type: String, default: 'Awaiting IQC pass' },
      requestId: { type: String, trim: true, required: true },
      releasedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    },
    opts,
  ),
);
StockLotHold.schema.index({ organizationId: 1, productId: 1, lotNo: 1, warehouseId: 1 });
StockLotHold.schema.index({ organizationId: 1, requestId: 1 }, { unique: true });

export const ReorderSettingV2 = model(
  'ReorderSettingV2',
  new Schema(
    {
      ...org,
      productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
      leadTimeDays: { type: Number, min: 1, default: 7 },
      safetyStock: { type: Number, min: 0, default: 10 },
      preferredReorderQty: { type: Number, min: 1, default: 50 },
    },
    opts,
  ),
);
ReorderSettingV2.schema.index({ organizationId: 1, productId: 1 }, { unique: true });

export const StockCountV2 = model(
  'StockCountV2',
  new Schema(
    {
      ...org,
      countNo: { type: String, trim: true, required: true },
      warehouseId: { type: Schema.Types.ObjectId, ref: 'Warehouse', required: true },
      lines: [
        {
          productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
          productName: String,
          sku: String,
          systemQty: Number,
          countedQty: Number,
          variance: Number,
        },
      ],
      status: { type: String, enum: ['draft', 'approved'], default: 'draft' },
      approvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      approvedAt: { type: Date, default: null },
      createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    },
    opts,
  ),
);
StockCountV2.schema.index({ organizationId: 1, countNo: 1 }, { unique: true });

export const StockItemAliasV2 = model(
  'StockItemAliasV2',
  new Schema(
    {
      ...org,
      supplierId: { type: Schema.Types.ObjectId, ref: 'Supplier', default: null },
      supplierText: { type: String, trim: true, lowercase: true, required: true },
      productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
      timesConfirmed: { type: Number, default: 1 },
    },
    opts,
  ),
);
StockItemAliasV2.schema.index({ organizationId: 1, supplierText: 1 });
