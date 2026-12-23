// Rich, mathematically consistent manufacturing ERP dataset for the Read-Only Live Demo.
// Contains ZERO real customer data and NEVER touches any database or authentication endpoint.

const NOW = new Date();
const TODAY = NOW.toISOString().slice(0, 10);
const CUR_MONTH = NOW.getMonth() + 1;
const CUR_YEAR = NOW.getFullYear();
const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString();
const dayStrAgo = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

export const DEMO_USER = {
  id: '65d000000000000000000001',
  name: 'Rohan Mehta (Demo Owner)',
  email: 'demo-owner@apexprecision.demo',
  username: 'apex_demo',
  role: 'owner',
  permissions: { canCreateProduct: true, canCreateSupplier: true },
  organizationId: '65d000000000000000000010',
};

export const DEMO_COMPANY = {
  _id: '65d000000000000000000010',
  name: 'Apex Precision Components Pvt. Ltd.',
  gstNumber: '24AABCA9988K1Z2',
  state: 'Gujarat',
  address: 'Plot G-412, GIDC Phase-III, Jamnagar, Gujarat 361004',
  email: 'demo-owner@apexprecision.demo',
  phone: '+91 98250 44110',
  factoryType: 'manufacturer',
  companyCode: 'DEMO01',
  verified: true,
  status: 'active',
  customCategories: [
    { key: 'forged_blanks', label: 'Forged Metal Blanks' },
    { key: 'precision_gauges', label: 'Calibration & Plug Gauges' },
  ],
  customUnits: ['pair', 'coil', 'sheet'],
  featureFlags: {
    setupOperations: true,
    jobWork: true,
    toolroom: true,
    planningChain: true,
    productMasterTemplates: true,
    financeAdvanced: true,
    hrAdvanced: true,
  },
};

export const DEMO_WAREHOUSES = [
  { _id: '65d000000000000000000101', name: 'Main Raw Material Store', code: 'WH-RM', location: 'Bay A, Ground Floor' },
  { _id: '65d000000000000000000102', name: 'CNC Shopfloor WIP Buffer', code: 'WH-WIP', location: 'Line 1 & 2' },
  { _id: '65d000000000000000000103', name: 'Finished Goods Dispatch Store', code: 'WH-FG', location: 'Dispatch Gate B' },
  { _id: '65d000000000000000000104', name: 'Tool & Maintenance Crib', code: 'WH-TL', location: 'Central Crib' },
];

export const DEMO_SUPPLIERS = [
  { _id: '65d000000000000000000201', name: 'Bharat Alloy Steels Pvt. Ltd.', gstin: '24AAACB4411D1Z8', state: 'Gujarat', address: 'Odhav Industrial Estate, Ahmedabad', email: 'sales@bharatalloys.demo', phone: '9824011220' },
  { _id: '65d000000000000000000202', name: 'Sandvik Coromant Tooling Supply', gstin: '27AAACS9912E1Z1', state: 'Maharashtra', address: 'Pimpri-Chinchwad, Pune', email: 'orders@sandvik-dist.demo', phone: '9822099881' },
  { _id: '65d000000000000000000203', name: 'Sai Pack & VCI Polymers', gstin: '24AABCS7731Q1Z4', state: 'Gujarat', address: 'Shapar Veraval, Rajkot', email: 'billing@saipack.demo', phone: '9898033211' },
  { _id: '65d000000000000000000204', name: 'Kulkarni Forgings & Casting', gstin: '27AAACK5520P1Z9', state: 'Maharashtra', address: 'MIDC Shiroli, Kolhapur', email: 'accounts@kulkarniforgings.demo', phone: '9422019283' },
];

export const DEMO_CUSTOMERS = [
  { _id: '65d000000000000000000301', name: 'Tata AutoComp Systems Ltd.', customerCode: 'CUST-TATA', gstin: '27AAACT1001A1Z5', state: 'Maharashtra', address: 'Chakan MIDC, Pune', email: 'vendorbill@tataautocomp.demo', phone: '020-66120000' },
  { _id: '65d000000000000000000302', name: 'Mahindra Precision Gears Ltd.', customerCode: 'CUST-MGL', gstin: '27AAACM3022B1Z9', state: 'Maharashtra', address: 'Nashik Satpur Industrial Area', email: 'procurement@mahindragears.demo', phone: '0253-2350011' },
  { _id: '65d000000000000000000303', name: 'Aegis Hydraulics Gujarat', customerCode: 'CUST-AHG', gstin: '24AAACA6610C1Z3', state: 'Gujarat', address: 'Changodar GIDC, Ahmedabad', email: 'stores@aegishydraulics.demo', phone: '079-29701122' },
];

export const DEMO_PRODUCTS = [
  { _id: '65d000000000000000000401', name: 'Precision Drive Flange 42CrMo4', sku: 'APC-FLG-101', category: 'manufactured', unit: 'pcs', description: 'OD 88mm CNC turned & VMC drilled flange', reorderPoint: 40, active: true },
  { _id: '65d000000000000000000402', name: 'Hydraulic Valve Manifold Block', sku: 'APC-MAN-204', category: 'manufactured', unit: 'nos', description: 'EN24 4-port cross-drilled block', reorderPoint: 25, active: true },
  { _id: '65d000000000000000000403', name: 'Customer Gear Shaft (Job Work)', sku: 'JW-SHF-88', category: 'customer_owned', unit: 'pcs', description: 'Finish spline turning & cylindrical grinding', reorderPoint: 15, active: true },
  { _id: '65d000000000000000000404', name: 'EN24 Alloy Steel Round Bar 95mm', sku: 'RM-EN24-95', category: 'raw_material', unit: 'kg', description: 'Ultrasonic tested bright alloy bar', reorderPoint: 200, active: true },
  { _id: '65d000000000000000000405', name: 'EN19 Forged Flange Blank', sku: 'FB-EN19-90', category: 'forged_blanks', unit: 'nos', description: 'Closed-die forged blank 1.85 kg/pc', reorderPoint: 60, active: true },
  { _id: '65d000000000000000000406', name: '5-Ply Export Corrugated Box (400x300)', sku: 'PK-BOX-400', category: 'miscellaneous', unit: 'box', description: 'Partitioned export carton for 20 flanges', reorderPoint: 80, active: true },
  { _id: '65d000000000000000000407', name: 'Anti-Rust VCI Poly Bag 6x8', sku: 'PK-VCI-068', category: 'miscellaneous', unit: 'pcs', description: 'Export corrosion barrier pouch', reorderPoint: 200, active: true },
  { _id: '65d000000000000000000408', name: 'Semi-Synthetic CNC Coolant', sku: 'CONS-COOL-20', category: 'consumable', unit: 'liter', description: 'High-lubricity water soluble oil', reorderPoint: 40, active: true },
  { _id: '65d000000000000000000409', name: 'Laser Marker Fiber Lens Cap', sku: 'SP-LZR-02', category: 'machine_spare', unit: 'pair', description: 'Fused silica protective optics', reorderPoint: 4, active: true },
  { _id: '65d000000000000000000410', name: 'Ball Point Pen Blue (Office)', sku: 'STN-PEN-01', category: 'stationery', unit: 'box', description: 'Shopfloor clipboard stationery', reorderPoint: 10, active: true },
  { _id: '65d000000000000000000411', name: 'Solid Carbide Endmill 10mm 4-Flute', sku: 'EM-CARB-10', category: 'toolroom', unit: 'pcs', description: 'AlTiN coated milling cutter for CNC/VMC', reorderPoint: 8, active: true },
  { _id: '65d000000000000000000412', name: 'CNMG 120408 Carbide Finish Insert', sku: 'INS-CNMG-12', category: 'toolroom', unit: 'edges', description: 'Sandvik GC4325 finishing turning insert', reorderPoint: 20, active: true },
  { _id: '65d000000000000000000413', name: 'Carbide Thru-Coolant Drill 8.5mm', sku: 'DRL-CRB-085', category: 'toolroom', unit: 'pcs', description: 'Guhring RT100U 8.5mm thru-coolant drill', reorderPoint: 6, active: true },
  { _id: '65d000000000000000000414', name: 'Precision ER32 Spring Collet 10mm', sku: 'COL-ER32-10', category: 'toolroom', unit: 'pcs', description: 'Vertex ER32-10AA precision collet', reorderPoint: 4, active: true },
];

export const DEMO_STOCK = [
  { _id: '65d000000000000000000501', productId: DEMO_PRODUCTS[0], warehouseId: DEMO_WAREHOUSES[2], quantity: 145 },
  { _id: '65d000000000000000000502', productId: DEMO_PRODUCTS[1], warehouseId: DEMO_WAREHOUSES[2], quantity: 62 },
  { _id: '65d000000000000000000503', productId: DEMO_PRODUCTS[3], warehouseId: DEMO_WAREHOUSES[0], quantity: 940 },
  { _id: '65d000000000000000000504', productId: DEMO_PRODUCTS[4], warehouseId: DEMO_WAREHOUSES[0], quantity: 220 },
  { _id: '65d000000000000000000505', productId: DEMO_PRODUCTS[5], warehouseId: DEMO_WAREHOUSES[0], quantity: 48 },
  { _id: '65d000000000000000000506', productId: DEMO_PRODUCTS[6], warehouseId: DEMO_WAREHOUSES[0], quantity: 850 },
  { _id: '65d000000000000000000507', productId: DEMO_PRODUCTS[7], warehouseId: DEMO_WAREHOUSES[3], quantity: 110 },
  { _id: '65d000000000000000000508', productId: DEMO_PRODUCTS[8], warehouseId: DEMO_WAREHOUSES[3], quantity: 2 },
  { _id: '65d000000000000000000509', productId: DEMO_PRODUCTS[9], warehouseId: DEMO_WAREHOUSES[0], quantity: 4 },
  { _id: '65d000000000000000000510', productId: DEMO_PRODUCTS[10], warehouseId: DEMO_WAREHOUSES[3], quantity: 6 },
];

export const DEMO_MOVEMENTS = [
  { _id: '65d000000000000000000551', productId: DEMO_PRODUCTS[3], warehouseId: DEMO_WAREHOUSES[0], type: 'receipt', delta: 500, balance: 940, reference: 'PO-BHARAT-019', createdAt: daysAgo(4) },
  { _id: '65d000000000000000000552', productId: DEMO_PRODUCTS[0], warehouseId: DEMO_WAREHOUSES[2], type: 'adjustment', delta: 45, balance: 145, reference: 'BATCH-FG-2601', createdAt: daysAgo(1) },
  { _id: '65d000000000000000000553', productId: DEMO_PRODUCTS[4], warehouseId: DEMO_WAREHOUSES[1], type: 'transfer_out', delta: -120, balance: 220, reference: 'TR-10421', createdAt: daysAgo(2) },
];

