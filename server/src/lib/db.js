import mongoose from 'mongoose';
let connecting;
export async function connectDB(){
  if(mongoose.connection.readyState===1)return;
  if(!connecting||mongoose.connection.readyState===0) connecting=mongoose.connect(process.env.MONGODB_URI,{serverSelectionTimeoutMS:8000}).catch(e=>{connecting=null;throw e});
  await connecting;
}
