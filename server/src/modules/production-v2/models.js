import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const opts = { timestamps: true };
const org = { organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true } };

export const REJECTION_REASONS = [
  { code: 'none', label: 'No Rejection' },
  { code: 'dimensional_oversize', label: 'Dimensional — Oversize' },
  { code: 'dimensional_undersize', label: 'Dimensional — Undersize' },
  { code: 'surface_finish', label: 'Poor Surface Finish / chatter' },
  { code: 'tool_breakage', label: 'Tool Wear / Breakage' },
  { code: 'burr_dent', label: 'Burr / Dent / Handling Mark' },
  { code: 'material_defect', label: 'Raw Material Blowhole / Crack' },
  { code: 'setup_trial', label: 'First-Off / Setup Trial Scrap' },
  { code: 'operator_error', label: 'Operator Setting Mistake' },
  { code: 'other', label: 'Other Shopfloor Reason' },
];

export const ProductionEntryV2 = model(
  'ProductionEntryV2',
  new Schema(
    {
      ...org,
      workOrderId: { type: Schema.Types.ObjectId, ref: 'ManufacturingWorkOrder', required: true },
      batchId: { type: Schema.Types.ObjectId, ref: 'ProductionBatch', default: null },
      operationId: { type: Schema.Types.ObjectId, default: null },
      operationSequence: { type: Number, default: 0 },
      operationName: { type: String, trim: true, required: true },
      machineId: { type: Schema.Types.ObjectId, ref: 'Machine', required: true },
      operatorId: { type: Schema.Types.ObjectId, ref: 'Operator', default: null },
      date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
      shift: { type: String, trim: true, required: true, default: 'Day' },
      inTime: { type: String, trim: true, default: '' },
      outTime: { type: String, trim: true, default: '' },
      hoursWorked: { type: Number, default: 0, min: 0 },
      overtimeHours: { type: Number, default: 0, min: 0 },
      attendanceSynced: { type: Boolean, default: false },
      linkedProductionRecordId: { type: Schema.Types.ObjectId, ref: 'ProductionRecord', default: null },
      linkedSetupStepId: { type: Schema.Types.ObjectId, default: null },
      autoTransferredQty: { type: Number, default: 0, min: 0 },
      goodQty: { type: Number, required: true, min: 0 },
      rejectQty: { type: Number, default: 0, min: 0 },
      scrapQty: { type: Number, default: 0, min: 0 },
      reasonCode: { type: String, trim: true, default: 'none' },
      notes: { type: String, trim: true, default: '' },
      source: { type: String, enum: ['manual', 'photo_ai', 'voice_ai'], default: 'manual' },
      requestId: { type: String, trim: true, required: true },
      supervisorOverride: { type: Boolean, default: false },
      version: { type: Number, default: 1 },
      isDeleted: { type: Boolean, default: false },
      deletedAt: { type: Date, default: null },
      createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
      updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    },
    opts,
  ),
);
ProductionEntryV2.schema.index({ organizationId: 1, requestId: 1 }, { unique: true });
ProductionEntryV2.schema.index({ organizationId: 1, workOrderId: 1, isDeleted: 1, date: -1, _id: -1 });
ProductionEntryV2.schema.index({ organizationId: 1, isDeleted: 1, date: -1, _id: -1 });
ProductionEntryV2.schema.index({ organizationId: 1, machineId: 1, isDeleted: 1, date: -1 });

const progressOpSchema = new Schema(
  {
    operationId: { type: Schema.Types.ObjectId, default: null },
    operationName: { type: String, required: true },
    sequence: { type: Number, default: 0 },
    standardCycleMinutes: { type: Number, default: 0 },
    goodQty: { type: Number, default: 0, min: 0 },
    rejectQty: { type: Number, default: 0, min: 0 },
    scrapQty: { type: Number, default: 0, min: 0 },
    dailyRate: { type: Number, default: 0 },
    daysNeeded: { type: Number, default: null },
    lastEntryDate: { type: String, default: null },
  },
  { _id: false },
);

export const WorkOrderProgress = model(
  'WorkOrderProgress',
  new Schema(
    {
      ...org,
      workOrderId: { type: Schema.Types.ObjectId, ref: 'ManufacturingWorkOrder', required: true },
      orderNumber: { type: String, trim: true, default: '' },
      productId: { type: Schema.Types.ObjectId, ref: 'Product', default: null },
      plannedQty: { type: Number, default: 0, min: 0 },
      dueDate: { type: Date, default: null },
      operations: { type: [progressOpSchema], default: [] },
      totalGoodQty: { type: Number, default: 0, min: 0 },
      totalRejectQty: { type: Number, default: 0, min: 0 },
      totalScrapQty: { type: Number, default: 0, min: 0 },
      expectedFinish: { type: Date, default: null },
      risk: { type: String, enum: ['green', 'yellow', 'red', 'unknown'], default: 'unknown' },
      reasons: { type: [String], default: [] },
      materialShortageCount: { type: Number, default: 0 },
      abnormalConsumption: { type: Boolean, default: false },
      rejectionSpike: { type: Boolean, default: false },
      flags: { type: [Schema.Types.Mixed], default: [] },
    },
    opts,
  ),
);
WorkOrderProgress.schema.index({ organizationId: 1, workOrderId: 1 }, { unique: true });
WorkOrderProgress.schema.index({ organizationId: 1, risk: 1, dueDate: 1 });

export const ProductionAIDraft = model(
  'ProductionAIDraft',
  new Schema(
    {
      ...org,
      userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
      type: { type: String, enum: ['photo', 'voice'], required: true },
      sourceSummary: { type: String, default: '' },
      extractedRows: { type: [Schema.Types.Mixed], default: [] },
      warnings: { type: [String], default: [] },
      status: { type: String, enum: ['draft', 'confirmed', 'discarded'], default: 'draft' },
      expiresAt: { type: Date, default: () => new Date(Date.now() + 7 * 86400000) },
    },
    opts,
  ),
);
ProductionAIDraft.schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
ProductionAIDraft.schema.index({ organizationId: 1, status: 1, createdAt: -1 });

export const ProductionV2Audit = model(
  'ProductionV2Audit',
  new Schema(
    {
      ...org,
      userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
      action: { type: String, enum: ['create', 'update', 'delete', 'bulk_confirm'], required: true },
      entityId: { type: Schema.Types.ObjectId, required: true },
      requestId: { type: String, default: '' },
      before: { type: Schema.Types.Mixed, default: null },
      after: { type: Schema.Types.Mixed, default: null },
      at: { type: Date, default: Date.now },
    },
    { versionKey: false },
  ),
);
ProductionV2Audit.schema.index({ organizationId: 1, entityId: 1, at: -1 });
