import {Router} from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {z} from 'zod';
import {Organization,User,Warehouse,Supplier,Product,Stock,Movement,PurchaseOrder,GoodsReceipt,Customer,Drawing,MaterialLot,Machine,Operator,SalesOrder,ProductionBatch,ProductionRecord,Inspection,Dispatch,AuditLog,JobWorkOrder,JobWorkMovement,ProcessRouting,QCTemplate,SetupExecution,SetupTransfer,SetupRework,ToolItem,ToolMovement,ToolBalance,ToolRegrindBatch,WorkflowNotification,MaterialRequisition,MaterialIndent,MaterialIssue,ManufacturingBOM,ManufacturingWorkOrder,JobWorkScrap,AccountGroup,Ledger,FinanceBudget,Voucher,Employee,Attendance,LeaveRequest,PayrollRun} from '../models/index.js';
import {auth,permit,permitCreate,invalidateAuthCache} from '../middleware/auth.js';
import {asyncRoute,bad} from '../lib/errors.js';
import {owned,moveStock,transaction,validId} from '../lib/operations.js';
import {syncPurchaseToToolroom,syncProductToToolroom,ensureProductForToolItem,isToolroomCategory,inferToolSubCategory} from '../lib/toolSync.js';
import {orderTotal} from '../lib/stock.js';
import {splitQuantities,dispatchable} from '../lib/quality.js';
import {issueEmailToken,consumeEmailToken} from '../lib/mail.js';
import {roundMoney,computeLedgerBalances,computeBillOutstandings,ensureTallyDefaults,syncPartiesToLedgers,syncSinglePartyLedger} from '../lib/accounting.js';
import {computeAccruedPayrollToDate} from '../lib/payroll.js';
import {cached,invalidateOrg} from '../lib/cache.js';
import {nextSequence} from '../lib/sequence.js';
import {enrichRecords,buildProductMap} from '../lib/enrich.js';
import {computeShiftHours,normalizeTimeHHMM,ensureEmployeeForOperator,syncAttendanceFromProduction} from '../lib/peopleSync.js';
import {CostCategory,CostCentre,Currency} from '../models/finance.js';
import financeRouter from './finance.js';
import hrRouter from './hr.js';
import documentsRouter from './documents.js';
import crudRouter from './crud.js';
const router=Router();
const safeDispatchable=b=>{try{return dispatchable(b.actualQuantityProduced,b.rejectedQuantity,b.reworkQuantity)}catch(e){console.error('Invalid legacy batch quantities',String(b._id),e.message);return 0}};
const parse=(schema,body)=>{const result=schema.safeParse(body);if(!result.success)bad(result.error.issues.map(x=>x.path.join('.')+': '+x.message).join('; '));return result.data};
const text=z.string().trim().min(1).max(120);
const id=z.string().refine(validId,'Invalid ID');
const positive=z.number().int().positive();
const isProd=()=>process.env.NODE_ENV==='production'||Boolean(process.env.VERCEL);
const cookieClearOptions=()=>({httpOnly:true,secure:isProd(),sameSite:isProd()?'none':'lax',path:'/'});
const cookieOptions=()=>({...cookieClearOptions(),maxAge:7*24*60*60*1000});
const loginCookie=(res,user)=>res.cookie('sp_token',jwt.sign({id:String(user._id),organizationId:String(user.organizationId),role:user.role,sessionVersion:user.sessionVersion||0},process.env.JWT_SECRET,{expiresIn:'7d'}),cookieOptions());
const publicUser=u=>({id:u._id,name:u.name,email:u.email,username:u.username,role:u.role,permissions:u.permissions||{},requestedRole:u.requestedRole||'viewer',organizationId:u.organizationId});
const normalize=v=>v.trim().toLowerCase();
const makeCompanyCode=()=>crypto.randomBytes(5).toString('base64url').replace(/[^a-zA-Z]/g,'').toUpperCase().slice(0,6);
async function allocateCompanyCode(){for(let i=0;i<30;i++){const code=makeCompanyCode();if(code.length===6&&!await Organization.exists({companyCode:code}))return code;}throw Error('Unable to allocate unique company code')}

// An owner registers the company first; verification activates it and generates its six-letter code.
router.post('/auth/register',asyncRoute(async(req,res)=>{
 const d=parse(z.object({organization:text,companyEmail:z.string().email(),gstNumber:z.string().max(15).optional().default(''),address:z.string().min(5).max(500),phone:z.string().max(30).optional().default(''),factoryType:z.enum(['job_worker','manufacturer']).default('manufacturer'),name:text,username:z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/),email:z.string().email(),password:z.string().min(10).max(128)}),req.body);
 const user=await transaction(async session=>{
  const [company]=await Organization.create([{name:d.organization,email:normalize(d.companyEmail),gstNumber:d.gstNumber,address:d.address,phone:d.phone,factoryType:d.factoryType}],{session});
  const [u]=await User.create([{organizationId:company.id,name:d.name,username:d.username,email:normalize(d.email),passwordHash:await bcrypt.hash(d.password,12),role:'owner'}],{session});return u;
 });
 try{await issueEmailToken(user,'verify')}catch(err){console.error('Owner verification delivery failed:',err);return res.status(503).json({error:'Company created, but verification delivery failed. Use Resend verification with your owner email; do not register again.'})}
 res.status(201).json({message:'Company registered. Verify the owner email to activate the company and receive its joining code.'});
}));
const requestableRoles=['quality_manager','qc_inspector','production_manager','production_supervisor','production_user','store_manager','store_supervisor','store_user','finance_manager','accountant','hr_manager','hr_executive','worker','viewer'];
const assignableRoles=['admin',...requestableRoles];
router.post('/auth/register-employee',asyncRoute(async(req,res)=>{
 const d=parse(z.object({companyCode:z.string().trim().toUpperCase().regex(/^[A-Z]{6}$/),name:text,username:z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/),email:z.string().email(),password:z.string().min(10).max(128),requestedRole:z.enum(requestableRoles).default('viewer')}),req.body);
 const company=await Organization.findOne({companyCode:d.companyCode,verified:true,status:'active'});
 if(!company)bad('Invalid or inactive company code',400);
 const user=await User.create({organizationId:company.id,name:d.name,username:d.username,email:normalize(d.email),passwordHash:await bcrypt.hash(d.password,12),requestedRole:d.requestedRole,role:'viewer'});
 await issueEmailToken(user,'verify');
 res.status(201).json({message:'Employee registered. Verify your email; the owner/admin must approve your requested role before access is granted.'});
}));
router.post('/auth/verify-email',asyncRoute(async(req,res)=>{
 const d=parse(z.object({token:z.string()}),req.body);
 const token=await consumeEmailToken(d.token,'verify');if(!token)bad('Verification link is invalid or expired',400);
 const user=await User.findById(token.userId);if(!user)bad('User not found',404);
 await User.updateOne({_id:user.id},{$set:{emailVerified:true}});
 let companyCode;
 if(user.role==='owner'){
  const company=await Organization.findById(user.organizationId);
  if(company&&!company.verified){company.companyCode=await allocateCompanyCode();company.verified=true;company.status='active';await company.save();}
  companyCode=company?.companyCode;
 }
 res.json({message:'Email verified. You can now sign in.',...(companyCode?{companyCode}:{})});
}));
router.post('/auth/resend-verification',asyncRoute(async(req,res)=>{
 const d=parse(z.object({email:z.string().email()}),req.body);
 const users=await User.find({email:normalize(d.email),emailVerified:false}).limit(10);
 for(const u of users)await issueEmailToken(u,'verify');
 res.json({message:'If an unverified account exists, a verification email has been sent.'});
}));
router.post('/auth/forgot-password',asyncRoute(async(req,res)=>{
 const d=parse(z.object({email:z.string().email()}),req.body);
 const users=await User.find({email:normalize(d.email),emailVerified:true}).limit(10);
 for(const u of users)await issueEmailToken(u,'reset');
 res.json({message:'If an account exists, a password reset email has been sent.'});
}));
router.post('/auth/reset-password',asyncRoute(async(req,res)=>{
 const d=parse(z.object({token:z.string(),password:z.string().min(10).max(128)}),req.body);
 const token=await consumeEmailToken(d.token,'reset');if(!token)bad('Password reset link is invalid or expired',400);
 await User.updateOne({_id:token.userId},{$set:{passwordHash:await bcrypt.hash(d.password,12)},$inc:{sessionVersion:1}});
 res.clearCookie('sp_token',cookieClearOptions());res.json({message:'Password updated. Sign in with your new password.'});
}));
router.post('/auth/login',asyncRoute(async(req,res)=>{
 const d=parse(z.object({identifier:z.string().min(3),password:z.string()}),req.body);
 const value=normalize(d.identifier);
 const users=await User.find({$or:[{email:value},{username:value}]}).limit(20);
 const user=(await Promise.all(users.map(async u=>await bcrypt.compare(d.password,u.passwordHash)?u:null))).find(Boolean);
 if(!user)bad('Invalid credentials',401);
 if(!user.emailVerified)bad('Verify your email before signing in',403);
 const company=await Organization.findById(user.organizationId);if(!company?.verified||company.status!=='active')bad('Company has not been activated',403);
 loginCookie(res,user);res.json({user:publicUser(user)});
}));
router.post('/auth/logout',asyncRoute(async(req,res)=>{const token=req.cookies?.sp_token;if(token){try{const payload=jwt.verify(token,process.env.JWT_SECRET);await User.updateOne({_id:payload.id,organizationId:payload.organizationId},{$inc:{sessionVersion:1}});await invalidateAuthCache(payload.id);}catch{}}res.clearCookie('sp_token',cookieClearOptions());res.json({ok:true})}));
router.get('/auth/me',auth,asyncRoute(async(req,res)=>{const user=await User.findOne({_id:req.user.id,organizationId:req.user.organizationId}).lean();if(!user)bad('User not found',401);res.json({user:publicUser(user)})}));
router.use(auth);
// Automatically invalidate tenant L1/Redis read caches synchronously before response completes
// so immediate follow-up reads never hit stale L1 cache.
router.use((req,res,next)=>{
 if(req.method==='GET'||req.method==='HEAD'||req.method==='OPTIONS')return next();
 const origJson=res.json.bind(res);
 res.json=function(body){
  if(res.statusCode<400&&req.user?.organizationId)invalidateOrg(req.user.organizationId);
  return origJson(body);
 };
 next();
});
// Workers/labourers/operators only have access to their personal self-service portal (working days, OT, salary, leave, complaints & notices).
router.use((req,res,next)=>{
 if(req.user.role!=='worker')return next();
 const allowedWorker=['/notifications','/company','/hr/worker-portal','/hr/leaves','/hr/tickets','/hr/announcements'];
 if(allowedWorker.some(prefix=>req.path===prefix||req.path.startsWith(prefix+'/')))return next();
 return next(Object.assign(new Error('Workers only have access to their personal portal'),{status:403}));
});
// Enforce company-wide feature flags on advanced modules.
const featureRoutes=[
 {flag:'setupOperations',prefixes:['/setupexecutions','/setuptransfers','/setupreworks']},
 {flag:'jobWork',prefixes:['/jobworkorders','/jobworkmovements','/jobworkscrap']},
 {flag:'toolroom',prefixes:['/toolitems','/toolbalances','/toolmovements','/toolregrinds']},
 {flag:'planningChain',prefixes:['/materialrequisitions','/materialindents','/materialissues','/manufacturingboms','/manufacturingworkorders','/procurement/requirements']},
 {flag:'productMasterTemplates',prefixes:['/processroutings','/qctemplates']}
];
router.use((req,res,next)=>{
 const match=featureRoutes.find(r=>r.prefixes.some(p=>req.path===p||req.path.startsWith(p+'/')));
 if(!match)return next();
 const flags=req.featureFlags||{};
 if(flags[match.flag]===false){
  if(req.method==='GET')return res.json({items:[],total:0,disabled:true});
  return next(Object.assign(new Error('This advanced module is disabled in company Settings'),{status:403}));
 }
 next();
});
// Persistent role-targeted notifications: successful workflow mutations only.
const workflowRules=[
 {path:/^\/(salesorders|jobworkorders)$/,roles:['quality_manager','qc_inspector','production_user','store_user','viewer'],kind:'new_order',title:'New manufacturing order',page:'Sales Orders',message:'A new order has been created. Await batch preparation and incoming QC.'},
 {path:/^\/productionbatches$/,roles:['quality_manager','qc_inspector'],kind:'incoming_qc',title:'Incoming inspection required',page:'Inspections',message:'Production batch prepared. Complete incoming inspection before material/tool issue.'},
 {path:/^\/inspections\/[^/]+\/approve$/,roles:['store_user'],kind:'qc_approved',title:'Quality approval completed',page:'Material Inwards',message:'Inspection approved. Review stage and issue required material and tools, or prepare outward if final QC.'},
 {path:/^\/jobworkmovements$/,roles:['production_user','store_user'],kind:'material_movement',title:'Job-work material movement',page:'Material Inwards',message:'Job-work material inward/outward recorded. Check the order and production readiness.'},
 {path:/^\/setuptransfers$/,roles:['production_user','quality_manager','qc_inspector'],kind:'setup_transfer',title:'Setup transfer recorded',page:'Setup Operations',message:'Parts transferred to the next setup. Review WIP and QC requirements.'},
 {path:/^\/toolmovements$/,roles:['production_user'],kind:'tool_issue',title:'Toolroom activity',page:'Production Records',message:'Tool movement recorded. Check machine and operator tool availability.'},
 {path:/^\/productionrecords$/,roles:['quality_manager','qc_inspector'],kind:'production_record',title:'Production updated',page:'Inspections',message:'New daily production recorded. Check in-process or final inspection requirements.'},
 {path:/^\/(dispatches|jobworkmovements)$/,roles:['admin'],kind:'outbound_update',title:'Outbound activity',page:'Dashboard',message:'Material outward or dispatch activity recorded. Review order completion.'}
];
router.use((req,res,next)=>{
 if(req.method!=='POST')return next();
 const rules=workflowRules.filter(r=>r.path.test(req.path));if(!rules.length)return next();
 const original=res.json.bind(res);
 res.json=function(payload){
  if(res.statusCode>=400)return original(payload);
  const doc=payload?.item||payload?.document||payload;
  const orderLabel=doc?.orderNumber||doc?.batchNumber||doc?.reportNumber||doc?.dispatchNumber||doc?.documentNumber||'';
  const quantity=doc?.plannedQuantity||doc?.orderedQuantity||doc?.quantity||'';
  const extra=[orderLabel,quantity?`Quantity: ${quantity}`:''].filter(Boolean).join(' · ');
  const appliedRules=rules.map(r=>r.kind==='qc_approved'&&doc?.inspectionType==='final'?{...r,title:'Final QC approved — outward ready',page:'Dispatches',message:'Final inspection approved. Verify dispatchable quantity and complete sales dispatch or job-work material outward.'}:r);
  Promise.resolve().then(async()=>{
   const users=await User.find({organizationId:req.user.organizationId,role:{$in:[...new Set(appliedRules.flatMap(r=>r.roles))]},emailVerified:true}).select('_id role').lean();
   const rows=appliedRules.flatMap(rule=>users.filter(u=>rule.roles.includes(u.role)).map(u=>({organizationId:req.user.organizationId,recipientId:u._id,kind:rule.kind,title:rule.title,message:rule.message+(extra?' '+extra:''),targetPage:rule.page==='Sales Orders'&&req.path==='/jobworkorders'?'Job Work Orders':rule.page,relatedId:doc?._id||null})));
   if(rows.length)await WorkflowNotification.insertMany(rows,{ordered:false});
  }).catch(err=>console.error('Workflow notification delivery failed:',err.message));
  return original(payload);
 };next();
});
// Backend read authorization; hiding sidebar alone is not a security boundary.
const prodRoles=['owner','admin','production_user','production_supervisor','production_manager'];
const storeRoles=['owner','admin','store_user','store_supervisor','store_manager'];
const qualityRoles=['owner','admin','quality_manager','qc_inspector'];
const financeRoles=['owner','admin','finance_manager','accountant'];
const hrRoles=['owner','admin','hr_manager','hr_executive'];
const readPermissions={
 '/team':['owner','admin'],
 '/company':['owner','admin',...hrRoles,...financeRoles,...prodRoles,...qualityRoles,...storeRoles],
 '/dashboard':['owner','admin',...storeRoles],
 '/products':['owner','admin',...storeRoles,...prodRoles,...qualityRoles,...financeRoles],
 '/products/lookup':['owner','admin',...storeRoles,...prodRoles,...qualityRoles,...financeRoles],
 '/goods-receipts':[...storeRoles,...financeRoles],
 '/employees/options':[...storeRoles], '/procurement/requirements':[...storeRoles],
 '/materialrequisitions':[...prodRoles,...storeRoles], '/materialindents':[...storeRoles], '/materialissues':[...storeRoles], '/manufacturingboms':[...prodRoles,...storeRoles,...qualityRoles], '/manufacturingworkorders':[...prodRoles,...storeRoles], '/jobworkscrap':[...storeRoles],
 '/warehouses':[...storeRoles,...financeRoles], '/suppliers':[...storeRoles,...financeRoles,...qualityRoles],
 '/purchase-orders':[...storeRoles,...financeRoles], '/stock':[...storeRoles], '/movements':[...storeRoles],
 '/customers':[...financeRoles,...storeRoles],
 '/salesorders':[...storeRoles,...financeRoles,...prodRoles], '/jobworkorders':[...storeRoles,...prodRoles],
 '/salesorders/fulfillment':[...storeRoles,...financeRoles], '/jobworkorders/fulfillment':[...storeRoles],
 '/jobworkmovements':[...storeRoles], '/dispatches':[...storeRoles,...financeRoles],
 '/toolitems':[...storeRoles,...prodRoles,...qualityRoles], '/toolbalances':[...storeRoles,...prodRoles],
 '/toolmovements':[...storeRoles,...prodRoles], '/toolregrinds':[...storeRoles],
 '/inspections':[...qualityRoles],
 '/productionrecords':[...prodRoles],
 '/productionbatches':[...prodRoles,...qualityRoles],
 '/machines':[...prodRoles,...qualityRoles], '/operators':[...prodRoles],
 '/drawings':[...qualityRoles,...prodRoles],
 '/materiallots':[...qualityRoles,...storeRoles,...prodRoles],
 '/processroutings':[...prodRoles,...qualityRoles],
 '/qctemplates':[...qualityRoles,...prodRoles],
 '/setupexecutions':[...prodRoles],
 '/setuptransfers':[...prodRoles],
 '/setupreworks':[...prodRoles],
 '/dispatch-readiness':[...storeRoles,...prodRoles], '/auditlogs':['owner','admin'],
 '/trace':['owner','admin',...prodRoles,...qualityRoles,...storeRoles,...financeRoles],
 '/documents':[...financeRoles,...storeRoles]
};
router.use((req,res,next)=>{if(req.method!=='GET'||req.user.role==='owner')return next();if(req.path==='/suppliers'&&req.user.permissions?.canCreateSupplier===true)return next();if((req.path==='/products'||req.path==='/products/lookup')&&req.user.permissions?.canCreateProduct===true)return next();const allowed=readPermissions[req.path];if(req.user.role==='viewer'&&!['/bootstrap','/notifications','/company'].includes(req.path))return next(Object.assign(new Error('Insufficient permissions'),{status:403}));if(allowed&&!allowed.includes(req.user.role))return next(Object.assign(new Error('Insufficient permissions'),{status:403}));next()});
router.use(crudRouter);
router.get('/notifications',asyncRoute(async(req,res)=>{
 const filter={organizationId:org(req),recipientId:req.user.id};
 if(req.user.role!=='store_user')filter.kind={$ne:'requisition'};
 const items=await WorkflowNotification.find(filter).sort({createdAt:-1}).limit(100).lean();
 const ids=items.filter(x=>x.kind==='requisition'&&x.relatedId).map(x=>x.relatedId);
 if(ids.length){const requisitions=await MaterialRequisition.find({organizationId:org(req),_id:{$in:ids}}).lean();const productIds=requisitions.map(x=>x.productId);const [products,stocks]=await Promise.all([Product.find({organizationId:org(req),_id:{$in:productIds}}).select('name unit').lean(),Stock.aggregate([{$match:{organizationId:requisitions[0]?.organizationId,productId:{$in:productIds}}},{$group:{_id:'$productId',available:{$sum:'$quantity'}}}])]);const byId=new Map(requisitions.map(x=>[String(x._id),x]));const byProduct=new Map(products.map(x=>[String(x._id),x]));const byStock=new Map(stocks.map(x=>[String(x._id),x.available]));for(const n of items){const r=n.kind==='requisition'&&byId.get(String(n.relatedId));if(r){const key=String(r.productId),p=byProduct.get(key);n.stock={name:p?.name||'Item',unit:p?.unit||'units',available:byStock.get(key)??0,remaining:Math.max(0,r.quantity-(r.issuedQuantity||0)),status:r.status};}}}
 res.json({items,unread:items.filter(x=>!x.readAt).length});
}));
router.patch('/notifications/:id/read',asyncRoute(async(req,res)=>{const doc=await WorkflowNotification.findOneAndUpdate({_id:req.params.id,organizationId:org(req),recipientId:req.user.id},{$set:{readAt:new Date()}},{new:true});if(!doc)bad('Notification not found',404);res.json({item:doc})}));

