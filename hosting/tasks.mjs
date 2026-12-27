const driveCache=new Map()
const taskLine=/^(\s*(?:[-*+]|\d+[.)])\s+\[)(.)(\]\s+)(.+)$/u
const dateOK=d=>typeof d==='string'&&(d===''||/^20\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d)
const dateTag=(emoji,date)=>date?' '+emoji+' '+date:''
function parseTasks(text){
 const tasks=[]
 let fence=''
 text.split(/\r?\n/).forEach((line,i)=>{
  const mark=line.match(/^\s*(`{3,}|~{3,})/)?.[1]
  if(mark){if(!fence)fence=mark;else if(mark.startsWith(fence))fence='';return}
  const m=!fence&&line.match(taskLine)
  if(!m)return
  const [,prefix,state,space,body]=m
  const dates=['⏳','📅','✅'].map(symbol=>body.match(new RegExp(symbol+' (\\d{4}-\\d\\d-\\d\\d)','u'))?.[1]||'')
  const [plan,due,done]=dates
  const title=body.replace(/[⏳📅✅] \d{4}-\d\d-\d\d/gu,'').trim()
  const locked=state!==' '||/[🔁✅]/u.test(body)||!dates.every(dateOK)||/[⏳📅]/u.test(title)
  tasks.push({id:'line-'+i,p:0,state,project:'Личное',step:'',title,plan,due,done,locked})
 })
 return tasks
}
function changeTask(text,q,today){
 const valid=x=>{if(!x)throw Error('invalid')}
 const {op,plan,due}=q
 if(op==='add'){
  valid(typeof q.text==='string'&&q.text.trim()&&q.text.length<=500&&!/[\r\n⏳📅✅🔁]/u.test(q.text)&&dateOK(plan)&&dateOK(due))
  const nl=text.includes('\r\n')?'\r\n':'\n'
  return text+(text&&!text.endsWith('\n')?nl:'')+'- [ ] '+q.text.trim()+dateTag('⏳',plan)+dateTag('📅',due)+nl
 }
 const task=parseTasks(text).find(t=>t.id===q.id)
 valid(task&&(op==='reopen'?task.state==='x'&&!/[🔁✅]/u.test(task.title):!task.locked&&['move','close'].includes(op)))
 const lines=text.split('\n'),index=Number(task.id.slice(5))
 let line=lines[index]
 const append=tag=>line.replace(/([ \t]+\^[\w-]+)?[ \t]*\r?$/,tail=>tag+tail)
 if(op==='reopen'){
  line=line.replace(/^(\s*(?:[-*+]|\d+[.)])\s+)\[x\]/,'$1[ ]').replace(/ ?✅ \d{4}-\d\d-\d\d/u,'')
 }else if(op==='close'){
  line=line.replace(/^(\s*(?:[-*+]|\d+[.)])\s+)\[ \]/,'$1[x]')
  line=append(dateTag('✅',today))
 }else{
  valid(dateOK(plan))
  line=task.plan?line.replace(/ ?⏳ \d{4}-\d\d-\d\d/u,dateTag('⏳',plan)):append(dateTag('⏳',plan))
 }
 lines[index]=line
 return lines.join('\n')
}
const hashText=s=>createHash('sha256').update(s).digest('hex')
async function driveTasks(req,env){
 const url=new URL(req.url),post=req.method==='POST'
 const probe=env.DRIVE_MODE==='test'
 const fileId=probe?env.DRIVE_TEST_ID:env.DRIVE_TASK_ID
 const local=typeof env.localRead==='function'
 const taskId=fileId
 const token=local?null:await googleToken(env)
 const auth={Authorization:'Bearer '+token}
 const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Moscow'})
 const q=post?await req.json():null
 const day=q?.day||url.searchParams.get('day')||today
 if(!dateOK(day))return reply({},400)
 const sources=probe?[]:JSON.parse(env.DRIVE_SOURCES||'[]')
 const individual=!probe&&!!env.DRIVE_NOTES_ROOT
 const inventory=individual||sources.length?await driveIndex(auth):new Map()
 async function read(v,fileId=taskId,fresh=false){
  const checksum=inventory.get(fileId)?.md5Checksum
  const cachedFile=driveCache.get(fileId)
  if(!fresh&&checksum&&cachedFile?.checksum===checksum&&cachedFile.v===v)return cachedFile
  if(local)return env.localRead()
  const version=v.split('-')[0]
  const [meta,res]=await Promise.all([fetch(google+'/drive/v2/files/'+encodeURIComponent(fileId)+'?fields=etag,md5Checksum,version',{headers:auth,cache:'no-store',redirect:'error'}),
   fetch(google+'/drive/'+version+'/files/'+encodeURIComponent(fileId)+'?alt=media',{headers:auth,cache:'no-store',redirect:'error'})])
  if(!meta.ok)throw Error('metadata')
  const info=await meta.json()
  if(!res.ok){if(res.status===401)cached=null;throw Error('read')}
  const bytes=await res.arrayBuffer()
  if(bytes.byteLength>512000)throw Error('size')
  const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)
  if(info.md5Checksum!==createHash('md5').update(new Uint8Array(bytes)).digest('hex'))throw Error('metadata changed')
  const record={text,version:hashText(text),etag:info.etag,v,checksum:info.md5Checksum}
  if(inventory.size){
   if(driveCache.size>=128)driveCache.delete(driveCache.keys().next().value)
   driveCache.set(fileId,record)
  }
  return record
 }
 async function patch(current,text,etag,fileId=taskId){
  if(local)return env.localWrite(text,etag)
  const [v,mode]=current.v.split('-')
  const boundary='drive_'+randomUUID()
  const multipart=mode==='multi'
  const type=multipart?'multipart/related; boundary='+boundary:'text/markdown'
  const body=multipart?['--'+boundary,'Content-Type: application/json; charset=UTF-8','','{}','--'+boundary,'Content-Type: text/markdown; charset=UTF-8','',text,'--'+boundary+'--',''].join('\r\n'):text
  return fetch(google+'/upload/drive/'+v+'/files/'+encodeURIComponent(fileId)+'?uploadType='+(multipart?'multipart':'media')+'&fields=id',{
   method:v==='v2'&&mode!=='patch'?'PUT':'PATCH',headers:{...auth,'Content-Type':type,'If-Match':etag},body,redirect:'error'
  })
 }
 const gate='drive/validated-etag-v1'
 const key='workspace/'+fileId
 let [verified,obj]=await Promise.all([env.BUCKET.get(gate),env.BUCKET.get(key)])
 const mode=verified?await verified.text():'v3'
 let state=obj?await obj.json():{files:[],links:{}}
 const ids=!probe&&env.DRIVE_PROJECTS_ID&&env.DRIVE_BOOKS_ID?[env.DRIVE_PROJECTS_ID,env.DRIVE_BOOKS_ID]:[]
 if(individual)ids.splice(1)
 const vault=individual?noteWorkspace(env,inventory,auth,read,patch,mode):null
 const [documents,pages,notes,daily]=await Promise.all([
  Promise.all([fileId,...sources.map(s=>s.id)].map(id=>read(mode,id))),
  Promise.all(ids.map(id=>read(mode,id))),vault?vault.load():[],individual&&env.DRIVE_DAILY_ID?dailyStore(env,inventory,auth,mode,read,patch,today):null
 ])
 let current=documents[0]
 const initial=pages.length&&!state.migrated&&pages.every((p,i)=>p.text.trimEnd()===headings[i])

 if(pages.length&&!initial){
  try{state=decodePages(pages.map(p=>p.text))}catch{return reply({error:'format'},422)}
 }
 const version=()=>hashText((daily?.version||'')+(vault?.version()||'')+documents.slice(1).map(d=>d.version).join()+current.version+(pages.length?pages.map(p=>p.version).join():JSON.stringify(state)))
 async function persist(changes){
  for(const [i,text] of changes.entries()){
   const page=pages[i]
   if(!page||page.text===text)continue
   if(!page.etag||Buffer.byteLength(text)>512000)throw Error('page')
   await env.BUCKET.put('drive/previous-'+ids[i],page.text)
   const result=await patch(page,text,page.etag,ids[i])
   if(result.status===412)return false
   if(!result.ok)throw Error('save')
   pages[i]=await read(page.v,ids[i],true)
   if(pages[i].text!==text)return false
  }
  return true
 }
 if(post&&probe&&!verified){
  const report=[]
  const original=current.version
  if(q.version!==version())return reply({},409)
  for(const v of ['v2-multi','v2','v2-patch','v3-multi']){
   current=await read(v)
   if(!current.etag||current.version!==original)break
   const ok=await patch(current,current.text,current.etag)
   report.push(v,ok.status)
   if(!ok.ok)continue
   const after=await read(v)
   if(after.version!==original)return reply({},409)
   if(after.etag===current.etag){report.push('same');continue}
   const stale=await patch(after,after.text,current.etag)
   report.push(stale.status)
   if(stale.status!==412)continue
   const check=await read(v)
   if(check.version!==current.version||check.etag!==after.etag)return reply({},409)
   await env.BUCKET.put(gate,v)
   verified=true
   current=check
   break
  }
  if(!verified)return reply({error:'etag',report},428)
 }
 const writable=!!verified&&!!current.etag&&env.DRIVE_MODE!=='read'
 const files=new Map([...state.files,...notes])
 const {notebooks,projectStore,deriveProgress}=openVault(files)
 const seeds=[...new Set(['Личное','Обучение',...sources.map(s=>s.project),...(vault?vault.folders.values():[])])].map(name=>({name,steps:sources.filter(s=>s.project===name&&s.step).map(s=>s.step)}))
 const books=notebooks('.',seeds),cards=projectStore('.',seeds)
 if(initial&&writable&&!post){
  if(!await persist(encodePages(files,state.links)))return reply({},409)
  const onlyIf=obj?{etagMatches:obj.etag}:{etagDoesNotMatch:'*'}
  await env.BUCKET.put(key,JSON.stringify({...state,migrated:true}),{onlyIf})
 }
 const before=encodePages(files,state.links)
 function collect(index=-1,next=''){
  return documents.flatMap((doc,p)=>{
   const src=sources[p-1]
   return parseTasks(index===p?next:p===0?current.text:doc.text).map(t=>({...t,p,project:src?.project||t.project,step:src?.step||'',study:!!src?.study}))
  })
 }
 function snapshot(){
  const catalog=cards.list(),tasks=collect()
  const counts=new Map()
  for(const t of tasks){
   t.line=t.id
   const block=t.title.match(/\s+\^([\w-]+)$/)
   t.id=hashText((t.p?sources[t.p-1].id+':':'')+(block?'block:'+block[1]:'text:'+t.title))
   if(block)t.title=t.title.slice(0,block.index)
   counts.set(t.id,(counts.get(t.id)||0)+1)
  }
  for(const t of tasks){
   t.assignable=counts.get(t.id)===1
   if(!t.assignable)t.id=t.p+'-'+t.line
   const link=state.links[t.id]
   if(link&&catalog.some(c=>c.name===link.project)){t.project=link.project;t.step=link.step}
   t.reopenable=t.state==='x'&&!/[🔁✅]/u.test(t.title)
  }
  deriveProgress(catalog,tasks)
  return {tasks,catalog,books:books.list().map(n=>({...n,path:vault?.path(n.file)})),projects:['Актуальные задачи',...sources.map(s=>s.name)],sections:[],notes:[]}
 }
 if(post){
  if(!writable)return reply({},428)
  if(q.version!==version())return reply({},409)
  const data=snapshot()
  const task=data.tasks.find(t=>t.id===q.id)
  const index=task?.p||0,sourceId=index?sources[index-1].id:fileId
  const doc=index?documents[index]:current
  let next=doc.text
  try{
   if(q.op==='routine'&&daily){
    const status=await daily.write(q)
    if(status!==200)return reply({},status)
   }else if(q.op==='book'){
    if(q.taskId&&!data.tasks.find(t=>t.id===q.taskId)?.assignable)throw Error()
    books.save(q,data)
   }else if(['project','stage','toggle'].includes(q.op)){
    const old=data.catalog.find(c=>c.name===q.project)?.steps[q.index]
    cards.update(q,{...data,projects:[]},[])
    if(q.op==='stage'&&old)for(const link of Object.values(state.links)){
     if(link.project===q.project&&link.step===old)link.step=q.text
    }
   }else{
    const block='ns-'+randomUUID()
    if(['assign','add','move'].includes(q.op)){
     const card=data.catalog[q.p]
     if(!card||q.step&&!card.steps.includes(q.step))throw Error()
     if(q.op==='add'||task?.assignable){
      const id=q.op==='add'?hashText('block:'+block):task.id
      state.links[id]={project:card.name,step:q.step||''}
     }else if(q.op!=='move'||q.p!==0||q.step)throw Error()
    }
    if(q.op!=='assign'){
     next=changeTask(doc.text,{...q,id:task?.line},today)
     if(q.op==='add'){
      if(!parseTasks(next).some(t=>t.id==='line-'+(next.split('\n').length-2)))throw Error()
      next=next.replace(/(\r?\n)$/,' ^'+block+'$1')
     }
    }
   }
  }catch(e){return reply({},e.message==='Конфликт'?409:400)}
  if(pages.length){
   state.migrated=true
   const preview=collect(index,next)
   for(const t of preview){
    const block=t.title.match(/\s+\^([\w-]+)$/)
    const link=state.links[hashText((t.p?sources[t.p-1].id+':':'')+(block?'block:'+block[1]:'text:'+t.title))]
    if(link)Object.assign(t,link)
   }
   for(const c of deriveProgress(cards.list(),preview)){
    const name='Проект — '+c.name+'.md'
    files.set(name,['# '+c.name,c.finished?'Завершён':'В работе',...c.steps.map((v,i)=>'## '+v+'\n- ['+(c.done[i]?'x':' ')+'] Этап выполнен')].join('\n\n')+'\n')
   }
  }
  state.files=[...files].filter(([name])=>!individual||name.startsWith('Проект — '))
  if(next.length>doc.text.length&&Buffer.byteLength(next)>512000)return reply({},413)
  const onlyIf=obj?{etagMatches:obj.etag}:{etagDoesNotMatch:'*'}
  if(!await env.BUCKET.put(key,JSON.stringify(state),{onlyIf}))return reply({},409)
  if(vault){
   if(q.op==='project')await vault.ensure(q.text)
   if(['book','stage'].includes(q.op)){
    const status=await vault.save(files)
    if(status!==200)return reply({},status)
   }
  }
  if(pages.length){
   const after=encodePages(files,state.links)
   if(!await persist(after.slice(0,pages.length).map((v,i)=>v===before[i]?pages[i].text:v)))return reply({},409)
  }
  if(next!==doc.text){
   if(!doc.etag)return reply({},428)
   await env.BUCKET.put('drive/previous-'+sourceId,doc.text)
   const result=await patch(doc,next,doc.etag,sourceId)
   if(result.status===412)return reply({},409)
   if(!result.ok)throw Error('write')
   documents[index]=await read(doc.v,sourceId,true)
   current=documents[0]
   if(documents[index].text!==next)return reply({},409)
  }
 }
 return reply({live:true,routine:daily?.data,individual,synced:!!pages.length,local,probe,writable:writable||probe,verified:!!verified,version:version(),day,today,...snapshot()})
}

