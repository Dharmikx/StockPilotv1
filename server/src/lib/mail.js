import nodemailer from 'nodemailer';
import crypto from 'node:crypto';
import {AuthToken} from '../models/index.js';

const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
export async function issueEmailToken(user,purpose){
 const token=crypto.randomBytes(32).toString('hex');
 await AuthToken.deleteMany({userId:user._id,purpose});
 await AuthToken.create({userId:user._id,tokenHash:hash(token),purpose,expiresAt:new Date(Date.now()+(purpose==='verify'?24*60:30)*60*1000)});
 const url=new URL(purpose==='verify'?'/verify-email':'/reset-password',process.env.APP_URL||'http://localhost:5173');
 url.searchParams.set('token',token);
 const subject=purpose==='verify'?'Verify your StockPilot email':'Reset your StockPilot password';
 if(process.env.NODE_ENV!=='production'){
  // Development only: no email is sent; the one-time URL appears in the API terminal.
  console.log(`\n[StockPilot DEV ${purpose.toUpperCase()}] ${user.email}\n${url.toString()}\n`);
  return;
 }
 if(!process.env.SMTP_USER||!process.env.SMTP_PASS)throw new Error('Production SMTP credentials are missing');
 const transporter=nodemailer.createTransport({host:process.env.SMTP_HOST||'smtp.gmail.com',port:Number(process.env.SMTP_PORT||465),secure:Number(process.env.SMTP_PORT||465)===465,auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_PASS}});
 // Never log tokens or passwords. The email address is the only recipient.
 await transporter.sendMail({from:process.env.MAIL_FROM||process.env.SMTP_USER,to:user.email,subject,text:`Hello ${user.name},\n\n${purpose==='verify'?'Verify your email':'Reset your password'} using this secure link:\n${url.toString()}\n\nThis link expires ${purpose==='verify'?'in 24 hours':'in 30 minutes'}. If you did not request this, ignore this email.`});
}
export async function consumeEmailToken(token,purpose){
 if(typeof token!=='string'||!(/^[a-f0-9]{64}$/).test(token))return null;
 return AuthToken.findOneAndDelete({tokenHash:hash(token),purpose,expiresAt:{$gt:new Date()}});
}