router.get('/company',asyncRoute(async(req,res)=>{const company=await cached('company',60,org(req),()=>Organization.findById(req.user.organizationId).lean());const copy=company?{...company}:null;if(!['owner','admin'].includes(req.user.role)&&copy)delete copy.companyCode;res.json({company:copy})}));
router.patch('/company/features',permit('owner','admin'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({setupOperations:z.boolean(),jobWork:z.boolean(),toolroom:z.boolean(),planningChain:z.boolean(),productMasterTemplates:z.boolean(),financeAdvanced:z.boolean(),hrAdvanced:z.boolean(),productionV2:z.boolean().optional().default(true),qualityV2:z.boolean().optional().default(true),storesV2:z.boolean().optional().default(true),toolroomV2:z.boolean().optional().default(true),maintenanceV2:z.boolean().optional().default(true),financeV2:z.boolean().optional().default(true),hrV2:z.boolean().optional().default(true),ownerV2:z.boolean().optional().default(true),abnormalConsumptionPct:z.number().min(0).max(100).optional().default(5)}).strict(),req.body);
 const company=await Organization.findByIdAndUpdate(req.user.organizationId,{$set:{featureFlags:d}},{new:true}).lean();
 res.json({company});
}));
router.post('/company/categories',permitCreate('canCreateProduct'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({label:z.string().trim().min(1).max(60)}),req.body);
 const orgDoc=await Organization.findById(req.user.organizationId).lean();
 if(!orgDoc)bad('Company not found',404);
 const defaults={unclassified:'Unclassified / legacy',customer_owned:'Customer-supplied material / component',manufactured:'In-house manufactured product',raw_material:'Raw material',toolroom:'Toolroom Tool (Insert / Endmill / Drill / Special)',stationery:'Office stationery',machine_spare:'Machine spare / equipment part',consumable:'Consumable',miscellaneous:'Miscellaneous'};
 const existing=(orgDoc.customCategories||[]);
 const baseKey=d.label.toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'').slice(0,40)||'custom_cat';
 const dupDefault=Object.entries(defaults).find(([k,v])=>k===baseKey||v.toLowerCase()===d.label.toLowerCase());
 if(dupDefault)return res.json({company:orgDoc,category:{key:dupDefault[0],label:dupDefault[1]}});
 const dupCustom=existing.find(c=>c.key===baseKey||String(c.label||'').toLowerCase()===d.label.toLowerCase());
 if(dupCustom)return res.json({company:orgDoc,category:dupCustom});
 const cat={key:baseKey,label:d.label};
 const company=await Organization.findByIdAndUpdate(req.user.organizationId,{$push:{customCategories:cat}},{new:true}).lean();
 res.status(201).json({company,category:cat});
}));
router.post('/company/units',asyncRoute(async(req,res,next)=>{if(['owner','admin','store_user','store_supervisor','store_manager','production_user','production_supervisor','production_manager'].includes(req.user.role)||req.user.permissions?.canCreateProduct===true)return next();return next(Object.assign(new Error('Permission denied'),{status:403}))}),asyncRoute(async(req,res)=>{
 const d=parse(z.object({unit:z.string().trim().toLowerCase().min(1).max(24).regex(/^[a-z0-9./_-]+$/,'Use letters, numbers, -, _, ., / only')}),req.body);
 const company=await Organization.findByIdAndUpdate(req.user.organizationId,{$addToSet:{customUnits:d.unit}},{new:true}).lean();
 res.status(201).json({company,unit:d.unit});
}));
router.get('/team',permit('owner','admin'),asyncRoute(async(req,res)=>{const users=await User.find({organizationId:req.user.organizationId}).select('-passwordHash').lean();res.json({items:users})}));
router.patch('/team/:id/role',permit('owner','admin'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({role:z.enum(assignableRoles)}),req.body);
 const user=await User.findOne({_id:req.params.id,organizationId:req.user.organizationId,role:{$ne:'owner'}});if(!user)bad('Employee not found or protected',404);
 if(req.user.role==='admin'&&(d.role==='admin'||user.role==='admin'))bad('Only owner can promote admins',403);
 user.role=d.role;user.sessionVersion=(user.sessionVersion||0)+1;await user.save();await invalidateAuthCache(user.id);res.json({user:publicUser(user)});
}));
router.patch('/team/:id/permissions',permit('owner','admin'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({canCreateProduct:z.boolean(),canCreateSupplier:z.boolean()}).strict(),req.body);
 const user=await User.findOne({_id:req.params.id,organizationId:req.user.organizationId,role:{$nin:['owner','admin']}});
 if(!user)bad('Employee not found or protected',404);
 user.permissions=d;await user.save();await invalidateAuthCache(user.id);res.json({user:publicUser(user)});
}));
const org=req=>req.user.organizationId;
async function batchOwned(Model,ids,organizationId){
 const clean=[...new Set((ids||[]).filter(Boolean).map(String))];
 if(!clean.length)return [];
 if(clean.some(x=>!validId(x)))bad('Invalid ID');
 const docs=await Model.find({_id:{$in:clean},organizationId}).lean();
 if(docs.length!==clean.length)bad('Record not found',404);
 return docs;
}
const ENRICH_CONFIG={
 PurchaseOrder:{products:true,suppliers:true,warehouses:true},
 SalesOrder:{products:true,customers:true},
 JobWorkOrder:{products:true,customers:true},
 ProductionBatch:{products:true,orders:true,routings:true},
 ProductionRecord:{products:true,batches:true,operators:true,machines:true},
 Dispatch:{products:true,customers:true,orders:true,batches:true},
 MaterialLot:{suppliers:true,orders:true},
 Drawing:{products:true},
 MaterialRequisition:{products:true,suppliers:true},
 MaterialIndent:{products:true,suppliers:true,warehouses:true},
 MaterialIssue:{products:true,warehouses:true,machines:true,operators:true},
 ManufacturingBOM:{products:true,suppliers:true,machines:true},
 ManufacturingWorkOrder:{products:true,orders:true,routings:true},
 ProcessRouting:{products:true},
 QCTemplate:{products:true},
 JobWorkScrap:{orders:true,batches:true},
};
const list=(Model)=>asyncRoute(async(req,res)=>{
 const page=Math.max(1,Math.min(10000,Number(req.query.page)||1));
 const limit=Math.max(1,Math.min(200,Number(req.query.limit)||50));
 const filter={organizationId:org(req)};
 const q=typeof req.query.q==='string'?req.query.q.trim().slice(0,100):'';
 if(Model.modelName==='Product'&&typeof req.query.category==='string'&&req.query.category.trim()&&req.query.category!=='all'){
  const cats=req.query.category.split(',').map(s=>s.trim()).filter(Boolean);
  if(cats.length)filter.category=cats.length===1?cats[0]:{$in:cats};
 }
 if(Model.modelName==='MaterialRequisition'&&req.query.open==='1'){filter.status={$in:['pending','partial','awaiting_procurement']};filter.$expr={$lt:[{$ifNull:['$issuedQuantity',0]},'$quantity']}}
 if(q){const fields=['name','sku','code','number','poNumber','orderNumber','batchNumber','lotNumber','drawingNumber','employeeCode','manufacturerPartCode','revision','toolCode','internalCode','dispatchNumber','grnNumber'].filter(k=>Model.schema.path(k)?.instance==='String');const escaped=q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');if(fields.length)filter.$or=fields.map(k=>({[k]:{$regex:escaped,$options:'i'}}));else filter._id=null;}
 const rawItems=await Model.find(filter).sort({createdAt:-1}).skip((page-1)*limit).limit(limit).lean();
 const total=(page===1&&rawItems.length<limit)?rawItems.length:await Model.countDocuments(filter);
 const enrichOpt=ENRICH_CONFIG[Model.modelName];
 const items=enrichOpt&&rawItems.length?await enrichRecords(org(req),rawItems,enrichOpt):rawItems;
 res.json({items,total,page,limit,pages:Math.ceil(total/limit)});
});
router.get('/warehouses',list(Warehouse));
router.post('/warehouses',permit('owner','admin','store_user'),asyncRoute(async(req,res)=>{const d=parse(z.object({name:text,code:text,location:z.string().max(200).default('')}),req.body);res.status(201).json(await Warehouse.create({...d,organizationId:org(req)}))}));
router.get('/suppliers',list(Supplier));
router.post('/suppliers',asyncRoute(async(req,res,next)=>{if(['owner','admin','store_user','finance_manager','accountant'].includes(req.user.role)||req.user.permissions?.canCreateSupplier===true)return next();return next(Object.assign(new Error('Permission denied'),{status:403}))}),asyncRoute(async(req,res)=>{const d=parse(z.object({name:text,email:z.union([z.string().email(),z.literal('')]).default(''),phone:z.string().max(30).default(''),gstin:z.string().max(20).default(''),state:z.string().max(80).default(''),address:z.string().max(300).default('')}),req.body);const doc=await Supplier.create({...d,organizationId:org(req)});await syncSinglePartyLedger(org(req),doc,'supplier',{AccountGroup,Ledger,Currency,CostCategory,CostCentre}).catch(()=>{});res.status(201).json(doc)}));
router.get('/products',list(Product));
router.post('/products',permitCreate('canCreateProduct'),asyncRoute(async(req,res)=>{const d=parse(z.object({name:text,sku:text,unit:z.string().trim().toLowerCase().min(1).max(24).default('pcs'),category:z.string().trim().min(1).max(60).default('unclassified'),description:z.string().max(500).default(''),reorderPoint:z.number().int().min(0).default(10)}),req.body);const doc=await Product.create({...d,organizationId:org(req)});if(isToolroomCategory(doc.category))await syncProductToToolroom({product:doc,actorId:req.user.id});res.status(201).json(doc)}));
router.patch('/products/:id',permit('owner','admin','store_user','store_supervisor','store_manager'),asyncRoute(async(req,res)=>{const d=parse(z.object({name:text.optional(),category:z.string().trim().min(1).max(60).optional(),unit:z.string().trim().toLowerCase().min(1).max(24).optional(),reorderPoint:z.number().int().min(0).optional(),active:z.boolean().optional()}).strict(),req.body);const doc=await Product.findOneAndUpdate({_id:req.params.id,organizationId:org(req)},{$set:d},{new:true,runValidators:true});if(!doc)bad('Product not found',404);if(isToolroomCategory(doc.category))await syncProductToToolroom({product:doc,actorId:req.user.id});res.json(doc)}));
router.get('/stock',asyncRoute(async(req,res)=>{const rows=await Stock.find({organizationId:org(req)}).populate('productId','name sku unit reorderPoint').populate('warehouseId','name code').sort({updatedAt:-1}).limit(500);res.json({items:rows})}));
router.get('/movements',asyncRoute(async(req,res)=>{const rows=await Movement.find({organizationId:org(req)}).populate('productId','name sku').populate('warehouseId','name code').sort({createdAt:-1}).limit(100);res.json({items:rows})}));
router.post('/stock/adjust',permit('owner','admin','store_user'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({productId:id,warehouseId:id,delta:z.number().int().refine(n=>n!==0),reason:text}),req.body);
 const quantity=await transaction(session=>moveStock({...d,org:org(req),type:'adjustment',reference:d.reason,actorId:req.user.id,session}));res.status(201).json({quantity});
}));
router.post('/stock/transfer',permit('owner','admin','store_user'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({productId:id,fromWarehouseId:id,toWarehouseId:id,quantity:positive}),req.body);
 if(d.fromWarehouseId===d.toWarehouseId)bad('Warehouses must be different');
 const result=await transaction(async session=>{
  const reference='TR-'+Date.now();
  const from=await moveStock({org:org(req),productId:d.productId,warehouseId:d.fromWarehouseId,delta:-d.quantity,type:'transfer_out',reference,actorId:req.user.id,session});
  const to=await moveStock({org:org(req),productId:d.productId,warehouseId:d.toWarehouseId,delta:d.quantity,type:'transfer_in',reference,actorId:req.user.id,session});return {from,to,reference};
 });res.status(201).json(result);
}));
router.get('/purchase-orders',list(PurchaseOrder));
router.post('/purchase-orders',permit('owner','admin','store_user'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({poNumber:z.string().trim().max(60).optional(),supplierId:id,warehouseId:id,notes:z.string().max(500).default(''),lines:z.array(z.object({productId:id,quantity:positive,unitCost:z.number().min(0)})).min(1).max(100)}),req.body);
 if(new Set(d.lines.map(x=>x.productId)).size!==d.lines.length)bad('Duplicate products in order');
 const [,,]=await Promise.all([owned(Supplier,d.supplierId,org(req)),owned(Warehouse,d.warehouseId,org(req)),batchOwned(Product,d.lines.map(x=>x.productId),org(req))]);
 const poNumber=d.poNumber?.trim()||(await nextSequence(org(req),'po','PO'));
 const po=await PurchaseOrder.create({...d,poNumber,organizationId:org(req),createdBy:req.user.id});
 const [enriched]=await enrichRecords(org(req),[po],{products:true,suppliers:true,warehouses:true});
 res.status(201).json({purchaseOrder:enriched,total:orderTotal(d.lines)});
}));
router.patch('/purchase-orders/:id/status',permit('owner','admin','store_user'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({status:z.enum(['ordered','cancelled'])}),req.body);
 const po=await owned(PurchaseOrder,req.params.id,org(req));if(!['draft','ordered'].includes(po.status))bad('Cannot change this order status');
 if(d.status==='ordered'&&po.status!=='draft')bad('Order already submitted');
 const updated=await PurchaseOrder.findOneAndUpdate({_id:po.id,organizationId:org(req),status:po.status},{$set:{status:d.status}},{new:true});if(!updated)bad('Order changed; refresh',409);res.json(updated);
}));
router.post('/purchase-orders/:id/receive',permit('owner','admin','store_user'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({grnNumber:z.string().trim().max(60).optional(),challanNumber:z.string().trim().max(80).optional().default(''),notes:z.string().max(500).optional().default(''),lines:z.array(z.object({productId:id,quantity:positive})).min(1)}),req.body);
 const {order:po,grn}=await transaction(async session=>{
  const order=await owned(PurchaseOrder,req.params.id,org(req),session);
  if(!['ordered','partial'].includes(order.status))bad('Order is not open for receiving');
  const seen=new Set();
  const grnLines=[];
  for(const line of d.lines){
   if(seen.has(line.productId))bad('Duplicate product in receipt');seen.add(line.productId);
   const ordered=order.lines.find(x=>String(x.productId)===line.productId);
   if(!ordered)bad('Product not on order');
   if(ordered.received+line.quantity>ordered.quantity)bad('Receipt exceeds ordered quantity');
   await moveStock({org:org(req),productId:line.productId,warehouseId:String(order.warehouseId),delta:line.quantity,type:'receipt',reference:order.poNumber||String(order._id),actorId:req.user.id,session});
   await syncPurchaseToToolroom({organizationId:org(req),productId:line.productId,quantity:line.quantity,supplierId:order.supplierId,reference:`PO:${order.poNumber||String(order._id).slice(-6).toUpperCase()}`,actorId:req.user.id,session});
   ordered.received+=line.quantity;
   grnLines.push({productId:line.productId,orderedQty:ordered.quantity,quantity:line.quantity,unitCost:ordered.unitCost||0});
  }
  order.status=order.lines.every(x=>x.received===x.quantity)?'received':'partial';await order.save({session});
  const grnNumber=d.grnNumber?.trim()||(await nextSequence(org(req),'grn','GRN',{session}));
  const [createdGrn]=await GoodsReceipt.create([{organizationId:org(req),grnNumber,purchaseOrderId:order._id,supplierId:order.supplierId,warehouseId:order.warehouseId,challanNumber:d.challanNumber,lines:grnLines,notes:d.notes,status:'received',actorId:req.user.id}],{session});
  return {order,grn:createdGrn};
 });res.json({...po.toObject(),grn});
}));


