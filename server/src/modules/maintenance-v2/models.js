import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const opts = { timestamps: true };
const org = { organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true } };

export const MachineBreakdown = model(
  'MachineBreakdown',
  new Schema(
    {
      ...org,
      ticketNo: { type: String, trim: true, required: true },
      machineId: { type: Schema.Types.ObjectId, ref: 'Machine', required: true },
      faultCode: { type: String, trim: true, required: true },
      description: { type: String, trim: true, required: true },
      priority: { type: String, enum: ['low', 'medium', 'high', 'critical'], default: 'high' },
      status: { type: String, enum: ['open', 'assigned', 'waiting_for_part', 'fixed', 'verified'], default: 'open' },
      reportedAt: { type: Date, default: Date.now },
      startedAt: { type: Date, default: null },
      fixedAt: { type: Date, default: null },
      downtimeMinutes: { type: Number, default: 0, min: 0 },
      assignedTo: { type: String, default: '' },
      rootCause: { type: String, default: '' },
      actionTaken: { type: String, default: '' },
      partsUsed: [{ productId: { type: Schema.Types.ObjectId, ref: 'Product' }, warehouseId: { type: Schema.Types.ObjectId, ref: 'Warehouse' }, quantity: Number }],
      requestId: { type: String, trim: true, required: true },
      isDeleted: { type: Boolean, default: false },
      createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    },
    opts,
  ),
);
MachineBreakdown.schema.index({ organizationId: 1, status: 1, reportedAt: -1 });
MachineBreakdown.schema.index({ organizationId: 1, machineId: 1, reportedAt: -1 });
MachineBreakdown.schema.index({ organizationId: 1, requestId: 1 }, { unique: true });

export const PreventivePlan = model(
  'PreventivePlan',
  new Schema(
    {
      ...org,
      machineId: { type: Schema.Types.ObjectId, ref: 'Machine', required: true },
      title: { type: String, trim: true, required: true },
      everyDays: { type: Number, min: 1, default: 30 },
      everyHours: { type: Number, min: 0, default: 0 },
      checklist: { type: [String], default: ['Check lubrication level', 'Inspect spindle / belt tension', 'Clean coolant filter'] },
      lastDone: { type: String, default: '' },
      nextDue: { type: String, required: true },
      isDeleted: { type: Boolean, default: false },
    },
    opts,
  ),
);
PreventivePlan.schema.index({ organizationId: 1, nextDue: 1 });

export const PreventiveLog = model(
  'PreventiveLog',
  new Schema(
    {
      ...org,
      planId: { type: Schema.Types.ObjectId, ref: 'PreventivePlan', required: true },
      machineId: { type: Schema.Types.ObjectId, ref: 'Machine', required: true },
      checklistResults: [{ task: String, ok: Boolean }],
      notes: { type: String, default: '' },
      doneBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
      doneAt: { type: Date, default: Date.now },
    },
    opts,
  ),
);

export const MachineMaintenanceStats = model(
  'MachineMaintenanceStats',
  new Schema(
    {
      ...org,
      machineId: { type: Schema.Types.ObjectId, ref: 'Machine', required: true },
      month: { type: String, required: true },
      breakdownCount: { type: Number, default: 0 },
      downtimeMinutes: { type: Number, default: 0 },
    },
    opts,
  ),
);
MachineMaintenanceStats.schema.index({ organizationId: 1, machineId: 1, month: 1 }, { unique: true });