export const DEMO_PURCHASE_ORDERS = [
  {
    _id: '65d000000000000000000601',
    supplierId: DEMO_SUPPLIERS[0]._id,
    warehouseId: DEMO_WAREHOUSES[0]._id,
    status: 'received',
    createdAt: daysAgo(7),
    lines: [{ productId: DEMO_PRODUCTS[3]._id, quantity: 500, received: 500, unitCost: 142 }],
  },
  {
    _id: '65d000000000000000000602',
    supplierId: DEMO_SUPPLIERS[3]._id,
    warehouseId: DEMO_WAREHOUSES[0]._id,
    status: 'partial',
    createdAt: daysAgo(3),
    lines: [{ productId: DEMO_PRODUCTS[4]._id, quantity: 400, received: 220, unitCost: 265 }],
  },
  {
    _id: '65d000000000000000000603',
    supplierId: DEMO_SUPPLIERS[2]._id,
    warehouseId: DEMO_WAREHOUSES[0]._id,
    status: 'ordered',
    createdAt: daysAgo(1),
    lines: [{ productId: DEMO_PRODUCTS[5]._id, quantity: 250, received: 0, unitCost: 48 }],
  },
];

export const DEMO_SALES_ORDERS = [
  {
    _id: '65d000000000000000000701',
    orderType: 'sales',
    orderNumber: 'SO-2026-104',
    customerId: DEMO_CUSTOMERS[0]._id,
    productId: DEMO_PRODUCTS[0]._id,
    quantity: 300,
    unitPrice: 780,
    totalAmount: 234000,
    sentQuantity: 100,
    remainingQuantity: 200,
    status: 'in_production',
    createdAt: daysAgo(6),
  },
  {
    _id: '65d000000000000000000702',
    orderType: 'sales',
    orderNumber: 'SO-2026-109',
    customerId: DEMO_CUSTOMERS[2]._id,
    productId: DEMO_PRODUCTS[1]._id,
    quantity: 120,
    unitPrice: 1450,
    totalAmount: 174000,
    sentQuantity: 40,
    remainingQuantity: 80,
    status: 'confirmed',
    createdAt: daysAgo(3),
  },
];

export const DEMO_JOBWORK_ORDERS = [
  {
    _id: '65d000000000000000000751',
    orderNumber: 'JW-MGL-052',
    customerId: DEMO_CUSTOMERS[1]._id,
    productId: DEMO_PRODUCTS[2]._id,
    orderedQuantity: 250,
    unitPrice: 320,
    totalAmount: 80000,
    inwardQuantity: 200,
    sentQuantity: 90,
    remainingQuantity: 160,
    processDescription: 'CNC finish turning + spline chamfer + cylindrical OD grinding',
    status: 'in_progress',
    notes: 'Return chips weekly to Mahindra Nashik',
    createdAt: daysAgo(5),
  },
];

export const DEMO_JOBWORK_MOVEMENTS = [
  { _id: '65d000000000000000000761', jobWorkOrderId: DEMO_JOBWORK_ORDERS[0]._id, direction: 'inward', documentNumber: 'DC-MGL-881', quantity: 200, createdAt: daysAgo(5), notes: 'Raw forged shafts received' },
  { _id: '65d000000000000000000762', jobWorkOrderId: DEMO_JOBWORK_ORDERS[0]._id, direction: 'outward', documentNumber: 'JW-OUT-311', quantity: 90, createdAt: daysAgo(1), notes: 'QC approved finish shafts dispatched' },
];

export const DEMO_JOBWORK_SCRAP = [
  { _id: '65d000000000000000000771', jobWorkOrderId: DEMO_JOBWORK_ORDERS[0]._id, materialDescription: 'EN24 CNC turning swarf / chips', quantity: 42.5, unit: 'kg', source: 'chips', ownership: 'customer', agreementReference: 'MGL-ANNUAL-SCRAP-26', disposition: 'held', notes: 'Stored in labelled drum' },
];

export const DEMO_MACHINES = [
  { _id: '65d000000000000000000801', name: 'Mazak QuickTurn 250 CNC', code: 'CNC-01', location: 'Bay 1' },
  { _id: '65d000000000000000000802', name: 'Haas VF-2SS 3-Axis VMC', code: 'VMC-02', location: 'Bay 1' },
  { _id: '65d000000000000000000803', name: 'HMT Cylindrical Grinder', code: 'GRD-03', location: 'Grinding Cell' },
];

export const DEMO_OPERATORS = [
  { _id: '65d000000000000000000821', name: 'Hitesh Patel', employeeCode: 'EMP-101', active: true },
  { _id: '65d000000000000000000822', name: 'Karan Jadeja', employeeCode: 'EMP-102', active: true },
  { _id: '65d000000000000000000823', name: 'Suresh Parmar', employeeCode: 'EMP-103', active: true },
];

export const DEMO_DRAWINGS = [
  { _id: '65d000000000000000000841', productId: DEMO_PRODUCTS[0]._id, drawingNumber: 'DRG-FLG-101', revisions: [{ revision: 'Rev-C', notes: 'Updated 12mm PCD bolt hole tolerance +0.02/-0.00' }] },
  { _id: '65d000000000000000000842', productId: DEMO_PRODUCTS[1]._id, drawingNumber: 'DRG-MAN-204', revisions: [{ revision: 'Rev-B', notes: 'Chamfer relief added on Port B' }] },
];

export const DEMO_MATERIAL_LOTS = [
  { _id: '65d000000000000000000861', lotNumber: 'LOT-EN24-904', materialName: 'EN24 Bright Bar HT-992', supplierId: DEMO_SUPPLIERS[0]._id, orderType: 'sales', orderId: DEMO_SALES_ORDERS[0]._id, quantity: 320, qcStatus: 'pass', qcNotes: 'Spectro & hardness 28 HRC verified' },
  { _id: '65d000000000000000000862', lotNumber: 'LOT-EN19-212', materialName: 'EN19 Forged Blank Batch 212', supplierId: DEMO_SUPPLIERS[3]._id, orderType: 'sales', orderId: DEMO_SALES_ORDERS[0]._id, quantity: 220, qcStatus: 'pending', qcNotes: 'Awaiting ultrasonic & visual crack check' },
];

const STEP_TURN = '65d000000000000000000881';
const STEP_VMC = '65d000000000000000000882';
const STEP_QC = '65d000000000000000000883';

export const DEMO_ROUTINGS = [
  {
    _id: '65d000000000000000000880',
    productId: DEMO_PRODUCTS[0]._id,
    revision: 'R3',
    active: true,
    locked: true,
    steps: [
      { _id: STEP_TURN, name: 'Setup 1: CNC OD/ID Turning', operationType: 'machining', machineId: DEMO_MACHINES[0]._id },
      { _id: STEP_VMC, name: 'Setup 2: VMC PCD Drilling', operationType: 'machining', machineId: DEMO_MACHINES[1]._id },
      { _id: STEP_QC, name: 'Setup 3: Final CMM / Bore QC', operationType: 'qc', machineId: null },
    ],
  },
];

export const DEMO_QC_TEMPLATES = [
  {
    _id: '65d000000000000000000890',
    productId: DEMO_PRODUCTS[0]._id,
    inspectionType: 'final',
    setupStepId: STEP_QC,
    revision: 'Q1',
    active: true,
    parameters: [
      { parameterName: 'Bore ID', nominal: 42.0, lowerTolerance: 41.98, upperTolerance: 42.02, instrument: 'Air Plug Gauge', unit: 'mm' },
      { parameterName: 'Outer Diameter', nominal: 88.0, lowerTolerance: 87.95, upperTolerance: 88.05, instrument: 'Digital Micrometer', unit: 'mm' },
    ],
  },
];

export const DEMO_BATCHES = [
  {
    _id: '65d000000000000000000901',
    batchNumber: 'BATCH-2026-041',
    orderType: 'sales',
    orderId: DEMO_SALES_ORDERS[0]._id,
    productId: DEMO_PRODUCTS[0]._id,
    drawingId: DEMO_DRAWINGS[0]._id,
    drawingRevision: 'Rev-C',
    materialLotIds: [DEMO_MATERIAL_LOTS[0]._id],
    plannedQuantity: 200,
    routingId: DEMO_ROUTINGS[0]._id,
    actualQuantityProduced: 145,
    rejectedQuantity: 2,
    reworkQuantity: 3,
    status: 'running',
  },
  {
    _id: '65d000000000000000000902',
    batchNumber: 'BATCH-2026-042',
    orderType: 'sales',
    orderId: DEMO_SALES_ORDERS[1]._id,
    productId: DEMO_PRODUCTS[1]._id,
    plannedQuantity: 80,
    actualQuantityProduced: 40,
    rejectedQuantity: 0,
    reworkQuantity: 0,
    status: 'approved',
  },
];

export const DEMO_PRODUCTION_RECORDS = [
  { _id: '65d000000000000000000911', batchId: DEMO_BATCHES[0]._id, setupStepId: STEP_TURN, machineId: DEMO_MACHINES[0]._id, operatorId: DEMO_OPERATORS[0]._id, quantity: 165, okQuantity: 162, rejectedQuantity: 1, reworkQuantity: 2, shift: 'Day', notes: 'Clean surface finish Ra 0.8', createdAt: daysAgo(1) },
  { _id: '65d000000000000000000912', batchId: DEMO_BATCHES[0]._id, setupStepId: STEP_VMC, machineId: DEMO_MACHINES[1]._id, operatorId: DEMO_OPERATORS[1]._id, quantity: 148, okQuantity: 145, rejectedQuantity: 1, reworkQuantity: 2, shift: 'Day', notes: 'PCD 6x M8 tapped', createdAt: new Date().toISOString() },
];