// Department requisitions, procurement indents, and stock-backed issues.
router.get('/employees/options',permit('owner','admin','store_user'),asyncRoute(async(req,res)=>{const items=await User.find({organizationId:org(req),emailVerified:true}).select('name role').lean();res.json({items})}));
router.get('/materialrequisitions',list(MaterialRequisition));
router.post('/materialrequisitions',permit('owner','admin','production_user','quality_manager','qc_inspector','store_user'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({number:text,department:text,productId:id,quantity:positive,requiredDate:z.string().optional(),purpose:z.string().max(500).default(''),supplierId:id.optional()}),req.body);
 await owned(Product,d.productId,org(req));if(d.supplierId)await owned(Supplier,d.supplierId,org(req));
 const doc=await MaterialRequisition.create({...d,organizationId:org(req),requestedBy:req.user.id});
 const staff=await User.find({organizationId:org(req),role:'store_user',emailVerified:true}).select('_id');
 if(staff.length)await WorkflowNotification.insertMany(staff.map(u=>({organizationId:org(req),recipientId:u._id,kind:'requisition',title:'Material requisition '+d.number,message:d.department+' requests '+d.quantity+' units',targetPage:'Material Issues',relatedId:doc._id})));
 res.status(201).json(doc);
}));
router.patch('/materialrequisitions/:id/cancel',permit('owner','admin','store_user'),asyncRoute(async(req,res)=>{const r=await owned(MaterialRequisition,req.params.id,org(req));if(r.issuedQuantity>0)bad('Cannot cancel an already issued requisition',422);r.status='cancelled';await r.save();res.json(r)}));
router.get('/materialindents',list(MaterialIndent));
router.post('/materialindents',permit('owner','admin','store_user'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({number:text,requisitionId:id.optional(),productId:id,quantity:positive,supplierId:id.optional(),warehouseId:id.optional(),notes:z.string().max(500).default('')}),req.body);
 await owned(Product,d.productId,org(req));if(d.requisitionId){const r=await owned(MaterialRequisition,d.requisitionId,org(req));if(String(r.productId)!==d.productId||!['pending','partial','awaiting_procurement'].includes(r.status))bad('Invalid requisition for indent',422);r.status='awaiting_procurement';await r.save();}if(d.supplierId)await owned(Supplier,d.supplierId,org(req));if(d.warehouseId)await owned(Warehouse,d.warehouseId,org(req));
 const doc=await MaterialIndent.create({...d,organizationId:org(req),requestedBy:req.user.id});const staff=await User.find({organizationId:org(req),role:{$in:['owner','admin']}}).select('_id');if(staff.length)await WorkflowNotification.insertMany(staff.map(u=>({organizationId:org(req),recipientId:u._id,kind:'indent',title:'Procurement indent '+d.number,message:'Approval needed for '+d.quantity+' units',targetPage:'Material Indents',relatedId:doc._id})));res.status(201).json(doc);
}));
router.patch('/materialindents/:id/decision',permit('owner','admin'),asyncRoute(async(req,res)=>{const d=parse(z.object({status:z.enum(['approved','rejected'])}),req.body);const r=await MaterialIndent.findOneAndUpdate({_id:req.params.id,organizationId:org(req),status:'pending'},{$set:{status:d.status}},{new:true});if(!r)bad('Indent is not pending',409);res.json(r)}));
router.post('/materialindents/:id/generate-po',permit('owner','admin'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({supplierId:id,warehouseId:id,unitCost:z.number().min(0)}),req.body);
 const po=await transaction(async session=>{const indent=await owned(MaterialIndent,req.params.id,org(req),session);if(indent.status!=='approved')bad('Indent must be approved',422);await owned(Supplier,d.supplierId,org(req),session);await owned(Warehouse,d.warehouseId,org(req),session);const [created]=await PurchaseOrder.create([{organizationId:org(req),supplierId:d.supplierId,warehouseId:d.warehouseId,createdBy:req.user.id,lines:[{productId:indent.productId,quantity:indent.quantity,unitCost:d.unitCost}]}],{session});indent.status='po_created';indent.purchaseOrderId=created._id;await indent.save({session});return created;});res.status(201).json({purchaseOrder:po});
}));
router.get('/materialissues',list(MaterialIssue));
router.post('/materialissues',permit('owner','admin','store_user'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({number:text,requisitionId:id.optional(),productId:id,warehouseId:id,quantity:positive,issuedTo:id,machineId:id.optional(),operatorId:id.optional(),shift:z.string().max(80).default(''),notes:z.string().max(500).default('')}),req.body);
 const doc=await transaction(async session=>{await owned(User,d.issuedTo,org(req),session);if(d.machineId)await owned(Machine,d.machineId,org(req),session);if(d.operatorId)await owned(Operator,d.operatorId,org(req),session);let r=null;if(d.requisitionId){r=await owned(MaterialRequisition,d.requisitionId,org(req),session);if(String(r.productId)!==d.productId||!['pending','partial','awaiting_procurement'].includes(r.status))bad('Invalid requisition',422);if(r.issuedQuantity+d.quantity>r.quantity)bad('Issue exceeds requested balance',422)}await moveStock({org:org(req),productId:d.productId,warehouseId:d.warehouseId,delta:-d.quantity,type:'adjustment',reference:'ISSUE:'+d.number,actorId:req.user.id,session});const [created]=await MaterialIssue.create([{...d,organizationId:org(req),issuedBy:req.user.id}],{session});if(r){r.issuedQuantity+=d.quantity;r.status=r.issuedQuantity===r.quantity?'fulfilled':'partial';await r.save({session})}return created;});const users=await User.find({organizationId:org(req),_id:d.issuedTo}).select('_id');if(users.length)await WorkflowNotification.create({organizationId:org(req),recipientId:d.issuedTo,kind:'material_issue',title:'Material issued '+d.number,message:'Store issued '+d.quantity+' units',targetPage:'Material Issues',relatedId:doc._id});res.status(201).json(doc);
}));
router.get('/manufacturingboms',list(ManufacturingBOM));
router.post('/manufacturingboms',permit('owner','admin','production_user'),asyncRoute(async(req,res)=>{
 const material=z.object({
  productId:id,
  role:z.enum(['raw_material','packing_material','consumable','sub_component','other']).default('raw_material'),
  quantityPerUnit:z.number().nonnegative(),
  unit:z.string().trim().toLowerCase().min(1).max(24).default('pcs'),
  wastagePercent:z.number().min(0).max(100).default(0),
  supplierId:id.optional(),
  notes:z.string().max(300).default('')
 });
 const resource=z.object({
  productId:id.optional().nullable(),
  toolId:id.optional().nullable(),
  name:text,
  quantity:z.number().nonnegative(),
  kind:z.enum(['insert','endmill','drill','collet','holder','fixture','gauge','packing','tool','consumable','other']).default('insert'),
  toolLifeQty:z.number().nonnegative().default(0),
  notes:z.string().max(300).default('')
 });
 const operation=z.object({
  name:text,
  operationType:z.enum(['machining','manual','qc','packing','other']).default('machining'),
  setupStepId:id.optional(),
  machineId:id.optional(),
  cycleMinutes:z.number().nonnegative().default(0),
  notes:z.string().max(400).default(''),
  resources:z.array(resource).default([])
 });
 const d=parse(z.object({productId:id,revision:text,materials:z.array(material).default([]),operations:z.array(operation).min(1),notes:z.string().max(1000).default('')}),req.body);
 await Promise.all([
  batchOwned(Product,[d.productId,...d.materials.map(m=>m.productId),...d.operations.flatMap(op=>op.resources.map(r=>r.productId))],org(req)),
  batchOwned(Supplier,d.materials.map(m=>m.supplierId),org(req)),
  batchOwned(Machine,d.operations.map(op=>op.machineId),org(req)),
  batchOwned(ToolItem,d.operations.flatMap(op=>op.resources.map(r=>r.toolId)),org(req))
 ]);
 const doc=await ManufacturingBOM.create({...d,organizationId:org(req)});res.status(201).json(doc);
}));
router.get('/manufacturingboms/:id/requirements',asyncRoute(async(req,res)=>{
 const bom=await owned(ManufacturingBOM,req.params.id,org(req));
 const quantity=Number(req.query.quantity);
 if(!Number.isInteger(quantity)||quantity<=0||quantity>10000000)bad('Valid order quantity required',422);
 const matIds=bom.materials.map(m=>m.productId);
 const resProdIds=bom.operations.flatMap(op=>(op.resources||[]).map(r=>r.productId).filter(Boolean));
 const uniqueProdIds=[...new Map([...matIds,...resProdIds].filter(Boolean).map(p=>[String(p),p])).values()];
 const toolIds=bom.operations.flatMap(op=>(op.resources||[]).map(r=>r.toolId).filter(Boolean));
 const [stocks,linkedTools,legacyBalances,productMap]=await Promise.all([
  uniqueProdIds.length?Stock.aggregate([{$match:{organizationId:bom.organizationId,productId:{$in:uniqueProdIds}}},{$group:{_id:'$productId',available:{$sum:'$quantity'}}}]):[],
  resProdIds.length?ToolItem.find({organizationId:bom.organizationId,productId:{$in:resProdIds}}).select('_id productId').lean():[],
  toolIds.length?ToolBalance.find({organizationId:bom.organizationId,toolId:{$in:toolIds}}).lean():[],
  buildProductMap(bom.organizationId,uniqueProdIds)
 ]);
 const linkedToolIds=linkedTools.map(t=>t._id);
 const linkedBalances=linkedToolIds.length?await ToolBalance.find({organizationId:bom.organizationId,toolId:{$in:linkedToolIds}}).lean():[];
 const stockMap=new Map(stocks.map(s=>[String(s._id),s.available]));
 const toolMap=new Map(legacyBalances.map(t=>[String(t.toolId),t.available||0]));
 const balByToolId=new Map(linkedBalances.map(b=>[String(b.toolId),b.available||0]));
 const toolAvailByProd=new Map(linkedTools.map(t=>[String(t.productId),balByToolId.get(String(t._id))??0]));
 const requirements=bom.materials.map(m=>{
  const required=Math.ceil(m.quantityPerUnit*quantity*(1+(m.wastagePercent||0)/100)*1000)/1000;
  const available=stockMap.get(String(m.productId))||0;
  const prod=productMap.get(String(m.productId));
  return {productId:m.productId,productName:prod?.name||null,productSku:prod?.sku||null,role:m.role||'raw_material',unit:m.unit||prod?.unit||'pcs',required,available,shortage:Math.max(0,required-available),supplierId:m.supplierId||null};
 });
 const toolRequirements=bom.operations.flatMap(op=>(op.resources||[]).map(r=>{
  const estWear=r.toolLifeQty>0?Math.ceil(quantity/r.toolLifeQty)*Number(r.quantity||1):Number(r.quantity||1);
  let available=null;
  let prod=null;
  if(r.productId){
   const pid=String(r.productId);
   prod=productMap.get(pid);
   available=toolAvailByProd.has(pid)?toolAvailByProd.get(pid):(stockMap.get(pid)??0);
  }else if(r.toolId){
   available=toolMap.get(String(r.toolId))??0;
  }
  return {operationName:op.name,kind:r.kind,name:r.name,productId:r.productId||null,productName:prod?.name||null,productSku:prod?.sku||null,perSetupQty:r.quantity,toolLifeQty:r.toolLifeQty||0,required:estWear,available,shortage:available==null?null:Math.max(0,estWear-available)};
 }));
 res.json({bomId:bom.id,quantity,requirements,toolRequirements,operations:bom.operations});
}));

// Order-driven procurement view; BOM quantities are calculated and enriched with product names via O(1) hash map.
router.get('/procurement/requirements',permit('owner','admin','store_user'),asyncRoute(async(req,res)=>{
 const [sales,jobs,boms,stocks]=await Promise.all([SalesOrder.find({organizationId:org(req),status:{$nin:['cancelled','completed']}}).lean(),JobWorkOrder.find({organizationId:org(req),status:{$nin:['cancelled','completed','closed']}}).lean(),ManufacturingBOM.find({organizationId:org(req),active:true}).sort({createdAt:-1}).lean(),Stock.aggregate([{$match:{organizationId:org(req)}},{$group:{_id:'$productId',quantity:{$sum:'$quantity'}}}])]);
 const stockMap=new Map(stocks.map(s=>[String(s._id),s.quantity]));
 const bomByProduct=new Map();
 for(const b of boms){const k=String(b.productId);if(!bomByProduct.has(k))bomByProduct.set(k,b);}
 const rows=[];
 const matProductIds=new Set();
 for(const o of [...sales.map(x=>({...x,kind:'sales'})),...jobs.map(x=>({...x,kind:'jobwork'}))]){
  const bom=bomByProduct.get(String(o.productId));if(!bom)continue;
  const qty=o.quantity||o.orderedQuantity;
  for(const m of bom.materials){
   const required=Math.ceil(m.quantityPerUnit*qty*(1+(m.wastagePercent||0)/100)*1000)/1000;
   const available=stockMap.get(String(m.productId))||0;
   matProductIds.add(String(m.productId));
   rows.push({orderId:o._id,orderNumber:o.orderNumber,orderType:o.kind,bomId:bom._id,productId:m.productId,unit:m.unit||'pcs',required,available,shortage:Math.max(0,required-available),supplierId:m.supplierId||null,customerOwnedMaterial:o.kind==='jobwork'});
  }
 }
 const productMap=await buildProductMap(org(req),[...matProductIds]);
 const enrichedRows=rows.map(r=>{const p=productMap.get(String(r.productId));return {...r,productName:p?.name||null,productSku:p?.sku||null,productUnit:p?.unit||r.unit||'pcs'};});
 res.json({items:enrichedRows,notice:'Per-order shortages are indicative, not reservations; shared stock across multiple orders may be overcommitted. Customer-owned jobwork material is not factory stock.'});
}));

router.get('/manufacturingworkorders',list(ManufacturingWorkOrder));
router.post('/manufacturingworkorders',permit('owner','admin','production_user'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({number:text,orderType:z.enum(['sales','jobwork']),orderId:id,productId:id,quantity:positive,bomId:id.optional(),routingId:id.optional(),batchId:id.optional(),plannedStart:z.string().optional(),dueDate:z.string().optional(),notes:z.string().max(1000).default('')}),req.body);
 const order=await owned(d.orderType==='sales'?SalesOrder:JobWorkOrder,d.orderId,org(req));if(String(order.productId)!==d.productId)bad('Order/product mismatch',422);const max=order.quantity||order.orderedQuantity;if(d.quantity>max)bad('Work order exceeds order quantity',422);
 if(d.bomId){const b=await owned(ManufacturingBOM,d.bomId,org(req));if(String(b.productId)!==d.productId)bad('BOM product mismatch',422);b.locked=true;await b.save()}
 if(d.routingId){const r=await owned(ProcessRouting,d.routingId,org(req));if(String(r.productId)!==d.productId)bad('Routing product mismatch',422)}if(d.batchId){const b=await owned(ProductionBatch,d.batchId,org(req));if(String(b.orderId)!==d.orderId||String(b.productId)!==d.productId)bad('Batch does not match work order',422)}
 const doc=await ManufacturingWorkOrder.create({...d,organizationId:org(req),createdBy:req.user.id});res.status(201).json(doc);
}));
router.get('/jobworkscrap',list(JobWorkScrap));
router.post('/jobworkscrap',permit('owner','admin','store_user'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({jobWorkOrderId:id,batchId:id.optional(),materialDescription:text,quantity:z.number().positive(),unit:z.string().trim().toLowerCase().min(1).max(24).default('kg'),source:z.enum(['chips','offcuts','rejected_parts','other']),ownership:z.enum(['customer','factory']).default('customer'),agreementReference:z.string().max(200).default(''),notes:z.string().max(1000).default('')}),req.body);
 await owned(JobWorkOrder,d.jobWorkOrderId,org(req));if(d.batchId){const b=await owned(ProductionBatch,d.batchId,org(req));if(b.orderType!=='jobwork'||String(b.orderId)!==d.jobWorkOrderId)bad('Scrap batch mismatch',422)}if(d.ownership==='factory'&&!d.agreementReference.trim())bad('Written scrap ownership agreement reference required',422);
 const doc=await JobWorkScrap.create({...d,organizationId:org(req),recordedBy:req.user.id});res.status(201).json(doc);
}));

