import mongoose from 'mongoose';
const {Schema,model}=mongoose;
const opts={timestamps:true};
const str={type:String,trim:true,required:true};
const ref=name=>({type:Schema.Types.ObjectId,ref:name,required:true});
const org={organizationId:ref('Organization')};
const featureFlagsSchema = new Schema(
  {
    setupOperations: { type: Boolean, default: true },
    jobWork: { type: Boolean, default: true },
    toolroom: { type: Boolean, default: true },
    planningChain: { type: Boolean, default: true },
    productMasterTemplates: { type: Boolean, default: true },
    financeAdvanced: { type: Boolean, default: true },
    hrAdvanced: { type: Boolean, default: true },
    productionV2: { type: Boolean, default: true },
    abnormalConsumptionPct: { type: Number, default: 5, min: 0, max: 100 },
    qualityV2: { type: Boolean, default: true },
    storesV2: { type: Boolean, default: true },
    toolroomV2: { type: Boolean, default: true },
    maintenanceV2: { type: Boolean, default: true },
    financeV2: { type: Boolean, default: true },
    hrV2: { type: Boolean, default: true },
    ownerV2: { type: Boolean, default: true },
    factoryAI: { type: Boolean, default: true },
  },
  { _id: false },
);

export const Organization=model('Organization',new Schema({name:str,gstNumber:{type:String,trim:true,uppercase:true,default:''},email:{type:String,lowercase:true,trim:true,required:true},address:{type:String,required:true,trim:true},phone:{type:String,default:''},factoryType:{type:String,enum:['job_worker','manufacturer'],default:'manufacturer'},companyCode:{type:String,unique:true,sparse:true},verified:{type:Boolean,default:false},status:{type:String,enum:['pending','active'],default:'pending'},featureFlags:{type:featureFlagsSchema,default:()=>({})},customCategories:{type:[{key:{type:String,trim:true},label:{type:String,trim:true}}],default:[]},customUnits:{type:[String],default:[]}},opts));
const ALL_ROLES=['owner','admin','hr_manager','hr_executive','finance_manager','accountant','production_manager','production_supervisor','production_user','quality_manager','qc_inspector','store_manager','store_supervisor','store_user','worker','viewer'];
const REQUESTABLE_ROLES=ALL_ROLES.filter(r=>r!=='owner'&&r!=='admin');
export const User=model('User',new Schema({...org,name:str,email:{...str,lowercase:true},username:{...str,lowercase:true},emailVerified:{type:Boolean,default:false},passwordHash:str,requestedRole:{type:String,enum:REQUESTABLE_ROLES,default:'viewer'},permissions:{canCreateProduct:{type:Boolean,default:false},canCreateSupplier:{type:Boolean,default:false}},sessionVersion:{type:Number,default:0},role:{type:String,enum:ALL_ROLES,default:'viewer'}},opts));
User.schema.index({email:1},{unique:true});
User.schema.index({username:1},{unique:true});
export const Warehouse=model('Warehouse',new Schema({...org,name:str,code:{...str,uppercase:true},location:{type:String,default:''}},opts));
Warehouse.schema.index({organizationId:1,code:1},{unique:true});
export const Supplier=model('Supplier',new Schema({...org,name:str,email:{type:String,default:''},phone:{type:String,default:''},gstin:{type:String,trim:true,uppercase:true,default:''},state:{type:String,trim:true,default:''},address:{type:String,trim:true,default:''}},opts));
export const Product=model('Product',new Schema({...org,name:str,sku:{...str,uppercase:true},unit:{type:String,trim:true,lowercase:true,default:'pcs'},category:{type:String,trim:true,default:'unclassified'},description:{type:String,default:''},reorderPoint:{type:Number,default:10,min:0},active:{type:Boolean,default:true}},opts));
Product.schema.index({organizationId:1,sku:1},{unique:true});
export const Stock=model('Stock',new Schema({...org,productId:ref('Product'),warehouseId:ref('Warehouse'),quantity:{type:Number,default:0,min:0}},opts));
Stock.schema.index({organizationId:1,productId:1,warehouseId:1},{unique:true});
export const Movement=model('Movement',new Schema({...org,productId:ref('Product'),warehouseId:ref('Warehouse'),delta:Number,balance:Number,type:{type:String,enum:['adjustment','receipt','transfer_in','transfer_out']},reference:{type:String,default:''},actorId:ref('User')},opts));
Movement.schema.index({organizationId:1,createdAt:-1});
const line=new Schema({productId:ref('Product'),quantity:{type:Number,required:true,min:1},received:{type:Number,default:0,min:0},unitCost:{type:Number,required:true,min:0}},{_id:false});
export const PurchaseOrder=model('PurchaseOrder',new Schema({...org,poNumber:{type:String,trim:true,default:''},supplierId:ref('Supplier'),warehouseId:ref('Warehouse'),lines:[line],notes:{type:String,default:''},status:{type:String,enum:['draft','ordered','partial','received','cancelled'],default:'draft'},createdBy:ref('User')},opts));
PurchaseOrder.schema.index({organizationId:1,poNumber:1});

