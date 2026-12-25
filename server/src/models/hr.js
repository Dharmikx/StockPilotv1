import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const opts = { timestamps: true };
const str = { type: String, trim: true, required: true };
const ref = (name) => ({ type: Schema.Types.ObjectId, ref: name, required: true });
const org = { organizationId: ref('Organization') };

export const Department = model(
  'Department',
  new Schema(
    {
      ...org,
      name: str,
      code: { type: String, trim: true, uppercase: true, required: true },
      headEmployeeId: { type: Schema.Types.ObjectId, ref: 'Employee', default: null },
      costCentreId: { type: Schema.Types.ObjectId, ref: 'CostCentre', default: null },
      description: { type: String, default: '' },
    },
    opts,
  ),
);
Department.schema.index({ organizationId: 1, code: 1 }, { unique: true });

export const Shift = model(
  'Shift',
  new Schema(
    {
      ...org,
      name: str,
      code: { type: String, trim: true, uppercase: true, required: true },
      startTime: { type: String, default: '09:00' },
      endTime: { type: String, default: '18:00' },
      graceMinutes: { type: Number, default: 15, min: 0, max: 120 },
      breakMinutes: { type: Number, default: 45, min: 0, max: 180 },
      workHours: { type: Number, default: 8, min: 1, max: 24 },
      overtimeMultiplier: { type: Number, default: 1.5, min: 1, max: 4 },
      weeklyOffs: { type: [String], default: ['Sunday'] },
      active: { type: Boolean, default: true },
    },
    opts,
  ),
);
Shift.schema.index({ organizationId: 1, code: 1 }, { unique: true });

export const Employee = model(
  'Employee',
  new Schema(
    {
      ...org,
      employeeCode: { type: String, trim: true, uppercase: true, required: true },
      name: str,
      email: { type: String, trim: true, lowercase: true, default: '' },
      phone: { type: String, trim: true, default: '' },
      department: { type: String, trim: true, default: 'Production' },
      designation: { type: String, trim: true, default: 'Associate' },
      employmentType: {
        type: String,
        enum: ['permanent', 'contract', 'apprentice', 'trainee'],
        default: 'permanent',
      },
      reportingManagerId: { type: Schema.Types.ObjectId, ref: 'Employee', default: null },
      shiftId: { type: Schema.Types.ObjectId, ref: 'Shift', default: null },
      userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      operatorId: { type: Schema.Types.ObjectId, ref: 'Operator', default: null },
      dateOfJoining: { type: Date, default: Date.now },
      dateOfBirth: { type: Date, default: null },
      gender: { type: String, enum: ['male', 'female', 'other', 'prefer_not'], default: 'prefer_not' },
      workLocation: { type: String, trim: true, default: 'Main Plant' },
      status: {
        type: String,
        enum: ['active', 'probation', 'on_notice', 'exited'],
        default: 'active',
      },
      bankName: { type: String, trim: true, default: '' },
      bankAccountNumber: { type: String, trim: true, default: '' },
      ifsc: { type: String, trim: true, uppercase: true, default: '' },
      pan: { type: String, trim: true, uppercase: true, default: '' },
      uan: { type: String, trim: true, default: '' },
      esicNumber: { type: String, trim: true, default: '' },
      emergencyContactName: { type: String, trim: true, default: '' },
      emergencyContactPhone: { type: String, trim: true, default: '' },
      salaryStructure: {
        basic: { type: Number, default: 15000, min: 0 },
        hra: { type: Number, default: 6000, min: 0 },
        conveyance: { type: Number, default: 1600, min: 0 },
        specialAllowance: { type: Number, default: 2400, min: 0 },
        pfEmployeePercent: { type: Number, default: 12, min: 0, max: 100 },
        pfEmployerPercent: { type: Number, default: 12, min: 0, max: 100 },
        esiEmployeePercent: { type: Number, default: 0.75, min: 0, max: 100 },
        esiEmployerPercent: { type: Number, default: 3.25, min: 0, max: 100 },
        professionalTax: { type: Number, default: 200, min: 0 },
        tdsMonthly: { type: Number, default: 0, min: 0 },
      },
      leaveBalances: {
        cl: { type: Number, default: 12, min: 0 },
        sl: { type: Number, default: 8, min: 0 },
        el: { type: Number, default: 15, min: 0 },
        compOff: { type: Number, default: 0, min: 0 },
      },
      onboardingChecklist: [
        {
          task: { type: String, required: true },
          done: { type: Boolean, default: false },
        },
      ],
    },
    opts,
  ),
);
Employee.schema.index({ organizationId: 1, employeeCode: 1 }, { unique: true });

