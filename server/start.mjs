import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { extname,resolve,sep } from 'node:path';
import { universe } from './universe.mjs';

const port=Number(process.env.PORT || 8080);
const origin=process.env.PUBLIC_ORIGIN || 'http://127.0.0.1:'+port;
const data=resolve(process.env.WORLD_DIR || '.planets');
const root=resolve('dist');
const limit=Number(process.env.MAX_WORLDS || 6);
if (!Number.isSafeInteger(limit) || limit < 1 || data===root || data.startsWith(root+sep)) throw Error('Invalid settings');
mkdirSync(data,{recursive:true,mode:0o700});
const worlds=universe(resolve(data,'worlds.db'),{limit});
const timer=setInterval(worlds.pulse,125);
const secure=origin.startsWith('https://');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.csv':'text/csv','.txt':'text/plain','.svg':'image/svg+xml','.json':'application/json','.png':'image/png'};
const server=createServer(async (req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Cache-Control','no-store');
  try {
    const url=new URL(req.url,origin);
    if (url.pathname==='/api/world') {
      if (req.method!=='POST' || req.headers.origin!==origin ||
          req.headers['content-type']!=='application/json') return res.writeHead(403).end();
      req.setEncoding('utf8');
      let body='';
      for await (const chunk of req) {
        body+=chunk;
        if (body.length>32768) return res.writeHead(413).end();
      }
      const token=req.headers.cookie?.match(/(?:^|; *)agora=([0-9a-f]{64})(?:;|$)/)?.[1];
      const result=worlds.request(JSON.parse(body),token);
      if (result.issued) res.setHeader('Set-Cookie','agora='+result.issued+'; Max-Age=31536000; Path=/api/world; HttpOnly; SameSite=Strict'+(secure?'; Secure':''));
      res.setHeader('X-World-Version',result.version);
      res.setHeader('X-World-Tick',result.tick);
      res.setHeader('X-World-Behind',Number(result.catching));
      if (!result.bytes) return res.writeHead(204).end();
      return res.writeHead(200,{'Content-Encoding':'gzip','Content-Type':'application/json'}).end(result.bytes);
    }
    if (req.method!=='GET' && req.method!=='HEAD') return res.writeHead(405).end();
    const file=resolve(root,'.'+(url.pathname==='/'?'/index.html':url.pathname));
    const type=types[extname(file)];
    if (!file.startsWith(root+sep) || !type) return res.writeHead(404).end();
    let content=await readFile(file);
    if (file===resolve(root,'index.html')) content=content.toString().replace('<html ','<html data-live="true" ');
    res.writeHead(200,{'Content-Type':type}).end(content);
  } catch(e) {
    res.writeHead(e.status || (e.code==='ENOENT'?404:e instanceof SyntaxError?400:500)).end();
  }
});
server.listen(port,process.env.HOST || '127.0.0.1',()=>console.log('Genesis',origin));
for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>{
  clearInterval(timer);
  server.close(()=>worlds.close());
});