// Atomic sequence counter for gap-free, collision-safe document numbering under 10k+ concurrent users.
export const SequenceCounter=model('SequenceCounter',new Schema({...org,key:{type:String,required:true,trim:true},seq:{type:Number,default:0}},opts));
SequenceCounter.schema.index({organizationId:1,key:1},{unique:true});

// First-class Goods Receipt Note (GRN) linking Purchase Order -> GRN -> Purchase Bill.
const grnLine=new Schema({productId:ref('Product'),orderedQty:{type:Number,default:0,min:0},quantity:{type:Number,required:true,min:1},unitCost:{type:Number,default:0,min:0}},{_id:false});
export const GoodsReceipt=model('GoodsReceipt',new Schema({...org,grnNumber:str,purchaseOrderId:{type:Schema.Types.ObjectId,ref:'PurchaseOrder',default:null},supplierId:{type:Schema.Types.ObjectId,ref:'Supplier',default:null},warehouseId:ref('Warehouse'),challanNumber:{type:String,trim:true,default:''},receivedDate:{type:Date,default:Date.now},lines:[grnLine],notes:{type:String,default:''},status:{type:String,enum:['received','billed','cancelled'],default:'received'},voucherId:{type:Schema.Types.ObjectId,ref:'Voucher',default:null},actorId:ref('User')},opts));
GoodsReceipt.schema.index({organizationId:1,grnNumber:1},{unique:true});
GoodsReceipt.schema.index({organizationId:1,purchaseOrderId:1,createdAt:-1});

// One-time tokens are stored only as SHA-256 hashes, never as plaintext.
export const AuthToken=model('AuthToken',new Schema({userId:ref('User'),tokenHash:{type:String,required:true,unique:true},purpose:{type:String,enum:['verify','reset'],required:true},expiresAt:{type:Date,required:true}},opts));
AuthToken.schema.index({expiresAt:1},{expireAfterSeconds:0});