// O(N) batched aggregation (3 queries total instead of 2N+1 N+1 queries)
router.get('/salesorders/fulfillment',asyncRoute(async(req,res)=>{
 const organizationId=org(req);
 const [orders,batches,dispatches]=await Promise.all([
  SalesOrder.find({organizationId,orderType:'sales'}).sort({createdAt:-1}).lean(),
  ProductionBatch.find({organizationId,orderType:'sales'}).select('_id orderId').lean(),
  Dispatch.aggregate([{$match:{organizationId,status:{$ne:'cancelled'}}},{$group:{_id:{orderId:'$orderId',batchId:'$batchId'},quantity:{$sum:'$quantity'}}}])
 ]);
 const orderByBatch=new Map(batches.map(b=>[String(b._id),String(b.orderId)]));
 const sentByOrder=new Map();
 for(const d of dispatches){
  const oid=String(d._id.orderId||orderByBatch.get(String(d._id.batchId))||'');
  if(oid)sentByOrder.set(oid,(sentByOrder.get(oid)||0)+Number(d.quantity||0));
 }
 const enriched=await enrichRecords(organizationId,orders,{products:true,customers:true});
 const rows=enriched.map(order=>{
  const sent=sentByOrder.get(String(order._id))||0;
  const remainingQuantity=Math.max(0,order.quantity-sent);
  const isClosed=remainingQuantity<=0||['completed','closed','cancelled'].includes(order.status);
  return {...order,sentQuantity:sent,remainingQuantity,isClosed};
 });
 res.json({items:rows,total:rows.length});
}));
router.get('/jobworkorders/fulfillment',asyncRoute(async(req,res)=>{
 const orders=await JobWorkOrder.find({organizationId:org(req)}).lean();
 const movements=await JobWorkMovement.aggregate([{$match:{organizationId:org(req)}},{$group:{_id:{order:'$jobWorkOrderId',direction:'$direction'},quantity:{$sum:'$quantity'}}}]);
 res.json({items:orders.map(order=>{const get=direction=>movements.find(x=>String(x._id.order)===String(order._id)&&x._id.direction===direction)?.quantity||0;const sent=get('outward');const remainingQuantity=Math.max(0,order.orderedQuantity-sent);const isClosed=remainingQuantity<=0||['completed','closed','cancelled'].includes(order.status);return {...order,inwardQuantity:get('inward'),sentQuantity:sent,remainingQuantity,isClosed}}),total:orders.length});
}));
// Consolidated, role-scoped bootstrap endpoint (replaces 40+ waterfall requests with 1 fast cached payload).
router.get('/bootstrap',asyncRoute(async(req,res)=>{
 const organizationId=org(req);
 const role=req.user.role;
 const scope=String(req.query.scope||'core');
 const canProd=req.user.permissions?.canCreateProduct===true;
 const canSup=req.user.permissions?.canCreateSupplier===true;
 const cacheKey=`boot:${scope}:${role}:${canProd}:${canSup}`;
 const payload=await cached(cacheKey,20,organizationId,async()=>{
  const companyDoc=await Organization.findById(organizationId).lean();
  const flags=companyDoc?.featureFlags||{};
  const companyCopy=companyDoc?{...companyDoc}:null;
  if(!['owner','admin'].includes(role)&&companyCopy)delete companyCopy.companyCode;
  const out={company:{company:companyCopy}};
  if(scope==='core')return out;
  const jobs={};
  const wrap=(Model,sort={createdAt:-1},limit=100)=>Model.find({organizationId}).sort(sort).limit(limit).lean().then(items=>({items,total:items.length}));
  const isOwner=['owner','admin'].includes(role);
  const isStore=isOwner||storeRoles.includes(role);
  const isProd=isOwner||prodRoles.includes(role);
  const isQual=isOwner||qualityRoles.includes(role);
  const isFin=isOwner||financeRoles.includes(role);

  if(isOwner)jobs.team=User.find({organizationId}).select('-passwordHash').lean().then(items=>({items,total:items.length}));
  if(isStore||isProd||isQual||isFin||canProd)jobs.products=wrap(Product);
  if(isStore||isFin)jobs.warehouses=wrap(Warehouse);
  if(isStore||isFin||isQual||canSup)jobs.suppliers=wrap(Supplier);
  if(isStore||isFin)jobs.customers=wrap(Customer);
  if(isStore){
   jobs.stock=Stock.find({organizationId}).populate('productId','name sku unit reorderPoint').populate('warehouseId','name code').sort({updatedAt:-1}).limit(500).lean().then(items=>({items}));
   jobs.movements=Movement.find({organizationId}).populate('productId','name sku').populate('warehouseId','name code').sort({createdAt:-1}).limit(100).lean().then(items=>({items}));
   jobs['purchase-orders']=wrap(PurchaseOrder);
   jobs.dispatches=wrap(Dispatch);
   if(flags.toolroom!==false){
    jobs.toolitems=wrap(ToolItem);
    jobs.toolbalances=ToolBalance.find({organizationId}).populate('toolId','name code category manufacturerCode reorderPoint unit').lean().then(items=>({items}));
    jobs.toolmovements=wrap(ToolMovement);
    jobs.toolregrinds=wrap(ToolRegrindBatch);
   }
   if(flags.jobWork!==false){jobs.jobworkorders=wrap(JobWorkOrder);jobs.jobworkmovements=wrap(JobWorkMovement);jobs.jobworkscrap=wrap(JobWorkScrap);}
   if(flags.planningChain!==false){jobs.materialindents=wrap(MaterialIndent);jobs.materialissues=wrap(MaterialIssue);jobs['employees/options']=User.find({organizationId,role:{$ne:'viewer'},emailVerified:true}).select('name email role').lean().then(items=>({items}));}
  }
  if(isStore||isFin){
   jobs['purchase-orders']=jobs['purchase-orders']||wrap(PurchaseOrder);
   jobs.salesorders=wrap(SalesOrder);
  }
  if(isProd||isQual){
   jobs.productionbatches=wrap(ProductionBatch);
   jobs.drawings=wrap(Drawing);
   jobs.materiallots=wrap(MaterialLot);
   if(flags.productMasterTemplates!==false){jobs.processroutings=wrap(ProcessRouting);jobs.qctemplates=wrap(QCTemplate);}
  }
  if(isProd){
   jobs.machines=wrap(Machine);
   jobs.operators=wrap(Operator);
   jobs.productionrecords=wrap(ProductionRecord);
   jobs.salesorders=jobs.salesorders||wrap(SalesOrder);
   if(flags.jobWork!==false)jobs.jobworkorders=jobs.jobworkorders||wrap(JobWorkOrder);
   if(flags.planningChain!==false){jobs.materialrequisitions=wrap(MaterialRequisition);jobs.manufacturingboms=wrap(ManufacturingBOM);jobs.manufacturingworkorders=wrap(ManufacturingWorkOrder);}
  }
  if(isQual){
   jobs.inspections=wrap(Inspection);
  }

  const keys=Object.keys(jobs);
  const vals=await Promise.all(keys.map(k=>jobs[k].catch(()=>({items:[]}))));
  keys.forEach((k,idx)=>{out[k]=vals[idx];});
  return out;
 });
 res.json(payload);
}));

router.get('/dashboard',asyncRoute(async(req,res)=>{
 const organizationId=org(req);
 const data=await cached('dash:stock',20,organizationId,async()=>{
  const [products,warehouses,suppliers,orders,stocks,movements]=await Promise.all([
  Product.countDocuments({organizationId,active:true}),Warehouse.countDocuments({organizationId}),Supplier.countDocuments({organizationId}),PurchaseOrder.countDocuments({organizationId,status:{$in:['draft','ordered','partial']}}),
  Stock.find({organizationId}).populate('productId','name sku reorderPoint').populate('warehouseId','name').lean(),Movement.find({organizationId}).sort({createdAt:-1}).limit(8).populate('productId','name').lean()
  ]);
  const lowStock=stocks.filter(x=>x.productId&&x.quantity<=x.productId.reorderPoint);
  return {products,warehouses,suppliers,openOrders:orders,totalUnits:stocks.reduce((n,x)=>n+x.quantity,0),lowStock, recentMovements:movements};
 });
 res.json(data);
}));