export const Attendance = model(
  'Attendance',
  new Schema(
    {
      ...org,
      employeeId: ref('Employee'),
      date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
      shiftId: { type: Schema.Types.ObjectId, ref: 'Shift', default: null },
      status: {
        type: String,
        enum: ['present', 'absent', 'half_day', 'on_leave', 'holiday', 'week_off', 'on_duty'],
        default: 'present',
      },
      checkIn: { type: String, default: '' },
      checkOut: { type: String, default: '' },
      lateMinutes: { type: Number, default: 0, min: 0 },
      overtimeHours: { type: Number, default: 0, min: 0 },
      source: { type: String, enum: ['manual', 'production_record', 'fast_shopfloor'], default: 'manual' },
      notes: { type: String, default: '' },
      markedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    },
    opts,
  ),
);
Attendance.schema.index({ organizationId: 1, employeeId: 1, date: 1 }, { unique: true });

export const Holiday = model(
  'Holiday',
  new Schema(
    {
      ...org,
      name: str,
      date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
      type: {
        type: String,
        enum: ['national', 'festival', 'plant_maintenance', 'optional'],
        default: 'festival',
      },
      notes: { type: String, default: '' },
    },
    opts,
  ),
);
Holiday.schema.index({ organizationId: 1, date: 1, name: 1 }, { unique: true });

export const LeaveRequest = model(
  'LeaveRequest',
  new Schema(
    {
      ...org,
      employeeId: ref('Employee'),
      leaveType: { type: String, enum: ['cl', 'sl', 'el', 'compOff', 'lop'], required: true },
      fromDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
      toDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
      days: { type: Number, required: true, min: 0.5 },
      halfDay: { type: Boolean, default: false },
      reason: str,
      status: {
        type: String,
        enum: ['pending', 'approved', 'rejected', 'cancelled'],
        default: 'pending',
      },
      reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      reviewedAt: { type: Date, default: null },
      reviewNotes: { type: String, default: '' },
    },
    opts,
  ),
);
LeaveRequest.schema.index({ organizationId: 1, employeeId: 1, createdAt: -1 });

const payrollItem = new Schema(
  {
    employeeId: ref('Employee'),
    employeeCode: str,
    employeeName: str,
    department: { type: String, default: '' },
    workingDays: { type: Number, required: true, min: 1 },
    presentDays: { type: Number, required: true, min: 0 },
    paidDays: { type: Number, required: true, min: 0 },
    lopDays: { type: Number, required: true, min: 0 },
    overtimeHours: { type: Number, default: 0, min: 0 },
    earnings: {
      basic: Number,
      hra: Number,
      conveyance: Number,
      specialAllowance: Number,
      overtimePay: Number,
      bonus: Number,
    },
    deductions: {
      pfEmployee: Number,
      esiEmployee: Number,
      professionalTax: Number,
      tds: Number,
      advanceRecovery: Number,
      otherDeduction: Number,
    },
    employerContributions: {
      pfEmployer: Number,
      esiEmployer: Number,
    },
    grossPay: { type: Number, required: true, min: 0 },
    totalDeductions: { type: Number, required: true, min: 0 },
    netPay: { type: Number, required: true, min: 0 },
    paymentStatus: { type: String, enum: ['pending', 'paid'], default: 'pending' },
  },
  { _id: false },
);

