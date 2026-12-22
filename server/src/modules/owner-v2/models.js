import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const opts = { timestamps: true };
const org = { organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true } };

export const OwnerDailySummary = model(
  'OwnerDailySummary',
  new Schema(
    {
      ...org,
      date: { type: String, required: true },
      production: { type: Schema.Types.Mixed, default: {} },
      quality: { type: Schema.Types.Mixed, default: {} },
      stores: { type: Schema.Types.Mixed, default: {} },
      maintenance: { type: Schema.Types.Mixed, default: {} },
      toolroom: { type: Schema.Types.Mixed, default: {} },
      finance: { type: Schema.Types.Mixed, default: {} },
      hr: { type: Schema.Types.Mixed, default: {} },
    },
    opts,
  ),
);
OwnerDailySummary.schema.index({ organizationId: 1, date: -1 }, { unique: true });

export const OwnerAlertV2 = model(
  'OwnerAlertV2',
  new Schema(
    {
      ...org,
      alertKey: { type: String, trim: true, required: true },
      type: { type: String, required: true },
      refType: { type: String, default: '' },
      refId: { type: String, default: '' },
      targetPage: { type: String, default: 'Dashboard' },
      severity: { type: Number, default: 2, min: 1, max: 3 },
      message: { type: String, required: true },
      status: { type: String, enum: ['open', 'acknowledged', 'resolved'], default: 'open' },
      acknowledgedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    },
    opts,
  ),
);
OwnerAlertV2.schema.index({ organizationId: 1, alertKey: 1 }, { unique: true });
OwnerAlertV2.schema.index({ organizationId: 1, status: 1, severity: -1, createdAt: -1 });

export const OwnerQuestionLog = model(
  'OwnerQuestionLog',
  new Schema(
    {
      ...org,
      userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
      question: { type: String, required: true },
      queryUsed: { type: String, required: true },
      at: { type: Date, default: Date.now },
    },
    { versionKey: false },
  ),
);
OwnerQuestionLog.schema.index({ organizationId: 1, at: -1 });

export const OrderCostConfigV2 = model(
  'OrderCostConfigV2',
  new Schema(
    {
      ...org,
      orderType: { type: String, enum: ['sales', 'jobwork'], required: true },
      orderId: { type: Schema.Types.ObjectId, required: true },
      costCentreId: { type: Schema.Types.ObjectId, ref: 'CostCentre', default: null },
      materialCostOverride: { type: Number, default: null },
      labourCostOverride: { type: Number, default: null },
      machineCostOverride: { type: Number, default: null },
      electricityCost: { type: Number, default: 0, min: 0 },
      jobWorkCost: { type: Number, default: 0, min: 0 },
      otherOverheads: { type: Number, default: 0, min: 0 },
      scrapRecoveryValue: { type: Number, default: 0, min: 0 },
      packingCost: { type: Number, default: 0, min: 0 },
      deliveredAt: { type: Date, default: null },
      customerAckNote: { type: String, trim: true, default: '' },
      notes: { type: String, trim: true, default: '' },
    },
    opts,
  ),
);
OrderCostConfigV2.schema.index({ organizationId: 1, orderType: 1, orderId: 1 }, { unique: true });
