import fs from 'node:fs'
import path from 'node:path'
import {createHash,randomUUID} from 'node:crypto'

const revision=raw=>createHash('sha256').update(raw).digest('hex')
function content(raw,meta){
  const lines=raw.replaceAll('\r\n','\n').split('\n')
  if(lines[0]!=='# '+meta.subject||lines[1]!==''||
     lines[2]!=='Проект: [[Проект — '+meta.project+'|'+meta.project+']]')return null
  let start=3
  if(meta.step&&lines[start++]!=='Этап: [[Проект — '+meta.project+'#'+meta.step+'|'+meta.step+']]')return null
  if(meta.taskId&&!lines[start++]?.startsWith('Задача: [['))return null
  if(lines[start++]!=='')return null
  if(meta.tags&&(lines[start++]!==meta.tags||lines[start++]!==''))return null
  return lines.slice(start).join('\n').replace(/\n$/,'')
}

export const catalog=[
 {name:'Личное',steps:['Планирование','Выполнение','Итоги']},
 {name:'AI',steps:['Теория','Практика','Оценка модели']},
 {name:'AQA',steps:['Подготовка','Автотесты','Отчёт']},
 {name:'Велопоход',finished:true,steps:['Маршрут','Поездка','Итоги']}
]
export function notebooks(root,seeds=catalog){
 for(const project of seeds){
  const card=path.join(root,'Проект — '+project.name+'.md')
  if(!fs.existsSync(card))fs.writeFileSync(card,'# '+project.name+'\n\n'+(project.finished?'Завершён':'В работе')+'\n\n'+project.steps.map(s=>'## '+s).join('\n\n')+'\n',{flag:'wx'})
 }
 function list(){
  return fs.readdirSync(root,{withFileTypes:true}).filter(f=>f.isFile()&&/^Конспект — .+\.md$/.test(f.name)).map(f=>{
   const raw=fs.readFileSync(path.join(root,f.name),'utf8')
   const header=raw.match(/^<!-- (.+) -->\r?\n/)
   if(!header)return null
   try{
    const meta=JSON.parse(header[1]), markdown=raw.slice(header[0].length)
    return {...meta,file:f.name,raw:markdown,body:content(markdown,meta),revision:revision(raw)}
   }
   catch{return null}
  }).filter(Boolean).sort((a,b)=>(b.updated??b.created)-(a.updated??a.created))
 }
 function save(q,data){
  const old=data.books.find(n=>n.file===q.file)
  if(q.file!==undefined&&(!old||old.revision!==q.revision||old.body===null))throw Error('Конфликт')
  const {subject,body,project,step,tags,taskId,key}=q
  const card=data.catalog.find(c=>c.name===project)
  const task=data.tasks.find(t=>t.id===taskId)
  if(!card||step!==''&&!card.steps.includes(step)||taskId!==''&&!task||
    typeof subject!=='string'||!subject.trim()||subject.length>100||/[\r\n]/.test(subject)||
    typeof body!=='string'||!body.trim()||body.length>20000||
    typeof tags!=='string'||tags.length>160||!/^([#\p{L}\p{M}\d_/, -])*$/u.test(tags)||
    !/^[a-f0-9-]{36}$/.test(key))throw Error('Проверьте поля')
  const labels=[...new Set(tags.split(/[, #]+/).filter(Boolean))].map(t=>'#'+t).join(' ')
  const meta={subject:subject.trim(),project,step,tags:labels,taskId,taskTitle:task?.title,created:old?.created??Date.now(),updated:Date.now()}
  const lines=['# '+meta.subject,'','Проект: [[Проект — '+project+'|'+project+']]']
  if(step)lines.push('Этап: [[Проект — '+project+'#'+step+'|'+step+']]')
  if(task)lines.push('Задача: [['+data.projects[task.p]+']] · '+task.title+(task.state==='x'?' (выполнена)':''))
  if(labels)lines.push('',labels)
  const slug=subject.replace(/[^\p{L}\p{N} _-]/gu,'').trim().slice(0,48)
  const filename='Конспект — '+slug+' '+key+'.md'
  const header=JSON.stringify(meta).replaceAll('<','\\u003c').replaceAll('>','\\u003e')
  const target=path.join(root,old?.file??filename)
  const raw='<!-- '+header+' -->\n'+lines.join('\n')+'\n\n'+body+'\n'
  if(!old)return fs.writeFileSync(target,raw,{flag:'wx'})
  const temp=path.join(root,randomUUID()+'.tmp')
  fs.writeFileSync(temp,raw,{flag:'wx'})
  try{
   if(!fs.existsSync(target)||revision(fs.readFileSync(target))!==old.revision)throw Error('Конфликт')
   fs.renameSync(temp,target)
  }finally{if(fs.existsSync(temp))fs.unlinkSync(temp)}
 }
 return {list,save}
}