// Factory traceability records share an organizationId for strict tenant isolation.
export const Customer=model('Customer',new Schema({...org,name:str,customerCode:str,email:{type:String,default:''},phone:{type:String,default:''},gstin:{type:String,trim:true,uppercase:true,default:''},state:{type:String,trim:true,default:''},address:{type:String,trim:true,default:''}},opts));
Customer.schema.index({organizationId:1,customerCode:1},{unique:true});
export const Drawing=model('Drawing',new Schema({...org,productId:ref('Product'),drawingNumber:str,revisions:[{revision:String,notes:String,createdAt:{type:Date,default:Date.now}}]},opts));
Drawing.schema.index({organizationId:1,productId:1,drawingNumber:1},{unique:true});
export const MaterialLot=model('MaterialLot',new Schema({...org,lotNumber:str,materialName:str,supplierId:{type:Schema.Types.ObjectId,ref:'Supplier'},orderId:{type:Schema.Types.ObjectId,default:null},orderType:{type:String,enum:['sales','jobwork','na'],default:'na'},quantity:{type:Number,min:0,required:true},qcStatus:{type:String,enum:['pending','pass','fail'],default:'pending'},qcNotes:{type:String,default:''},qcReviewedBy:{type:Schema.Types.ObjectId,ref:'User'},qcReviewedAt:Date},opts));
MaterialLot.schema.index({organizationId:1,lotNumber:1},{unique:true});
export const Machine=model('Machine',new Schema({...org,name:str,code:str,location:{type:String,default:''},hourlyRate:{type:Number,default:0,min:0},powerCostPerHour:{type:Number,default:0,min:0}},opts));
Machine.schema.index({organizationId:1,code:1},{unique:true});
export const SalesOrder=model('SalesOrder',new Schema({...org,orderType:{type:String,enum:['sales','jobwork'],default:'sales'},orderNumber:str,customerId:ref('Customer'),productId:ref('Product'),quantity:{type:Number,required:true,min:1},unitPrice:{type:Number,default:0,min:0},totalAmount:{type:Number,default:0,min:0},status:{type:String,enum:['draft','confirmed','in_production','completed','cancelled'],default:'draft'}},opts));
SalesOrder.schema.index({organizationId:1,orderNumber:1},{unique:true});
export const ProductionBatch=model('ProductionBatch',new Schema({...org,batchNumber:str,orderId:{type:Schema.Types.ObjectId,required:true},orderType:{type:String,enum:['sales','jobwork'],default:'sales'},productId:ref('Product'),drawingId:{type:Schema.Types.ObjectId,ref:'Drawing'},drawingRevision:{type:String,default:''},materialLotIds:[{type:Schema.Types.ObjectId,ref:'MaterialLot'}],plannedQuantity:{type:Number,min:1,required:true},routingId:{type:Schema.Types.ObjectId,ref:'ProcessRouting',default:null},actualQuantityProduced:{type:Number,min:0,default:0},rejectedQuantity:{type:Number,min:0,default:0},reworkQuantity:{type:Number,min:0,default:0},status:{type:String,enum:['planned','running','qc_pending','approved','rejected','dispatched'],default:'planned'}},opts));
ProductionBatch.schema.index({organizationId:1,batchNumber:1},{unique:true});
export const Operator=model('Operator',new Schema({...org,name:str,employeeCode:str,active:{type:Boolean,default:true},hourlyRate:{type:Number,default:0,min:0}},opts));
Operator.schema.index({organizationId:1,employeeCode:1},{unique:true});
export const ProductionRecord=model('ProductionRecord',new Schema({...org,batchId:ref('ProductionBatch'),setupStepId:{type:Schema.Types.ObjectId,default:null},machineId:{type:Schema.Types.ObjectId,ref:'Machine',default:null},operatorId:ref('Operator'),employeeId:{type:Schema.Types.ObjectId,ref:'Employee',default:null},recordDate:{type:String,default:()=>new Date().toISOString().slice(0,10)},inTime:{type:String,default:''},outTime:{type:String,default:''},hoursWorked:{type:Number,min:0,default:0},overtimeHours:{type:Number,min:0,default:0},attendanceSynced:{type:Boolean,default:false},sourceEntryV2Id:{type:Schema.Types.ObjectId,default:null},quantity:{type:Number,min:0,required:true},okQuantity:{type:Number,min:0,default:0},rejectedQuantity:{type:Number,min:0,default:0},reworkQuantity:{type:Number,min:0,default:0},shift:{type:String,default:''},notes:{type:String,default:''}},opts));
export const Inspection=model('Inspection',new Schema({...org,batchId:ref('ProductionBatch'),inspectionType:{type:String,enum:['incoming','in_process','final'],required:true},setupStepId:{type:Schema.Types.ObjectId,default:null},qcTemplateId:{type:Schema.Types.ObjectId,ref:'QCTemplate',default:null},qcTemplateSnapshot:{type:Schema.Types.Mixed,default:null},inspectedQuantity:{type:Number,min:1,required:true},populationQuantity:{type:Number,min:1,required:true},samplingMethod:{type:String,default:'manual'},reportNumber:{type:String,default:''},shift:{type:String,default:''},drawingRevision:{type:String,default:''},serialInspections:[{serialNumber:{type:String,required:true},disposition:{type:String,enum:['ok','reject','rework'],required:true},measurements:[{parameterName:String,nominal:Number,lowerTolerance:Number,upperTolerance:Number,instrument:String,actualValue:Number,result:{type:String,enum:['pass','fail']}}]}],okQuantity:{type:Number,min:0,default:0},rejectedQuantity:{type:Number,min:0,default:0},reworkQuantity:{type:Number,min:0,default:0},measurements:[{parameterName:String,lowerTolerance:Number,upperTolerance:Number,actualValue:Number,result:{type:String,enum:['pass','fail']}}],overallResult:{type:String,enum:['pass','fail'],required:true},approvedBy:{type:Schema.Types.ObjectId,ref:'User'},approvedAt:Date,inspectorId:ref('User')},opts));
export const Dispatch=model('Dispatch',new Schema({...org,batchId:{type:Schema.Types.ObjectId,ref:'ProductionBatch',default:null},orderId:{type:Schema.Types.ObjectId,ref:'SalesOrder',default:null},productId:{type:Schema.Types.ObjectId,ref:'Product',default:null},customerId:{type:Schema.Types.ObjectId,ref:'Customer',default:null},unitPrice:{type:Number,default:0,min:0},quantity:{type:Number,min:1,required:true},dispatchNumber:str,vehicleNumber:{type:String,trim:true,default:''},notes:{type:String,default:''},status:{type:String,enum:['dispatched','billed','cancelled'],default:'dispatched'},voucherId:{type:Schema.Types.ObjectId,ref:'Voucher',default:null},dispatchedAt:{type:Date,default:Date.now}},opts));
Dispatch.schema.index({organizationId:1,dispatchNumber:1},{unique:true});
Dispatch.schema.index({organizationId:1,orderId:1,createdAt:-1});
export const AuditLog=model('AuditLog',new Schema({...org,actorId:ref('User'),action:str,entityType:str,entityId:Schema.Types.ObjectId,before:Schema.Types.Mixed,after:Schema.Types.Mixed},opts));

