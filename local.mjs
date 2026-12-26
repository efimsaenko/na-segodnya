import {createHash} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs'
import {server} from './server.mjs'
import {today} from './demo.mjs'
import worker from './.site-work/dist/server/index.js'
const root='.vault/local/'
mkdirSync(root,{recursive:true})
const hash=s=>createHash('sha256').update(s).digest('hex')
const taskFile=root+'Актуальные задачи.md'
if(!existsSync(taskFile))writeFileSync(taskFile,'# Пример\n1. [ ] Пройти урок ⏳ '+today()+'\n2. [x] Выбрать курс\n',{flag:'wx'})
function replace(file,text){
 writeFileSync(file+'.tmp',text)
 renameSync(file+'.tmp',file)
}
const fileFor=k=>root+(k==='workspace/local'?'workspace.json':'previous.md')
const env={
 DRIVE_MODE:'live',DRIVE_TASK_ID:'local',
 localRead(){
  const text=readFileSync(taskFile,'utf8'),etag=hash(text)
  return {text,etag,version:etag}
 },
 localWrite(text,etag){
  if(this.localRead().etag!==etag)return new Response(null,{status:412})
  replace(taskFile,text)
  return new Response(null)
 },
 BUCKET:{
  get(k){
   if(k==='drive/validated-etag-v1')return {text:()=>'local'}
   const file=fileFor(k)
   if(!existsSync(file))return null
   const raw=readFileSync(file,'utf8')
   return {etag:hash(raw),json:()=>JSON.parse(raw)}
  },
  put(k,text,{onlyIf}={}){
   if(onlyIf&&this.get(k)?.etag!==onlyIf.etagMatches)return null
   replace(fileFor(k),text)
   return true
  }
 }
}
server('.vault',null,req=>worker.fetch(req,env)).listen(4783,'127.0.0.1',()=>console.log('http://127.0.0.1:4783'))