export const DEMO_SETUP_EXECUTIONS = [
  { _id: '65d000000000000000000921', batchId: DEMO_BATCHES[0]._id, routingId: DEMO_ROUTINGS[0]._id, setupStepId: STEP_TURN, sequence: 0, receivedQuantity: 200, processedQuantity: 165, transferredQuantity: 155, stepName: 'Setup 1: CNC OD/ID Turning' },
  { _id: '65d000000000000000000922', batchId: DEMO_BATCHES[0]._id, routingId: DEMO_ROUTINGS[0]._id, setupStepId: STEP_VMC, sequence: 1, receivedQuantity: 155, processedQuantity: 148, transferredQuantity: 120, stepName: 'Setup 2: VMC PCD Drilling' },
  { _id: '65d000000000000000000923', batchId: DEMO_BATCHES[0]._id, routingId: DEMO_ROUTINGS[0]._id, setupStepId: STEP_QC, sequence: 2, receivedQuantity: 120, processedQuantity: 100, transferredQuantity: 100, stepName: 'Setup 3: Final CMM / Bore QC' },
];

export const DEMO_INSPECTIONS = [
  {
    _id: '65d000000000000000000931',
    batchId: DEMO_BATCHES[1]._id,
    inspectionType: 'final',
    reportNumber: 'QC-2026-118',
    shift: 'Day',
    drawingRevision: 'Rev-B',
    populationQuantity: 40,
    inspectedQuantity: 40,
    okQuantity: 40,
    rejectedQuantity: 0,
    reworkQuantity: 0,
    overallResult: 'pass',
    approvedAt: daysAgo(1),
    measurements: [{ parameterName: 'Port Thread Pitch', lowerTolerance: 1.48, upperTolerance: 1.52, actualValue: 1.5, result: 'pass' }],
    serialInspections: [],
  },
  {
    _id: '65d000000000000000000932',
    batchId: DEMO_BATCHES[0]._id,
    inspectionType: 'final',
    setupStepId: STEP_QC,
    reportNumber: 'QC-2026-124',
    shift: 'Day',
    drawingRevision: 'Rev-C',
    populationQuantity: 100,
    inspectedQuantity: 10,
    okQuantity: 100,
    rejectedQuantity: 0,
    reworkQuantity: 0,
    overallResult: 'pass',
    measurements: [{ parameterName: 'Bore ID', lowerTolerance: 41.98, upperTolerance: 42.02, actualValue: 42.005, result: 'pass' }],
    serialInspections: [
      { serialNumber: 'SN-104-001', disposition: 'ok', measurements: [{ parameterName: 'Bore ID', nominal: 42, lowerTolerance: 41.98, upperTolerance: 42.02, actualValue: 42.01, result: 'pass' }] },
      { serialNumber: 'SN-104-002', disposition: 'ok', measurements: [{ parameterName: 'Bore ID', nominal: 42, lowerTolerance: 41.98, upperTolerance: 42.02, actualValue: 41.99, result: 'pass' }] },
    ],
  },
];

export const DEMO_DISPATCHES = [
  { _id: '65d000000000000000000941', batchId: DEMO_BATCHES[0]._id, orderId: DEMO_SALES_ORDERS[0]._id, dispatchNumber: 'DSP-2026-088', quantity: 100, dispatchedAt: daysAgo(2) },
  { _id: '65d000000000000000000942', batchId: DEMO_BATCHES[1]._id, orderId: DEMO_SALES_ORDERS[1]._id, dispatchNumber: 'DSP-2026-089', quantity: 40, dispatchedAt: daysAgo(1) },
];

export const DEMO_TOOL_ITEMS = [
  { _id: '65d000000000000000001001', productId: DEMO_PRODUCTS[11], code: 'INS-CNMG-12', name: 'CNMG 120408 Carbide Finish Insert', category: 'insert', manufacturer: 'Sandvik', manufacturerCode: 'CNMG120408-PM 4325', grade: 'GC4325', unit: 'edges', reorderPoint: 20 },
  { _id: '65d000000000000000001002', productId: DEMO_PRODUCTS[10], code: 'EM-CARB-10', name: 'Solid Carbide Endmill 10mm 4-Flute', category: 'endmill', manufacturer: 'Kennametal', manufacturerCode: 'KCPM15-10', grade: 'AlTiN', diameter: 10, unit: 'pcs', reorderPoint: 8 },
  { _id: '65d000000000000000001003', productId: DEMO_PRODUCTS[12], code: 'DRL-CRB-085', name: 'Carbide Thru-Coolant Drill 8.5mm', category: 'drill', manufacturer: 'Guhring', manufacturerCode: 'RT100U-8.5', diameter: 8.5, unit: 'pcs', reorderPoint: 6 },
  { _id: '65d000000000000000001004', productId: DEMO_PRODUCTS[13], code: 'COL-ER32-10', name: 'Precision ER32 Spring Collet 10mm', category: 'special', manufacturer: 'Vertex', manufacturerCode: 'ER32-10AA', diameter: 10, unit: 'pcs', reorderPoint: 4 },
];

export const DEMO_TOOL_BALANCES = [
  { _id: '65d000000000000000001011', toolId: DEMO_TOOL_ITEMS[0], available: 8, issued: 16, worn: 12, atRegrinder: 0, scrapped: 4 },
  { _id: '65d000000000000000001012', toolId: DEMO_TOOL_ITEMS[1], available: 3, issued: 5, worn: 4, atRegrinder: 6, scrapped: 1 },
  { _id: '65d000000000000000001013', toolId: DEMO_TOOL_ITEMS[2], available: 14, issued: 4, worn: 2, atRegrinder: 0, scrapped: 0 },
  { _id: '65d000000000000000001014', toolId: DEMO_TOOL_ITEMS[3], available: 9, issued: 3, worn: 0, atRegrinder: 0, scrapped: 0 },
];

export const DEMO_TOOL_MOVEMENTS = [
  { _id: '65d000000000000000001021', toolId: DEMO_TOOL_ITEMS[0]._id, type: 'issue', quantity: 8, machineId: DEMO_MACHINES[0]._id, operatorId: DEMO_OPERATORS[0]._id, shift: 'Day', reference: 'BATCH-2026-041', createdAt: daysAgo(1) },
  { _id: '65d000000000000000001022', toolId: DEMO_TOOL_ITEMS[1]._id, type: 'regrind_send', quantity: 6, machineId: DEMO_MACHINES[1]._id, shift: 'Day', reference: 'RG-2026-009', createdAt: daysAgo(3) },
];

export const DEMO_TOOL_REGRINDS = [
  { _id: '65d000000000000000001031', toolId: DEMO_TOOL_ITEMS[1]._id, reference: 'RG-2026-009', supplierId: DEMO_SUPPLIERS[1]._id, sentQuantity: 6, receivedQuantity: 0, convertedQuantity: 0, scrappedQuantity: 0, status: 'sent', notes: 'Re-coat TiAlN after flute sharpening' },
];

export const DEMO_BOMS = [
  {
    _id: '65d000000000000000001101',
    productId: DEMO_PRODUCTS[0]._id,
    revision: 'BOM-R2',
    active: true,
    locked: true,
    notes: 'Complete flange manufacturing recipe: forging blank, anti-rust packing, turning/VMC tooling & collet',
    materials: [
      { productId: DEMO_PRODUCTS[4]._id, role: 'raw_material', quantityPerUnit: 1, unit: 'nos', wastagePercent: 2, supplierId: DEMO_SUPPLIERS[3]._id, notes: '1 blank per finished flange' },
      { productId: DEMO_PRODUCTS[6]._id, role: 'packing_material', quantityPerUnit: 1, unit: 'pcs', wastagePercent: 0, supplierId: DEMO_SUPPLIERS[2]._id, notes: 'Individual VCI rust bag' },
      { productId: DEMO_PRODUCTS[5]._id, role: 'packing_material', quantityPerUnit: 0.05, unit: 'box', wastagePercent: 0, supplierId: DEMO_SUPPLIERS[2]._id, notes: '1 carton per 20 pcs' },
      { productId: DEMO_PRODUCTS[7]._id, role: 'consumable', quantityPerUnit: 0.04, unit: 'liter', wastagePercent: 5, supplierId: DEMO_SUPPLIERS[1]._id, notes: 'Coolant top-up allocation' },
    ],
    operations: [
      {
        name: 'Setup 1: CNC OD / Bore Rough & Finish',
        operationType: 'machining',
        machineId: DEMO_MACHINES[0]._id,
        cycleMinutes: 4.5,
        notes: 'Use ER32 collet holder at 1800 RPM',
        resources: [
          { productId: DEMO_PRODUCTS[11]._id, name: 'CNMG 120408 Carbide Finish Insert', kind: 'insert', quantity: 2, toolLifeQty: 80, notes: '2 cutting edges per flange run' },
          { productId: DEMO_PRODUCTS[13]._id, name: 'Precision ER32 Spring Collet 10mm', kind: 'collet', quantity: 1, toolLifeQty: 2500, notes: 'Spindle collet' },
        ],
      },
      {
        name: 'Setup 2: VMC Bolt-Circle Milling & Drilling',
        operationType: 'machining',
        machineId: DEMO_MACHINES[1]._id,
        cycleMinutes: 3.2,
        notes: '6-hole PCD + countersink',
        resources: [
          { productId: DEMO_PRODUCTS[10]._id, name: 'Solid Carbide Endmill 10mm 4-Flute', kind: 'endmill', quantity: 1, toolLifeQty: 150, notes: 'Spot pocket milling' },
          { productId: DEMO_PRODUCTS[12]._id, name: 'Carbide Thru-Coolant Drill 8.5mm', kind: 'drill', quantity: 1, toolLifeQty: 240, notes: 'Coolant thru hole' },
        ],
      },
    ],
  },
];

export const DEMO_WORK_ORDERS = [
  { _id: '65d000000000000000001121', number: 'MWO-2026-031', orderType: 'sales', orderId: DEMO_SALES_ORDERS[0]._id, productId: DEMO_PRODUCTS[0]._id, bomId: DEMO_BOMS[0]._id, routingId: DEMO_ROUTINGS[0]._id, batchId: DEMO_BATCHES[0]._id, quantity: 200, notes: 'Priority export dispatch schedule' },
];

export const DEMO_REQUISITIONS = [
  { _id: '65d000000000000000001141', number: 'MRF-2026-014', department: 'Production', productId: DEMO_PRODUCTS[4]._id, quantity: 300, issuedQuantity: 180, supplierId: DEMO_SUPPLIERS[3]._id, status: 'partial', purpose: 'Batch 041 Forged Flange Blanks' },
  { _id: '65d000000000000000001142', number: 'MRF-2026-015', department: 'Packing', productId: DEMO_PRODUCTS[5]._id, quantity: 150, issuedQuantity: 0, supplierId: DEMO_SUPPLIERS[2]._id, status: 'pending', purpose: 'Export 5-ply cartons for SO-2026-104' },
];