// Customer-owned job work: separate order and custody ledger; no purchase inventory impact.
export const JobWorkOrder=model('JobWorkOrder',new Schema({...org,orderNumber:str,customerId:ref('Customer'),productId:ref('Product'),orderedQuantity:{type:Number,min:1,required:true},unitPrice:{type:Number,default:0,min:0},totalAmount:{type:Number,default:0,min:0},processDescription:{type:String,default:''},status:{type:String,enum:['open','in_progress','completed','closed','cancelled'],default:'open'},notes:{type:String,default:''}},opts));
JobWorkOrder.schema.index({organizationId:1,orderNumber:1},{unique:true});
export const JobWorkMovement=model('JobWorkMovement',new Schema({...org,jobWorkOrderId:ref('JobWorkOrder'),direction:{type:String,enum:['inward','outward'],required:true},documentNumber:str,quantity:{type:Number,min:1,required:true},date:{type:Date,default:Date.now},notes:{type:String,default:''},actorId:ref('User')},opts));
JobWorkMovement.schema.index({organizationId:1,jobWorkOrderId:1,createdAt:1});

// Approved product routing versions are immutable once a batch references them.
const routingStep=new Schema({name:str,operationType:{type:String,enum:['machining','vdm','qc','other'],default:'machining'},machineId:{type:Schema.Types.ObjectId,ref:'Machine',default:null}},{_id:true});
export const ProcessRouting=model('ProcessRouting',new Schema({...org,productId:ref('Product'),revision:str,steps:{type:[routingStep],validate:v=>v.length>0},active:{type:Boolean,default:true},locked:{type:Boolean,default:false}},opts));
ProcessRouting.schema.index({organizationId:1,productId:1,revision:1},{unique:true});
const qcParameter=new Schema({parameterName:str,nominal:{type:Number,required:true},lowerTolerance:{type:Number,required:true},upperTolerance:{type:Number,required:true},instrument:{type:String,default:''},unit:{type:String,default:'mm'}},{_id:false});
export const QCTemplate=model('QCTemplate',new Schema({...org,productId:ref('Product'),inspectionType:{type:String,enum:['incoming','in_process','final'],required:true},setupStepId:{type:Schema.Types.ObjectId,default:null},revision:str,parameters:{type:[qcParameter],validate:v=>v.length>0},active:{type:Boolean,default:true},locked:{type:Boolean,default:false}},opts));
QCTemplate.schema.index({organizationId:1,productId:1,inspectionType:1,setupStepId:1,revision:1},{unique:true});
// One execution row per batch/step. Received is the transferred input, never the sum of all earlier setups.
export const SetupExecution=model('SetupExecution',new Schema({...org,batchId:ref('ProductionBatch'),routingId:ref('ProcessRouting'),setupStepId:{type:Schema.Types.ObjectId,required:true},sequence:{type:Number,required:true,min:0},receivedQuantity:{type:Number,default:0,min:0},transferredQuantity:{type:Number,default:0,min:0},processedQuantity:{type:Number,default:0,min:0}},opts));
SetupExecution.schema.index({organizationId:1,batchId:1,setupStepId:1},{unique:true});
export const SetupTransfer=model('SetupTransfer',new Schema({...org,batchId:ref('ProductionBatch'),fromSetupStepId:{type:Schema.Types.ObjectId,required:true},toSetupStepId:{type:Schema.Types.ObjectId,required:true},quantity:{type:Number,required:true,min:1},actorId:ref('User')},opts));