// Role-scoped interactive ERP Dashboard data (Owner/Admin sees all; department roles see only their own section).
router.get('/dashboard/erp',asyncRoute(async(req,res)=>{
 const organizationId=org(req);
 const role=req.user.role;
 const payload=await cached(`dash:erp:${role}`,20,organizationId,async()=>{
  const company=await Organization.findById(organizationId).select('featureFlags').lean();
  const flags=company?.featureFlags||{};
  const sections=[];
  if(['owner','admin'].includes(role)){
   sections.push('production','hr','finance');
   if(flags.toolroom!==false)sections.push('toolroom');
   sections.push('pendingOrders');
  }else if(['hr_manager','hr_executive'].includes(role)){
   sections.push('hr');
  }else if(['finance_manager','accountant'].includes(role)){
   sections.push('finance');
  }else if(['production_manager','production_supervisor','production_user','quality_manager','qc_inspector'].includes(role)){
   sections.push('production');
  }else if(['store_manager','store_supervisor','store_user'].includes(role)){
   if(flags.toolroom!==false)sections.push('toolroom');
   sections.push('pendingOrders');
  }

  const now=new Date();
  const todayStart=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()));
 const todayStr=todayStart.toISOString().slice(0,10);
 const monthPrefix=todayStr.slice(0,7);
 const result={role,featureFlags:flags,sections};

 if(sections.includes('production')){
  const [batches,routings,setups,todayRecs,recAgg,stocks,products,pendingLots,pendingInspections,passedToday]=await Promise.all([
   ProductionBatch.find({organizationId}).populate('productId','name sku category').lean(),
   ProcessRouting.find({organizationId}).lean(),
   SetupExecution.find({organizationId}).sort({sequence:1}).lean(),
   ProductionRecord.find({organizationId,createdAt:{$gte:todayStart}}).lean(),
   ProductionRecord.aggregate([{$match:{organizationId,setupStepId:{$ne:null}}},{$group:{_id:{batchId:'$batchId',setupStepId:'$setupStepId'},ok:{$sum:'$okQuantity'}}}]),
   Stock.find({organizationId}).populate('productId','name sku category').lean(),
   Product.find({organizationId,active:true,category:{$in:['manufactured','customer_owned']}}).select('name sku category').lean(),
   MaterialLot.countDocuments({organizationId,qcStatus:'pending'}),
   Inspection.countDocuments({organizationId,overallResult:'pass',approvedAt:{$exists:false}}),
   Inspection.countDocuments({organizationId,overallResult:'pass',createdAt:{$gte:todayStart}})
  ]);
  const recOkMap=new Map(recAgg.map(x=>[`${x._id.batchId}:${x._id.setupStepId}`,Number(x.ok||0)]));
  const prodCatSet=new Set(['manufactured','customer_owned']);
  const prodStocks=stocks.filter(s=>s.productId&&prodCatSet.has(s.productId.category));
  const prodBatchIds=new Set(batches.filter(b=>!b.productId?.category||prodCatSet.has(b.productId.category)).map(b=>String(b._id)));
  const routingMap=new Map(routings.map(r=>[String(r._id),r]));
  const lastStepByBatch=new Map();
  for(const st of setups){
   const key=String(st.batchId);
   const prev=lastStepByBatch.get(key);
   if(!prev||st.sequence>prev.sequence)lastStepByBatch.set(key,st);
  }
  let finalMadeToday=0;
  for(const rec of todayRecs){
   if(!prodBatchIds.has(String(rec.batchId)))continue;
   if(!rec.setupStepId){finalMadeToday+=Number(rec.okQuantity||0);continue;}
   const last=lastStepByBatch.get(String(rec.batchId));
   if(last&&String(last.setupStepId)===String(rec.setupStepId))finalMadeToday+=Number(rec.okQuantity||0);
  }
  // Exclude batches whose parent Sales Order or Job Work Order is closed/completed/cancelled OR fully delivered.
  const [closedSalesOrders,closedJobOrders,openSalesOrders,openJobOrders,prodDispatches,prodJwOut]=await Promise.all([
   SalesOrder.find({organizationId,status:{$in:['completed','cancelled']}}).select('_id').lean(),
   JobWorkOrder.find({organizationId,status:{$in:['completed','closed','cancelled']}}).select('_id').lean(),
   SalesOrder.find({organizationId,status:{$nin:['completed','cancelled']}}).select('_id quantity').lean(),
   JobWorkOrder.find({organizationId,status:{$nin:['completed','closed','cancelled']}}).select('_id orderedQuantity').lean(),
   Dispatch.aggregate([{$match:{organizationId,status:{$ne:'cancelled'}}},{$group:{_id:{orderId:'$orderId',batchId:'$batchId'},qty:{$sum:'$quantity'}}}]),
   JobWorkMovement.aggregate([{$match:{organizationId,direction:'outward'}},{$group:{_id:'$jobWorkOrderId',qty:{$sum:'$quantity'}}}])
  ]);
  const batchToOrderId=new Map(batches.map(b=>[String(b._id),String(b.orderId)]));
  const soSentMap=new Map();
  for(const d of prodDispatches){
   const oid=String(d._id.orderId||batchToOrderId.get(String(d._id.batchId))||'');
   if(oid)soSentMap.set(oid,(soSentMap.get(oid)||0)+Number(d.qty||0));
  }
  const jwSentOutMap=new Map(prodJwOut.map(m=>[String(m._id),Number(m.qty||0)]));
  const closedOrderIds=new Set([
   ...closedSalesOrders.map(x=>String(x._id)),
   ...closedJobOrders.map(x=>String(x._id)),
   ...openSalesOrders.filter(o=>(soSentMap.get(String(o._id))||0)>=Number(o.quantity||0)).map(o=>String(o._id)),
   ...openJobOrders.filter(o=>(jwSentOutMap.get(String(o._id))||0)>=Number(o.orderedQuantity||0)).map(o=>String(o._id))
  ]);
  const activeBatches=batches.filter(b=>!['dispatched','rejected'].includes(b.status)&&!closedOrderIds.has(String(b.orderId))&&(!b.productId?.category||prodCatSet.has(b.productId.category)));
  let onMachine=0;
  const setupBreakdown=[];
  for(const b of activeBatches){
   if(b.routingId){
    const r=routingMap.get(String(b.routingId));
    const bSetups=setups.filter(s=>String(s.batchId)===String(b._id));
    let batchOnMachine=0;
    const stepRows=bSetups.map(s=>{
     const stepDef=r?.steps?.find(x=>String(x._id)===String(s.setupStepId));
     const completed=recOkMap.get(`${b._id}:${s.setupStepId}`)||0;
     const waiting=Math.max(0,Number(s.receivedQuantity||0)-Number(s.processedQuantity||0));
     batchOnMachine+=waiting;
     return {name:stepDef?.name||`Setup ${s.sequence+1}`,completed,waiting,received:s.receivedQuantity||0};
    });
    onMachine+=batchOnMachine;
    if(stepRows.length)setupBreakdown.push({batchId:b._id,batchNumber:b.batchNumber,productName:b.productId?.name||'Part',setups:stepRows});
   }else{
    onMachine+=Math.max(0,Number(b.plannedQuantity||0)-Number(b.actualQuantityProduced||0));
   }
  }
  const inStore=prodStocks.reduce((sum,s)=>sum+Number(s.quantity||0),0);
  const basicMap=new Map();
  for(const p of products)basicMap.set(String(p._id),{productName:p.name,sku:p.sku,category:p.category,madeToday:0,onMachine:0,inStore:0});
  for(const s of prodStocks){
   const pid=String(s.productId?._id||s.productId);
   const row=basicMap.get(pid);if(row)row.inStore+=Number(s.quantity||0);
  }
  for(const b of activeBatches){
   const pid=String(b.productId?._id||b.productId);
   const row=basicMap.get(pid);if(!row)continue;
   const bRecsToday=todayRecs.filter(rc=>String(rc.batchId)===String(b._id));
   const last=lastStepByBatch.get(String(b._id));
   row.madeToday+=bRecsToday.filter(rc=>!rc.setupStepId||(last&&String(rc.setupStepId)===String(last.setupStepId))).reduce((sum,rc)=>sum+Number(rc.okQuantity||0),0);
   row.onMachine+=b.routingId?setups.filter(s=>String(s.batchId)===String(b._id)).reduce((sum,s)=>sum+Math.max(0,Number(s.receivedQuantity||0)-Number(s.processedQuantity||0)),0):Math.max(0,Number(b.plannedQuantity||0)-Number(b.actualQuantityProduced||0));
  }
  result.production={
   setupMode:flags.setupOperations!==false,
   finalMadeToday,
   inStore,
   onMachine,
   setupBreakdown:setupBreakdown.slice(0,8),
   basicBreakdown:Array.from(basicMap.values()).filter(x=>x.madeToday>0||x.onMachine>0||x.inStore>0).slice(0,10),
   qualitySummary:{pendingLotQC:pendingLots,pendingApprovals:pendingInspections,passedInspectionsToday:passedToday}
  };
 }

 if(sections.includes('hr')){
  const [employees,todayAtt,monthAtt,monthLeaves,latestRun]=await Promise.all([
   Employee.find({organizationId,status:{$in:['active','probation','on_notice']}}).lean(),
   Attendance.find({organizationId,date:todayStr}).lean(),
   Attendance.find({organizationId,date:{$regex:`^${monthPrefix}`}}).lean(),
   LeaveRequest.find({organizationId,status:'approved',fromDate:{$regex:`^${monthPrefix}`}}).lean(),
   PayrollRun.findOne({organizationId,month:now.getUTCMonth()+1,year:now.getUTCFullYear()}).lean()
  ]);
  const presentToday=todayAtt.filter(a=>['present','on_duty','half_day'].includes(a.status)).length;
  const absentToday=todayAtt.filter(a=>a.status==='absent').length;
  const onLeaveToday=todayAtt.filter(a=>a.status==='on_leave').length;
  const accruedPayrollToday=computeAccruedPayrollToDate({employees,attendanceRecords:monthAtt,approvedLeaves:monthLeaves,asOfDate:now});
  result.hr={
   totalEmployees:employees.length,
   presentToday,
   absentToday,
   onLeaveToday,
   unmarkedToday:Math.max(0,employees.length-todayAtt.length),
   accruedPayrollToday,
   asOfDate:todayStr,
   latestRunNetPay:latestRun?latestRun.totalNetPay:null,
   latestRunStatus:latestRun?latestRun.status:null
  };
 }

 if(sections.includes('finance')){
  await ensureTallyDefaults(organizationId,{AccountGroup,Ledger,Currency,CostCategory,CostCentre});
  const [groups,ledgers,vouchers,budgets]=await Promise.all([
   AccountGroup.find({organizationId}).lean(),
   Ledger.find({organizationId}).lean(),
   Voucher.find({organizationId,status:'posted'}).lean(),
   FinanceBudget.find({organizationId}).lean()
  ]);
  const bal=computeLedgerBalances({groups,ledgers,vouchers});
  const out=computeBillOutstandings({ledgers,groups,vouchers});
  const totalBudgeted=roundMoney(budgets.reduce((s,b)=>s+(b.entries||[]).reduce((x,e)=>x+Number(e.amount||0),0),0));
  const totalExpenses=roundMoney(bal.profitAndLoss.purchases+bal.profitAndLoss.directExpenses+bal.profitAndLoss.indirectExpenses);
  result.finance={
   sales:bal.profitAndLoss.sales,
   expenses:totalExpenses,
   grossProfit:bal.profitAndLoss.grossProfit,
   netProfit:bal.profitAndLoss.netProfit,
   totalBudgeted,
   budgetVariance:roundMoney(totalBudgeted-totalExpenses),
   receivables:out.totalReceivable||bal.ratios.sundryDebtors||0,
   payables:out.totalPayable||bal.ratios.sundryCreditors||0,
   cashAndBank:bal.ratios.cashAndBank||0
  };
 }

 if(sections.includes('toolroom')){
  const [balances,lowMiscProducts,allStocks]=await Promise.all([
   ToolBalance.find({organizationId}).populate('toolId','code name category reorderPoint unit').lean(),
   Product.find({organizationId,active:true,category:{$in:['stationery','miscellaneous']}}).select('name sku category reorderPoint unit').lean(),
   Stock.find({organizationId}).select('productId quantity').lean()
  ]);
  const toolItems=balances.filter(b=>b.toolId).map(b=>{
   const rp=Number(b.toolId.reorderPoint??5);
   const avail=Number(b.available||0);
   const shortage=Math.max(0,rp-avail);
   const isCritical=avail<=rp;
   const ratio=rp>0?avail/rp:(avail>0?1:0);
   return {_id:b.toolId._id,code:b.toolId.code,name:b.toolId.name,category:b.toolId.category,unit:b.toolId.unit||'pcs',available:avail,issued:b.issued||0,worn:b.worn||0,reorderPoint:rp,shortage,isCritical,ratio,itemKind:'tool'};
  });
  const stockByProduct=new Map();
  for(const s of allStocks){const k=String(s.productId);stockByProduct.set(k,(stockByProduct.get(k)||0)+Number(s.quantity||0));}
  const lowStoreItems=[];
  for(const p of lowMiscProducts){
   const avail=stockByProduct.get(String(p._id))||0;
   const rp=Number(p.reorderPoint??10);
   if(avail<=rp){
    const shortage=Math.max(0,rp-avail);
    const ratio=rp>0?avail/rp:0;
    lowStoreItems.push({_id:p._id,code:p.sku,name:p.name,category:p.category,unit:p.unit||'pcs',available:avail,issued:0,worn:0,reorderPoint:rp,shortage,isCritical:true,ratio,itemKind:'store_item'});
   }
  }
  const rankedTools=[...toolItems,...lowStoreItems].sort((a,b)=>Number(b.isCritical)-Number(a.isCritical)||b.shortage-a.shortage||a.ratio-b.ratio);
  result.toolroom={
   distinctTools:toolItems.length,
   totalAvailable:toolItems.reduce((s,t)=>s+t.available,0),
   totalIssued:toolItems.reduce((s,t)=>s+t.issued,0),
   totalWorn:toolItems.reduce((s,t)=>s+t.worn,0),
   belowReorderCount:rankedTools.filter(t=>t.isCritical).length,
   rankedTools
  };
 }

 if(sections.includes('pendingOrders')){
  const [salesOrders,jobOrders,batches]=await Promise.all([
   SalesOrder.find({organizationId,orderType:'sales',status:{$nin:['cancelled','completed']}}).populate('customerId','name').populate('productId','name sku').lean(),
   JobWorkOrder.find({organizationId,status:{$nin:['cancelled','completed','closed']}}).populate('customerId','name').populate('productId','name sku').lean(),
   ProductionBatch.find({organizationId,orderType:'sales'}).select('_id orderId').lean()
  ]);
  const soIds=salesOrders.map(s=>s._id);
  const batchIds=batches.map(b=>b._id);
  const orderByBatch=new Map(batches.map(b=>[String(b._id),String(b.orderId)]));
  const [dispatches,jwMoves]=await Promise.all([
   soIds.length||batchIds.length
    ? Dispatch.aggregate([
       {$match:{organizationId,status:{$ne:'cancelled'},$or:[{orderId:{$in:soIds}},{batchId:{$in:batchIds}}]}},
       {$group:{_id:{orderId:'$orderId',batchId:'$batchId'},qty:{$sum:'$quantity'}}}
      ])
    : [],
   jobOrders.length
    ? JobWorkMovement.aggregate([{$match:{organizationId,jobWorkOrderId:{$in:jobOrders.map(j=>j._id)},direction:'outward'}},{$group:{_id:'$jobWorkOrderId',qty:{$sum:'$quantity'}}}])
    : []
  ]);
  const sentByOrder=new Map();
  for(const d of dispatches){
   const oid=String(d._id.orderId||orderByBatch.get(String(d._id.batchId))||'');
   if(oid)sentByOrder.set(oid,(sentByOrder.get(oid)||0)+Number(d.qty||0));
  }
  const jwSentMap=new Map(jwMoves.map(m=>[String(m._id),Number(m.qty||0)]));
  const pendingItems=[];
  let salesPendingAmount=0,jobWorkPendingAmount=0,salesPendingCount=0,jobWorkPendingCount=0,totalPendingQty=0;

  for(const so of salesOrders){
   const sent=sentByOrder.get(String(so._id))||0;
   const rem=Math.max(0,so.quantity-sent);
   if(rem<=0)continue;
   const unitPrice=Number(so.unitPrice||0);
   const pendingAmount=roundMoney(rem*unitPrice);
   salesPendingAmount=roundMoney(salesPendingAmount+pendingAmount);
   salesPendingCount+=1;totalPendingQty+=rem;
   pendingItems.push({_id:so._id,kind:'Sales',orderNumber:so.orderNumber,customerName:so.customerId?.name||'—',productName:so.productId?.name||'—',orderedQty:so.quantity,sentQty:sent,remainingQty:rem,unitPrice,totalAmount:so.totalAmount||roundMoney(so.quantity*unitPrice),pendingAmount});
  }
  for(const jw of jobOrders){
   const sent=jwSentMap.get(String(jw._id))||0;
   const rem=Math.max(0,jw.orderedQuantity-sent);
   if(rem<=0)continue;
   const unitPrice=Number(jw.unitPrice||0);
   const pendingAmount=roundMoney(rem*unitPrice);
   jobWorkPendingAmount=roundMoney(jobWorkPendingAmount+pendingAmount);
   jobWorkPendingCount+=1;totalPendingQty+=rem;
   pendingItems.push({_id:jw._id,kind:'Job Work',orderNumber:jw.orderNumber,customerName:jw.customerId?.name||'—',productName:jw.productId?.name||'—',orderedQty:jw.orderedQuantity,sentQty:sent,remainingQty:rem,unitPrice,totalAmount:jw.totalAmount||roundMoney(jw.orderedQuantity*unitPrice),pendingAmount});
  }
  pendingItems.sort((a,b)=>b.pendingAmount-a.pendingAmount||b.remainingQty-a.remainingQty);
  result.pendingOrders={
   salesPendingAmount,
   jobWorkPendingAmount,
   totalPendingAmount:roundMoney(salesPendingAmount+jobWorkPendingAmount),
   salesPendingCount,
   jobWorkPendingCount,
   totalPendingQty,
   items:pendingItems.slice(0,12)
  };
 }

  return result;
 });
 res.json(payload);
}));

// FactoryOS-inspired production traceability: tenant ownership is checked for every reference.
const entityList=(Model)=>router.get('/'+({ProductionBatch:'productionbatches',Dispatch:'dispatches',SalesOrder:'salesorders',MaterialLot:'materiallots',AuditLog:'auditlogs',JobWorkOrder:'jobworkorders',JobWorkMovement:'jobworkmovements',ProcessRouting:'processroutings',QCTemplate:'qctemplates',SetupExecution:'setupexecutions',SetupTransfer:'setuptransfers',SetupRework:'setupreworks'}[Model.modelName]||Model.modelName.toLowerCase()+'s'),list(Model));
for(const Model of [Customer,Drawing,MaterialLot,Machine,Operator,SalesOrder,ProductionBatch,ProductionRecord,Inspection,Dispatch,AuditLog,JobWorkOrder,JobWorkMovement,ProcessRouting,QCTemplate,SetupExecution,SetupTransfer,SetupRework])entityList(Model);
const audit=async(req,action,entity,doc)=>AuditLog.create({organizationId:org(req),actorId:req.user.id,action,entityType:entity,entityId:doc._id,after:doc.toObject()});
router.post('/customers',permit('owner','admin','finance_manager','accountant','store_user'),asyncRoute(async(req,res)=>{const d=parse(z.object({name:text,customerCode:z.string().trim().max(40).optional().default(''),email:z.string().default(''),phone:z.string().default(''),gstin:z.string().max(20).default(''),state:z.string().max(80).default(''),address:z.string().max(300).default('')}),req.body);const autoCode=d.customerCode||(d.name.replace(/[^a-zA-Z0-9]/g,'').toUpperCase().slice(0,6)||'CUST')+'-'+String(Math.floor(100+Math.random()*900));const doc=await Customer.create({...d,customerCode:autoCode,organizationId:org(req)});await Promise.all([syncSinglePartyLedger(org(req),doc,'customer',{AccountGroup,Ledger,Currency,CostCategory,CostCentre}).catch(()=>{}),audit(req,'create','Customer',doc).catch(()=>{})]);res.status(201).json(doc)}));
router.post('/machines',permit('owner','admin','production_user'),asyncRoute(async(req,res)=>{const d=parse(z.object({name:text,code:text,location:z.string().default(''),hourlyRate:z.number().min(0).optional().default(0),powerCostPerHour:z.number().min(0).optional().default(0)}),req.body);const doc=await Machine.create({...d,organizationId:org(req)});audit(req,'create','Machine',doc).catch(()=>{});res.status(201).json(doc)}));
router.post('/operators',permit('owner','admin','production_user'),asyncRoute(async(req,res)=>{const d=parse(z.object({name:text,employeeCode:text,hourlyRate:z.number().min(0).optional().default(0)}),req.body);const doc=await Operator.create({...d,organizationId:org(req)});await ensureEmployeeForOperator({organizationId:org(req),operator:doc}).catch(()=>{});audit(req,'create','Operator',doc).catch(()=>{});res.status(201).json(doc)}));
router.post('/materiallots',permit('owner','admin','store_user'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({lotNumber:text,materialName:text,quantity:z.number().positive(),supplierId:id.optional(),orderType:z.enum(['sales','jobwork','na']).default('na'),orderId:id.optional()}),req.body);
 if(d.supplierId)await owned(Supplier,d.supplierId,org(req));
 if(d.orderType==='na'){delete d.orderId;}else{if(!d.orderId)bad('Choose a sales/jobwork order',400);const order=await owned(d.orderType==='jobwork'?JobWorkOrder:SalesOrder,d.orderId,org(req));if(d.orderType==='sales'&&order.orderType!=='sales')bad('Order type does not match',422)}
 const doc=await MaterialLot.create({...d,organizationId:org(req)});await audit(req,'create','MaterialLot',doc);res.status(201).json(doc)
}));
router.post('/materiallots/:id/qc',permit('owner','admin','quality_manager','qc_inspector'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({qcStatus:z.enum(['pass','fail']),qcNotes:z.string().trim().min(1).max(1000)}),req.body);
 const doc=await MaterialLot.findOneAndUpdate({_id:req.params.id,organizationId:org(req),qcStatus:'pending'},{$set:{...d,qcReviewedAt:new Date(),qcReviewedBy:req.user.id}},{new:true,runValidators:true});
 if(!doc)bad('Material lot not found or QC already finalized',409);await audit(req,'material_qc','MaterialLot',doc);res.json(doc)
}));
router.post('/drawings',permit('owner','admin','quality_manager'),asyncRoute(async(req,res)=>{const d=parse(z.object({productId:id,drawingNumber:text,revision:text}),req.body);await owned(Product,d.productId,org(req));const doc=await Drawing.create({organizationId:org(req),productId:d.productId,drawingNumber:d.drawingNumber,revisions:[{revision:d.revision}]});await audit(req,'create','Drawing',doc);res.status(201).json(doc)}));
router.post('/drawings/:id/revisions',permit('owner','admin','quality_manager'),asyncRoute(async(req,res)=>{const d=parse(z.object({revision:text,notes:z.string().default('')}),req.body);const doc=await owned(Drawing,req.params.id,org(req));if(doc.revisions.some(r=>r.revision===d.revision))bad('Revision exists',409);doc.revisions.push(d);await doc.save();await audit(req,'add_revision','Drawing',doc);res.json(doc)}));
// Customer-supplied material is tracked separately from owned inventory.
router.post('/jobworkorders',permit('owner','admin'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({orderNumber:text,customerId:id,productId:id,orderedQuantity:positive,unitPrice:z.number().min(0).default(0),processDescription:z.string().default(''),notes:z.string().default('')}),req.body);
 await owned(Customer,d.customerId,org(req));await owned(Product,d.productId,org(req));
 const totalAmount=roundMoney(d.orderedQuantity*d.unitPrice);
 const doc=await JobWorkOrder.create({...d,totalAmount,organizationId:org(req)});await audit(req,'create','JobWorkOrder',doc);res.status(201).json(doc);
}));
router.post('/jobworkmovements',permit('owner','admin','store_user'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({jobWorkOrderId:id,direction:z.enum(['inward','outward']),documentNumber:text,quantity:positive,notes:z.string().default('')}),req.body);
 const order=await owned(JobWorkOrder,d.jobWorkOrderId,org(req));if(['closed','cancelled'].includes(order.status))bad('Jobwork order is closed',422);
 const totals=await JobWorkMovement.aggregate([{$match:{organizationId:order.organizationId,jobWorkOrderId:order._id}},{$group:{_id:'$direction',qty:{$sum:'$quantity'}}}]);
 const inward=totals.find(x=>x._id==='inward')?.qty||0,outward=totals.find(x=>x._id==='outward')?.qty||0;
 if(d.direction==='inward'&&inward+d.quantity>order.orderedQuantity)bad('Inward exceeds ordered quantity',422);
 if(d.direction==='outward'&&outward+d.quantity>inward)bad('Cannot return more than received',422);
 if(d.direction==='outward'){
  const batches=await ProductionBatch.find({organizationId:org(req),orderId:order._id});
  const approved=await Promise.all(batches.map(async b=>{const reports=await Inspection.find({organizationId:org(req),batchId:b._id,inspectionType:'final',overallResult:'pass',approvedAt:{$exists:true}}).select('okQuantity').lean();return Math.min(Math.max(0,...reports.map(r=>r.okQuantity||0)),safeDispatchable(b))}));
  if(outward+d.quantity>approved.reduce((a,b)=>a+b,0))bad('Outward exceeds final-QC-approved OK production',422);
 }
 const doc=await JobWorkMovement.create({...d,organizationId:org(req),actorId:req.user.id});
 if(d.direction==='inward'&&order.status==='open'){order.status='in_progress';await order.save()}
 if(d.direction==='outward'&&outward+d.quantity>=order.orderedQuantity){
  order.status='completed';
  await order.save();
  await Promise.all([
   ManufacturingWorkOrder.updateMany({organizationId:org(req),orderId:order._id,orderType:'jobwork',status:{$nin:['cancelled']}},{$set:{status:'completed'}}),
   ProductionBatch.updateMany({organizationId:org(req),orderId:order._id,orderType:'jobwork',status:{$nin:['rejected']}},{$set:{status:'dispatched'}})
  ]);
 }
 await audit(req,d.direction,'JobWorkMovement',doc);res.status(201).json(doc);
}));
router.get('/jobworkorders/:id/balance',asyncRoute(async(req,res)=>{
 const order=await owned(JobWorkOrder,req.params.id,org(req));const moves=await JobWorkMovement.find({organizationId:org(req),jobWorkOrderId:order._id}).sort({createdAt:1});
 const inward=moves.filter(m=>m.direction==='inward').reduce((a,m)=>a+m.quantity,0),outward=moves.filter(m=>m.direction==='outward').reduce((a,m)=>a+m.quantity,0);
 res.json({order,inward,outward,balance:inward-outward,movements:moves});
}));
router.post('/salesorders',permit('owner','admin'),asyncRoute(async(req,res)=>{const d=parse(z.object({orderNumber:text,customerId:id,productId:id,quantity:positive,unitPrice:z.number().min(0).default(0),orderType:z.enum(['sales','jobwork']).default('sales')}),req.body);if(d.orderType!=='sales')bad('Use Job Work Orders for customer-owned material',422);await owned(Customer,d.customerId,org(req));await owned(Product,d.productId,org(req));const totalAmount=roundMoney(d.quantity*d.unitPrice);const doc=await SalesOrder.create({...d,totalAmount,organizationId:org(req)});await audit(req,'create','SalesOrder',doc);res.status(201).json(doc)}));
router.post('/productionbatches',permit('owner','admin','production_user'),asyncRoute(async(req,res)=>{const d=parse(z.object({batchNumber:text,orderId:id,productId:id,plannedQuantity:positive,orderType:z.enum(['sales','jobwork']).default('sales'),drawingId:id.optional(),drawingRevision:z.string().default(''),materialLotIds:z.array(id).default([]),routingId:id.optional()}),req.body);const order=await owned(d.orderType==='jobwork'?JobWorkOrder:SalesOrder,d.orderId,org(req));if(d.orderType==='sales'&&order.orderType!=='sales')bad('Select a sales order for an in-house batch',422);if(String(order.productId)!==d.productId)bad('Order product does not match batch',422);await owned(Product,d.productId,org(req));for(const lotId of d.materialLotIds){const lot=await owned(MaterialLot,lotId,org(req));if(lot.qcStatus!=='pass')bad('Material lot must pass incoming QC',422)}if(d.drawingId){const drawing=await owned(Drawing,d.drawingId,org(req));if(String(drawing.productId)!==d.productId||!drawing.revisions.some(r=>r.revision===d.drawingRevision))bad('Drawing revision mismatch',422)}if(d.routingId){const routing=await owned(ProcessRouting,d.routingId,org(req));if(String(routing.productId)!==d.productId||!routing.active)bad('Routing does not match product or is inactive',422)}
 const doc=await ProductionBatch.create({...d,organizationId:org(req)});
 if(d.routingId){const routing=await owned(ProcessRouting,d.routingId,org(req));await SetupExecution.insertMany(routing.steps.map((step,i)=>({organizationId:org(req),batchId:doc._id,routingId:routing._id,setupStepId:step._id,sequence:i,receivedQuantity:i===0?d.plannedQuantity:0})));await ProcessRouting.updateOne({_id:routing._id},{$set:{locked:true}})}
 await audit(req,'create','ProductionBatch',doc);res.status(201).json(doc)}));