export const PayrollRun = model(
  'PayrollRun',
  new Schema(
    {
      ...org,
      month: { type: Number, required: true, min: 1, max: 12 },
      year: { type: Number, required: true, min: 2020, max: 2100 },
      status: { type: String, enum: ['draft', 'approved', 'paid'], default: 'draft' },
      voucherId: { type: Schema.Types.ObjectId, ref: 'Voucher', default: null },
      totalGross: { type: Number, default: 0 },
      totalDeductions: { type: Number, default: 0 },
      totalNetPay: { type: Number, default: 0 },
      totalEmployerContribution: { type: Number, default: 0 },
      processedBy: ref('User'),
      approvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      approvedAt: { type: Date, default: null },
      items: [payrollItem],
    },
    opts,
  ),
);
PayrollRun.schema.index({ organizationId: 1, month: 1, year: 1 }, { unique: true });

export const EmployeeAdvance = model(
  'EmployeeAdvance',
  new Schema(
    {
      ...org,
      employeeId: ref('Employee'),
      amount: { type: Number, required: true, min: 1 },
      purpose: str,
      monthlyRecovery: { type: Number, required: true, min: 1 },
      recoveredAmount: { type: Number, default: 0, min: 0 },
      status: {
        type: String,
        enum: ['pending', 'approved', 'repaying', 'closed', 'rejected'],
        default: 'pending',
      },
      approvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    },
    opts,
  ),
);

export const ExpenseClaim = model(
  'ExpenseClaim',
  new Schema(
    {
      ...org,
      employeeId: ref('Employee'),
      title: str,
      category: {
        type: String,
        enum: ['travel', 'conveyance', 'meals', 'lodging', 'supplies', 'medical', 'other'],
        default: 'travel',
      },
      expenseDate: { type: Date, required: true },
      amount: { type: Number, required: true, min: 1 },
      receiptRef: { type: String, default: '' },
      description: { type: String, default: '' },
      status: {
        type: String,
        enum: ['pending', 'approved', 'rejected', 'reimbursed'],
        default: 'pending',
      },
      reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      voucherId: { type: Schema.Types.ObjectId, ref: 'Voucher', default: null },
    },
    opts,
  ),
);

export const PerformanceReview = model(
  'PerformanceReview',
  new Schema(
    {
      ...org,
      employeeId: ref('Employee'),
      reviewerId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      cycle: str,
      goals: [
        {
          title: { type: String, required: true },
          weight: { type: Number, default: 100 },
          score: { type: Number, min: 1, max: 5, default: 3 },
          remarks: { type: String, default: '' },
        },
      ],
      overallRating: { type: Number, required: true, min: 1, max: 5 },
      strengths: { type: String, default: '' },
      improvements: { type: String, default: '' },
      appraisalRecommendation: { type: String, default: '' },
      status: { type: String, enum: ['draft', 'submitted', 'finalized'], default: 'submitted' },
    },
    opts,
  ),
);

export const TrainingRecord = model(
  'TrainingRecord',
  new Schema(
    {
      ...org,
      employeeId: ref('Employee'),
      title: str,
      category: {
        type: String,
        enum: ['safety', 'quality_iso', 'technical', 'compliance', 'leadership'],
        default: 'safety',
      },
      provider: { type: String, default: 'Internal' },
      completedDate: { type: Date, default: null },
      expiryDate: { type: Date, default: null },
      certificateNo: { type: String, default: '' },
      status: { type: String, enum: ['scheduled', 'completed', 'expired'], default: 'completed' },
    },
    opts,
  ),
);