export const SetupRework=model('SetupRework',new Schema({...org,batchId:ref('ProductionBatch'),setupStepId:{type:Schema.Types.ObjectId,required:true},recoveredOk:{type:Number,required:true,min:0},rejected:{type:Number,required:true,min:0},notes:str,actorId:ref('User')},opts));

// Toolroom: purchases, issues, returns and uncertain regrind recovery are recorded separately.
export const ToolItem=model('ToolItem',new Schema({...org,productId:{type:Schema.Types.ObjectId,ref:'Product',default:null},supplierId:{type:Schema.Types.ObjectId,ref:'Supplier',default:null},code:str,name:str,category:{type:String,enum:['insert','endmill','drill','chamfer','special','other'],required:true},manufacturer:{type:String,default:''},manufacturerCode:{type:String,default:''},grade:{type:String,default:''},coating:{type:String,default:''},diameter:{type:Number,min:0},unit:{type:String,trim:true,lowercase:true,default:'pcs'},reorderPoint:{type:Number,default:5,min:0},notes:{type:String,default:''},active:{type:Boolean,default:true}},opts));
ToolItem.schema.index({organizationId:1,code:1},{unique:true});
ToolItem.schema.index({organizationId:1,productId:1},{unique:true,partialFilterExpression:{productId:{$type:'objectId'}}});
export const ToolMovement=model('ToolMovement',new Schema({...org,toolId:ref('ToolItem'),type:{type:String,enum:['purchase','issue','return_usable','return_worn','regrind_send','regrind_receive','convert','scrap','adjust'],required:true},quantity:{type:Number,min:1,required:true},machineId:{type:Schema.Types.ObjectId,ref:'Machine',default:null},operatorId:{type:Schema.Types.ObjectId,ref:'Operator',default:null},shift:{type:String,default:''},supplierId:{type:Schema.Types.ObjectId,ref:'Supplier',default:null},regrindBatchId:{type:Schema.Types.ObjectId,ref:'ToolRegrindBatch',default:null},reference:{type:String,default:''},notes:{type:String,default:''},actorId:ref('User')},opts));
ToolMovement.schema.index({organizationId:1,toolId:1,createdAt:-1});
export const ToolBalance=model('ToolBalance',new Schema({...org,toolId:ref('ToolItem'),available:{type:Number,min:0,default:0},issued:{type:Number,min:0,default:0},worn:{type:Number,min:0,default:0},atRegrinder:{type:Number,min:0,default:0},scrapped:{type:Number,min:0,default:0}},opts));
ToolBalance.schema.index({organizationId:1,toolId:1},{unique:true});
export const ToolRegrindBatch=model('ToolRegrindBatch',new Schema({...org,toolId:ref('ToolItem'),reference:str,supplierId:{type:Schema.Types.ObjectId,ref:'Supplier',default:null},sentQuantity:{type:Number,min:1,required:true},receivedQuantity:{type:Number,min:0,default:0},convertedQuantity:{type:Number,min:0,default:0},scrappedQuantity:{type:Number,min:0,default:0},status:{type:String,enum:['sent','partial','closed'],default:'sent'},notes:{type:String,default:''}},opts));
ToolRegrindBatch.schema.index({organizationId:1,reference:1},{unique:true});

// Per-user persistent workflow inbox. Read status is private to the recipient.
export const WorkflowNotification=model('WorkflowNotification',new Schema({...org,recipientId:ref('User'),kind:{type:String,required:true},title:str,message:{type:String,required:true},targetPage:{type:String,default:'Dashboard'},relatedId:{type:Schema.Types.ObjectId,default:null},readAt:{type:Date,default:null}},opts));
WorkflowNotification.schema.index({organizationId:1,recipientId:1,createdAt:-1});


