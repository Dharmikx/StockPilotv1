import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const opts = { timestamps: true };
const org = { organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true } };

export const AttendanceFlagV2 = model(
  'AttendanceFlagV2',
  new Schema(
    {
      ...org,
      employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
      date: { type: String, required: true },
      type: { type: String, enum: ['missing_checkout', 'excess_overtime', 'duplicate_or_conflict'], required: true },
      details: { type: String, default: '' },
      status: { type: String, enum: ['open', 'resolved'], default: 'open' },
      resolvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      resolvedAt: { type: Date, default: null },
    },
    opts,
  ),
);
AttendanceFlagV2.schema.index({ organizationId: 1, status: 1, date: -1 });

export const EmployeeSkillV2 = model(
  'EmployeeSkillV2',
  new Schema(
    {
      ...org,
      employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
      operationName: { type: String, trim: true, required: true },
      machineId: { type: Schema.Types.ObjectId, ref: 'Machine', default: null },
      level: { type: String, enum: ['L1_trainee', 'L2_supervised', 'L3_independent', 'L4_trainer'], default: 'L3_independent' },
      validTill: { type: String, default: '' },
    },
    opts,
  ),
);
EmployeeSkillV2.schema.index({ organizationId: 1, employeeId: 1, operationName: 1 }, { unique: true });

export const ShiftRosterV2 = model(
  'ShiftRosterV2',
  new Schema(
    {
      ...org,
      date: { type: String, required: true },
      shiftId: { type: Schema.Types.ObjectId, ref: 'Shift', required: true },
      employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
      machineId: { type: Schema.Types.ObjectId, ref: 'Machine', default: null },
      operationName: { type: String, default: '' },
      notes: { type: String, default: '' },
    },
    opts,
  ),
);
ShiftRosterV2.schema.index({ organizationId: 1, date: 1, employeeId: 1 }, { unique: true });

export const PaySettingV2 = model(
  'PaySettingV2',
  new Schema(
    {
      ...org,
      key: { type: String, trim: true, required: true },
      value: { type: Number, required: true },
      effectiveFrom: { type: String, required: true },
      notes: { type: String, default: '' },
    },
    opts,
  ),
);
PaySettingV2.schema.index({ organizationId: 1, key: 1, effectiveFrom: -1 });
