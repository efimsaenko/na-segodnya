import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {demo,today} from './demo.mjs'
import {testNote} from './drive-test.mjs'
export function server(root,driveDir,workspace){
 const db=demo(root)
 return createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'")
  const host='127.0.0.1:'+req.socket.localPort
  const deny=()=>{res.writeHead(403);res.end()}
  if(req.headers.host!==host||req.headers['sec-fetch-site']==='cross-site')return deny()
  try{
   const url=new URL(req.url,'http://'+host)
   const type={'/icon.svg':'image/svg+xml','/ranks.jpg':'image/jpeg','/apple-touch-icon.png':'image/png','/':'text/html','/app.js':'text/javascript','/app.css':'text/css'}[url.pathname]
   if(type&&req.method==='GET'){
    res.setHeader('Content-Type',type+'; charset=utf-8')
    return res.end(readFileSync(new URL('.'+(url.pathname==='/'?'/index.html':url.pathname),import.meta.url)))
   }
   const drive=url.pathname==='/drive-test'
   if((!drive&&url.pathname!=='/api')||req.headers['x-demo']!=='1')return deny()
   if(workspace&&!drive&&url.searchParams.get('demo')!=='1'){
    if(req.method!=='GET'&&(req.method!=='POST'||req.headers.origin!==url.origin))return deny()
    const result=await workspace(new Request(url,{method:req.method,headers:{'X-Demo':'1',Origin:url.origin,'oai-authenticated-user-id':'local'},...(req.method==='POST'?{body:req,duplex:'half'}:{})}))
    res.writeHead(result.status,{'Content-Type':'application/json'})
    return res.end(await result.text())
   }
   if(drive&&!driveDir){res.writeHead(404);return res.end('{}')}
   res.setHeader('Content-Type','application/json')
   if(drive&&req.method==='GET')return res.end(JSON.stringify(testNote(driveDir)))
   if(req.method==='GET')return res.end(JSON.stringify(db.get(url.searchParams.get('day')??today())))
   if(req.method!=='POST'||req.headers.origin!=='http://'+host)return deny()
   let body=''
   req.setEncoding('utf8')
   for await(const part of req){body+=part;if(body.length>130000)return deny()}
   res.end(JSON.stringify(drive?testNote(driveDir,JSON.parse(body)):db.write(JSON.parse(body))))
  }catch(e){res.writeHead(e.message==='Конфликт'?409:400);res.end('{}')}
 })
}
if(import.meta.main)server('.vault',process.env.OBSIDIAN_TEST_DIR).listen(4782,'127.0.0.1',()=>console.log('Демо http://127.0.0.1:4782'))
