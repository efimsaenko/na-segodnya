import fs from 'node:fs'
import path from 'node:path'
import {randomUUID,createHash} from 'node:crypto'

const valid=name=>typeof name==='string'&&name===name.trim()&&/^[\p{L}\p{M}\p{N} ()_.,!+—-]{1,70}$/u.test(name)
const same=(a,b)=>a.toLowerCase()===b.toLowerCase()
const hash=s=>createHash('sha256').update(s).digest('hex')
const card=name=>'Проект — '+name+'.md'
function complete(c){
 return (c.steps.length>0||c.total>0)&&c.done.every(Boolean)&&c.completed===c.total
}
export function deriveProgress(catalog,tasks){
 const changed=[]
 for(const c of catalog){
  const all=tasks.filter(t=>t.project===c.name)
  c.total=all.length
  c.completed=all.filter(t=>t.state==='x').length
  const before=c.done.slice()
  c.steps.forEach((step,i)=>{
   const list=all.filter(t=>t.step===step)
   if(list.length)c.done[i]=list.every(t=>t.state==='x')
  })
  const finished=complete(c)
  if(!c.locked&&(c.finished!==finished||before.some((d,i)=>d!==c.done[i])))changed.push(c)
  c.finished=finished
 }
 return changed
}
function parse(name,raw){
 const lines=raw.replaceAll('\r\n','\n').trimEnd().split('\n\n')
 const heading=lines.shift(),status=lines.shift(),finished=status==='Завершён'
 const steps=[],done=[]
 let locked=heading!=='# '+name||(!finished&&status!=='В работе')
 for(const block of lines){
  const m=block.match(/^## (.+?)(?:\n- \[([ x])\] Этап выполнен)?$/)
  if(!m||!valid(m[1])){locked=true;continue}
  steps.push(m[1])
  done.push(m[2]?m[2]==='x':finished)
 }
 return {name,steps,done,finished,locked,revision:hash(raw)}
}
function format(c){
 return ['# '+c.name,complete(c)?'Завершён':'В работе',
  ...c.steps.map((s,i)=>'## '+s+'\n- ['+(c.done[i]?'x':' ')+'] Этап выполнен')].join('\n\n')+'\n'
}
export function projectStore(root,seeds){
 const file=name=>path.join(root,card(name))
 function list(){
  const names=fs.readdirSync(root,{withFileTypes:true}).filter(f=>f.isFile()&&f.name.startsWith('Проект — ')&&f.name.endsWith('.md')).map(f=>f.name.slice(9,-3)).filter(valid)
  const order=seeds.map(s=>s.name)
  const extra=names.filter(n=>!order.includes(n)).sort((a,b)=>a.localeCompare(b,'ru'))
  return [...order,...extra].map(name=>parse(name,fs.readFileSync(file(name),'utf8')))
 }
 function update(q,data,sources){
  const {op,text,project,index}=q
  const c=data.catalog.find(c=>c.name===project)
  if(op==='project'){
   if(!valid(text)||data.catalog.some(a=>same(a.name,text)))throw Error('Название')
   fs.writeFileSync(file(text),format({name:text,steps:[],done:[]}),{flag:'wx'})
   return
  }
  if(!c||c.locked)throw Error('Конфликт')
  const changes=[]
  if(op==='toggle'){
   if(!Number.isInteger(index)||!c.steps[index])throw Error('Этап')
   if(data.tasks.some(t=>t.project===project&&t.step===c.steps[index]))throw Error('Автоматический статус')
   c.done[index]=!c.done[index]
  }else{
   if(!valid(text)||c.steps.some((s,i)=>i!==index&&same(s,text)))throw Error('Название')
   if(index===-1){
    c.steps.push(text)
    c.done.push(false)
   }else{
    if(!Number.isInteger(index)||!c.steps[index])throw Error('Этап')
    const old=c.steps[index]
    data.projects.forEach((source,p)=>{
     const linked=data.tasks.filter(t=>t.p===p&&t.project===project&&t.step===old)
     if(!linked.length)return
     const raw=sources[p],lines=raw.split('\n')
     const before=' [[Проект — '+project+'#'+old+']]'
     for(const task of linked){
      const i=Number(task.id.split('-')[1])
      const pos=lines[i].lastIndexOf(before)
      if(pos<0)throw Error('Конфликт')
      lines[i]=lines[i].slice(0,pos)+' [[Проект — '+project+'#'+text+']]'+lines[i].slice(pos+before.length)
     }
     changes.push({target:path.join(root,source+'.md'),raw,next:lines.join('\n')})
    })
    for(const n of data.books.filter(n=>n.project===project&&n.step===old)){
     if(n.body===null)throw Error('Конфликт')
     const target=path.join(root,n.file)
     const raw=fs.readFileSync(target,'utf8')
     if(hash(raw)!==n.revision)throw Error('Конфликт')
     const header=raw.match(/^<!-- (.+) -->/)
     const meta={...JSON.parse(header[1]),step:text}
     const next=raw.replace(header[0],()=>'<!-- '+JSON.stringify(meta).replaceAll('<','\\u003c').replaceAll('>','\\u003e')+' -->')
      .replace('Этап: [[Проект — '+project+'#'+old+'|'+old+']]','Этап: [[Проект — '+project+'#'+text+'|'+text+']]')
     changes.push({target,raw,next})
    }
    c.steps[index]=text
   }
  }
  const raw=fs.readFileSync(file(project),'utf8')
  if(hash(raw)!==c.revision)throw Error('Конфликт')
  changes.push({target:file(project),raw,next:format(c)})
  commit(changes)
 }
 function saveTasks(source,raw,next,changed){
  const changes=[{target:path.join(root,source+'.md'),raw,next}]
  for(const c of changed){
   const target=file(c.name),old=fs.readFileSync(target,'utf8')
   if(hash(old)!==c.revision)throw Error('Конфликт')
   changes.push({target,raw:old,next:format(c)})
  }
  commit(changes)
 }
 function commit(changes){
  const applied=[]
  try{
   for(const change of changes){
    replace(change.target,change.raw,change.next)
    applied.push(change)
   }
  }catch(error){
   for(const change of applied.reverse())replace(change.target,change.next,change.raw)
   throw error
  }
 }
 function replace(target,expected,next){
  const temp=path.join(root,randomUUID()+'.tmp')
  fs.writeFileSync(temp,next,{flag:'wx'})
  try{
   if(fs.readFileSync(target,'utf8')!==expected)throw Error('Конфликт')
   fs.renameSync(temp,target)
  }finally{if(fs.existsSync(temp))fs.unlinkSync(temp)}
 }
 return {list,update,saveTasks}
}
