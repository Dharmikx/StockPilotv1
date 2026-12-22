import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const opts = { timestamps: true };
const org = { organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true } };

export const DieToolRegister = model(
  'DieToolRegister',
  new Schema(
    {
      ...org,
      code: { type: String, trim: true, uppercase: true, required: true },
      name: { type: String, trim: true, required: true },
      type: { type: String, enum: ['die', 'mould', 'jig', 'fixture', 'insert_holder', 'other'], default: 'die' },
      productIds: [{ type: Schema.Types.ObjectId, ref: 'Product' }],
      operationName: { type: String, trim: true, default: '' },
      location: { type: String, default: 'Tool Crib' },
      cavities: { type: Number, min: 1, default: 1 },
      strokesSinceService: { type: Number, min: 0, default: 0 },
      totalStrokes: { type: Number, min: 0, default: 0 },
      serviceLimit: { type: Number, min: 1, default: 50000 },
      warnAtPct: { type: Number, min: 10, max: 100, default: 80 },
      status: { type: String, enum: ['available', 'issued', 'in_service', 'scrapped'], default: 'available' },
      nextAlert: { type: String, enum: ['ok', 'warning_80', 'overdue_100'], default: 'ok' },
      isDeleted: { type: Boolean, default: false },
    },
    opts,
  ),
);
DieToolRegister.schema.index({ organizationId: 1, code: 1 }, { unique: true });
DieToolRegister.schema.index({ organizationId: 1, nextAlert: 1, status: 1 });

export const DieToolUsage = model(
  'DieToolUsage',
  new Schema(
    {
      ...org,
      toolId: { type: Schema.Types.ObjectId, ref: 'DieToolRegister', required: true },
      productionEntryId: { type: Schema.Types.ObjectId, ref: 'ProductionEntryV2', required: true },
      strokes: { type: Number, required: true },
      at: { type: Date, default: Date.now },
    },
    opts,
  ),
);
DieToolUsage.schema.index({ organizationId: 1, productionEntryId: 1, toolId: 1 }, { unique: true });

export const DieToolIssue = model(
  'DieToolIssue',
  new Schema(
    {
      ...org,
      toolId: { type: Schema.Types.ObjectId, ref: 'DieToolRegister', required: true },
      issuedTo: { type: String, trim: true, required: true },
      machineId: { type: Schema.Types.ObjectId, ref: 'Machine', default: null },
      outAt: { type: Date, default: Date.now },
      inAt: { type: Date, default: null },
      condition: { type: String, enum: ['good', 'worn', 'damaged'], default: 'good' },
      notes: { type: String, default: '' },
    },
    opts,
  ),
);

export const DieToolService = model(
  'DieToolService',
  new Schema(
    {
      ...org,
      toolId: { type: Schema.Types.ObjectId, ref: 'DieToolRegister', required: true },
      serviceType: { type: String, enum: ['pm_service', 'regrind', 'repair', 'cavity_polish'], default: 'pm_service' },
      problem: { type: String, required: true },
      action: { type: String, default: '' },
      cost: { type: Number, min: 0, default: 0 },
      downtimeMinutes: { type: Number, min: 0, default: 0 },
      strokesAtService: { type: Number, default: 0 },
      status: { type: String, enum: ['open', 'closed'], default: 'open' },
      startedAt: { type: Date, default: Date.now },
      endAt: { type: Date, default: null },
    },
    opts,
  ),
);
DieToolService.schema.index({ organizationId: 1, toolId: 1, startedAt: -1 });