export const CompanyAsset = model(
  'CompanyAsset',
  new Schema(
    {
      ...org,
      assetTag: { type: String, trim: true, uppercase: true, required: true },
      name: str,
      category: {
        type: String,
        enum: ['laptop', 'vehicle', 'instrument', 'ppe', 'mobile', 'furniture', 'other'],
        default: 'laptop',
      },
      serialNumber: { type: String, default: '' },
      purchaseDate: { type: Date, default: null },
      purchaseCost: { type: Number, default: 0, min: 0 },
      warrantyExpiry: { type: Date, default: null },
      assignedTo: { type: Schema.Types.ObjectId, ref: 'Employee', default: null },
      assignedDate: { type: Date, default: null },
      condition: {
        type: String,
        enum: ['new', 'good', 'fair', 'repair', 'retired'],
        default: 'good',
      },
      status: {
        type: String,
        enum: ['available', 'assigned', 'maintenance', 'retired'],
        default: 'available',
      },
      notes: { type: String, default: '' },
    },
    opts,
  ),
);
CompanyAsset.schema.index({ organizationId: 1, assetTag: 1 }, { unique: true });

export const GatePass = model(
  'GatePass',
  new Schema(
    {
      ...org,
      passNumber: str,
      passType: {
        type: String,
        enum: ['visitor', 'material_out', 'vehicle', 'contractor'],
        default: 'visitor',
      },
      personName: str,
      company: { type: String, default: '' },
      phone: { type: String, default: '' },
      purpose: str,
      hostEmployeeId: { type: Schema.Types.ObjectId, ref: 'Employee', default: null },
      vehicleNumber: { type: String, uppercase: true, default: '' },
      badgeNumber: { type: String, default: '' },
      inTime: { type: Date, default: Date.now },
      outTime: { type: Date, default: null },
      status: { type: String, enum: ['in', 'out', 'cancelled'], default: 'in' },
      notes: { type: String, default: '' },
      loggedBy: ref('User'),
    },
    opts,
  ),
);
GatePass.schema.index({ organizationId: 1, passNumber: 1 }, { unique: true });

export const Announcement = model(
  'Announcement',
  new Schema(
    {
      ...org,
      title: str,
      category: {
        type: String,
        enum: ['general', 'policy', 'safety', 'holiday', 'urgent'],
        default: 'general',
      },
      content: { type: String, required: true, trim: true },
      pinned: { type: Boolean, default: false },
      publishedBy: ref('User'),
      acknowledgedBy: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    },
    opts,
  ),
);

export const AdminTicket = model(
  'AdminTicket',
  new Schema(
    {
      ...org,
      ticketNumber: str,
      employeeId: { type: Schema.Types.ObjectId, ref: 'Employee', default: null },
      category: {
        type: String,
        enum: ['it_support', 'facility', 'transport', 'id_badge', 'safety', 'payroll_query', 'other'],
        default: 'facility',
      },
      priority: { type: String, enum: ['low', 'medium', 'high', 'urgent'], default: 'medium' },
      subject: str,
      description: { type: String, default: '' },
      status: {
        type: String,
        enum: ['open', 'in_progress', 'resolved', 'closed'],
        default: 'open',
      },
      resolutionNotes: { type: String, default: '' },
      assignedTo: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      createdBy: ref('User'),
    },
    opts,
  ),
);
AdminTicket.schema.index({ organizationId: 1, ticketNumber: 1 }, { unique: true });
Employee.schema.index({ organizationId: 1, status: 1 });
Employee.schema.index({ organizationId: 1, userId: 1 });
Attendance.schema.index({ organizationId: 1, date: -1 });
LeaveRequest.schema.index({ organizationId: 1, status: 1, fromDate: 1 });
LeaveRequest.schema.index({ organizationId: 1, employeeId: 1, createdAt: -1 });
PayrollRun.schema.index({ organizationId: 1, year: -1, month: -1 });
Announcement.schema.index({ organizationId: 1, pinned: -1, createdAt: -1 });