export const DEMO_INDENTS = [
  { _id: '65d000000000000000001151', number: 'IND-2026-008', requisitionId: DEMO_REQUISITIONS[1]._id, productId: DEMO_PRODUCTS[5]._id, quantity: 150, supplierId: DEMO_SUPPLIERS[2]._id, warehouseId: DEMO_WAREHOUSES[0]._id, status: 'approved', notes: 'Approved by Store Head' },
];

export const DEMO_ISSUES = [
  { _id: '65d000000000000000001161', number: 'ISS-2026-029', requisitionId: DEMO_REQUISITIONS[0]._id, productId: DEMO_PRODUCTS[4]._id, warehouseId: DEMO_WAREHOUSES[0]._id, quantity: 180, machineId: DEMO_MACHINES[0]._id, operatorId: DEMO_OPERATORS[0]._id, shift: 'Day', notes: 'Issued for Setup 1 turning' },
];

export const DEMO_PROCUREMENT_REQ = [
  { orderId: DEMO_SALES_ORDERS[0]._id, orderNumber: 'SO-2026-104', orderType: 'sales', bomId: DEMO_BOMS[0]._id, productId: DEMO_PRODUCTS[4]._id, required: 306, available: 220, shortage: 86, supplierId: DEMO_SUPPLIERS[3]._id, customerOwnedMaterial: false },
];

// --- FINANCE & TALLY SEEDED DATA (balanced Dr === Cr) ---
const GRP_CAPITAL = '65d000000000000000002001';
const GRP_DEBTORS = '65d000000000000000002002';
const GRP_CREDITORS = '65d000000000000000002003';
const GRP_BANK = '65d000000000000000002004';
const GRP_CASH = '65d000000000000000002005';
const GRP_DUTIES = '65d000000000000000002006';
const GRP_SALES = '65d000000000000000002007';
const GRP_PURCHASE = '65d000000000000000002008';
const GRP_DIR_EXP = '65d000000000000000002009';
const GRP_IND_EXP = '65d000000000000000002010';
const GRP_CUR_LIAB = '65d000000000000000002011';
const GRP_FIXED_ASSET = '65d000000000000000002012';

export const DEMO_FIN_GROUPS = [
  { _id: GRP_CAPITAL, name: 'Capital Account', parentGroup: 'Primary', nature: 'liabilities', affectsGrossProfit: false, isPrimary: true },
  { _id: GRP_FIXED_ASSET, name: 'Fixed Assets', parentGroup: 'Primary', nature: 'assets', affectsGrossProfit: false, isPrimary: true },
  { _id: GRP_DEBTORS, name: 'Sundry Debtors', parentGroup: 'Current Assets', nature: 'assets', affectsGrossProfit: false },
  { _id: GRP_CREDITORS, name: 'Sundry Creditors', parentGroup: 'Current Liabilities', nature: 'liabilities', affectsGrossProfit: false },
  { _id: GRP_BANK, name: 'Bank Accounts', parentGroup: 'Current Assets', nature: 'assets', affectsGrossProfit: false },
  { _id: GRP_CASH, name: 'Cash-in-Hand', parentGroup: 'Current Assets', nature: 'assets', affectsGrossProfit: false },
  { _id: GRP_DUTIES, name: 'Duties & Taxes', parentGroup: 'Current Liabilities', nature: 'liabilities', affectsGrossProfit: false },
  { _id: GRP_CUR_LIAB, name: 'Current Liabilities', parentGroup: 'Primary', nature: 'liabilities', affectsGrossProfit: false, isPrimary: true },
  { _id: GRP_SALES, name: 'Sales Accounts', parentGroup: 'Primary', nature: 'income', affectsGrossProfit: true, isPrimary: true },
  { _id: GRP_PURCHASE, name: 'Purchase Accounts', parentGroup: 'Primary', nature: 'expenses', affectsGrossProfit: true, isPrimary: true },
  { _id: GRP_DIR_EXP, name: 'Direct Expenses', parentGroup: 'Primary', nature: 'expenses', affectsGrossProfit: true, isPrimary: true },
  { _id: GRP_IND_EXP, name: 'Indirect Expenses', parentGroup: 'Primary', nature: 'expenses', affectsGrossProfit: false, isPrimary: true },
];

const LDG_CAP = '65d000000000000000002101';
const LDG_CNC_ASSET = '65d000000000000000002102';
const LDG_BANK = '65d000000000000000002103';
const LDG_CASH = '65d000000000000000002104';
const LDG_TATA = '65d000000000000000002105';
const LDG_AEGIS = '65d000000000000000002106';
const LDG_BHARAT = '65d000000000000000002107';
const LDG_KULKARNI = '65d000000000000000002108';
const LDG_SALES = '65d000000000000000002109';
const LDG_PURCHASE = '65d000000000000000002110';
const LDG_OUT_CGST = '65d000000000000000002111';
const LDG_OUT_SGST = '65d000000000000000002112';
const LDG_OUT_IGST = '65d000000000000000002113';
const LDG_IN_CGST = '65d000000000000000002114';
const LDG_IN_SGST = '65d000000000000000002115';
const LDG_IN_IGST = '65d000000000000000002116';
const LDG_SAL_EXP = '65d000000000000000002117';
const LDG_POWER_EXP = '65d000000000000000002118';
const LDG_TDS = '65d000000000000000002119';

const gRef = (id) => DEMO_FIN_GROUPS.find((g) => g._id === id);

export const DEMO_LEDGERS = [
  { _id: LDG_CAP, name: 'Capital Account', groupId: gRef(GRP_CAPITAL), openingBalance: 1500000, openingType: 'Cr', gstRegistrationType: 'NA' },
  { _id: LDG_CNC_ASSET, name: 'CNC Plant & Machinery A/c', groupId: gRef(GRP_FIXED_ASSET), openingBalance: 1000000, openingType: 'Dr', gstRegistrationType: 'NA' },
  { _id: LDG_BANK, name: 'HDFC Bank Current A/c', groupId: gRef(GRP_BANK), openingBalance: 420000, openingType: 'Dr', bankName: 'HDFC Bank', bankAccountNumber: '50200084912011', ifsc: 'HDFC0000412', gstRegistrationType: 'NA' },
  { _id: LDG_CASH, name: 'Cash', groupId: gRef(GRP_CASH), openingBalance: 80000, openingType: 'Dr', gstRegistrationType: 'NA' },
  { _id: LDG_TATA, name: 'Tata AutoComp Systems Ltd.', groupId: gRef(GRP_DEBTORS), openingBalance: 0, openingType: 'Dr', partyType: 'customer', gstin: '27AAACT1001A1Z5', state: 'Maharashtra', gstRegistrationType: 'Regular', maintainBillByBill: true },
  { _id: LDG_AEGIS, name: 'Aegis Hydraulics Gujarat', groupId: gRef(GRP_DEBTORS), openingBalance: 0, openingType: 'Dr', partyType: 'customer', gstin: '24AAACA6610C1Z3', state: 'Gujarat', gstRegistrationType: 'Regular', maintainBillByBill: true },
  { _id: LDG_BHARAT, name: 'Bharat Alloy Steels Pvt. Ltd.', groupId: gRef(GRP_CREDITORS), openingBalance: 0, openingType: 'Cr', partyType: 'supplier', gstin: '24AAACB4411D1Z8', state: 'Gujarat', gstRegistrationType: 'Regular', maintainBillByBill: true },
  { _id: LDG_KULKARNI, name: 'Kulkarni Forgings & Casting', groupId: gRef(GRP_CREDITORS), openingBalance: 0, openingType: 'Cr', partyType: 'supplier', gstin: '27AAACK5520P1Z9', state: 'Maharashtra', gstRegistrationType: 'Regular', maintainBillByBill: true },
  { _id: LDG_SALES, name: 'Sales A/c', groupId: gRef(GRP_SALES), openingBalance: 0, openingType: 'Cr', gstRegistrationType: 'NA' },
  { _id: LDG_PURCHASE, name: 'Purchase A/c', groupId: gRef(GRP_PURCHASE), openingBalance: 0, openingType: 'Dr', gstRegistrationType: 'NA' },
  { _id: LDG_OUT_CGST, name: 'Output CGST', groupId: gRef(GRP_DUTIES), openingBalance: 0, openingType: 'Cr', taxType: 'CGST', taxRate: 9 },
  { _id: LDG_OUT_SGST, name: 'Output SGST', groupId: gRef(GRP_DUTIES), openingBalance: 0, openingType: 'Cr', taxType: 'SGST', taxRate: 9 },
  { _id: LDG_OUT_IGST, name: 'Output IGST', groupId: gRef(GRP_DUTIES), openingBalance: 0, openingType: 'Cr', taxType: 'IGST', taxRate: 18 },
  { _id: LDG_IN_CGST, name: 'Input CGST', groupId: gRef(GRP_DUTIES), openingBalance: 0, openingType: 'Dr', taxType: 'CGST', taxRate: 9 },
  { _id: LDG_IN_SGST, name: 'Input SGST', groupId: gRef(GRP_DUTIES), openingBalance: 0, openingType: 'Dr', taxType: 'SGST', taxRate: 9 },
  { _id: LDG_IN_IGST, name: 'Input IGST', groupId: gRef(GRP_DUTIES), openingBalance: 0, openingType: 'Dr', taxType: 'IGST', taxRate: 18 },
  { _id: LDG_SAL_EXP, name: 'Salary & Wages Expense', groupId: gRef(GRP_DIR_EXP), openingBalance: 0, openingType: 'Dr' },
  { _id: LDG_POWER_EXP, name: 'Manufacturing Power & Fuel', groupId: gRef(GRP_DIR_EXP), openingBalance: 0, openingType: 'Dr' },
  { _id: LDG_TDS, name: 'TDS Payable', groupId: gRef(GRP_DUTIES), openingBalance: 0, openingType: 'Cr', taxType: 'TDS', tdsSection: '194C' },
];

export const DEMO_COST_CATEGORIES = [
  { _id: '65d000000000000000002201', name: 'Production Cells', allocateRevenue: true, allocateNonRevenue: false },
];

