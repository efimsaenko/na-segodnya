import {catalog as seedsCatalog,notebooks} from './notebooks.mjs'
import {projectStore,deriveProgress} from './projects.mjs'
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
export const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Moscow'})
export const shift=(d,n)=>new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10)
const valid=d=>typeof d==='string' && /^20\d\d-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) && shift(d,0)===d
const projects=['Актуальные задачи','AI','AQA'], sections=['Работа','Обучение','Рутина']
const template=sections.map(s=>'## '+s+'\n').join('\n')
export function demo(root){
 fs.mkdirSync(root,{recursive:true})
 const file=k=>path.join(root,k+'.md')
 const now=today()
 const seeds=[
  '- [ ] Забрать книгу из библиотеки ⏳ '+now+' 📅 '+shift(now,2)+'\n- [x] Полить базилик ⏳ '+now+' ✅ '+now+'\n- [ ] Выбрать веломаршрут\n- [/] Собрать альбом ⏳ '+shift(now,1)+'\n- [?] Ответ из мастерской 📅 '+shift(now,-1),
  '- [ ] Разобрать [[Метрики]] #курс ⏳ '+now+' 📅 '+shift(now,5),
  '- [ ] Повторить тесты 🔁 every week ⏳ '+shift(now,1)]
 projects.forEach((p,i)=>{if(!fs.existsSync(file(p))) fs.writeFileSync(file(p),seeds[i]+'\n',{flag:'wx'})})
 const books=notebooks(root)
 const cards=projectStore(root,seedsCatalog)
 const projectLink=/ \[\[Проект — ([^#\]]+)(?:#([^\]]+))?\]\]$/u
 function taskLink(card,step,implicit){
  if(step!==''&&!card.steps.includes(step))throw Error('Этап')
  return implicit&&!step?'':' [[Проект — '+card.name+(step?'#'+step:'')+']]'
 }
 const seen=new Map()
 function read(day,override){
  if(!valid(day)) throw Error('Проверьте дату')
  const sources=[...projects,day].map(k=>fs.existsSync(file(k))?fs.readFileSync(file(k),'utf8'):'')
  const catalog=cards.list()
  const version=createHash('sha256').update(JSON.stringify([sources,catalog])).digest('hex')
  if(override)sources[override.index]=override.src
  const tasks=[],notes=['','','']
  sources.forEach((src,p)=>{
   let section=-1
   src.split(/\r?\n/).forEach((line,i)=>{
    if(p===3){
     if(/^#{1,2} /.test(line)) section=sections.indexOf(line.slice(3))
     else if(section>=0) notes[section]+=line+'\n'
     return
    }
    const match=line.match(/^- \[(.)\] (.+)$/u)
    if(!match)return
    const [,state,title]=match
    const plan=line.match(/⏳ (\d{4}-\d\d-\d\d)/)?.[1]||''
    const due=line.match(/📅 (\d{4}-\d\d-\d\d)/)?.[1]||''
    const done=line.match(/✅ (\d{4}-\d\d-\d\d)/)?.[1]||''
    const clean=title.replace(/[⏳📅✅] \d{4}-\d\d-\d\d/gu,'').trim()
    const ref=clean.match(projectLink)
    const card=catalog.find(c=>c.name===ref?.[1])
    const project=card?.name??catalog[p].name
    const step=card?.steps.includes(ref?.[2])?ref[2]:''
    tasks.push({id:p+'-'+i,p,project,step,state,plan,due,done,title:card?clean.replace(projectLink,''):clean,
     reopenable:state==='x'&&!line.includes('🔁')&&line.split('⏳').length<=2&&!line.replace(/ ✅ \d{4}-\d\d-\d\d/u,'').includes('✅'),
     assignable:[' ','x','/','?'].includes(state)&&!line.includes('🔁')&&line.split('⏳').length<=2,
     locked:state!==' '||/[🔁✅]/u.test(line)||line.split('⏳').length>2})
   })
  })
  const changed=deriveProgress(catalog,tasks)
  return {sources,changed,data:{version,tasks,notes,catalog,books:books.list(),projects,sections,today:today(),day}}
 }
 function write(q){
  const {day,version,op,text,plan,due,p,id,key}=q
  if(typeof key!=='string'||key.length>64||!key) throw Error('Нет ключа')
  const signature=JSON.stringify(q)
  if(seen.has(key)){
   if(seen.get(key)!==signature) throw Error('Ключ уже использован')
   return read(day).data
  }
  const {sources,data}=read(day)
  if(data.version!==version) throw Error('Конфликт')
  const check=x=>{if(!x)throw Error('Проверьте поля')}
  if(['project','stage','toggle'].includes(op)){
   cards.update(q,data,sources)
   seen.set(key,signature)
   return read(day).data
  }
  if(op==='book'){
   books.save(q,data)
   seen.set(key,signature)
   return read(day).data
  }
  check(plan===''||valid(plan))
  let target,src
  if(op==='add'||op==='note'){
   check(typeof text==='string'&&text.trim()&&text.length<=500&&!/[\r\n]/.test(text)&&Number.isInteger(p)&&p>=0&&p<(op==='add'?data.catalog.length:3))
   if(op==='add'){
    check(!/[⏳📅✅🔁]/u.test(text)&&(due===''||valid(due)))
    const source=p<3?p:0
    target=projects[source]
    src=sources[source]
    const link=taskLink(data.catalog[p],q.step??'',p<3)
    const nl=src.includes('\r\n')?'\r\n':'\n'
    src+=(src&&!src.endsWith('\n')?nl:'')+'- [ ] '+text.trim()+link+(plan?' ⏳ '+plan:'')+(due?' 📅 '+due:'')+nl
   }else{
    target=day
    src=sources[3]||template
    const hits=[...src.matchAll(new RegExp('^## '+sections[p]+'(?=\\r?$)','gm'))]
    check(hits.length===1)
    const pos=hits[0].index+hits[0][0].length
    src=src.slice(0,pos)+(src.includes('\r\n')?'\r\n':'\n')+'- '+text.trim()+src.slice(pos)
   }
  }else{
   const t=data.tasks.find(x=>x.id===id)
   check(t&&(op==='reopen'?t.reopenable:op==='assign'?t.assignable:!t.locked&&['move','close'].includes(op)))
   target=projects[t.p]
   const lines=sources[t.p].split('\n'), i=Number(id.split('-')[1])
   const tag=plan?'⏳ '+plan:''
   const append=s=>lines[i].replace(/\r?$/,end=>s+end)
   lines[i]=op==='reopen'?lines[i].replace('- [x]','- [ ]').replace(/ ✅ \d{4}-\d\d-\d\d/u,''):
    op==='assign'?lines[i]:op==='close'?append(' ✅ '+today()).replace('- [ ]','- [x]'):
    t.plan?lines[i].replace('⏳ '+t.plan,tag):append(tag?' '+tag:'')
   if(op==='assign'||op==='move'&&p!==undefined){
    check(Number.isInteger(p)&&p>=0&&p<data.catalog.length)
    const changed=data.catalog[p].name!==t.project
    const step=q.step??(changed?'':t.step)
    if(changed||step!==t.step){
     const link=taskLink(data.catalog[p],step,p===t.p)
     lines[i]=lines[i].replace(/ \[\[Проект — [^\]]+\]\](?=(?:\s*(?:⏳|📅|✅) \d{4}-\d\d-\d\d)*\s*$)/u,'')
      .replace(/((?:\s*(?:⏳|📅|✅) \d{4}-\d\d-\d\d)*\s*)$/u,tail=>link+tail)
    }
   }
   src=lines.join('\n')
  }
  const index=projects.indexOf(target)
  if(index>=0){
   const preview=read(day,{index,src})
   if(preview.data.version!==version)throw Error('Конфликт')
   cards.saveTasks(target,sources[index],src,preview.changed)
  }else{
   const temp=file(target)+'.tmp'
   fs.writeFileSync(temp,src)
   if(read(day).data.version!==version)throw Error('Конфликт')
   fs.renameSync(temp,file(target))
  }
  seen.set(key,signature)
  return read(day).data
 }
 return {get:d=>read(d).data,write}
}