router.post('/productionrecords',permit('owner','admin','production_user'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({batchId:id,setupStepId:id.optional(),machineId:id.optional(),operatorId:id,recordDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/,'Use YYYY-MM-DD').optional(),inTime:z.string().trim().min(1,'In time is required'),outTime:z.string().trim().min(1,'Out time is required'),quantity:z.number().int().min(0),okQuantity:z.number().int().min(0),rejectedQuantity:z.number().int().min(0),reworkQuantity:z.number().int().min(0),shift:text,notes:z.string().default('')}),req.body);
 const normIn=normalizeTimeHHMM(d.inTime),normOut=normalizeTimeHHMM(d.outTime);
 if(!normIn||!normOut)bad('Enter valid In Time and Out Time (e.g. 09:00 and 21:00)',422);
 const recordDate=d.recordDate||new Date().toISOString().slice(0,10);
 const {totalHours,overtimeHours}=computeShiftHours(normIn,normOut,8);
 try{splitQuantities(d.quantity,d.okQuantity,d.rejectedQuantity,d.reworkQuantity)}catch(e){bad(e.message,422)}
 const batch=await owned(ProductionBatch,d.batchId,org(req));if(d.machineId)await owned(Machine,d.machineId,org(req));if(!d.machineId&&!batch.routingId)bad('Machine required for legacy production records',422);
 const operator=await owned(Operator,d.operatorId,org(req));
 const recData={...d,recordDate,inTime:normIn,outTime:normOut,hoursWorked:totalHours,overtimeHours,attendanceSynced:false,organizationId:org(req)};
 if(batch.routingId){
  if(!d.setupStepId)bad('Choose a routing setup',422);
  const execution=await SetupExecution.findOne({organizationId:org(req),batchId:batch._id,setupStepId:d.setupStepId});if(!execution)bad('Setup does not belong to this batch',422);
  const doc=await transaction(async session=>{
   const changed=await SetupExecution.updateOne({_id:execution._id,organizationId:org(req),processedQuantity:{$lte:execution.receivedQuantity-d.quantity}},{$inc:{processedQuantity:d.quantity}},{session});
   if(changed.modifiedCount!==1)bad('Production exceeds received setup input or setup changed concurrently',409);
   const [record]=await ProductionRecord.create([recData],{session});return record;
  });
  const last=await SetupExecution.findOne({organizationId:org(req),batchId:batch._id}).sort({sequence:-1});
  if(String(last.setupStepId)===String(d.setupStepId)){
   const sums=await ProductionRecord.aggregate([{$match:{organizationId:batch.organizationId,batchId:batch._id,setupStepId:last.setupStepId}},{$group:{_id:null,ok:{$sum:'$okQuantity'},reject:{$sum:'$rejectedQuantity'},rework:{$sum:'$reworkQuantity'}}}]);
   const t=sums[0]||{ok:0,reject:0,rework:0};const recoveries=await SetupRework.aggregate([{$match:{organizationId:batch.organizationId,batchId:batch._id,setupStepId:last.setupStepId}},{$group:{_id:null,ok:{$sum:'$recoveredOk'},reject:{$sum:'$rejected'}}}]);const rw=recoveries[0]||{ok:0,reject:0};t.ok+=rw.ok;t.reject+=rw.reject;t.rework-=rw.ok+rw.reject;await ProductionBatch.updateOne({_id:batch._id,organizationId:org(req)},{$set:{actualQuantityProduced:t.ok+t.reject+t.rework,rejectedQuantity:t.reject,reworkQuantity:t.rework,status:'running'}});
  }
  const syncRes=await syncAttendanceFromProduction({organizationId:org(req),operatorId:operator._id,recordDate,inTime:normIn,outTime:normOut,shift:d.shift,actorId:req.user.id,source:'production_record'}).catch(()=>null);
  if(syncRes){await ProductionRecord.updateOne({_id:doc._id},{$set:{attendanceSynced:true,employeeId:syncRes.employee._id,overtimeHours:syncRes.overtimeHours}});doc.attendanceSynced=true;doc.employeeId=syncRes.employee._id;}
  await audit(req,'create','ProductionRecord',doc);return res.status(201).json({...doc.toObject(),attendanceSynced:Boolean(syncRes)});
 }
 const doc=await ProductionRecord.create(recData);
 // Legacy batches: production records now drive the summary instead of requiring manual Update Output.
 const sums=await ProductionRecord.aggregate([{$match:{organizationId:batch.organizationId,batchId:batch._id}},{$group:{_id:null,ok:{$sum:'$okQuantity'},reject:{$sum:'$rejectedQuantity'},rework:{$sum:'$reworkQuantity'}}}]);const t=sums[0];
 await ProductionBatch.updateOne({_id:batch._id,organizationId:org(req)},{$set:{actualQuantityProduced:t.ok+t.reject+t.rework,rejectedQuantity:t.reject,reworkQuantity:t.rework}});
 const syncRes=await syncAttendanceFromProduction({organizationId:org(req),operatorId:operator._id,recordDate,inTime:normIn,outTime:normOut,shift:d.shift,actorId:req.user.id,source:'production_record'}).catch(()=>null);
 if(syncRes){await ProductionRecord.updateOne({_id:doc._id},{$set:{attendanceSynced:true,employeeId:syncRes.employee._id,overtimeHours:syncRes.overtimeHours}});doc.attendanceSynced=true;doc.employeeId=syncRes.employee._id;}
 await audit(req,'create','ProductionRecord',doc);res.status(201).json({...doc.toObject(),attendanceSynced:Boolean(syncRes)})
}));
router.post('/inspections',permit('owner','admin','quality_manager','qc_inspector'),asyncRoute(async(req,res)=>{
 const measurement=z.object({parameterName:text,lowerTolerance:z.number(),upperTolerance:z.number(),actualValue:z.number()});
 const d=parse(z.object({batchId:id,inspectionType:z.enum(['incoming','in_process','final']),populationQuantity:positive,inspectedQuantity:positive,samplingMethod:z.string().default('manual'),okQuantity:z.number().int().min(0),rejectedQuantity:z.number().int().min(0),reworkQuantity:z.number().int().min(0),measurements:z.array(measurement).min(1)}),req.body);
 await owned(ProductionBatch,d.batchId,org(req));if(d.inspectedQuantity>d.populationQuantity)bad('Sample exceeds population',422);
 try{splitQuantities(d.inspectedQuantity,d.okQuantity,d.rejectedQuantity,d.reworkQuantity)}catch(e){bad(e.message,422)}
 if(d.measurements.some(m=>m.lowerTolerance>m.upperTolerance))bad('Invalid tolerance range',422);
 const measurements=d.measurements.map(m=>({...m,result:m.actualValue>=m.lowerTolerance&&m.actualValue<=m.upperTolerance?'pass':'fail'}));
 const overallResult=measurements.every(m=>m.result==='pass')&&d.rejectedQuantity===0&&d.reworkQuantity===0?'pass':'fail';
 const doc=await Inspection.create({...d,measurements,overallResult,inspectorId:req.user.id,organizationId:org(req)});await audit(req,'create','Inspection',doc);res.status(201).json(doc)
}));
router.post('/inspections/serial-bulk',permit('owner','admin','quality_manager','qc_inspector'),asyncRoute(async(req,res)=>{
 const measure=z.object({parameterName:text,nominal:z.number().optional(),lowerTolerance:z.number(),upperTolerance:z.number(),instrument:z.string().default(''),actualValue:z.number()});
 const serial=z.object({serialNumber:text,disposition:z.enum(['ok','reject','rework']),measurements:z.array(measure).min(1)});
 const d=parse(z.object({batchId:id,setupStepId:id.optional(),qcTemplateId:id.optional(),inspectionType:z.enum(['incoming','in_process','final']),reportNumber:text,shift:z.string().default(''),drawingRevision:z.string().default(''),samplingMethod:z.string().default('sample inspection'),populationQuantity:z.number().int().positive().optional(),okQuantity:z.number().int().min(0).optional(),rejectedQuantity:z.number().int().min(0).optional(),reworkQuantity:z.number().int().min(0).optional(),serialInspections:z.array(serial).min(1).max(300)}),req.body);
 const batch=await owned(ProductionBatch,d.batchId,org(req));const serials=d.serialInspections;
 let template=null;if(d.qcTemplateId){template=await owned(QCTemplate,d.qcTemplateId,org(req));if(String(template.productId)!==String(batch.productId)||template.inspectionType!==d.inspectionType||String(template.setupStepId||'')!==String(d.setupStepId||''))bad('QC template does not match product, stage or setup',422);
 for(const serial of serials){if(serial.measurements.length!==template.parameters.length)bad('Measurement count does not match QC template',422);serial.measurements.forEach((m,i)=>{const p=template.parameters[i];if(m.parameterName!==p.parameterName||m.lowerTolerance!==p.lowerTolerance||m.upperTolerance!==p.upperTolerance||m.instrument!==p.instrument)bad('QC specification cannot be changed during inspection',422)})}}
 
 if(new Set(serials.map(x=>x.serialNumber.toUpperCase())).size!==serials.length)bad('Duplicate serial numbers in report',422);
 const existing=await Inspection.find({organizationId:org(req),batchId:batch._id,inspectionType:d.inspectionType,'serialInspections.serialNumber':{$in:serials.map(x=>x.serialNumber)}}).select('serialInspections');
 if(existing.some(i=>i.serialInspections.some(s=>serials.some(x=>x.serialNumber===s.serialNumber))))bad('Serial number already inspected for this stage',409);
 const normalized=serials.map(s=>{const measurements=s.measurements.map(m=>{if(m.lowerTolerance>m.upperTolerance)bad('Invalid tolerance range',422);return {...m,result:m.actualValue>=m.lowerTolerance&&m.actualValue<=m.upperTolerance?'pass':'fail'}});
 if(s.disposition==='ok'&&measurements.some(m=>m.result==='fail'))bad('Out-of-tolerance serial cannot be marked OK: '+s.serialNumber,422);
 return {...s,measurements}});
 const okQuantity=normalized.filter(x=>x.disposition==='ok').length,rejectedQuantity=normalized.filter(x=>x.disposition==='reject').length,reworkQuantity=normalized.filter(x=>x.disposition==='rework').length;
 const sampleOk=okQuantity,sampleRejected=rejectedQuantity,sampleRework=reworkQuantity;
 const population=d.populationQuantity??batch.plannedQuantity;
 const accepted=d.okQuantity??sampleOk, rejected=d.rejectedQuantity??sampleRejected, rework=d.reworkQuantity??sampleRework;
 if(population<normalized.length||accepted+rejected+rework!==population)bad('Batch disposition totals must equal population; sample quantity is separate',422);
 if(accepted<sampleOk||rejected<sampleRejected||rework<sampleRework)bad('Batch totals cannot be lower than observed sample counts',422);
 const doc=await Inspection.create({organizationId:org(req),batchId:d.batchId,setupStepId:d.setupStepId||null,qcTemplateId:template?._id||null,qcTemplateSnapshot:template?{revision:template.revision,parameters:template.parameters.map(p=>p.toObject())}:null,inspectionType:d.inspectionType,reportNumber:d.reportNumber,shift:d.shift,drawingRevision:d.drawingRevision,samplingMethod:d.samplingMethod,populationQuantity:population,inspectedQuantity:normalized.length,okQuantity:accepted,rejectedQuantity:rejected,reworkQuantity:rework,serialInspections:normalized,measurements:[],overallResult:sampleRejected||sampleRework?'fail':'pass',inspectorId:req.user.id});
 await audit(req,'serial_bulk_inspection','Inspection',doc);res.status(201).json(doc);
}));
router.post('/inspections/:id/approve',permit('owner','admin','quality_manager'),asyncRoute(async(req,res)=>{const doc=await Inspection.findOneAndUpdate({_id:req.params.id,organizationId:org(req),approvedAt:{$exists:false},overallResult:'pass'},{$set:{approvedBy:req.user.id,approvedAt:new Date()}},{new:true});if(!doc)bad('Inspection not found or already approved',404);await audit(req,'approve','Inspection',doc);res.json(doc)}));
// O(N) batched aggregation (3 queries total instead of 2N+1)
router.get('/dispatch-readiness',asyncRoute(async(req,res)=>{
 const organizationId=org(req);
 const [batches,reports,dispatches]=await Promise.all([
  ProductionBatch.find({organizationId}).lean(),
  Inspection.aggregate([{$match:{organizationId,inspectionType:'final',overallResult:'pass',approvedAt:{$exists:true}}},{$group:{_id:'$batchId',maxOk:{$max:'$okQuantity'}}}]),
  Dispatch.aggregate([{$match:{organizationId,batchId:{$ne:null},status:{$ne:'cancelled'}}},{$group:{_id:'$batchId',total:{$sum:'$quantity'}}}])
 ]);
 const qcMap=new Map(reports.map(r=>[String(r._id),Number(r.maxOk||0)]));
 const dispMap=new Map(dispatches.map(d=>[String(d._id),Number(d.total||0)]));
 const items=batches.map(b=>{
  const qcApproved=qcMap.get(String(b._id))||0;
  const productionAccepted=b.orderType==='jobwork'?0:safeDispatchable(b);
  const approved=Math.min(qcApproved,productionAccepted);
  const dispatched=dispMap.get(String(b._id))||0;
  return {batchId:b._id,approved,dispatched,readyToDispatch:Math.max(0,approved-dispatched)};
 });
 res.json({items,total:items.length});
}));
router.post('/dispatches',permit('owner','admin','store_user'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({batchId:id.optional().nullable(),orderId:id.optional().nullable(),dispatchNumber:z.string().trim().max(80).optional(),quantity:positive,vehicleNumber:z.string().trim().max(60).default(''),notes:z.string().max(500).default('')}),req.body);
 if(!d.batchId&&!d.orderId)bad('Select a Sales Order or Production Batch to dispatch',400);
 let batch=null;
 let order=null;
 if(d.batchId){
  batch=await owned(ProductionBatch,d.batchId,org(req));
  if(batch.orderType!=='sales')bad('Job work batches must use Material Outwards, not Dispatch',422);
  order=await owned(SalesOrder,String(batch.orderId),org(req));
 }else{
  order=await owned(SalesOrder,d.orderId,org(req));
 }
 if(order.orderType!=='sales')bad('Dispatch requires a sales order',422);
 const siblingBatches=await ProductionBatch.find({organizationId:org(req),orderId:order._id,orderType:'sales'}).select('_id').lean();
 const sent=await Dispatch.aggregate([{$match:{organizationId:org(req),status:{$ne:'cancelled'},$or:[{orderId:order._id},{batchId:{$in:siblingBatches.map(x=>x._id)}}]}},{$group:{_id:null,total:{$sum:'$quantity'}}}]);
 if((sent[0]?.total||0)+d.quantity>order.quantity)bad('Dispatch exceeds sales order remaining quantity',422);
 if(batch){
  const approvedReports=await Inspection.find({organizationId:org(req),batchId:batch.id,inspectionType:'final',overallResult:'pass',approvedAt:{$exists:true}}).select('okQuantity').lean();
  if(!approvedReports.length)bad('Approved passing final QC required before dispatch',422);
  const already=await Dispatch.aggregate([{$match:{organizationId:batch.organizationId,batchId:batch._id,status:{$ne:'cancelled'}}},{$group:{_id:null,total:{$sum:'$quantity'}}}]);
  const qcApproved=Math.max(0,...approvedReports.map(x=>x.okQuantity||0));
  if((already[0]?.total||0)+d.quantity>Math.min(qcApproved,dispatchable(batch.actualQuantityProduced,batch.rejectedQuantity,batch.reworkQuantity)))bad('Dispatch exceeds accepted production',422);
 }
 const dispatchNumber=d.dispatchNumber?.trim()||(await nextSequence(org(req),'disp','DSP'));
 const doc=await Dispatch.create({organizationId:org(req),batchId:batch?batch._id:null,orderId:order._id,productId:order.productId,customerId:order.customerId,unitPrice:Number(order.unitPrice||0),quantity:d.quantity,dispatchNumber,vehicleNumber:d.vehicleNumber,notes:d.notes});
 // Auto-close Sales Order, linked Work Orders & Batches when delivered quantity meets ordered quantity.
 // Receivables remain untouched inside Finance if invoice payment is still pending.
 const totalSentAfter=Number(sent[0]?.total||0)+d.quantity;
 if(totalSentAfter>=Number(order.quantity||0)){
  await Promise.all([
   SalesOrder.updateOne({_id:order._id,organizationId:org(req)},{$set:{status:'completed'}}),
   ManufacturingWorkOrder.updateMany({organizationId:org(req),orderId:order._id,orderType:'sales',status:{$nin:['cancelled']}},{$set:{status:'completed'}}),
   ProductionBatch.updateMany({organizationId:org(req),orderId:order._id,orderType:'sales',status:{$nin:['rejected']}},{$set:{status:'dispatched'}})
  ]);
 }else if(batch){
  const batchDispatched=await Dispatch.aggregate([{$match:{organizationId:org(req),batchId:batch._id,status:{$ne:'cancelled'}}},{$group:{_id:null,total:{$sum:'$quantity'}}}]);
  if(Number(batchDispatched[0]?.total||0)>=Number(batch.plannedQuantity||0)){
   await ProductionBatch.updateOne({_id:batch._id,organizationId:org(req)},{$set:{status:'dispatched'}});
  }
 }
 audit(req,'create','Dispatch',doc).catch(()=>{});
 const [enriched]=await enrichRecords(org(req),[doc],{products:true,customers:true,orders:true,batches:true});
 res.status(201).json(enriched);
}));
router.patch('/productionbatches/:id',permit('owner','admin','production_user'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({actualQuantityProduced:z.number().int().min(0),rejectedQuantity:z.number().int().min(0),reworkQuantity:z.number().int().min(0),status:z.enum(['planned','running','qc_pending','approved','rejected']).optional()}),req.body);
 if(d.rejectedQuantity+d.reworkQuantity>d.actualQuantityProduced)bad('Reject + rework cannot exceed produced',422);
 const doc=await ProductionBatch.findOne({_id:req.params.id,organizationId:org(req)});if(!doc)bad('Batch not found',404);
 if(doc.routingId)bad('Routed batch output is calculated from final setup records; use Production Records',422);const dispatched=await Dispatch.aggregate([{$match:{organizationId:doc.organizationId,batchId:doc._id}},{$group:{_id:null,total:{$sum:'$quantity'}}}]);
 if((dispatched[0]?.total||0)>d.actualQuantityProduced-d.rejectedQuantity-d.reworkQuantity)bad('Cannot reduce OK quantity below already dispatched quantity',422);
 Object.assign(doc,d);await doc.save();await audit(req,'update','ProductionBatch',doc);res.json(doc)
}));
// Rework disposition: move pending rework into OK and rejected, without increasing total produced.
router.post('/productionbatches/:id/resolve-rework',permit('owner','admin','production_user'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({recoveredOk:z.number().int().min(0),rejected:z.number().int().min(0),notes:z.string().trim().min(1)}),req.body);
 if(d.recoveredOk+d.rejected===0)bad('Enter at least one resolved part',422);
 const batch=await owned(ProductionBatch,req.params.id,org(req));
 if(batch.routingId)bad('Routed rework must be resolved at setup level; direct batch adjustment is disabled',422);if(d.recoveredOk+d.rejected>batch.reworkQuantity)bad('Resolution exceeds pending rework',422);
 batch.reworkQuantity-=d.recoveredOk+d.rejected;batch.rejectedQuantity+=d.rejected;
 await batch.save();await audit(req,'resolve_rework','ProductionBatch',batch);
 res.json({batch,recoveredOk:d.recoveredOk,rejected:d.rejected,notes:d.notes});
}));
router.get('/batches/:id/traceability',asyncRoute(async(req,res)=>{const batch=await owned(ProductionBatch,req.params.id,org(req));const filter={organizationId:org(req),batchId:batch.id};const [order,product,lots,records,inspections,dispatches]=await Promise.all([(batch.orderType==='jobwork'?JobWorkOrder:SalesOrder).findOne({_id:batch.orderId,organizationId:org(req)}).populate('customerId'),Product.findOne({_id:batch.productId,organizationId:org(req)}),MaterialLot.find({_id:{$in:batch.materialLotIds},organizationId:org(req)}),ProductionRecord.find(filter).populate('machineId','name code').populate('operatorId','name'),Inspection.find(filter).populate('inspectorId','name'),Dispatch.find(filter)]);res.json({batch,order,product,materialLots:lots,productionRecords:records,inspections,dispatches})}));