export const DEMO_COST_CENTRES = [
  { _id: '65d000000000000000002211', name: 'CNC Turning Line 1', categoryId: { _id: '65d000000000000000002201', name: 'Production Cells' } },
  { _id: '65d000000000000000002212', name: 'VMC Milling Bay', categoryId: { _id: '65d000000000000000002201', name: 'Production Cells' } },
  { _id: '65d000000000000000002213', name: 'Toolroom & Maintenance', categoryId: { _id: '65d000000000000000002201', name: 'Production Cells' } },
];

const V1_E1 = '65d000000000000000002311';
const V3_E1 = '65d000000000000000002331';
const V4_E1 = '65d000000000000000002341';
const V5_E1 = '65d000000000000000002351';

export const DEMO_VOUCHERS = [
  {
    _id: '65d000000000000000002301',
    voucherNumber: 'INV-0001',
    voucherType: 'Sales',
    date: dayStrAgo(5),
    partyLedgerId: { _id: LDG_TATA, name: 'Tata AutoComp Systems Ltd.', gstin: '27AAACT1001A1Z5', state: 'Maharashtra', gstRegistrationType: 'Regular' },
    referenceNumber: 'INV-0001',
    placeOfSupply: 'Maharashtra',
    gstType: 'inter',
    status: 'posted',
    narration: 'Supply of 300 CNC Precision Drive Flanges against PO-TATA-998',
    entries: [
      { _id: V1_E1, ledgerId: { _id: LDG_TATA, name: 'Tata AutoComp Systems Ltd.' }, type: 'Dr', amount: 276120, billType: 'New Ref', billRef: 'INV-0001', dueDate: dayStrAgo(-25) },
      { _id: '65d000000000000000002312', ledgerId: { _id: LDG_SALES, name: 'Sales A/c' }, type: 'Cr', amount: 234000, costCentreId: DEMO_COST_CENTRES[0]._id },
      { _id: '65d000000000000000002313', ledgerId: { _id: LDG_OUT_IGST, name: 'Output IGST' }, type: 'Cr', amount: 42120 },
    ],
    inventoryLines: [
      { productId: DEMO_PRODUCTS[0]._id, description: 'Precision Drive Flange 42CrMo4', hsnCode: '87089900', quantity: 300, unit: 'pcs', rate: 780, discountPercent: 0, gstRate: 18, taxableAmount: 234000, cgst: 0, sgst: 0, igst: 42120, total: 276120 },
    ],
  },
  {
    _id: '65d000000000000000002302',
    voucherNumber: 'INV-0002',
    voucherType: 'Sales',
    date: dayStrAgo(2),
    partyLedgerId: { _id: LDG_AEGIS, name: 'Aegis Hydraulics Gujarat', gstin: '24AAACA6610C1Z3', state: 'Gujarat', gstRegistrationType: 'Regular' },
    referenceNumber: 'INV-0002',
    placeOfSupply: 'Gujarat',
    gstType: 'intra',
    status: 'posted',
    narration: 'Supply of Hydraulic Valve Manifold Blocks (Intra-state CGST+SGST)',
    entries: [
      { _id: '65d000000000000000002321', ledgerId: { _id: LDG_AEGIS, name: 'Aegis Hydraulics Gujarat' }, type: 'Dr', amount: 205320, billType: 'New Ref', billRef: 'INV-0002', dueDate: dayStrAgo(-15) },
      { _id: '65d000000000000000002322', ledgerId: { _id: LDG_SALES, name: 'Sales A/c' }, type: 'Cr', amount: 174000, costCentreId: DEMO_COST_CENTRES[1]._id },
      { _id: '65d000000000000000002323', ledgerId: { _id: LDG_OUT_CGST, name: 'Output CGST' }, type: 'Cr', amount: 15660 },
      { _id: '65d000000000000000002324', ledgerId: { _id: LDG_OUT_SGST, name: 'Output SGST' }, type: 'Cr', amount: 15660 },
    ],
    inventoryLines: [
      { productId: DEMO_PRODUCTS[1]._id, description: 'Hydraulic Valve Manifold Block', hsnCode: '84819090', quantity: 120, unit: 'nos', rate: 1450, discountPercent: 0, gstRate: 18, taxableAmount: 174000, cgst: 15660, sgst: 15660, igst: 0, total: 205320 },
    ],
  },
  {
    _id: '65d000000000000000002303',
    voucherNumber: 'PUR-0001',
    voucherType: 'Purchase',
    date: dayStrAgo(6),
    partyLedgerId: { _id: LDG_BHARAT, name: 'Bharat Alloy Steels Pvt. Ltd.', gstin: '24AAACB4411D1Z8', state: 'Gujarat', gstRegistrationType: 'Regular' },
    referenceNumber: 'BAS/26-27/441',
    placeOfSupply: 'Gujarat',
    gstType: 'intra',
    status: 'posted',
    narration: 'Purchase of 500 kg EN24 Alloy Steel Round Bar',
    entries: [
      { _id: V3_E1, ledgerId: { _id: LDG_BHARAT, name: 'Bharat Alloy Steels Pvt. Ltd.' }, type: 'Cr', amount: 83780, billType: 'New Ref', billRef: 'BAS/26-27/441', dueDate: dayStrAgo(-10) },
      { _id: '65d000000000000000002332', ledgerId: { _id: LDG_PURCHASE, name: 'Purchase A/c' }, type: 'Dr', amount: 71000, costCentreId: DEMO_COST_CENTRES[0]._id },
      { _id: '65d000000000000000002333', ledgerId: { _id: LDG_IN_CGST, name: 'Input CGST' }, type: 'Dr', amount: 6390 },
      { _id: '65d000000000000000002334', ledgerId: { _id: LDG_IN_SGST, name: 'Input SGST' }, type: 'Dr', amount: 6390 },
    ],
    inventoryLines: [
      { productId: DEMO_PRODUCTS[3]._id, description: 'EN24 Alloy Steel Round Bar 95mm', hsnCode: '72283029', quantity: 500, unit: 'kg', rate: 142, discountPercent: 0, gstRate: 18, taxableAmount: 71000, cgst: 6390, sgst: 6390, igst: 0, total: 83780 },
    ],
  },
  {
    _id: '65d000000000000000002304',
    voucherNumber: 'PUR-0002',
    voucherType: 'Purchase',
    date: dayStrAgo(3),
    partyLedgerId: { _id: LDG_KULKARNI, name: 'Kulkarni Forgings & Casting', gstin: '27AAACK5520P1Z9', state: 'Maharashtra', gstRegistrationType: 'Regular' },
    referenceNumber: 'KFC/26/819',
    placeOfSupply: 'Gujarat',
    gstType: 'inter',
    tdsSection: '194C',
    tdsAmount: 1060,
    status: 'posted',
    narration: 'Forged Flange Blanks 400 nos (TDS u/s 194C 1%)',
    entries: [
      { _id: '65d000000000000000002340', ledgerId: { _id: LDG_KULKARNI, name: 'Kulkarni Forgings & Casting' }, type: 'Cr', amount: 124020, billType: 'New Ref', billRef: 'KFC/26/819', dueDate: dayStrAgo(-20) },
      { _id: '65d000000000000000002342', ledgerId: { _id: LDG_PURCHASE, name: 'Purchase A/c' }, type: 'Dr', amount: 106000, costCentreId: DEMO_COST_CENTRES[0]._id },
      { _id: '65d000000000000000002343', ledgerId: { _id: LDG_IN_IGST, name: 'Input IGST' }, type: 'Dr', amount: 19080 },
      { _id: '65d000000000000000002344', ledgerId: { _id: LDG_TDS, name: 'TDS Payable' }, type: 'Cr', amount: 1060 },
    ],
    inventoryLines: [
      { productId: DEMO_PRODUCTS[4]._id, description: 'EN19 Forged Flange Blank', hsnCode: '73269099', quantity: 400, unit: 'nos', rate: 265, discountPercent: 0, gstRate: 18, taxableAmount: 106000, cgst: 0, sgst: 0, igst: 19080, total: 125080 },
    ],
  },
  {
    _id: '65d000000000000000002305',
    voucherNumber: 'RCP-0001',
    voucherType: 'Receipt',
    date: dayStrAgo(1),
    partyLedgerId: { _id: LDG_TATA, name: 'Tata AutoComp Systems Ltd.' },
    referenceNumber: 'NEFT-TATA-7812',
    status: 'posted',
    narration: 'Part NEFT payment received against INV-0001',
    entries: [
      { _id: V4_E1, ledgerId: { _id: LDG_BANK, name: 'HDFC Bank Current A/c' }, type: 'Dr', amount: 150000, instrumentNo: 'HDFCN991822', instrumentDate: dayStrAgo(1), isReconciled: true, bankDate: dayStrAgo(1) },
      { _id: '65d000000000000000002352', ledgerId: { _id: LDG_TATA, name: 'Tata AutoComp Systems Ltd.' }, type: 'Cr', amount: 150000, billType: 'Agst Ref', billRef: 'INV-0001' },
    ],
  },
  {
    _id: '65d000000000000000002306',
    voucherNumber: 'PAY-0001',
    voucherType: 'Payment',
    date: dayStrAgo(1),
    referenceNumber: 'PGVCL-BILL-12',
    status: 'posted',
    narration: 'Industrial HT Power & Compressor Electricity Bill',
    entries: [
      { _id: '65d000000000000000002361', ledgerId: { _id: LDG_POWER_EXP, name: 'Manufacturing Power & Fuel' }, type: 'Dr', amount: 34500, costCentreId: DEMO_COST_CENTRES[0]._id },
      { _id: V5_E1, ledgerId: { _id: LDG_BANK, name: 'HDFC Bank Current A/c' }, type: 'Cr', amount: 34500, instrumentNo: 'CHQ-40192', instrumentDate: dayStrAgo(1), isReconciled: false },
    ],
  },
];