// Purchasing request chain. Product represents any stocked SKU, including stationery.
export const MaterialRequisition=model('MaterialRequisition',new Schema({...org,number:str,department:{type:String,required:true},requestedBy:ref('User'),productId:ref('Product'),quantity:{type:Number,min:1,required:true},issuedQuantity:{type:Number,min:0,default:0},requiredDate:Date,purpose:{type:String,default:''},supplierId:{type:Schema.Types.ObjectId,ref:'Supplier',default:null},status:{type:String,enum:['pending','partial','fulfilled','awaiting_procurement','cancelled'],default:'pending'},notes:{type:String,default:''}},opts));
MaterialRequisition.schema.index({organizationId:1,number:1},{unique:true});
export const MaterialIndent=model('MaterialIndent',new Schema({...org,number:str,requisitionId:{type:Schema.Types.ObjectId,ref:'MaterialRequisition',default:null},productId:ref('Product'),quantity:{type:Number,min:1,required:true},supplierId:{type:Schema.Types.ObjectId,ref:'Supplier',default:null},warehouseId:{type:Schema.Types.ObjectId,ref:'Warehouse',default:null},status:{type:String,enum:['pending','approved','rejected','po_created'],default:'pending'},purchaseOrderId:{type:Schema.Types.ObjectId,ref:'PurchaseOrder',default:null},requestedBy:ref('User'),notes:{type:String,default:''}},opts));
MaterialIndent.schema.index({organizationId:1,number:1},{unique:true});
export const MaterialIssue=model('MaterialIssue',new Schema({...org,number:str,requisitionId:{type:Schema.Types.ObjectId,ref:'MaterialRequisition',default:null},productId:ref('Product'),warehouseId:ref('Warehouse'),quantity:{type:Number,min:1,required:true},issuedTo:ref('User'),machineId:{type:Schema.Types.ObjectId,ref:'Machine',default:null},operatorId:{type:Schema.Types.ObjectId,ref:'Operator',default:null},shift:{type:String,default:''},issuedBy:ref('User'),notes:{type:String,default:''}},opts));
MaterialIssue.schema.index({organizationId:1,number:1},{unique:true});
// Versioned BOM contains raw materials, packing materials, consumables, and per-operation tooling (inserts, endmills, collets, holders, fixtures).
const bomMaterial=new Schema({
  productId:ref('Product'),
  role:{type:String,enum:['raw_material','packing_material','consumable','sub_component','other'],default:'raw_material'},
  quantityPerUnit:{type:Number,required:true,min:0},
  unit:{type:String,trim:true,lowercase:true,default:'pcs'},
  wastagePercent:{type:Number,default:0,min:0,max:100},
  supplierId:{type:Schema.Types.ObjectId,ref:'Supplier',default:null},
  notes:{type:String,default:''}
},{_id:false});
const bomResource=new Schema({
  productId:{type:Schema.Types.ObjectId,ref:'Product',default:null},
  toolId:{type:Schema.Types.ObjectId,ref:'ToolItem',default:null},
  name:str,
  quantity:{type:Number,min:0,required:true},
  kind:{type:String,enum:['insert','endmill','drill','collet','holder','fixture','gauge','packing','tool','consumable','other'],default:'insert'},
  toolLifeQty:{type:Number,min:0,default:0},
  notes:{type:String,default:''}
},{_id:false});
const bomOperation=new Schema({
  name:str,
  operationType:{type:String,enum:['machining','manual','qc','packing','other'],default:'machining'},
  setupStepId:{type:Schema.Types.ObjectId,default:null},
  machineId:{type:Schema.Types.ObjectId,ref:'Machine',default:null},
  cycleMinutes:{type:Number,min:0,default:0},
  notes:{type:String,default:''},
  resources:[bomResource]
},{_id:true});
export const ManufacturingBOM=model('ManufacturingBOM',new Schema({...org,productId:ref('Product'),revision:str,active:{type:Boolean,default:true},locked:{type:Boolean,default:false},materials:[bomMaterial],operations:[bomOperation],notes:{type:String,default:''}},opts));
ManufacturingBOM.schema.index({organizationId:1,productId:1,revision:1},{unique:true});
export const ManufacturingWorkOrder=model('ManufacturingWorkOrder',new Schema({...org,number:str,orderType:{type:String,enum:['sales','jobwork'],required:true},orderId:{type:Schema.Types.ObjectId,required:true},productId:ref('Product'),quantity:{type:Number,min:1,required:true},bomId:{type:Schema.Types.ObjectId,ref:'ManufacturingBOM',default:null},routingId:{type:Schema.Types.ObjectId,ref:'ProcessRouting',default:null},batchId:{type:Schema.Types.ObjectId,ref:'ProductionBatch',default:null},status:{type:String,enum:['planned','released','running','completed','cancelled'],default:'planned'},plannedStart:Date,dueDate:Date,notes:{type:String,default:''},createdBy:ref('User')},opts));
ManufacturingWorkOrder.schema.index({organizationId:1,number:1},{unique:true});
// Scrap title transfers must be explicit; no automatic ownership transfer on machining.
export const JobWorkScrap=model('JobWorkScrap',new Schema({...org,jobWorkOrderId:ref('JobWorkOrder'),batchId:{type:Schema.Types.ObjectId,ref:'ProductionBatch',default:null},materialDescription:str,quantity:{type:Number,min:0,required:true},unit:{type:String,trim:true,lowercase:true,default:'kg'},source:{type:String,enum:['chips','offcuts','rejected_parts','other'],required:true},ownership:{type:String,enum:['customer','factory'],default:'customer'},agreementReference:{type:String,default:''},disposition:{type:String,enum:['held','sold','recycled','disposed','returned'],default:'held'},notes:{type:String,default:''},recordedBy:ref('User')},opts));
JobWorkScrap.schema.index({organizationId:1,jobWorkOrderId:1,createdAt:-1});
User.schema.index({organizationId:1,role:1});
Supplier.schema.index({organizationId:1,createdAt:-1});
Customer.schema.index({organizationId:1,createdAt:-1});
Product.schema.index({organizationId:1,active:1,category:1});
Product.schema.index({organizationId:1,active:1,name:1});
Product.schema.index({organizationId:1,createdAt:-1});
PurchaseOrder.schema.index({organizationId:1,status:1,createdAt:-1});
SalesOrder.schema.index({organizationId:1,status:1,createdAt:-1});
JobWorkOrder.schema.index({organizationId:1,status:1,createdAt:-1});
ProductionBatch.schema.index({organizationId:1,status:1,createdAt:-1});
ProductionBatch.schema.index({organizationId:1,orderId:1,orderType:1});
ProductionRecord.schema.index({organizationId:1,batchId:1,createdAt:-1});
ProductionRecord.schema.index({organizationId:1,batchId:1,setupStepId:1});
Inspection.schema.index({organizationId:1,batchId:1,overallResult:1});
Inspection.schema.index({organizationId:1,batchId:1,inspectionType:1,overallResult:1});
Dispatch.schema.index({organizationId:1,batchId:1});
MaterialLot.schema.index({organizationId:1,qcStatus:1});
ProcessRouting.schema.index({organizationId:1,productId:1,active:1});
ManufacturingBOM.schema.index({organizationId:1,productId:1,active:1,createdAt:-1});
AuditLog.schema.index({organizationId:1,createdAt:-1});

