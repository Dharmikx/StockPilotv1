import jwt from 'jsonwebtoken';
import {User,Organization} from '../models/index.js';
import {bad} from '../lib/errors.js';

function expandRoleList(roles){
 const set=new Set(roles);
 if(set.has('production_user')){set.add('production_manager');set.add('production_supervisor');}
 if(set.has('store_user')){set.add('store_manager');set.add('store_supervisor');}
 return set;
}

export async function auth(req,res,next){
 try {const token=req.cookies.sp_token; if(!token)bad('Please sign in',401);const payload=jwt.verify(token,process.env.JWT_SECRET);const user=await User.findOne({_id:payload.id,organizationId:payload.organizationId,emailVerified:true});if(!user||Number(payload.sessionVersion||0)!==Number(user.sessionVersion||0))bad('Session is no longer valid',401);const company=await Organization.findOne({_id:user.organizationId,verified:true,status:'active'});if(!company)bad('Company inactive',403);req.user={id:String(user.id),organizationId:String(user.organizationId),role:user.role,permissions:user.permissions||{}};next();}
 catch(e){next(e.name==='JsonWebTokenError'||e.name==='TokenExpiredError'?Object.assign(new Error('Session expired'),{status:401}):e)}
}
export const permit=(...roles)=>(req,res,next)=>(req.user.role==='owner'||expandRoleList(roles).has(req.user.role))?next():next(Object.assign(new Error('Insufficient permissions'),{status:403}));

export const permitCreate=key=>(req,res,next)=>['owner','admin'].includes(req.user.role)||(!['worker','viewer'].includes(req.user.role)&&req.user.permissions?.[key]===true)?next():next(Object.assign(new Error('Creation permission required'),{status:403}));