// Mathematically balanced Trial Balance / P&L / Balance Sheet derived from above opening + posted vouchers:
export const DEMO_FIN_SUMMARY = {
  trialBalance: [
    { ledgerId: LDG_CAP, name: 'Capital Account', groupName: 'Capital Account', nature: 'liabilities', openingDr: 0, openingCr: 1500000, periodDebit: 0, periodCredit: 0, closingDr: 0, closingCr: 1500000, closingSigned: -1500000 },
    { ledgerId: LDG_CNC_ASSET, name: 'CNC Plant & Machinery A/c', groupName: 'Fixed Assets', nature: 'assets', openingDr: 1000000, openingCr: 0, periodDebit: 0, periodCredit: 0, closingDr: 1000000, closingCr: 0, closingSigned: 1000000 },
    { ledgerId: LDG_BANK, name: 'HDFC Bank Current A/c', groupName: 'Bank Accounts', nature: 'assets', openingDr: 420000, openingCr: 0, periodDebit: 150000, periodCredit: 34500, closingDr: 535500, closingCr: 0, closingSigned: 535500 },
    { ledgerId: LDG_CASH, name: 'Cash', groupName: 'Cash-in-Hand', nature: 'assets', openingDr: 80000, openingCr: 0, periodDebit: 0, periodCredit: 0, closingDr: 80000, closingCr: 0, closingSigned: 80000 },
    { ledgerId: LDG_TATA, name: 'Tata AutoComp Systems Ltd.', groupName: 'Sundry Debtors', nature: 'assets', openingDr: 0, openingCr: 0, periodDebit: 276120, periodCredit: 150000, closingDr: 126120, closingCr: 0, closingSigned: 126120 },
    { ledgerId: LDG_AEGIS, name: 'Aegis Hydraulics Gujarat', groupName: 'Sundry Debtors', nature: 'assets', openingDr: 0, openingCr: 0, periodDebit: 205320, periodCredit: 0, closingDr: 205320, closingCr: 0, closingSigned: 205320 },
    { ledgerId: LDG_BHARAT, name: 'Bharat Alloy Steels Pvt. Ltd.', groupName: 'Sundry Creditors', nature: 'liabilities', openingDr: 0, openingCr: 0, periodDebit: 0, periodCredit: 83780, closingDr: 0, closingCr: 83780, closingSigned: -83780 },
    { ledgerId: LDG_KULKARNI, name: 'Kulkarni Forgings & Casting', groupName: 'Sundry Creditors', nature: 'liabilities', openingDr: 0, openingCr: 0, periodDebit: 0, periodCredit: 124020, closingDr: 0, closingCr: 124020, closingSigned: -124020 },
    { ledgerId: LDG_SALES, name: 'Sales A/c', groupName: 'Sales Accounts', nature: 'income', affectsGrossProfit: true, openingDr: 0, openingCr: 0, periodDebit: 0, periodCredit: 408000, closingDr: 0, closingCr: 408000, closingSigned: -408000 },
    { ledgerId: LDG_PURCHASE, name: 'Purchase A/c', groupName: 'Purchase Accounts', nature: 'expenses', affectsGrossProfit: true, openingDr: 0, openingCr: 0, periodDebit: 177000, periodCredit: 0, closingDr: 177000, closingCr: 0, closingSigned: 177000 },
    { ledgerId: LDG_POWER_EXP, name: 'Manufacturing Power & Fuel', groupName: 'Direct Expenses', nature: 'expenses', affectsGrossProfit: true, openingDr: 0, openingCr: 0, periodDebit: 34500, periodCredit: 0, closingDr: 34500, closingCr: 0, closingSigned: 34500 },
    { ledgerId: LDG_OUT_CGST, name: 'Output CGST', groupName: 'Duties & Taxes', nature: 'liabilities', openingDr: 0, openingCr: 0, periodDebit: 0, periodCredit: 15660, closingDr: 0, closingCr: 15660, closingSigned: -15660 },
    { ledgerId: LDG_OUT_SGST, name: 'Output SGST', groupName: 'Duties & Taxes', nature: 'liabilities', openingDr: 0, openingCr: 0, periodDebit: 0, periodCredit: 15660, closingDr: 0, closingCr: 15660, closingSigned: -15660 },
    { ledgerId: LDG_OUT_IGST, name: 'Output IGST', groupName: 'Duties & Taxes', nature: 'liabilities', openingDr: 0, openingCr: 0, periodDebit: 0, periodCredit: 42120, closingDr: 0, closingCr: 42120, closingSigned: -42120 },
    { ledgerId: LDG_IN_CGST, name: 'Input CGST', groupName: 'Duties & Taxes', nature: 'liabilities', openingDr: 0, openingCr: 0, periodDebit: 6390, periodCredit: 0, closingDr: 6390, closingCr: 0, closingSigned: 6390 },
    { ledgerId: LDG_IN_SGST, name: 'Input SGST', groupName: 'Duties & Taxes', nature: 'liabilities', openingDr: 0, openingCr: 0, periodDebit: 6390, periodCredit: 0, closingDr: 6390, closingCr: 0, closingSigned: 6390 },
    { ledgerId: LDG_IN_IGST, name: 'Input IGST', groupName: 'Duties & Taxes', nature: 'liabilities', openingDr: 0, openingCr: 0, periodDebit: 19080, periodCredit: 0, closingDr: 19080, closingCr: 0, closingSigned: 19080 },
    { ledgerId: LDG_TDS, name: 'TDS Payable', groupName: 'Duties & Taxes', nature: 'liabilities', openingDr: 0, openingCr: 0, periodDebit: 0, periodCredit: 1060, closingDr: 0, closingCr: 1060, closingSigned: -1060 },
  ],
  totals: { openingDr: 1500000, openingCr: 1500000, periodDr: 874800, periodCredit: 874800, closingDr: 2190300, closingCr: 2190300 },
  profitAndLoss: { sales: 408000, directIncomes: 0, purchases: 177000, directExpenses: 34500, grossProfit: 196500, indirectIncomes: 0, indirectExpenses: 0, netProfit: 196500, items: [] },
  balanceSheet: {
    assets: [
      { groupName: 'Fixed Assets', amount: 1000000 },
      { groupName: 'Bank Accounts', amount: 535500 },
      { groupName: 'Cash-in-Hand', amount: 80000 },
      { groupName: 'Sundry Debtors', amount: 331440 },
    ],
    liabilities: [
      { groupName: 'Capital Account', amount: 1500000 },
      { groupName: 'Sundry Creditors', amount: 207800 },
      { groupName: 'Duties & Taxes', amount: 42640 },
    ],
    netProfit: 196500,
    totalAssets: 1946940,
    totalLiabilities: 1946940,
    difference: 0,
  },
  ratios: {
    currentRatio: 3.78,
    quickRatio: 3.78,
    debtEquityRatio: 0,
    grossProfitMargin: 48.16,
    netProfitMargin: 48.16,
    workingCapital: 696500,
    cashAndBank: 615500,
    sundryDebtors: 331440,
    sundryCreditors: 207800,
    fixedAssets: 1000000,
  },
};

export const DEMO_OUTSTANDINGS = {
  receivables: [
    { ledgerId: LDG_TATA, ledgerName: 'Tata AutoComp Systems Ltd.', partyKind: 'receivable', billRef: 'INV-0001', billDate: dayStrAgo(5), dueDate: dayStrAgo(-25), originalAmount: 276120, pendingAmount: 126120, ageDays: 5, bucket: '0-30' },
    { ledgerId: LDG_AEGIS, ledgerName: 'Aegis Hydraulics Gujarat', partyKind: 'receivable', billRef: 'INV-0002', billDate: dayStrAgo(2), dueDate: dayStrAgo(-15), originalAmount: 205320, pendingAmount: 205320, ageDays: 2, bucket: '0-30' },
  ],
  payables: [
    { ledgerId: LDG_BHARAT, ledgerName: 'Bharat Alloy Steels Pvt. Ltd.', partyKind: 'payable', billRef: 'BAS/26-27/441', billDate: dayStrAgo(6), dueDate: dayStrAgo(-10), originalAmount: 83780, pendingAmount: 83780, ageDays: 6, bucket: '0-30' },
    { ledgerId: LDG_KULKARNI, ledgerName: 'Kulkarni Forgings & Casting', partyKind: 'payable', billRef: 'KFC/26/819', billDate: dayStrAgo(3), dueDate: dayStrAgo(-20), originalAmount: 124020, pendingAmount: 124020, ageDays: 3, bucket: '0-30' },
  ],
  totalReceivable: 331440,
  totalPayable: 207800,
};

export const DEMO_FIN_BUDGETS = [
  {
    _id: '65d000000000000000002401',
    name: 'FY 2026-27 Direct Production Budget',
    periodStart: `${CUR_YEAR}-04-01`,
    periodEnd: `${CUR_YEAR + 1}-03-31`,
    entries: [{ targetType: 'group', groupId: GRP_DIR_EXP, amount: 300000 }],
    notes: 'Shopfloor power, consumables & labor allocation',
  },
];

// --- HR & PAYROLL SEEDED DATA ---
export const DEMO_SHIFTS = [
  { _id: '65d000000000000000003001', name: 'General Shift', code: 'GEN', startTime: '09:00', endTime: '18:00', graceMinutes: 15, weeklyOffs: ['Sunday'] },
  { _id: '65d000000000000000003002', name: 'Production Shift A', code: 'SH-A', startTime: '07:00', endTime: '15:30', graceMinutes: 10, weeklyOffs: ['Sunday'] },
];