// Self-learning AI extraction memory per vendor / software layout
const learnedAliasSchema = new Schema(
  {
    rawDescription: { type: String, trim: true, required: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, trim: true, default: '' },
    sku: { type: String, trim: true, default: '' },
    hsnCode: { type: String, trim: true, default: '' },
    unit: { type: String, trim: true, default: 'pcs' },
    gstRate: { type: Number, default: 18 },
  },
  { _id: false },
);

export const ExtractionLearning = model(
  'ExtractionLearning',
  new Schema(
    {
      ...org,
      vendorKey: { type: String, trim: true, lowercase: true, required: true },
      vendorName: { type: String, trim: true, required: true },
      vendorGstin: { type: String, trim: true, uppercase: true, default: '' },
      softwareHint: { type: String, trim: true, default: '' },
      preferredDocType: {
        type: String,
        enum: ['purchase_bill', 'sales_invoice', 'sales_order', 'material_inward'],
        default: 'purchase_bill',
      },
      preferredGstType: { type: String, enum: ['intra', 'inter', 'exempt'], default: 'intra' },
      supplierId: { type: Schema.Types.ObjectId, ref: 'Supplier', default: null },
      customerId: { type: Schema.Types.ObjectId, ref: 'Customer', default: null },
      ledgerId: { type: Schema.Types.ObjectId, ref: 'Ledger', default: null },
      itemAliases: { type: [learnedAliasSchema], default: [] },
      correctionCount: { type: Number, default: 1 },
      lastUsedAt: { type: Date, default: Date.now },
    },
    opts,
  ),
);
ExtractionLearning.schema.index({ organizationId: 1, vendorKey: 1 }, { unique: true });

