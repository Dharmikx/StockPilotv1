import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const opts = { timestamps: true };
const org = { organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true } };

export const InspectionPlanV2 = model(
  'InspectionPlanV2',
  new Schema(
    {
      ...org,
      itemId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
      operationName: { type: String, trim: true, default: 'Final' },
      stage: { type: String, enum: ['incoming', 'in_process', 'final'], required: true },
      parameters: [
        {
          name: { type: String, trim: true, required: true },
          specification: { type: String, default: '' },
          min: { type: Number, required: true },
          max: { type: Number, required: true },
          unit: { type: String, default: 'mm' },
          instrument: { type: String, default: '' },
          sampleSize: { type: Number, default: 5 },
        },
      ],
      version: { type: Number, default: 1 },
      active: { type: Boolean, default: true },
    },
    opts,
  ),
);
InspectionPlanV2.schema.index({ organizationId: 1, itemId: 1, stage: 1, version: -1 });

export const InspectionV2 = model(
  'InspectionV2',
  new Schema(
    {
      ...org,
      stage: { type: String, enum: ['incoming', 'in_process', 'final'], required: true },
      refType: { type: String, enum: ['MaterialLot', 'ManufacturingWorkOrder', 'ProductionBatch', 'Dispatch'], default: 'ManufacturingWorkOrder' },
      refId: { type: Schema.Types.ObjectId, required: true },
      itemId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
      machineId: { type: Schema.Types.ObjectId, ref: 'Machine', default: null },
      supplierId: { type: Schema.Types.ObjectId, ref: 'Supplier', default: null },
      gaugeId: { type: Schema.Types.ObjectId, ref: 'GaugeInstrument', default: null },
      planId: { type: Schema.Types.ObjectId, ref: 'InspectionPlanV2', default: null },
      planVersion: { type: Number, default: 1 },
      lotNo: { type: String, trim: true, default: '' },
      readings: [
        {
          name: { type: String, required: true },
          min: { type: Number, required: true },
          max: { type: Number, required: true },
          actual: { type: Number, required: true },
          unit: { type: String, default: 'mm' },
          pass: { type: Boolean, required: true },
        },
      ],
      inspectedQty: { type: Number, default: 1, min: 1 },
      rejectedQty: { type: Number, default: 0, min: 0 },
      defectCode: { type: String, trim: true, default: 'none' },
      result: { type: String, enum: ['accept', 'reject', 'deviation'], required: true },
      deviationReason: { type: String, default: '' },
      approvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      inspectorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
      requestId: { type: String, trim: true, required: true },
      version: { type: Number, default: 1 },
      isDeleted: { type: Boolean, default: false },
    },
    opts,
  ),
);
InspectionV2.schema.index({ organizationId: 1, stage: 1, createdAt: -1, _id: -1 });
InspectionV2.schema.index({ organizationId: 1, lotNo: 1 });
InspectionV2.schema.index({ organizationId: 1, requestId: 1 }, { unique: true });

export const InspectionNCR = model(
  'InspectionNCR',
  new Schema(
    {
      ...org,
      ncrNo: { type: String, trim: true, required: true },
      inspectionId: { type: Schema.Types.ObjectId, ref: 'InspectionV2', default: null },
      itemId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
      workOrderId: { type: Schema.Types.ObjectId, ref: 'ManufacturingWorkOrder', default: null },
      machineId: { type: Schema.Types.ObjectId, ref: 'Machine', default: null },
      supplierId: { type: Schema.Types.ObjectId, ref: 'Supplier', default: null },
      lotNo: { type: String, trim: true, default: '' },
      defectCode: { type: String, trim: true, required: true },
      qty: { type: Number, min: 1, required: true },
      disposition: { type: String, enum: ['pending', 'rework', 'scrap', 'return_to_supplier', 'use_as_is'], default: 'pending' },
      status: { type: String, enum: ['open', 'in_progress', 'closed'], default: 'open' },
      notes: { type: String, default: '' },
      isDeleted: { type: Boolean, default: false },
      createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    },
    opts,
  ),
);
InspectionNCR.schema.index({ organizationId: 1, ncrNo: 1 }, { unique: true });
InspectionNCR.schema.index({ organizationId: 1, status: 1, createdAt: -1 });
InspectionNCR.schema.index({ organizationId: 1, defectCode: 1, machineId: 1, createdAt: -1 });

export const QualityCAPA = model(
  'QualityCAPA',
  new Schema(
    {
      ...org,
      capaNo: { type: String, trim: true, required: true },
      ncrIds: [{ type: Schema.Types.ObjectId, ref: 'InspectionNCR' }],
      containment: { type: String, default: '' },
      rootCause: { type: String, default: '' },
      actions: [{ text: String, ownerName: String, dueDate: String, done: { type: Boolean, default: false } }],
      aiSuggested: { type: Boolean, default: false },
      status: { type: String, enum: ['open', 'verified', 'closed'], default: 'open' },
      verifiedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      isDeleted: { type: Boolean, default: false },
    },
    opts,
  ),
);
QualityCAPA.schema.index({ organizationId: 1, capaNo: 1 }, { unique: true });

export const GaugeInstrument = model(
  'GaugeInstrument',
  new Schema(
    {
      ...org,
      code: { type: String, trim: true, uppercase: true, required: true },
      name: { type: String, trim: true, required: true },
      rangeSpec: { type: String, default: '' },
      location: { type: String, default: '' },
      lastCalibrated: { type: String, required: true },
      nextDue: { type: String, required: true },
      certificateRef: { type: String, default: '' },
      isDeleted: { type: Boolean, default: false },
    },
    opts,
  ),
);
GaugeInstrument.schema.index({ organizationId: 1, code: 1 }, { unique: true });
GaugeInstrument.schema.index({ organizationId: 1, nextDue: 1 });

export const QualityDaily = model(
  'QualityDaily',
  new Schema(
    {
      ...org,
      date: { type: String, required: true },
      itemId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
      machineId: { type: Schema.Types.ObjectId, ref: 'Machine', default: null },
      supplierId: { type: Schema.Types.ObjectId, ref: 'Supplier', default: null },
      defectCode: { type: String, default: 'none' },
      inspectedQty: { type: Number, default: 0 },
      rejectedQty: { type: Number, default: 0 },
    },
    opts,
  ),
);
QualityDaily.schema.index({ organizationId: 1, date: -1, defectCode: 1 });