// Universal physical-to-digital QR / Serial / Batch / Lot / Order / Dispatch traceability lookup.
router.get('/trace/:code',asyncRoute(async(req,res)=>{
 const organizationId=org(req);
 const raw=String(req.params.code||'').trim();
 if(!raw||raw.length>120)bad('Enter a valid traceability code',400);
 const esc=raw.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 const rx=new RegExp(`^${esc}$`,'i');

 let matchedBy=null;
 let matchedSerial=null;
 let batches=[];
 let directLots=[];
 let directOrder=null;
 let directOrderType='sales';
 let directDispatch=null;

 // 1. Try Production Batch
 const hitBatch=await ProductionBatch.findOne({organizationId,batchNumber:rx}).lean();
 if(hitBatch){
  matchedBy='batch';
  batches=[hitBatch];
 }

 // 2. Try Individual Serial Number inside Inspection reports
 if(!matchedBy){
  const hitInsp=await Inspection.findOne({organizationId,'serialInspections.serialNumber':rx}).lean();
  if(hitInsp){
   matchedBy='serial';
   matchedSerial=(hitInsp.serialInspections||[]).find(s=>rx.test(String(s.serialNumber||'')))||null;
   const b=await ProductionBatch.findOne({_id:hitInsp.batchId,organizationId}).lean();
   if(b)batches=[b];
  }
 }

 // 3. Try Material Lot Number
 if(!matchedBy){
  const hitLot=await MaterialLot.findOne({organizationId,lotNumber:rx}).populate('supplierId','name phone').populate('qcReviewedBy','name').lean();
  if(hitLot){
   matchedBy='lot';
   directLots=[hitLot];
   batches=await ProductionBatch.find({organizationId,materialLotIds:hitLot._id}).lean();
  }
 }

 // 4. Try Sales Order or Job Work Order
 if(!matchedBy){
  const hitSO=await SalesOrder.findOne({organizationId,orderNumber:rx}).populate('customerId','name customerCode phone').populate('productId','name sku unit category').lean();
  if(hitSO){
   matchedBy='order';
   directOrder=hitSO;
   directOrderType='sales';
   batches=await ProductionBatch.find({organizationId,orderId:hitSO._id,orderType:'sales'}).lean();
  }else{
   const hitJW=await JobWorkOrder.findOne({organizationId,orderNumber:rx}).populate('customerId','name customerCode phone').populate('productId','name sku unit category').lean();
   if(hitJW){
    matchedBy='order';
    directOrder=hitJW;
    directOrderType='jobwork';
    batches=await ProductionBatch.find({organizationId,orderId:hitJW._id,orderType:'jobwork'}).lean();
   }
  }
 }

 // 5. Try Dispatch Number
 if(!matchedBy){
  const hitDisp=await Dispatch.findOne({organizationId,dispatchNumber:rx}).lean();
  if(hitDisp){
   matchedBy='dispatch';
   directDispatch=hitDisp;
   if(hitDisp.batchId){
    const b=await ProductionBatch.findOne({_id:hitDisp.batchId,organizationId}).lean();
    if(b)batches=[b];
   }
   if(!batches.length&&hitDisp.orderId){
    batches=await ProductionBatch.find({organizationId,orderId:hitDisp.orderId}).lean();
   }
  }
 }

 // 6. Try Inspection Report Number
 if(!matchedBy){
  const hitReport=await Inspection.findOne({organizationId,reportNumber:rx}).lean();
  if(hitReport){
   matchedBy='inspection';
   const b=await ProductionBatch.findOne({_id:hitReport.batchId,organizationId}).lean();
   if(b)batches=[b];
  }
 }

 if(!matchedBy){
  return res.status(404).json({error:`No batch, serial, material lot, order, inspection, or dispatch found for "${raw}".`});
 }

 const primaryBatch=batches[0]||null;
 const batchIds=batches.map(b=>b._id);
 const lotIds=Array.from(new Set([...directLots.map(l=>String(l._id)),...batches.flatMap(b=>(b.materialLotIds||[]).map(String))]));
 const orderId=directOrder?._id||primaryBatch?.orderId||directDispatch?.orderId||null;
 const orderType=directOrder?directOrderType:(primaryBatch?.orderType||'sales');
 const productId=primaryBatch?.productId||directOrder?.productId?._id||directOrder?.productId||directDispatch?.productId||null;

 const [product,orderDoc,drawing,materialLots,setups,routing,productionRecords,inspections,dispatches,company]=await Promise.all([
  productId?Product.findOne({_id:productId,organizationId}).select('name sku category unit').lean():null,
  orderId?(orderType==='jobwork'?JobWorkOrder:SalesOrder).findOne({_id:orderId,organizationId}).populate('customerId','name customerCode phone').select('orderNumber customerId productId quantity orderedQuantity status createdAt processDescription').lean():null,
  primaryBatch?.drawingId?Drawing.findOne({_id:primaryBatch.drawingId,organizationId}).select('drawingNumber revisions').lean():null,
  lotIds.length?MaterialLot.find({_id:{$in:lotIds},organizationId}).populate('supplierId','name phone').populate('qcReviewedBy','name').lean():directLots,
  batchIds.length?SetupExecution.find({organizationId,batchId:{$in:batchIds}}).sort({sequence:1}).lean():[],
  primaryBatch?.routingId?ProcessRouting.findOne({_id:primaryBatch.routingId,organizationId}).select('revision steps').lean():null,
  batchIds.length?ProductionRecord.find({organizationId,batchId:{$in:batchIds}}).populate('machineId','name code').populate('operatorId','name employeeCode').sort({recordDate:1,createdAt:1}).lean():[],
  batchIds.length?Inspection.find({organizationId,batchId:{$in:batchIds}}).populate('inspectorId','name').populate('approvedBy','name').sort({createdAt:-1}).lean():[],
  (batchIds.length||orderId)?Dispatch.find({organizationId,status:{$ne:'cancelled'},$or:[...(batchIds.length?[{batchId:{$in:batchIds}}]:[]),...(orderId?[{orderId}]:[])]}).sort({dispatchedAt:-1}).lean():(directDispatch?[directDispatch]:[]),
  Organization.findById(organizationId).select('name phone address gstNumber').lean(),
 ]);

 // Recall impact: if material lots exist, show all OTHER batches & customers that used them!
 let recallBatches=[];
 if(lotIds.length){
  const related=await ProductionBatch.find({organizationId,materialLotIds:{$in:lotIds},_id:{$nin:batchIds}}).select('batchNumber orderId orderType productId status plannedQuantity').limit(20).lean();
  if(related.length){
   const soIds=related.filter(r=>r.orderType!=='jobwork').map(r=>r.orderId);
   const jwIds=related.filter(r=>r.orderType==='jobwork').map(r=>r.orderId);
   const [relSO,relJW]=await Promise.all([
    soIds.length?SalesOrder.find({organizationId,_id:{$in:soIds}}).populate('customerId','name').select('orderNumber customerId').lean():[],
    jwIds.length?JobWorkOrder.find({organizationId,_id:{$in:jwIds}}).populate('customerId','name').select('orderNumber customerId').lean():[],
   ]);
   const ordMap=new Map([...relSO,...relJW].map(o=>[String(o._id),o]));
   recallBatches=related.map(r=>({
    batchNumber:r.batchNumber,
    status:r.status,
    plannedQuantity:r.plannedQuantity,
    orderNumber:ordMap.get(String(r.orderId))?.orderNumber||'—',
    customerName:ordMap.get(String(r.orderId))?.customerId?.name||'—',
   }));
  }
 }

 const setupSteps=setups.map(s=>{
  const def=routing?.steps?.find(x=>String(x._id)===String(s.setupStepId));
  return {
   name:def?.name||`Setup ${s.sequence+1}`,
   sequence:s.sequence,
   receivedQuantity:s.receivedQuantity||0,
   processedQuantity:s.processedQuantity||0,
   transferredQuantity:s.transferredQuantity||0,
  };
 });

 const latestApprovedQC=inspections.find(i=>i.overallResult==='pass'&&i.approvedAt)||null;
 res.json({
  query:raw,
  matchedBy,
  matchedSerial,
  company,
  product,
  order:orderDoc?{
   orderType,
   orderNumber:orderDoc.orderNumber,
   customerName:orderDoc.customerId?.name||'—',
   customerCode:orderDoc.customerId?.customerCode||'',
   orderedQty:orderDoc.quantity??orderDoc.orderedQuantity??0,
   status:orderDoc.status,
   processDescription:orderDoc.processDescription||'',
   createdAt:orderDoc.createdAt,
  }:null,
  drawing:drawing?{drawingNumber:drawing.drawingNumber,revision:primaryBatch?.drawingRevision||''}:null,
  batches:batches.map(b=>({
   _id:b._id,
   batchNumber:b.batchNumber,
   status:b.status,
   plannedQuantity:b.plannedQuantity,
   actualQuantityProduced:b.actualQuantityProduced,
   rejectedQuantity:b.rejectedQuantity,
   reworkQuantity:b.reworkQuantity,
   createdAt:b.createdAt,
  })),
  materialLots:materialLots.map(l=>({
   lotNumber:l.lotNumber,
   materialName:l.materialName,
   quantity:l.quantity,
   supplierName:l.supplierId?.name||'Direct / Unknown',
   qcStatus:l.qcStatus,
   qcReviewedBy:l.qcReviewedBy?.name||'',
   qcReviewedAt:l.qcReviewedAt,
   qcNotes:l.qcNotes||'',
  })),
  setups:setupSteps,
  productionRecords:productionRecords.map(r=>({
   _id:r._id,
   recordDate:r.recordDate,
   inTime:r.inTime,
   outTime:r.outTime,
   shift:r.shift,
   machine:r.machineId?`${r.machineId.name} (${r.machineId.code})`:'Manual',
   operator:r.operatorId?`${r.operatorId.name} (${r.operatorId.employeeCode})`:'—',
   quantity:r.quantity,
   okQuantity:r.okQuantity,
   rejectedQuantity:r.rejectedQuantity,
   reworkQuantity:r.reworkQuantity,
  })),
  inspections:inspections.map(i=>({
   _id:i._id,
   reportNumber:i.reportNumber,
   inspectionType:i.inspectionType,
   overallResult:i.overallResult,
   okQuantity:i.okQuantity,
   rejectedQuantity:i.rejectedQuantity,
   reworkQuantity:i.reworkQuantity,
   inspectorName:i.inspectorId?.name||'—',
   approvedByName:i.approvedBy?.name||'',
   approvedAt:i.approvedAt,
   serialCount:(i.serialInspections||[]).length,
   serialNumbers:(i.serialInspections||[]).slice(0,20).map(s=>s.serialNumber),
  })),
  latestApprovedQC:latestApprovedQC?{
   reportNumber:latestApprovedQC.reportNumber,
   approvedByName:latestApprovedQC.approvedBy?.name||latestApprovedQC.inspectorId?.name||'QC',
   approvedAt:latestApprovedQC.approvedAt,
  }:null,
  dispatches:dispatches.map(d=>({
   dispatchNumber:d.dispatchNumber,
   quantity:d.quantity,
   vehicleNumber:d.vehicleNumber||'',
   status:d.status,
   dispatchedAt:d.dispatchedAt,
  })),
  recallBatches,
 });
}));

