import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
 plugins:[react()],
 server:{host:'0.0.0.0',port:5173,strictPort:true,proxy:{
  '/api':{target:'http://127.0.0.1:5000',changeOrigin:true,timeout:30000,proxyTimeout:30000,
   configure(proxy){proxy.on('error',(error,req,res)=>{console.error('[StockPilot proxy]',req?.method,req?.url,error.code||error.message);if(res&&!res.headersSent&&typeof res.writeHead==='function'){res.writeHead(503,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'StockPilot API unavailable. Start the backend and verify MongoDB connection.'}));}});}
  }
 }}
});
