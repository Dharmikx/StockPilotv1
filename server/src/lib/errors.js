export class HttpError extends Error { constructor(status,message){super(message);this.status=status;} }
export const bad=(message,status=400)=>{throw new HttpError(status,message)};
export const asyncRoute=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
