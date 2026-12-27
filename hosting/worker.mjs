import {createHash,randomUUID} from 'node:crypto'
const assets=/* ASSETS */{}
const path={join:(_,name)=>name}
function openVault(files){
 const fs={
  mkdirSync(){},
  existsSync:name=>files.has(name),
  readFileSync(name){if(!files.has(name))throw Error('Missing file');return files.get(name)},
  writeFileSync(name,value,opts){
   if(opts?.flag==='wx'&&files.has(name))throw Error('Конфликт')
   files.set(name,value)
  },
  readdirSync:()=>Array.from(files.keys(),name=>({name,isFile:()=>true})),
  renameSync(from,to){files.set(to,fs.readFileSync(from));files.delete(from)},
  unlinkSync:name=>files.delete(name)
 }
 /* ADAPTER */
 return {get db(){return demo('.')},today,notebooks,projectStore,deriveProgress}
}
const headers={'Cache-Control':'private, no-store','Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; base-uri 'none'"}
const reply=(data,status=200)=>Response.json(data,{status,headers})
export default {async fetch(req,env){
 const user=req.headers.get('oai-authenticated-user-id')
 if(!user)return reply({},403)
 const url=new URL(req.url)
 if(req.method==='GET'&&Object.hasOwn(assets,url.pathname)){
  const mime={'/icon.svg':'image/svg+xml','/ranks.jpg':'image/jpeg','/apple-touch-icon.png':'image/png','/':'text/html','/app.js':'text/javascript','/app.css':'text/css'}[url.pathname]
  return new Response((mime==='image/png'||mime==='image/jpeg')?Buffer.from(assets[url.pathname],'base64'):assets[url.pathname],{headers:{...headers,'Content-Type':mime+'; charset=utf-8'}})
 }
 if(url.pathname==='/drive-test'){
  try{return await cloudNote(req,env)}
  catch{return reply({},502)}
 }
 const post=req.method==='POST'
 if(url.pathname!=='/api'||req.headers.get('X-Demo')!=='1'||(post?req.headers.get('Origin')!==url.origin:req.method!=='GET'))return reply({},403)
 if(env.DRIVE_MODE&&url.searchParams.get('demo')!=='1'){
  try{return await driveTasks(req,env)}catch{return reply({},502)}
 }
 const key='demo/'+encodeURIComponent(user)+'.json'
 const object=await env.BUCKET.get(key)
 const state=object?await object.json():{files:[],requests:[]}
 const files=new Map(state.files)
 const {db,today}=openVault(files)
 let result
 try{
  if(post){
   const raw=await req.text()
   if(raw.length>130000)return reply({},413)
   const q=JSON.parse(raw)
   const signature=createHash('sha256').update(raw).digest('hex')
   const previous=state.requests.find(([id])=>id===q.key)
   if(previous)return previous[1]===signature?reply(db.get(q.day)):reply({},409)
   result=db.write(q)
   state.requests=[...state.requests.slice(-199),[q.key,signature]]
  }else result=db.get(url.searchParams.get('day')??today())
 }catch(e){return reply({},e.message==='Конфликт'?409:400)}
 if(post||!object){
  state.files=[...files]
  const onlyIf=object?{etagMatches:object.etag}:{etagDoesNotMatch:'*'}
  if(!await env.BUCKET.put(key,JSON.stringify(state),{onlyIf})){
   if(!post&&!object)return this.fetch(req,env)
   return reply({},409)
  }
 }
 return reply(result)
}}