// Product master: routing versions, reusable stage-specific QC specs and partial setup transfers.
router.post('/processroutings',permit('owner','admin','production_user'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({productId:id,revision:text,steps:z.array(z.object({name:text,operationType:z.enum(['machining','vdm','qc','other']).default('machining'),machineId:id.nullable().optional()})).min(1).max(30)}),req.body);
 await owned(Product,d.productId,org(req));for(const step of d.steps)if(step.machineId)await owned(Machine,step.machineId,org(req));
 const doc=await ProcessRouting.create({...d,organizationId:org(req)});await audit(req,'create','ProcessRouting',doc);res.status(201).json(doc);
}));
router.post('/qctemplates',permit('owner','admin','quality_manager'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({productId:id,inspectionType:z.enum(['incoming','in_process','final']),setupStepId:id.nullable().optional(),revision:text,parameters:z.array(z.object({parameterName:text,nominal:z.number(),lowerTolerance:z.number(),upperTolerance:z.number(),instrument:z.string().default(''),unit:z.string().default('mm')})).min(1).max(40)}),req.body);
 await owned(Product,d.productId,org(req));if(d.parameters.some(p=>p.lowerTolerance>p.upperTolerance))bad('Lower tolerance exceeds upper tolerance',422);
 if(d.setupStepId){const routing=await ProcessRouting.findOne({organizationId:org(req),productId:d.productId,'steps._id':d.setupStepId});if(!routing)bad('Setup does not belong to product',422)}
 const doc=await QCTemplate.create({...d,setupStepId:d.setupStepId||null,organizationId:org(req)});await audit(req,'create','QCTemplate',doc);res.status(201).json(doc);
}));
router.get('/setupexecutions/:batchId/summary',asyncRoute(async(req,res)=>{
 const batch=await owned(ProductionBatch,req.params.batchId,org(req));
 const steps=await SetupExecution.find({organizationId:org(req),batchId:batch._id}).sort({sequence:1}).lean();
 const records=await ProductionRecord.find({organizationId:org(req),batchId:batch._id,setupStepId:{$ne:null}}).lean();const reworks=await SetupRework.find({organizationId:org(req),batchId:batch._id}).lean();
 res.json({batchId:batch._id,steps:steps.map(s=>{const r=records.filter(x=>String(x.setupStepId)===String(s.setupStepId));const totals=r.reduce((a,x)=>({processed:a.processed+x.quantity,ok:a.ok+x.okQuantity,rejected:a.rejected+x.rejectedQuantity,rework:a.rework+x.reworkQuantity}),{processed:0,ok:0,rejected:0,rework:0});for(const rw of reworks.filter(x=>String(x.setupStepId)===String(s.setupStepId))){totals.ok+=rw.recoveredOk;totals.rejected+=rw.rejected;totals.rework-=rw.recoveredOk+rw.rejected}return {...s,...totals,waiting:s.receivedQuantity-totals.processed,transferable:totals.ok-s.transferredQuantity}})});
}));
router.post('/setupreworks',permit('owner','admin','production_user'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({batchId:id,setupStepId:id,recoveredOk:z.number().int().min(0),rejected:z.number().int().min(0),notes:text}),req.body);
 const count=d.recoveredOk+d.rejected;if(!count)bad('Enter rework resolution quantity',422);
 const batch=await owned(ProductionBatch,d.batchId,org(req));const setup=await SetupExecution.findOne({organizationId:org(req),batchId:batch._id,setupStepId:d.setupStepId});if(!setup)bad('Setup not found',404);
 const doc=await transaction(async session=>{
  const records=await ProductionRecord.aggregate([{$match:{organizationId:batch.organizationId,batchId:batch._id,setupStepId:setup.setupStepId}},{$group:{_id:null,rework:{$sum:'$reworkQuantity'}}}]).session(session);
  const previous=await SetupRework.aggregate([{$match:{organizationId:batch.organizationId,batchId:batch._id,setupStepId:setup.setupStepId}},{$group:{_id:null,ok:{$sum:'$recoveredOk'},reject:{$sum:'$rejected'}}}]).session(session);
  if(count>(records[0]?.rework||0)-(previous[0]?.ok||0)-(previous[0]?.reject||0))bad('Resolution exceeds pending setup rework',422);
  const [rw]=await SetupRework.create([{...d,organizationId:org(req),actorId:req.user.id}],{session});return rw;
 });
 const last=await SetupExecution.findOne({organizationId:org(req),batchId:batch._id}).sort({sequence:-1});
 if(String(last.setupStepId)===d.setupStepId){await ProductionBatch.updateOne({_id:batch._id,organizationId:org(req)},{$inc:{reworkQuantity:-count,rejectedQuantity:d.rejected}})}
 await audit(req,'resolve_setup_rework','SetupRework',doc);res.status(201).json(doc);
}));
router.post('/setuptransfers',permit('owner','admin','production_user'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({batchId:id,fromSetupStepId:id,quantity:positive}),req.body);
 const batch=await owned(ProductionBatch,d.batchId,org(req));if(!batch.routingId)bad('Legacy batch has no routing',422);
 const from=await SetupExecution.findOne({organizationId:org(req),batchId:batch._id,setupStepId:d.fromSetupStepId});if(!from)bad('Source setup not found',404);
 const next=await SetupExecution.findOne({organizationId:org(req),batchId:batch._id,sequence:from.sequence+1});if(!next)bad('Final setup has no next step',422);
 const doc=await transaction(async session=>{
  const sums=await ProductionRecord.aggregate([{$match:{organizationId:batch.organizationId,batchId:batch._id,setupStepId:from.setupStepId}},{$group:{_id:null,ok:{$sum:'$okQuantity'}}}]).session(session);
  const recovered=await SetupRework.aggregate([{$match:{organizationId:batch.organizationId,batchId:batch._id,setupStepId:from.setupStepId}},{$group:{_id:null,ok:{$sum:'$recoveredOk'}}}]).session(session);const ok=(sums[0]?.ok||0)+(recovered[0]?.ok||0);
  const changed=await SetupExecution.updateOne({_id:from._id,transferredQuantity:{$lte:ok-d.quantity}},{$inc:{transferredQuantity:d.quantity}},{session});if(changed.modifiedCount!==1)bad('Insufficient untransferred OK parts; retry',409);
  await SetupExecution.updateOne({_id:next._id},{$inc:{receivedQuantity:d.quantity}},{session});
  const [transfer]=await SetupTransfer.create([{organizationId:org(req),batchId:batch._id,fromSetupStepId:from.setupStepId,toSetupStepId:next.setupStepId,quantity:d.quantity,actorId:req.user.id}],{session});return transfer;
 });await audit(req,'transfer','SetupTransfer',doc);res.status(201).json(doc);
}));

// Toolroom ledger uses atomic balance transitions. All references are tenant-scoped.
router.get('/toolitems',list(ToolItem));
router.get('/toolmovements',list(ToolMovement));
router.get('/toolbalances',asyncRoute(async(req,res)=>res.json({items:await ToolBalance.find({organizationId:org(req)}).populate({path:'toolId',select:'name code category manufacturer manufacturerCode grade coating diameter supplierId productId reorderPoint unit',populate:[{path:'productId',select:'name sku category'},{path:'supplierId',select:'name'}]}).lean()})));
router.get('/toolregrinds',list(ToolRegrindBatch));
router.post('/toolitems',permit('owner','admin','store_user'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({productId:id.optional().nullable(),supplierId:id.optional().nullable(),syncCurrentStock:z.boolean().optional().default(true),code:text,name:text,category:z.enum(['insert','endmill','drill','chamfer','special','other']),manufacturer:z.string().default(''),manufacturerCode:z.string().default(''),grade:z.string().default(''),coating:z.string().default(''),diameter:z.number().min(0).optional(),unit:z.string().trim().toLowerCase().min(1).max(24).default('pcs'),reorderPoint:z.number().int().min(0).default(5),notes:z.string().default('')}),req.body);
 const created=await transaction(async session=>{
  if(d.supplierId)await owned(Supplier,d.supplierId,org(req),session);
  let linkedProd=d.productId
   ?await owned(Product,d.productId,org(req),session)
   :await ensureProductForToolItem({organizationId:org(req),data:d,session});
  const existingTool=await ToolItem.findOne({organizationId:org(req),productId:linkedProd._id}).session(session);
  if(existingTool){
   const specPatch={
    code:d.code,
    name:d.name||linkedProd.name,
    category:d.category||inferToolSubCategory(d.name||linkedProd.name),
    supplierId:d.supplierId||null,
    manufacturer:d.manufacturer,
    manufacturerCode:d.manufacturerCode,
    grade:d.grade,
    coating:d.coating,
    ...(d.diameter!==undefined?{diameter:d.diameter}:{}),
    unit:d.unit||linkedProd.unit||'pcs',
    reorderPoint:d.reorderPoint,
    notes:d.notes
   };
   const updatedTool=await ToolItem.findOneAndUpdate({_id:existingTool._id,organizationId:org(req)},{$set:specPatch},{new:true,runValidators:true,session});
   await Product.updateOne({_id:linkedProd._id,organizationId:org(req)},{$set:{name:updatedTool.name,unit:updatedTool.unit,reorderPoint:updatedTool.reorderPoint}},{session});
   await ToolBalance.updateOne({organizationId:org(req),toolId:updatedTool._id},{$setOnInsert:{organizationId:org(req),toolId:updatedTool._id,available:0}},{upsert:true,session});
   return updatedTool;
  }
  const [tool]=await ToolItem.create([{...d,productId:linkedProd._id,supplierId:d.supplierId||null,name:d.name||linkedProd.name,category:d.category||inferToolSubCategory(d.name||linkedProd.name),unit:d.unit||linkedProd.unit||'pcs',organizationId:org(req)}],{session});
  let initAvail=0;
  if(d.syncCurrentStock!==false){
   const agg=await Stock.aggregate([{$match:{organizationId:linkedProd.organizationId,productId:linkedProd._id}},{$group:{_id:null,qty:{$sum:'$quantity'}}}]).session(session);
   initAvail=Math.max(0,Math.round(Number(agg[0]?.qty||0)));
  }
  await ToolBalance.create([{organizationId:org(req),toolId:tool._id,available:initAvail}],{session});
  if(initAvail>0){
   await ToolMovement.create([{organizationId:org(req),toolId:tool._id,type:'purchase',quantity:initAvail,supplierId:d.supplierId||null,reference:`SYNC:${linkedProd.sku}`,notes:'Imported existing Store stock on link',actorId:req.user.id}],{session});
  }
  return tool;
 });
 res.status(201).json(created);
}));
router.patch('/toolitems/:id',permit('owner','admin','store_user'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({code:text.optional(),name:text.optional(),category:z.enum(['insert','endmill','drill','chamfer','special','other']).optional(),manufacturer:z.string().optional(),manufacturerCode:z.string().optional(),grade:z.string().optional(),coating:z.string().optional(),diameter:z.number().min(0).nullable().optional(),supplierId:id.nullable().optional(),unit:z.string().trim().toLowerCase().min(1).max(24).optional(),reorderPoint:z.number().int().min(0).optional(),notes:z.string().optional()}).strict(),req.body);
 if(d.supplierId)await owned(Supplier,d.supplierId,org(req));
 const updated=await ToolItem.findOneAndUpdate({_id:req.params.id,organizationId:org(req)},{$set:d},{new:true,runValidators:true});
 if(!updated)bad('Tool item not found',404);
 if(updated.productId&&(d.name!==undefined||d.unit!==undefined||d.reorderPoint!==undefined)){
  const prodPatch={};
  if(d.name!==undefined)prodPatch.name=updated.name;
  if(d.unit!==undefined)prodPatch.unit=updated.unit;
  if(d.reorderPoint!==undefined)prodPatch.reorderPoint=updated.reorderPoint;
  await Product.updateOne({_id:updated.productId,organizationId:org(req)},{$set:prodPatch});
 }
 res.json(updated);
}));
const toolChanges={purchase:['available',1],issue:['available',-1,'issued',1],return_usable:['issued',-1,'available',1],return_worn:['issued',-1,'worn',1],scrap:['worn',-1,'scrapped',1]};
router.post('/toolmovements',permit('owner','admin','store_user','production_user'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({toolId:id,type:z.enum(['purchase','issue','return_usable','return_worn','scrap']),quantity:positive,machineId:id.optional(),operatorId:id.optional(),shift:z.string().default(''),supplierId:id.optional(),reference:z.string().default(''),notes:z.string().default('')}),req.body);
 await owned(ToolItem,d.toolId,org(req));if(d.machineId)await owned(Machine,d.machineId,org(req));if(d.operatorId)await owned(Operator,d.operatorId,org(req));if(d.supplierId)await owned(Supplier,d.supplierId,org(req));
 if(['issue','return_usable','return_worn'].includes(d.type)&&(!d.machineId||!d.operatorId||!d.shift))bad('Machine, operator and shift are required for tool issue/return',422);
 const rule=toolChanges[d.type],changes={[rule[0]]:rule[1]*d.quantity};if(rule[2])changes[rule[2]]=rule[3]*d.quantity;
 const doc=await transaction(async session=>{
  const filter={organizationId:org(req),toolId:d.toolId};for(const [field,delta] of Object.entries(changes))if(delta<0)filter[field]={$gte:-delta};
  const balance=await ToolBalance.findOneAndUpdate(filter,{$inc:changes},{new:true,session});if(!balance)bad('Insufficient tool balance or missing tool balance',422);
  const [movement]=await ToolMovement.create([{...d,organizationId:org(req),actorId:req.user.id}],{session});return movement;
 });res.status(201).json(doc);
}));
router.post('/toolregrinds',permit('owner','admin','store_user'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({toolId:id,reference:text,sentQuantity:positive,supplierId:id.optional(),notes:z.string().default('')}),req.body);
 const tool=await owned(ToolItem,d.toolId,org(req));if(!['endmill','drill','chamfer','special'].includes(tool.category))bad('This tool type is not eligible for regrinding',422);
 if(d.supplierId)await owned(Supplier,d.supplierId,org(req));
 const doc=await transaction(async session=>{
  const b=await ToolBalance.findOneAndUpdate({organizationId:org(req),toolId:d.toolId,worn:{$gte:d.sentQuantity}},{$inc:{worn:-d.sentQuantity,atRegrinder:d.sentQuantity}},{new:true,session});if(!b)bad('Not enough worn tools collected',422);
  const [r]=await ToolRegrindBatch.create([{...d,organizationId:org(req)}],{session});
  await ToolMovement.create([{organizationId:org(req),toolId:d.toolId,type:'regrind_send',quantity:d.sentQuantity,regrindBatchId:r._id,reference:d.reference,actorId:req.user.id}],{session});return r;
 });res.status(201).json(doc);
}));
router.post('/toolregrinds/:id/resolve',permit('owner','admin','store_user'),asyncRoute(async(req,res)=>{
 const d=parse(z.object({recovered:z.number().int().min(0),scrapped:z.number().int().min(0),converted:z.number().int().min(0),convertedToolId:id.optional(),notes:z.string().default(''),close:z.boolean().default(false)}),req.body);
 if(d.recovered+d.scrapped+d.converted===0&&!d.close)bad('Enter recovered, scrapped or converted quantity',422);
 if(d.converted&&!d.convertedToolId)bad('Choose target tool for conversion',422);
 const doc=await transaction(async session=>{
  const r=await ToolRegrindBatch.findOne({_id:req.params.id,organizationId:org(req)}).session(session);if(!r||r.status==='closed')bad('Regrind batch not found or already closed',404);
  const processed=r.receivedQuantity+r.scrappedQuantity+r.convertedQuantity;
  if(processed+d.recovered+d.scrapped+d.converted>r.sentQuantity)bad('Regrind outcome exceeds sent quantity',422);
  if(d.converted){const target=await owned(ToolItem,d.convertedToolId,org(req),session);if(String(target._id)===String(r.toolId))bad('Converted tool must be a different tool code',422);}
  const qty=d.recovered+d.scrapped+d.converted;
  if(qty){const inc={atRegrinder:-qty,available:d.recovered,scrapped:d.scrapped};const b=await ToolBalance.findOneAndUpdate({organizationId:org(req),toolId:r.toolId,atRegrinder:{$gte:qty}},{$inc:inc},{new:true,session});if(!b)bad('Regrind stock changed; retry',409);}
  if(d.converted){await ToolBalance.updateOne({organizationId:org(req),toolId:d.convertedToolId},{$inc:{available:d.converted}},{session});}
  r.receivedQuantity+=d.recovered;r.scrappedQuantity+=d.scrapped;r.convertedQuantity+=d.converted;
  const remaining=r.sentQuantity-r.receivedQuantity-r.scrappedQuantity-r.convertedQuantity;
  if(d.close&&remaining)bad('Cannot close while tools remain at regrinder',422);
  r.status=remaining===0?'closed':'partial';r.notes=[r.notes,d.notes].filter(Boolean).join(' | ');await r.save({session});
  for(const [type,quantity,toolId] of [['regrind_receive',d.recovered,r.toolId],['scrap',d.scrapped,r.toolId],['convert',d.converted,d.convertedToolId]])if(quantity)await ToolMovement.create([{organizationId:org(req),toolId,type,quantity,regrindBatchId:r._id,reference:r.reference,notes:d.notes,actorId:req.user.id}],{session});
  return r;
 });res.json(doc);
}));

router.use('/finance', financeRouter);
router.use('/hr', hrRouter);
router.use('/documents', documentsRouter);

export default router;