export const DEMO_EMPLOYEES = [
  { _id: '65d000000000000000003101', employeeCode: 'EMP-101', name: 'Hitesh Patel', department: 'Production', designation: 'Senior CNC Operator', employmentType: 'permanent', dateOfJoining: `${CUR_YEAR}-01-15`, shiftId: DEMO_SHIFTS[1], status: 'active', workLocation: 'Bay 1', salaryStructure: { basic: 18000, hra: 6000, conveyance: 2000, specialAllowance: 2000, pfApplicable: true, esiApplicable: true, professionalTax: 200, tdsMonthly: 0 }, leaveBalances: { cl: 6, sl: 5, pl: 12 } },
  { _id: '65d000000000000000003102', employeeCode: 'EMP-102', name: 'Karan Jadeja', department: 'Production', designation: 'VMC Setter', employmentType: 'permanent', dateOfJoining: `${CUR_YEAR}-03-10`, shiftId: DEMO_SHIFTS[1], status: 'active', workLocation: 'Bay 1', salaryStructure: { basic: 19000, hra: 6500, conveyance: 2000, specialAllowance: 2500, pfApplicable: true, esiApplicable: false, professionalTax: 200, tdsMonthly: 0 }, leaveBalances: { cl: 4, sl: 6, pl: 10 } },
  { _id: '65d000000000000000003103', employeeCode: 'EMP-103', name: 'Neha Shah', department: 'Quality', designation: 'QA Lead Engineer', employmentType: 'permanent', dateOfJoining: `${CUR_YEAR}-02-01`, shiftId: DEMO_SHIFTS[0], status: 'active', workLocation: 'CMM Lab', salaryStructure: { basic: 24000, hra: 9600, conveyance: 2400, specialAllowance: 4000, pfApplicable: true, esiApplicable: false, professionalTax: 200, tdsMonthly: 500 }, leaveBalances: { cl: 8, sl: 6, pl: 14 } },
  { _id: '65d000000000000000003104', employeeCode: 'EMP-104', name: 'Rajesh Gohil', department: 'Store', designation: 'Store & Toolroom Keeper', employmentType: 'permanent', dateOfJoining: `${CUR_YEAR}-05-01`, shiftId: DEMO_SHIFTS[0], status: 'active', workLocation: 'Central Store', salaryStructure: { basic: 15000, hra: 4500, conveyance: 1500, specialAllowance: 1000, pfApplicable: true, esiApplicable: true, professionalTax: 200, tdsMonthly: 0 }, leaveBalances: { cl: 5, sl: 5, pl: 8 } },
  { _id: '65d000000000000000003105', employeeCode: 'EMP-105', name: 'Prakash Parmar', department: 'Finance', designation: 'Accounts & GST Executive', employmentType: 'permanent', dateOfJoining: `${CUR_YEAR}-06-12`, shiftId: DEMO_SHIFTS[0], status: 'active', workLocation: 'Admin Block', salaryStructure: { basic: 21000, hra: 8000, conveyance: 2000, specialAllowance: 3000, pfApplicable: true, esiApplicable: false, professionalTax: 200, tdsMonthly: 0 }, leaveBalances: { cl: 7, sl: 6, pl: 9 } },
  { _id: '65d000000000000000003106', employeeCode: 'EMP-106', name: 'Vivek Solanki', department: 'Production', designation: 'Trainee Machinist', employmentType: 'probation', dateOfJoining: `${CUR_YEAR}-${String(CUR_MONTH).padStart(2, '0')}-05`, shiftId: DEMO_SHIFTS[1], status: 'probation', workLocation: 'Bay 2', salaryStructure: { basic: 12000, hra: 3000, conveyance: 1000, specialAllowance: 0, pfApplicable: false, esiApplicable: true, professionalTax: 0, tdsMonthly: 0 }, leaveBalances: { cl: 2, sl: 2, pl: 0 } },
];

export const DEMO_HOLIDAYS = [
  { _id: '65d000000000000000003201', name: 'Republic Day', date: `${CUR_YEAR}-01-26`, category: 'national' },
  { _id: '65d000000000000000003202', name: 'Independence Day', date: `${CUR_YEAR}-08-15`, category: 'national' },
  { _id: '65d000000000000000003203', name: 'Gandhi Jayanti', date: `${CUR_YEAR}-10-02`, category: 'national' },
];

export const DEMO_ATTENDANCE = DEMO_EMPLOYEES.map((emp, idx) => ({
  _id: `65d00000000000000000330${idx + 1}`,
  employeeId: emp,
  date: TODAY,
  status: idx === 5 ? 'absent' : 'present',
  checkIn: idx === 5 ? '' : '09:02',
  checkOut: idx === 5 ? '' : '18:05',
  workHours: idx === 5 ? 0 : 9,
  overtimeHours: idx < 2 ? 1.5 : 0,
  shiftId: emp.shiftId,
}));

export const DEMO_LEAVES = [
  { _id: '65d000000000000000003401', employeeId: DEMO_EMPLOYEES[0], leaveType: 'CL', fromDate: dayStrAgo(-3), toDate: dayStrAgo(-3), days: 1, reason: 'Family function at Rajkot', status: 'pending' },
  { _id: '65d000000000000000003402', employeeId: DEMO_EMPLOYEES[2], leaveType: 'PL', fromDate: dayStrAgo(8), toDate: dayStrAgo(7), days: 2, reason: 'Personal travel', status: 'approved' },
];

export const DEMO_PAYROLL_RUNS = [
  {
    _id: '65d000000000000000003501',
    month: CUR_MONTH === 1 ? 12 : CUR_MONTH - 1,
    year: CUR_MONTH === 1 ? CUR_YEAR - 1 : CUR_YEAR,
    workingDays: 26,
    status: 'finalized',
    totalGross: 151000,
    totalDeductions: 14130,
    totalNetPay: 136870,
    items: DEMO_EMPLOYEES.slice(0, 5).map((e) => {
      const gross = e.salaryStructure.basic + e.salaryStructure.hra + e.salaryStructure.conveyance + e.salaryStructure.specialAllowance;
      const pf = e.salaryStructure.pfApplicable ? Math.round(Math.min(e.salaryStructure.basic, 15000) * 0.12) : 0;
      const esi = e.salaryStructure.esiApplicable ? Math.round(gross * 0.0075) : 0;
      const pt = e.salaryStructure.professionalTax || 0;
      const tds = e.salaryStructure.tdsMonthly || 0;
      const totalDed = pf + esi + pt + tds;
      return {
        employeeId: e._id,
        employeeCode: e.employeeCode,
        employeeName: e.name,
        department: e.department,
        presentDays: 26,
        holidayDays: 1,
        paidDays: 27,
        payableDays: 27,
        overtimeHours: 6,
        overtimePay: 900,
        grossEarnings: gross + 900,
        earnings: { basic: e.salaryStructure.basic, hra: e.salaryStructure.hra, conveyance: e.salaryStructure.conveyance, specialAllowance: e.salaryStructure.specialAllowance, overtimePay: 900 },
        deductions: { pf, esi, professionalTax: pt, tds, advanceRecovery: 0, totalDeductions: totalDed },
        netPay: gross + 900 - totalDed,
      };
    }),
  },
];

// Inline vector invoice image for Document Import Demo Preview (no external file dependency)
const SAMPLE_BILL_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 760" width="600" height="760">
  <rect width="600" height="760" fill="#ffffff"/>
  <rect x="24" y="24" width="552" height="712" fill="none" stroke="#1e293b" stroke-width="2"/>
  <text x="300" y="60" text-anchor="middle" font-family="Arial,sans-serif" font-size="20" font-weight="bold" fill="#0f172a">TAX INVOICE</text>
  <line x1="24" y1="76" x2="576" y2="76" stroke="#1e293b"/>
  <text x="40" y="104" font-family="Arial,sans-serif" font-size="14" font-weight="bold" fill="#0f172a">Bharat Alloy Steels Pvt. Ltd.</text>
  <text x="40" y="124" font-family="Arial,sans-serif" font-size="11" fill="#475569">GSTIN: 24AAACB4411D1Z8 | State: Gujarat (24)</text>
  <text x="40" y="162" font-family="Arial,sans-serif" font-size="11" font-weight="bold" fill="#334155">Buyer: Apex Precision Components Pvt. Ltd.</text>
  <text x="370" y="104" font-family="Arial,sans-serif" font-size="11" fill="#0f172a">Invoice No: BAS/26-27/492</text>
  <text x="370" y="124" font-family="Arial,sans-serif" font-size="11" fill="#0f172a">Dated: ${TODAY}</text>
  <line x1="24" y1="190" x2="576" y2="190" stroke="#1e293b"/>
  <rect x="24" y="190" width="552" height="32" fill="#f1f5f9"/>
  <text x="36" y="210" font-family="Arial,sans-serif" font-size="11" font-weight="bold">Description</text>
  <text x="245" y="210" font-family="Arial,sans-serif" font-size="11" font-weight="bold">HSN</text>
  <text x="320" y="210" font-family="Arial,sans-serif" font-size="11" font-weight="bold">Qty</text>
  <text x="390" y="210" font-family="Arial,sans-serif" font-size="11" font-weight="bold">Rate</text>
  <text x="475" y="210" font-family="Arial,sans-serif" font-size="11" font-weight="bold">Amount</text>
  <text x="36" y="255" font-family="Arial,sans-serif" font-size="11" fill="#0f172a">1. EN24 Alloy Steel Round Bar 95mm</text>
  <text x="245" y="255" font-family="Arial,sans-serif" font-size="11">72283029</text>
  <text x="320" y="255" font-family="Arial,sans-serif" font-size="11">300 kg</text>
  <text x="390" y="255" font-family="Arial,sans-serif" font-size="11">145.00</text>
  <text x="475" y="255" font-family="Arial,sans-serif" font-size="11">43,500.00</text>
  <text x="36" y="295" font-family="Arial,sans-serif" font-size="11" fill="#0f172a">2. SS304 Bright Hex Bar 32mm</text>
  <text x="245" y="295" font-family="Arial,sans-serif" font-size="11">72222011</text>
  <text x="320" y="295" font-family="Arial,sans-serif" font-size="11">120 kg</text>
  <text x="390" y="295" font-family="Arial,sans-serif" font-size="11">240.00</text>
  <text x="475" y="295" font-family="Arial,sans-serif" font-size="11">28,800.00</text>
  <line x1="24" y1="430" x2="576" y2="430" stroke="#94a3b8"/>
  <text x="360" y="460" font-family="Arial,sans-serif" font-size="11">Taxable Value:</text>
  <text x="475" y="460" font-family="Arial,sans-serif" font-size="11" font-weight="bold">72,300.00</text>
  <text x="360" y="484" font-family="Arial,sans-serif" font-size="11">CGST 9%:</text>
  <text x="475" y="484" font-family="Arial,sans-serif" font-size="11">6,507.00</text>
  <text x="360" y="508" font-family="Arial,sans-serif" font-size="11">SGST 9%:</text>
  <text x="475" y="508" font-family="Arial,sans-serif" font-size="11">6,507.00</text>
  <line x1="350" y1="524" x2="556" y2="524" stroke="#1e293b"/>
  <text x="360" y="546" font-family="Arial,sans-serif" font-size="13" font-weight="bold">Grand Total:</text>
  <text x="475" y="546" font-family="Arial,sans-serif" font-size="13" font-weight="bold">INR 85,314.00</text>
  <text x="300" y="705" text-anchor="middle" font-family="Arial,sans-serif" font-size="10" fill="#64748b">Sample Tally Tax Invoice Preview — Demo Mode</text>
