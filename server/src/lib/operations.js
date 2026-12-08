import mongoose from 'mongoose';
import {Product,Warehouse,Stock,Movement} from '../models/index.js';
import {nextQuantity} from './stock.js';
import {bad} from './errors.js';
export const validId=id=>mongoose.isValidObjectId(id);
export async function owned(Model,id,org,session){
 if(!validId(id))bad('Invalid ID');
 const doc=await Model.findOne({_id:id,organizationId:org}).session(session||null);
 if(!doc)bad('Record not found',404);
 return doc;
}
// Must be invoked inside a MongoDB transaction (Atlas or local replica set).
export async function moveStock({org,productId,warehouseId,delta,type,reference='',actorId,session}){
 await owned(Product,productId,org,session);
 await owned(Warehouse,warehouseId,org,session);
 const key={organizationId:org,productId,warehouseId};
 // Atomic compare-and-swap protects concurrent writers even when balance changes.
 let stock=await Stock.findOne(key).session(session);
 if(!stock){
   try {stock=await Stock.create([{...key,quantity:0}],{session}).then(x=>x[0]);}
   catch(e){if(e.code!==11000)throw e;stock=await Stock.findOne(key).session(session)}
 }
 const next=nextQuantity(stock.quantity,delta);
 const result=await Stock.updateOne({...key,quantity:stock.quantity},{$set:{quantity:next}},{session});
 if(result.modifiedCount!==1)bad('Stock changed concurrently; retry operation',409);
 await Movement.create([{...key,delta,balance:next,type,reference,actorId}],{session});
 return next;
}
export async function transaction(fn){
 const session=await mongoose.startSession();
 try{return await session.withTransaction(()=>fn(session))}finally{await session.endSession()}
}