export const DocumentImport = model(
  'DocumentImport',
  new Schema(
    {
      ...org,
      originalFilename: str,
      mimeType: str,
      fileSize: { type: Number, default: 0 },
      fileHash: { type: String, trim: true, default: '' },
      cloudinaryUrl: { type: String, default: '' },
      cloudinaryPublicId: { type: String, default: '' },
      cloudinaryResourceType: { type: String, default: 'image' },
      detectedHeader: { type: String, trim: true, default: '' },
      userDocumentType: {
        type: String,
        enum: ['purchase_bill', 'sales_invoice', 'sales_order', 'material_inward'],
        default: 'purchase_bill',
      },
      softwareDetected: { type: String, trim: true, default: '' },
      // Legacy top-level status preserved for backward compatibility alongside separated lifecycle states
      status: {
        type: String,
        enum: ['pending_review', 'posted', 'discarded', 'failed'],
        default: 'pending_review',
      },
      processingStatus: {
        type: String,
        enum: ['uploaded', 'queued', 'preprocessing', 'extracting', 'validating', 'matching', 'pending_review', 'failed', 'cancelled'],
        default: 'pending_review',
      },
      reviewStatus: {
        type: String,
        enum: ['pending', 'approved', 'rejected'],
        default: 'pending',
      },
      postingStatus: {
        type: String,
        enum: ['not_started', 'posting', 'posted', 'posting_failed'],
        default: 'not_started',
      },
      preprocessSummary: { type: Schema.Types.Mixed, default: null },
      validationSummary: { type: Schema.Types.Mixed, default: null },
      timingsMs: { type: Schema.Types.Mixed, default: null },
      correlationId: { type: String, default: '' },
      modelUsed: { type: String, default: '' },
      lastError: { type: String, default: '' },
      postingIdempotencyKey: { type: String, default: '' },
      rawExtraction: { type: Schema.Types.Mixed, default: null },
      verifiedData: { type: Schema.Types.Mixed, default: null },
      linkedRecordType: { type: String, default: '' },
      linkedRecordId: { type: Schema.Types.ObjectId, default: null },
      linkedRecordLabel: { type: String, default: '' },
      createdBy: ref('User'),
    },
    opts,
  ),
);
DocumentImport.schema.index({ organizationId: 1, createdAt: -1 });
DocumentImport.schema.index({ organizationId: 1, status: 1, createdAt: -1 });
DocumentImport.schema.index({ organizationId: 1, fileHash: 1 });

export const DocumentProcessingJob = model(
  'DocumentProcessingJob',
  new Schema(
    {
      ...org,
      documentId: { type: Schema.Types.ObjectId, ref: 'DocumentImport', required: true },
      jobType: { type: String, enum: ['extract', 'retry_extract', 'post'], default: 'extract' },
      status: { type: String, enum: ['queued', 'running', 'completed', 'failed'], default: 'queued' },
      attemptCount: { type: Number, default: 1 },
      correlationId: { type: String, default: '' },
      startedAt: { type: Date, default: Date.now },
      completedAt: { type: Date, default: null },
      durationMs: { type: Number, default: 0 },
      lastError: { type: String, default: '' },
      timingsMs: { type: Schema.Types.Mixed, default: null },
    },
    opts,
  ),
);
DocumentProcessingJob.schema.index({ organizationId: 1, documentId: 1, createdAt: -1 });

export const DocumentAuditLog = model(
  'DocumentAuditLog',
  new Schema(
    {
      ...org,
      documentId: { type: Schema.Types.ObjectId, ref: 'DocumentImport', required: true },
      actorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      action: { type: String, trim: true, required: true },
      correlationId: { type: String, default: '' },
      details: { type: Schema.Types.Mixed, default: null },
    },
    opts,
  ),
);
DocumentAuditLog.schema.index({ organizationId: 1, documentId: 1, createdAt: -1 });

export * from './finance.js';
export * from './hr.js';