</svg>`);

export const DEMO_DOCUMENT_IMPORTS = [
  {
    _id: '65d000000000000000004001',
    originalFilename: 'BAS_26_27_492_TaxInvoice.pdf',
    mimeType: 'image/svg+xml',
    fileUrl: SAMPLE_BILL_SVG,
    status: 'pending_review',
    processingStatus: 'pending_review',
    reviewStatus: 'pending',
    postingStatus: 'not_started',
    userDocumentType: 'purchase_bill',
    modelUsed: 'gemini-hybrid-text+vision',
    timingsMs: { total: 4820, preprocess: 140, aiExtract: 3910 },
    createdAt: daysAgo(1),
    validationSummary: { overall: 'NEEDS_REVIEW', warnings: ['Item #2 ("SS304 Bright Hex Bar 32mm") is new and ready to create on confirmation.'], duplicateWarning: null },
    rawExtraction: {
      detectedHeader: 'TAX INVOICE',
      documentNumber: 'BAS/26-27/492',
      documentDate: TODAY,
      seller: { name: 'Bharat Alloy Steels Pvt. Ltd.', gstin: '24AAACB4411D1Z8', state: 'Gujarat' },
      buyer: { name: 'Apex Precision Components Pvt. Ltd.', gstin: '24AABCA9988K1Z2', state: 'Gujarat' },
      totals: { taxableAmount: 72300, cgstTotal: 6507, sgstTotal: 6507, igstTotal: 0, totalTax: 13014, grandTotal: 85314 },
      items: [],
    },
    verifiedData: {
      userDocumentType: 'purchase_bill',
      documentNumber: 'BAS/26-27/492',
      documentDate: TODAY,
      gstType: 'intra',
      placeOfSupply: 'Gujarat',
      warehouseId: DEMO_WAREHOUSES[0]._id,
      receiveStock: true,
      party: {
        name: 'Bharat Alloy Steels Pvt. Ltd.',
        gstin: '24AAACB4411D1Z8',
        state: 'Gujarat',
        address: 'Odhav Industrial Estate, Ahmedabad',
        supplierId: DEMO_SUPPLIERS[0]._id,
        ledgerId: LDG_BHARAT,
        createParty: false,
      },
      accountLedgerId: LDG_PURCHASE,
      items: [
        {
          rawDescription: 'EN24 Alloy Steel Round Bar 95mm',
          description: 'EN24 Alloy Steel Round Bar 95mm',
          productId: DEMO_PRODUCTS[3]._id,
          createProduct: false,
          suggestedSku: 'RM-EN24-95',
          newProductCategory: 'raw_material',
          hsnCode: '72283029',
          quantity: 300,
          unit: 'kg',
          rate: 145,
          discountPercent: 0,
          gstRate: 18,
          sourceQuote: 'Row 1: 300 kg @ 145.00',
          matchConfidence: 'exact_name',
        },
        {
          rawDescription: 'SS304 Bright Hex Bar 32mm',
          description: 'SS304 Bright Hex Bar 32mm',
          productId: '',
          createProduct: true,
          suggestedSku: 'RM-SS304-32H',
          newProductCategory: 'raw_material',
          hsnCode: '72222011',
          quantity: 120,
          unit: 'kg',
          rate: 240,
          discountPercent: 0,
          gstRate: 18,
          sourceQuote: 'Row 2: 120 kg @ 240.00',
          matchConfidence: 'new',
        },
      ],
    },
  },
];

export const DEMO_DASHBOARD_ERP = {
  role: 'owner',
  featureFlags: DEMO_COMPANY.featureFlags,
  sections: ['production', 'hr', 'finance', 'toolroom', 'pendingOrders'],
  production: {
    setupMode: true,
    finalMadeToday: 100,
    inStore: 207,
    onMachine: 45,
    setupBreakdown: [
      {
        batchId: DEMO_BATCHES[0]._id,
        batchNumber: 'BATCH-2026-041',
        productName: 'Precision Drive Flange 42CrMo4',
        setups: [
          { name: 'Setup 1: CNC OD/ID Turning', completed: 162, waiting: 35, received: 200 },
          { name: 'Setup 2: VMC PCD Drilling', completed: 145, waiting: 7, received: 155 },
          { name: 'Setup 3: Final CMM / Bore QC', completed: 100, waiting: 20, received: 120 },
        ],
      },
    ],
    basicBreakdown: [
      { productName: 'Precision Drive Flange 42CrMo4', sku: 'APC-FLG-101', category: 'manufactured', madeToday: 100, onMachine: 45, inStore: 145 },
      { productName: 'Hydraulic Valve Manifold Block', sku: 'APC-MAN-204', category: 'manufactured', madeToday: 0, onMachine: 0, inStore: 62 },
    ],
    qualitySummary: { pendingLotQC: 1, pendingApprovals: 1, passedInspectionsToday: 2 },
  },
  hr: {
    totalEmployees: DEMO_EMPLOYEES.length,
    presentToday: 5,
    absentToday: 1,
    onLeaveToday: 0,
    unmarkedToday: 0,
    accruedPayrollToday: 104200,
    asOfDate: TODAY,
    latestRunNetPay: DEMO_PAYROLL_RUNS[0].totalNetPay,
    latestRunStatus: 'finalized',
  },
  finance: {
    sales: 408000,
    expenses: 211500,
    grossProfit: 196500,
    netProfit: 196500,
    totalBudgeted: 300000,
    budgetVariance: 265500,
    receivables: 331440,
    payables: 207800,
    cashAndBank: 615500,
  },
  toolroom: {
    totalAvailable: 34,
    totalIssued: 28,
    totalWorn: 18,
    belowReorderCount: 4,
    distinctTools: 4,
    rankedTools: [
      { _id: DEMO_TOOL_ITEMS[1]._id, code: 'EM-CARB-10', name: 'Solid Carbide Endmill 10mm 4-Flute', category: 'endmill', unit: 'pcs', available: 3, reorderPoint: 8, shortage: 5, isCritical: true, itemKind: 'tool' },
      { _id: DEMO_TOOL_ITEMS[0]._id, code: 'INS-CNMG-12', name: 'CNMG 120408 Carbide Finish Insert', category: 'insert', unit: 'edges', available: 8, reorderPoint: 20, shortage: 12, isCritical: true, itemKind: 'tool' },
      { _id: DEMO_PRODUCTS[8]._id, code: 'SP-LZR-02', name: 'Laser Marker Fiber Lens Cap', category: 'machine_spare', unit: 'pair', available: 2, reorderPoint: 4, shortage: 2, isCritical: true, itemKind: 'store_item' },
      { _id: DEMO_PRODUCTS[9]._id, code: 'STN-PEN-01', name: 'Ball Point Pen Blue (Office)', category: 'stationery', unit: 'box', available: 4, reorderPoint: 10, shortage: 6, isCritical: true, itemKind: 'store_item' },
      { _id: DEMO_TOOL_ITEMS[3]._id, code: 'COL-ER32-10', name: 'Precision ER32 Spring Collet 10mm', category: 'special', unit: 'pcs', available: 9, reorderPoint: 4, shortage: 0, isCritical: false, itemKind: 'tool' },
      { _id: DEMO_TOOL_ITEMS[2]._id, code: 'DRL-CRB-085', name: 'Carbide Thru-Coolant Drill 8.5mm', category: 'drill', unit: 'pcs', available: 14, reorderPoint: 6, shortage: 0, isCritical: false, itemKind: 'tool' },
    ],
  },
  pendingOrders: {
    totalPendingAmount: 323200,
    salesPendingAmount: 272000,
    salesPendingCount: 2,
    jobWorkPendingAmount: 51200,
    jobWorkPendingCount: 1,
    totalPendingQty: 440,
    items: [
      { _id: DEMO_SALES_ORDERS[0]._id, orderNumber: 'SO-2026-104', kind: 'Sales', customerName: 'Tata AutoComp Systems Ltd.', productName: 'Precision Drive Flange 42CrMo4', orderedQty: 300, remainingQty: 200, pendingAmount: 156000 },
      { _id: DEMO_SALES_ORDERS[1]._id, orderNumber: 'SO-2026-109', kind: 'Sales', customerName: 'Aegis Hydraulics Gujarat', productName: 'Hydraulic Valve Manifold Block', orderedQty: 120, remainingQty: 80, pendingAmount: 116000 },
      { _id: DEMO_JOBWORK_ORDERS[0]._id, orderNumber: 'JW-MGL-052', kind: 'Job Work', customerName: 'Mahindra Precision Gears Ltd.', productName: 'Customer Gear Shaft (Job Work)', orderedQty: 250, remainingQty: 160, pendingAmount: 51200 },
    ],
  },
};

export const DEMO_LEGACY_DASHBOARD = {
  metrics: {
    products: DEMO_PRODUCTS.length,
    warehouses: DEMO_WAREHOUSES.length,
    suppliers: DEMO_SUPPLIERS.length,
    stock: DEMO_STOCK.reduce((s, r) => s + r.quantity, 0),
    pendingOrders: 2,
  },
  lowStock: DEMO_STOCK.filter((s) => s.quantity <= s.productId.reorderPoint),
  recentMovements: DEMO_MOVEMENTS,
};

export const DEMO_NOTIFICATIONS = [
  { _id: '65d000000000000000005001', kind: 'tool_issue', title: 'Reorder Alert: Solid Carbide Endmill 10mm', message: 'Available 3 pcs is below reorder point (8 pcs).', targetPage: 'Toolroom', createdAt: daysAgo(0), readAt: null },
  { _id: '65d000000000000000005002', kind: 'production_record', title: 'Batch BATCH-2026-041 Setup 2 Completed', message: '145 OK pcs completed on Haas VF-2SS. Ready for Final QC.', targetPage: 'Inspections', createdAt: daysAgo(1), readAt: daysAgo(0) },
];

export const DEMO_TEAM = [
  { _id: DEMO_USER.id, name: 'Rohan Mehta (Demo Owner)', email: 'demo-owner@apexprecision.demo', role: 'owner', requestedRole: 'viewer', permissions: { canCreateProduct: true, canCreateSupplier: true } },
  { _id: '65d000000000000000000002', name: 'Hitesh Patel', email: 'hitesh@apexprecision.demo', role: 'worker', requestedRole: 'worker', permissions: { canCreateProduct: false, canCreateSupplier: false } },
  { _id: '65d000000000000000000003', name: 'Neha Shah', email: 'neha@apexprecision.demo', role: 'quality_manager', requestedRole: 'quality_manager', permissions: { canCreateProduct: true, canCreateSupplier: false } },
  { _id: '65d000000000000000000004', name: 'Prakash Parmar', email: 'prakash@apexprecision.demo', role: 'finance_manager', requestedRole: 'finance_manager', permissions: { canCreateProduct: false, canCreateSupplier: true } },
];
