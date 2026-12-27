(()=>{

const randomUUID=()=>crypto.randomUUID()
// Local version comparisons only. The demo never sends file contents to a server.
const createHash=()=>({update:value=>({digest:()=>value})})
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
 const {catalog,notebooks}=(()=>{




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

const catalog=[
 {name:'Личное',steps:['Планирование','Выполнение','Итоги']},
 {name:'AI',steps:['Теория','Практика','Оценка модели']},
 {name:'AQA',steps:['Подготовка','Автотесты','Отчёт']},
 {name:'Велопоход',finished:true,steps:['Маршрут','Поездка','Итоги']}
]
function notebooks(root,seeds=catalog){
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

return {catalog,notebooks}})()
const seedsCatalog=catalog
const {deriveProgress,projectStore}=(()=>{




const valid=name=>typeof name==='string'&&name===name.trim()&&/^[\p{L}\p{M}\p{N} ()_.,!+—-]{1,70}$/u.test(name)
const same=(a,b)=>a.toLowerCase()===b.toLowerCase()
const hash=s=>createHash('sha256').update(s).digest('hex')
const card=name=>'Проект — '+name+'.md'
function complete(c){
 return (c.steps.length>0||c.total>0)&&c.done.every(Boolean)&&c.completed===c.total
}
function deriveProgress(catalog,tasks){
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
function projectStore(root,seeds){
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

return {deriveProgress,projectStore}})()
const {demo,today}=(()=>{





const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Moscow'})
const shift=(d,n)=>new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10)
const valid=d=>typeof d==='string' && /^20\d\d-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) && shift(d,0)===d
const projects=['Актуальные задачи','AI','AQA'], sections=['Работа','Обучение','Рутина']
const template=sections.map(s=>'## '+s+'\n').join('\n')
function demo(root){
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

return {demo,today}})()

 return {get db(){return demo('.')},today,notebooks,projectStore,deriveProgress}
}

async function fetch(uri,opts){
 const params=new URL(uri,location.href).searchParams
 const files=new Map(JSON.parse(localStorage.todayDemo||'[]'))
 const {db,today}=openVault(files)
 try{
  const result=opts.method==='POST'?db.write(JSON.parse(opts.body)):db.get(params.get('day')||today())
  localStorage.todayDemo=JSON.stringify([...files])
  return Response.json(result)
 }catch(e){return Response.json({},{status:e.message==='Конфликт'?409:400})}
}

const $=s=>document.querySelector(s), el=id=>$('#'+id)
const demoMode=new URLSearchParams(location.search).get('demo')==='1'
const api=day=>'/api?'+new URLSearchParams({...(day?{day}:{}),demo:demoMode?'1':'0'})
const theme=el('theme'), modal=$('dialog'), form=$('form')
theme.value=localStorage.theme==='dark'?'dark':'light'
function colors(){document.documentElement.classList.toggle('dark',theme.value==='dark')}
theme.onchange=()=>{localStorage.theme=theme.value;colors()}
colors()
let page='daily',db,home=false,range=0,busy=false,edit
const shift=(d,n)=>new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10)
const fmt=(d,options={day:'numeric',month:'short'})=>new Date(d).toLocaleDateString('ru',{...options,timeZone:'UTC'})
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const options=list=>list.map(x=>'<option>'+x+'</option>').join('')
let archived=false
const filters=['Все','Сегодня','Завтра','7 дней','30 дней','В работе','Ожидание','Без даты','Просрочено']
function render(){
 showRank()
 const {today,day,tasks,sections,projects,notes}=db
 el('add').disabled=!!db.live&&!db.writable
 el('newBook').classList.toggle('primary',page==='library')
 el('opened').ariaPressed=!archived
 el('completed').ariaPressed=archived
 const extra=page==='projects'||page==='settings'||page==='library'
 $('h1').textContent=page==='daily'?fmt(day,{day:'numeric',month:'long'}):page==='settings'?'Личный кабинет':el(page).textContent
 document.querySelectorAll('nav button').forEach(b=>b.ariaPressed=b.id===page)
 el('hero').classList.toggle('plain',extra)
 el('prefs').hidden=page!=='settings'
 el('shelf').hidden=page!=='library'
 el('workspace').hidden=page!=='projects'
 if(page!=='projects')el('workspace').replaceChildren()
 el('actions').hidden=page==='settings'||page==='projects'
 el('add').hidden=extra
 el('results').hidden=extra
 renderRoutine()
 el('newBook').textContent=extra?'＋ Новый конспект':'＋ Конспект'
 if(db.catalog!==lastCatalog){setupDefaults();lastCatalog=db.catalog}
 if(page==='library')showBooks()
 el('dates').hidden=el('week').hidden=home||extra
 el('filters').hidden=!home
 el('date').value=day
 el('now').ariaPressed=day===today
 el('next').ariaPressed=day===shift(today,1)
 el('week').innerHTML=Array.from({length:7},(_,i)=>{
  const d=shift(day,i-((new Date(day).getUTCDay()+6)%7))
  const count=tasks.filter(t=>t.plan===d&&t.state!=='x').length
  return '<button data-day="'+d+'" aria-pressed="'+(day===d)+'">'+fmt(d,{weekday:'short'})+'<b>'+Number(d.slice(-2))+'</b><small>'+ (count||'·')+'</small></button>'
 }).join('')
 const filter=el('project').value
 el('project').innerHTML=options(['Все проекты',...projectNames()])
 if(projectNames().includes(filter))el('project').value=filter
 if(page==='projects')projectView(row)
 if(extra){el('results').replaceChildren();return}
 el('ranges').innerHTML=(archived?['За всё время','За неделю']:filters).map((x,i)=>'<button data-range="'+i+'" aria-pressed="'+(range===i)+'">'+x+'</button>').join('')
 const selected=tasks.filter(t=>{
  if((t.state==='x')!==(home&&archived))return false
  if(!home)return t.plan===day||!t.plan&&t.due===day
  const p=el('project').selectedIndex
  if(p&&t.project!==el('project').value||!t.title.toLowerCase().includes(el('query').value.toLowerCase()))return false
  if(archived)return !range||t.done>=shift(today,-6)&&t.done<=today
  const date=t.plan||t.due
  return [true,date===today,date===shift(today,1),date>=today&&date<shift(today,7),date>=today&&date<shift(today,30),t.state==='/',t.state==='?',!t.plan,t.state!=='x'&&!!t.due&&t.due<today][range]
 }).sort((a,b)=>home&&archived?(b.done||'').localeCompare(a.done||''):(a.plan||a.due||'z').localeCompare(b.plan||b.due||'z'))
 function row(t){
  const count=db.books.filter(n=>!isTemplate(n)&&linked(n,t)).length
  const related=count?'<button class="linkBook" data-related="'+t.id+'">Открыть ('+count+')</button>':''
  const assign=t.assignable?'<button class="linkBook" data-assign="'+t.id+'">'+(t.step?'Этап · '+esc(t.step):'＋ Этап')+'</button>':''
  const closed=t.state==='x'
  const state=closed?'Выполнено':t.state==='/'?'В работе':t.state==='?'?'Ожидание':''
  const action=closed?'Открыть заново ':'Завершить '
  return '<article '+(t.pending?'inert':'')+'><button class="check" aria-label="'+action+esc(t.title).replaceAll('"','&quot;')+'" data-close="'+t.id+'" '+((t.locked&&!t.reopenable||db.live&&!db.writable)?'disabled':'')+'>'+(closed?'✓':t.locked?'–':'')+'</button><div>'+
   (closed?'<s>'+esc(t.title)+'</s>':esc(t.title))+'<small>'+[t.project==='Личное'?'':esc(t.project),state,t.locked&&!closed&&!t.assignable?'Только чтение':'',t.due?'Срок '+fmt(t.due):'',t.done?fmt(t.done):''].filter(Boolean).join(' · ')+'</small>'+(assign+'<button class="linkBook" data-book="'+t.id+'">＋ Конспект</button>'+related)+'</div>'+
   '<button data-move="'+t.id+'" '+(t.locked||db.live&&!db.writable?'disabled':'')+'>'+(t.plan?fmt(t.plan):'Без даты')+'</button></article>'
 }
 const carry=db.live&&!home&&day===today?tasks.filter(t=>t.state===' '&&t.plan&&t.plan<today).sort((a,b)=>a.plan.localeCompare(b.plan)):[]
 el('results').innerHTML='<div class="row summary">'+(home&&archived?'Завершено':'Активные задачи')+' · '+selected.length+'</div>'+(carry.length?'<section><h2>Перенести запланированное · '+carry.length+'</h2>'+carry.map(row).join('')+'</section>':'')+'<div class="grid">'+
 (['Задачи','Обучение']).map((name,i)=>{
  const list=selected.filter(t=>isStudy(t)===Boolean(i))
  return '<section><h2>'+name+' · '+list.length+'</h2>'+(list.map(row).join('')||'<small>Задач нет</small>')+'</section>'
 }).join('')+'</div>'+(home||db.live?'':'<section><h2>Записи дня</h2>'+sections.map((s,i)=>'<div class="row"><b>'+s+'</b><button data-note="'+i+'">＋ Запись</button></div><p>'+esc(notes[i].trim())+'</p>').join('')+'</section>')
}
function openForm(op,t,p=0,book){
 if(!db||busy||t?.pending)return
 edit={op,id:t?.id,key:crypto.randomUUID(),version:db.version,day:db.day}
 form.reset()
 el('editor').hidden=el('editor').disabled=op!=='book'
 $('form p').textContent=''
 el('caption').textContent=op==='book'?'Конспект проекта':op==='add'?'Новая задача':op==='note'?'Запись · '+fmt(db.day):t.title
 const naming=op==='project'||op==='stage'
 el('title').maxLength=naming?70:500
 el('title').parentElement.firstChild.textContent=naming?'Название':'Текст'
 el('group').firstChild.textContent=op==='note'?'Раздел':'Проект'
 el('category').innerHTML=options(op==='note'?db.sections:projectNames())
 el('category').selectedIndex=op==='move'||op==='assign'?projectNames().indexOf(t.project):p
 const stage=el('taskStep')
 stage.parentElement.hidden=stage.disabled=!['add','move','assign'].includes(op)
 el('category').onchange=()=>steps(el('category').value,stage,'')
 if(!stage.disabled)steps(el('category').value,stage,t?.step??(page==='projects'?activeStep:''))
 for(const id of ['title','category','plan','due']){
  const show=op==='assign'?id==='category':naming?id==='title':op==='add'||(op==='note'?['title','category'].includes(id):op==='move'&&['plan','category'].includes(id))
  el(id).disabled=!show
  el(id).parentElement.hidden=!show
 }
 el('plan').value=t?.plan??(home?'':db.day)
 el('save').textContent='Сохранить'
 if(op==='book')prepareBook(t)
 if(book){
  edit.file=book.file
  edit.revision=book.revision
  el('caption').textContent='Редактирование конспекта'
  el('save').textContent='Сохранить изменения'
  for(const field of ['subject','tags','body'])el(field).value=book[field]
  el('bookProject').value=book.project
  steps(book.project,el('step'),book.step)
  if(book.taskId&&!t)$('form p').textContent='Связанная задача больше не найдена. Выберите другую или сохраните без задачи.'
 }
 modal.showModal()
}
const outbox=[]
let saving=false,confirmed,failed=false
const queueKey='today.pending.v1'
function persistQueue(){
 try{
  if(outbox.length)sessionStorage.setItem(queueKey,JSON.stringify(outbox))
  else sessionStorage.removeItem(queueKey)
 }catch{el('notice').textContent='Не закрывайте вкладку до отправки изменений.'}
}
function predict(view,q){
 const task=view.tasks.find(t=>t.id===q.id)
 const card=view.catalog.find(c=>c.name===q.project)
 const target=q.target||view.catalog[q.p]?.name
 if(q.op==='add')view.tasks.unshift({id:q.key,title:q.text,plan:q.plan,due:q.due,project:target,step:q.step,state:' ',pending:true})
 if(task&&['assign','move','close','reopen'].includes(q.op)){
  if(q.op==='close'||q.op==='reopen'){
   task.state=q.op==='close'?'x':' '
   task.done=task.state==='x'?view.today:''
   task.locked=task.reopenable=task.state==='x'
  }else{
   if(q.op==='move')task.plan=q.plan
   task.project=target
   task.step=q.step
  }
 }
 if(q.op==='project'&&!view.catalog.some(c=>c.name===q.text))view.catalog.push({name:q.text,steps:[],done:[]})
 if(q.op==='toggle'&&card)card.done[q.index]=!card.done[q.index]
 if(q.op==='stage'&&card){
  if(q.index<0){card.steps.push(q.text);card.done.push(false)}
  else{
   const old=card.steps[q.index]
   card.steps[q.index]=q.text
   for(const item of [...view.tasks,...view.books])if(item.project===q.project&&item.step===old)item.step=q.text
  }
 }
 if(q.op==='book'){
  const pos=view.books.findIndex(n=>n.file===q.file)
  const item={...q,file:q.file||q.key,raw:'# '+q.subject+'\n\n'+q.body,taskTitle:q.linkTitle,pending:true}
  if(pos>=0)view.books.splice(pos,1)
  view.books.unshift(item)
 }
 if(q.op==='routine'){
  if(q.field==='entry')view.routine.entries.push(q.value)
  else if(q.field==='items')view.routine.items=q.value
  else view.routine[q.field]=q.value
 }
 for(const c of view.catalog){
  const list=view.tasks.filter(t=>t.project===c.name)
  c.total=list.length
  c.completed=list.filter(t=>t.state==='x').length
  c.steps.forEach((step,i)=>{
   const items=list.filter(t=>t.step===step)
   if(items.length)c.done[i]=items.every(t=>t.state==='x')
  })
  c.finished=!!(c.total||c.steps.length)&&c.completed===c.total&&c.done.every(Boolean)
 }
}
function redrawQueue(){
 const day=db.day
 db=structuredClone(confirmed)
 db.day=day
 if(!failed)for(const q of outbox)predict(db,q)
 render()
}
function restoreQueue(){
 confirmed=db
 let pending
 try{pending=JSON.parse(sessionStorage.getItem(queueKey)||'[]')}catch{return}
 if(!pending.length)return
 outbox.push(...pending)
 if(outbox[0].version!==db.version)return syncFailed(409)
 redrawQueue()
 drain()
}
function enqueue(q){
 if(failed){
  $('form p').textContent='Сначала разберите предыдущую ошибку сохранения.'
  return false
 }
 if(!outbox.length)confirmed=db
 if(Number.isInteger(q.p))q.target=projectNames()[q.p]
 q.version=confirmed.version
 q.label=q.field==='items'?'Настройки рутины':q.subject||q.text||db.tasks.find(t=>t.id===q.id)?.title||q.project||'Запись дня'
 outbox.push(q)
 persistQueue()
 modal.close()
 el('notice').textContent=''
 if(q.op==='project'){activeProject=q.text;activeStep=null}
 if(q.op==='stage'&&q.index>=0&&activeStep===q.oldStep)activeStep=q.text
 if(q.op==='book'&&page!=='projects'){page='library';home=false;relatedTask=null;el('findBook').value=''}
 if(page==='projects'&&['assign','move'].includes(q.op)&&activeStep!==null)activeStep=q.target===activeProject?q.step:null
 redrawQueue()
 drain()
 return true
}
function syncFailed(status){
 failed=true
 el('routineDialog').close()
 el('syncError').hidden=false
 const q=outbox[0]
 const issue=({409:'Файл изменился. Проверьте данные перед повтором.',507:'Закончились заготовки для новых файлов.',428:'Запись временно заблокирована.',400:'Проверьте поля записи.',422:'Проверьте формат Markdown.'})[status]||'Нет подтверждения записи. Проверьте соединение.'
 el('syncError').querySelector('span').textContent='Не сохранено · '+q.label+'\n'+issue+(outbox.length>1?' В очереди ещё '+(outbox.length-1)+'.':'')+(q.body?'\n'+q.body:q.field==='entry'?'\n'+q.value:'')
 redrawQueue()
}
async function drain(){
 if(saving||failed||!outbox.length)return
 saving=true
 const q=outbox[0]
 try{
  const payload={...q}
  if(q.target)payload.p=confirmed.catalog.findIndex(c=>c.name===q.target)
  const res=await fetch(api(q.day),{method:'POST',headers:{'X-Demo':'1'},body:JSON.stringify(payload),keepalive:JSON.stringify(payload).length<15000,signal:AbortSignal.timeout(45000)})
  if(!res.ok)return syncFailed(res.status)
  confirmed=await res.json()
  outbox.shift()
  for(const item of outbox)item.version=confirmed.version
  persistQueue()
  redrawQueue()
 }catch{if(outbox[0]===q)syncFailed(0)}
 finally{saving=false;if(!failed&&outbox.length)drain()}
}
async function resolveQueue(discard){
 if(saving||!failed)return
 saving=true
 try{
  const res=await fetch(api(db.day),{headers:{'X-Demo':'1'}})
  if(!res.ok)throw Error()
  const fresh=await res.json()
  const q=outbox[0]
  if(discard)outbox.shift()
  else if(q.version!==fresh.version){
   const t=fresh.tasks.find(t=>t.id===q.id)
   if(t&&((q.op==='close'&&t.state==='x')||(q.op==='reopen'&&t.state===' ')||(q.op==='move'&&t.plan===q.plan&&t.project===q.target&&t.step===q.step)))outbox.shift()
   else{
    confirmed=fresh
    syncFailed(409)
    return
   }
  }
  confirmed=fresh
  failed=false
  el('syncError').hidden=true
  persistQueue()
  redrawQueue()
 }catch{syncFailed(0)}
 finally{saving=false;drain()}
}
el('retry').onclick=()=>resolveQueue(false)
el('discard').onclick=()=>resolveQueue(true)
window.addEventListener('beforeunload',event=>{
 if(outbox.length){event.preventDefault();event.returnValue=true}
})

async function request(day='',q){
 if(busy)return
 if(q&&db?.live)return enqueue(q)
 if(day&&!q&&db?.live){db={...db,day};render();return}
 busy=true
 el('notice').textContent=q?'Сохраняется…':'Обновление…'
 el('cancel').disabled=el('save').disabled=true
 try{
  const res=await fetch(api(day),{headers:{'X-Demo':'1'},method:q?'POST':'GET',body:JSON.stringify(q)})
  if(res.status===507){$('form p').textContent=el('notice').textContent='Нет свободных файлов Google Drive. Черновик оставлен открытым.';return}
  if(res.status===422){el('notice').textContent='Проверьте разметку файлов проектов и конспектов в Obsidian. Запись остановлена.';return}
  if(res.status===409){
   if(q.op!=='book')modal.close()
   const fresh=await fetch(api(q.day),{headers:{'X-Demo':'1'}})
   if(!fresh.ok)throw Error()
   db=await fresh.json()
   const current=db.tasks.find(t=>t.id===q.id)
   el('notice').textContent='Конфликт. Не сохранено. Данные обновлены. '+(current?'Сейчас в строке — '+current.title+' '+current.plan+'. ':'')+'Проверьте и повторите.'
   if(q.op==='book'){
    if(q.file&&!db.books.some(n=>n.file===q.file&&n.revision===q.revision)){
     $('form p').textContent='Файл изменён или удалён. Скопируйте свои правки и откройте конспект заново. Исходный файл не перезаписан.'
     render()
     return
    }
    $('form p').textContent='Задачи изменились. Проверьте связь и сохраните ещё раз.'
    edit.version=db.version
    taskOptions(db.tasks.find(t=>t.id===q.taskId&&t.title===edit.linkTitle))
   }
  }else{
   if(res.status===428){
    $('form p').textContent=el('notice').textContent='Запись заблокирована. Drive не подтвердил защиту от конфликта. '+((await res.json()).report||[]).join(' ')
    return
   }
   if(!res.ok)throw Error()
   const previous=db&&rankFor(db.tasks)
   db=await res.json()
   if(db.live)restoreQueue()
   modal.close()
   if(q?.op==='project'){activeProject=q.text;activeStep=null}
   if(q?.op==='stage'&&q.index>=0&&activeStep===edit.oldStep)activeStep=q.text
   if(page==='projects'&&activeStep!==null&&['move','assign','book','add'].includes(q?.op)){
    const dest=q.op==='book'?q.project:projectNames()[q.p]
    activeStep=dest===activeProject?q.step:null
   }
   if(q?.op==='stage'&&q.index>=0&&el('defaultProject').value===q.project&&el('defaultStep').value===edit.oldStep)localStorage.bookStep=q.text
   if(q?.op==='book'&&page!=='projects'){relatedTask=null;el('findBook').value='';navigate('library')}
   if(q&&home){range=0;el('query').value='';el('project').selectedIndex=0}
   el('notice').textContent=q?(db.local?'✓ Сохранено локально · ':db.synced?'✓ Проверено в Google Drive · ':db.live?'✓ Сохранено на сайте · ':'Демо · ')+({assign:'Привязка задачи обновлена',project:'Проект создан',stage:'Этап сохранён',toggle:'Статус этапа изменён',book:'Конспект сохранён в Markdown',note:'Запись добавлена в «'+db.sections[q.p]+'»',add:'Задача создана',move:'План изменён',close:'Задача выполнена',reopen:'Задача снова в работе'}[q.op])+(q.op==='add'||q.op==='move'?' · '+(q.plan?fmt(q.plan):'Без даты')+' · см. «Задачи»':''):''
   if(previous&&['close','reopen'].includes(q?.op)){
    const next=rankFor(db.tasks)
    const delta=next.xp-previous.xp
    if(delta)el('notice').textContent+=' · '+(delta>0?'+':'')+delta+' XP'
    if(next.tier>previous.tier)el('notice').textContent+=' · Кот получил «'+outfits[next.tier]+'»'
    if(next.tier!==previous.tier||next.stars!==previous.stars)el('notice').textContent+=' · '+next.name+(next.top?'':' '+next.stars+' ★')
   }
  }
  render()
 }catch{
  el('notice').textContent=q?'Запись не подтверждена. Проверьте соединение и список задач.':'Нет связи. Повторим автоматически.'
  $('form p').textContent=el('notice').textContent
 }finally{busy=false;el('cancel').disabled=el('save').disabled=false}
}
form.onsubmit=e=>{
 e.preventDefault()
 if(['project','stage'].includes(edit.op)){
  const text=el('title').value.trim()
  const names=edit.op==='project'?projectNames():db.catalog.find(c=>c.name===edit.project).steps
  if(!/^[\p{L}\p{M}\p{N} ()_.,!+—-]{1,70}$/u.test(text)||names.some((n,i)=>i!==edit.index&&n.toLowerCase()===text.toLowerCase())){
   $('form p').textContent='Выберите уникальное название. Используйте буквы, цифры, пробелы или дефисы.'
   return
  }
  edit.oldStep=names[edit.index]
  return request('',{...edit,text})
 }
 if(edit.op==='book'){
  const fields=Object.fromEntries(['subject','body','tags','step','taskId'].map(id=>[id,el(id).value]))
  if(!fields.body.trim()||/[^#\p{L}\p{M}\d_/, -]/u.test(fields.tags)){
   $('form p').textContent='Заполните текст. Для тегов используйте буквы, цифры, #, /, дефис и подчёркивание.'
   return
  }
  edit.linkTitle=db.tasks.find(t=>t.id===fields.taskId)?.title
  return request('',{...edit,...fields,project:el('bookProject').value})
 }
 request('',{...edit,step:el('taskStep').value,text:el('title').value,p:el('category').selectedIndex,plan:el('plan').value,due:el('due').value})
}
el('cancel').onclick=()=>modal.close()
el('add').onclick=()=>openForm('add')

el('date').onchange=e=>request(e.target.value)
el('query').oninput=el('project').onchange=render
document.addEventListener('click',e=>{
 const b=e.target.closest('button')
 if(!db||!b||busy||b.closest('[inert]'))return
 const {day,range:r,note,move,close}=b.dataset
 if(b.closest('nav')){activeProject='';navigate(b.id)}
 if(b.dataset.related){
  relatedTask=db.tasks.find(t=>t.id===b.dataset.related)
  el('findBook').value=''
  navigate('library')
 }
 if(b.dataset.book)openForm('book',db.tasks.find(t=>t.id===b.dataset.book))
 if(b.dataset.editBook){
  const n=db.books[Number(b.dataset.editBook)]
  openForm('book',db.tasks.find(t=>linked(n,t)),0,n)
 }
 if(b.id==='now'||b.id==='next'||day) request(day||shift(db.today,Number(b.id==='next')))
 if(r!==undefined){range=Number(r);render();el('ranges').children[range].focus()}
 if(note!==undefined)openForm('note',null,Number(note))
 if(b.dataset.assign)openForm('assign',db.tasks.find(t=>t.id===b.dataset.assign))
 if(move)openForm('move',db.tasks.find(t=>t.id===move))
 if(close)request('',{op:db.tasks.find(t=>t.id===close).reopenable?'reopen':'close',id:close,day:db.day,version:db.version,key:crypto.randomUUID(),plan:''})
})
function taskTab(done){
 archived=done
 range=0
 render()
}
el('opened').onclick=()=>taskTab(false)
el('completed').onclick=()=>taskTab(true)
el('toToday').onclick=()=>{
 if(!db)return
 navigate('daily')
 request(db.today)
}
function navigate(id){
 if(id==='home'&&!home){archived=false;range=0}
 if(id!=='library')relatedTask=null
 page=id

 home=id==='home'
 el('notice').textContent=''
 render()
 window.scrollTo(0,0)
}
function projectOptions(select,value){
 select.replaceChildren(...db.catalog.map(c=>new Option(c.name+(c.finished?' · Завершён':''),c.name)))
 if(db.catalog.some(c=>c.name===value))select.value=value
}
function steps(project,select,value){
 const list=db.catalog.find(c=>c.name===project).steps
 select.replaceChildren(new Option('Без этапа',''),...list.map(s=>new Option(s,s)))
 if(list.includes(value))select.value=value
}
function setupDefaults(){
 const project=el('defaultProject'),step=el('defaultStep'),tags=el('defaultTags')
 projectOptions(project,localStorage.bookProject)
 steps(project.value,step,localStorage.bookStep)
 tags.value=localStorage.bookTags??'#конспект'
 project.onchange=()=>{
  localStorage.bookProject=project.value
  steps(project.value,step)
  localStorage.bookStep=''
 }
 step.onchange=()=>localStorage.bookStep=step.value
 tags.oninput=()=>localStorage.bookTags=tags.value
}
function taskOptions(t){
 const select=el('taskId')
 select.replaceChildren(new Option('Без задачи',''),...db.tasks.filter(x=>!x.pending&&(x.assignable!==false||!db.live)).map(x=>new Option((x.state==='x'?'✓ Выполнено · ':'')+x.project+' · '+x.title,x.id)))
 select.value=t?.id||''
}
function prepareBook(t){
 const project=el('bookProject'),def=el('defaultProject').value
 const p=t?projectNames().indexOf(t.project):page==='projects'?projectNames().indexOf(activeProject):home?el('project').selectedIndex-1:-1
 projectOptions(project,p>=0?db.catalog[p].name:def)
 project.onchange=()=>steps(project.value,el('step'),project.value===def?el('defaultStep').value:'')
 project.onchange()
 if(t?.step)el('step').value=t.step
 else if(page==='projects'&&activeStep!==null)el('step').value=activeStep
 taskOptions(t)
 el('tags').value=el('defaultTags').value
}
let relatedTask=null
function linked(n,t){return n.taskId===t.id&&n.taskTitle===t.title}
el('clearTask').onclick=()=>{relatedTask=null;showBooks()}
function showBooks(){
 el('clearTask').hidden=!relatedTask
 el('clearTask').textContent=relatedTask?'× Задача · '+relatedTask.title:''
 const query=el('findBook').value.trim().toLowerCase()
 const items=db.books.filter(n=>!isTemplate(n)&&(!relatedTask||linked(n,relatedTask))&&n.raw.toLowerCase().includes(query))
 el('books').innerHTML=bookCards(items)||
 '<p>'+(query?'Ничего не найдено':db.individual?'Каждый конспект сохраняется в папке проекта в Obsidian.':db.synced?'Конспекты сохраняются в «Конспекты.md»':'Здесь появятся конспекты проектов.')+'</p>'
}
function isTemplate(n){return /^шаблон(\s|$)/i.test(n.subject)||/(^|\s)#шаблон(\s|$)/i.test(n.tags)}
function bookCards(items){
 return items.map(n=>'<details><summary>'+esc(n.subject)+'<small>'+
 esc([n.project,n.step,n.tags].filter(Boolean).join(' · '))+'</small></summary>'+
 (n.body===null?'<small>Структура файла изменилась. Только чтение.</small>':'<button class="linkBook" data-edit-book="'+db.books.indexOf(n)+'" '+(n.pending?'disabled':'')+'>Редактировать</button>')+
 '<p>'+esc(n.raw)+'</p><small>'+esc(n.path||(db.synced?'Конспекты.md':n.file))+'</small></details>').join('')
}
el('findBook').oninput=showBooks
el('newBook').onclick=()=>openForm('book')
modal.oncancel=e=>{if(busy)e.preventDefault()}

const ranks=['Рекрут','Страж','Рыцарь','Герой','Легенда','Властелин','Божество','Титан']
const outfits=['Плащ путешественника','Шляпа лучника','Стальные латы','Львиные наплечники','Шляпа мага','Рубиновая корона','Крылатая диадема','Шлем Титана']
const isStudy=t=>(!!t.study||['AI','AQA','Обучение'].includes(t.project))
const taskXP=2,starXP=50
function rankFor(tasks){
 const xp=tasks.filter(t=>isStudy(t)&&t.state==='x').length*taskXP
 const level=Math.floor(xp/starXP)
 const tier=Math.min(ranks.length-1,Math.floor(level/5))
 const top=tier===ranks.length-1
 const stars=top?0:level%5+1
 return {xp,tier,stars,top,name:ranks[tier],remaining:top?0:starXP-xp%starXP}
}
function showRank(){
 const r=rankFor(db.tasks)
 const label=r.name+(r.top?'':' · '+r.stars+' из 5 звёзд')+' · '+r.xp+' XP'
 const upgrade=r.top?'Все комплекты открыты':((r.tier+1)*5*starXP-r.xp)+' XP до ранга «'+ranks[r.tier+1]+'»'
 el('cat').className='outfit tier'+r.tier
 el('gear').textContent=outfits[r.tier]
 el('upgrade').textContent=upgrade+' ›'
 el('rankButton').setAttribute('aria-label','Экипировка кота · '+label+' · '+outfits[r.tier]+' · '+upgrade)
 el('rankButton').title=label
 el('points').textContent=r.xp+' XP'
 el('rankName').textContent=r.name
 el('rankStars').textContent=r.top?'Высший ранг':'★'.repeat(r.stars)+'☆'.repeat(5-r.stars)
 el('rankSummary').textContent=label
 el('rankBar').value=r.top?starXP:r.xp%starXP
 el('rankNext').textContent=r.top?'Высший ранг достигнут':r.remaining+' XP до '+(r.stars===5?'ранга «'+ranks[r.tier+1]+'»':'следующей звезды')
 el('ladder').innerHTML=ranks.map((name,i)=>'<li '+(i===r.tier?'aria-current="step"':'')+'><span aria-hidden="true" class="outfit tier'+i+'"></span><span>'+name+'<small>'+outfits[i]+'</small></span><span>'+i*5*starXP+' XP</span></li>').join('')
}
el('rankButton').onclick=()=>{if(db)el('rankInfo').showModal()}
el('rankClose').onclick=()=>el('rankInfo').close()

let lastCatalog
let activeProject='',activeStep=null
const projectNames=()=>db.catalog.map(c=>c.name)
function projectView(row){
 const panel=el('workspace')
 const current=db.catalog.find(c=>c.name===activeProject)
 function progress(c){
  const n=c.done.filter(Boolean).length
  const pct=c.total?Math.floor(c.completed*100/c.total):0
  return '<small>'+(c.finished?'✓ Завершён':'В работе')+' · Этапы '+n+' из '+c.steps.length+'</small>'+
   '<div class="taskTotal">'+(c.total?'Задачи · '+c.completed+' из '+c.total:'Нет задач')+'<b>'+(c.total?pct+'%':'—')+'</b></div>'+
   '<progress aria-label="Выполнено задач проекта" max="'+(c.total||1)+'" value="'+c.completed+'"></progress>'
 }
 const tasksOf=c=>db.tasks.filter(t=>t.project===c.name)
 const booksOf=c=>db.books.filter(n=>!isTemplate(n)&&n.project===c.name)
 if(!current){
  panel.innerHTML='<button class="primary" id="createProject">＋ Новый проект</button><div class="grid portfolio">'+db.catalog.map((c,i)=>
   '<button data-card="'+i+'"><b>'+esc(c.name)+'</b>'+progress(c)+'<small>Без этапа · '+tasksOf(c).filter(t=>!t.step).length+'　Конспекты · '+booksOf(c).length+'</small></button>').join('')+'</div>'
  return
 }
 const tasks=tasksOf(current),books=booksOf(current)
 if(activeStep&&!current.steps.includes(activeStep))activeStep=null
 function contents(list,notes){
  return '<div class="grid stageContent"><section><div class="row"><b>Задачи · '+list.length+'</b><button id="projectTask">＋ Задача</button></div>'+
   (list.map(row).join('')||'<p>Пока нет задач</p>')+'</section><section><div class="row"><b>Конспекты · '+notes.length+'</b><button id="projectBook">＋ Конспект</button></div>'+
   (bookCards(notes)||'<p>Пока нет конспектов</p>')+'</section></div>'
 }
 function stage(name,i){
  const list=tasks.filter(t=>t.step===name),notes=books.filter(n=>n.step===name)
  const done=list.filter(t=>t.state==='x').length
  const open=name===activeStep
  const disabled=current.locked?'disabled':''
  const title=name?esc(name):'Без этапа'
  const count=list.length?'Выполнено '+done+' из '+list.length:'Нет задач'
  const automatic=list.length>0
  return '<div class="stage">'+
   (name?'<button class="check" aria-label="Выполнен этап '+title+'" aria-pressed="'+current.done[i]+'" data-toggle="'+i+'" '+(automatic?'disabled title="Статус зависит от задач"':disabled)+'>'+(current.done[i]?'✓':'')+'</button>':'')+
   '<button class="stageTitle" data-expand="'+i+'" aria-expanded="'+open+'">'+(open?'▾ ':'▸ ')+(current.done[i]?'<s>'+title+'</s>':title)+
   '<small>'+count+' · Конспекты '+notes.length+'</small>'+
   (list.length?'<progress aria-label="Выполнено задач" max="'+list.length+'" value="'+done+'"></progress>':'')+'</button>'+
   (name?'<button data-rename="'+i+'" '+disabled+'>Изменить</button>':'')+'</div>'+
   (open?(name&&automatic?'<small>Статус этапа обновляется по задачам.</small>':'')+contents(list,notes):'')
 }
 panel.innerHTML='<button id="backProjects">← Все проекты</button><section><h2>'+esc(current.name)+'</h2>'+progress(current)+
 '<div class="row"><b>Этапы</b>'+(current.locked?'<small>Только чтение</small>':'<button id="createStage">＋ Этап</button>')+'</div>'+
 (current.steps.map(stage).join('')||'<p>Добавьте первый этап, чтобы отслеживать прогресс.</p>')+
 (current.steps.length?stage('',-1):'')+'</section>'+
 (activeStep===null?'<h2>Весь проект</h2>'+contents(tasks,books):'')

}
function projectForm(op,index=-1){
 openForm(op,{title:''})
 edit.project=activeProject
 edit.index=index
 el('caption').textContent=op==='project'?'Новый проект':index<0?'Новый этап':'Изменить этап'
 el('title').value=index<0?'':db.catalog.find(c=>c.name===activeProject).steps[index]
 el('title').focus()
}
el('workspace').addEventListener('click',e=>{
 const b=e.target.closest('button')
 if(!b||busy)return
 const {card,rename,toggle}=b.dataset
 if(card!==undefined||b.id==='backProjects'){
  activeStep=null
  activeProject=card===undefined?'':db.catalog[Number(card)].name
  navigate('projects')
 }
 if(b.dataset.expand!==undefined){
  const i=Number(b.dataset.expand)
  const name=i<0?'':db.catalog.find(c=>c.name===activeProject).steps[i]
  activeStep=activeStep===name?null:name
  render()
  const button=$('[data-expand="'+i+'"]')
  button.focus({preventScroll:true})
  button.scrollIntoView({block:'nearest'})
 }
 if(b.id==='createProject')projectForm('project')
 if(b.id==='createStage')projectForm('stage')
 if(rename!==undefined)projectForm('stage',Number(rename))
 if(toggle!==undefined)request('',{op:'toggle',project:activeProject,index:Number(toggle),key:crypto.randomUUID(),version:db.version,day:db.day})
 if(b.id==='projectTask')openForm('add',null,projectNames().indexOf(activeProject))
 if(b.id==='projectBook')openForm('book')
})

let habitDraft=null
function habitItems(){
 return (db.live?db.routine?.items:JSON.parse(localStorage.todayHabits||'null'))??Object.entries(habitNames).map(([id,name])=>({id,name}))
}
function renderSettings(){
 const list=habitDraft??habitItems()
 el('habitRows').innerHTML=list.map(({name},i)=>{
  const label=esc(name).replaceAll('"','&quot;')
  const control=(op,title,icon,disabled)=>'<button data-order="'+op+'" data-index="'+i+'" aria-label="'+title+' '+label+'" '+(disabled?'disabled':'')+'>'+icon+'</button>'
  return '<div><span>'+esc(name)+'</span>'+control('up','Поднять','↑',i===0)+control('down','Опустить','↓',i===list.length-1)+control('remove','Убрать','×',false)+'</div>'
 }).join('')
 el('habitButtons').hidden=!habitDraft
}
el('habitRows').onclick=e=>{
 const b=e.target.closest('button')
 if(!b||b.disabled)return
 const i=Number(b.dataset.index),op=b.dataset.order
 const list=habitDraft??habitItems().slice()
 const item=list.splice(i,1)[0]
 if(op!=='remove')list.splice(i+(op==='up'?-1:1),0,item)
 habitDraft=list
 el('habitError').textContent=''
 renderSettings()
}
el('habitAdd').onclick=()=>{
 const input=el('habitName'),name=input.value.trim().replace(/\s+/g,' ')
 const items=habitDraft??habitItems().slice()
 const error=msg=>{el('habitError').textContent=msg;input.focus()}
 if(!/^[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(name)||/[:\r\n#<>[\]{}]/.test(name)||/^[\-!?&*%|@'">]/.test(name))return error('Введите название без специальных символов Markdown.')
 const match=n=>n.toLowerCase().replaceAll('ё','е')===name.toLowerCase().replaceAll('ё','е')
 if(['tags','aliases','cssclasses','встал в','потратил','уснул в','оценка','фокус дня','первый шаг','шаги','кол-во шагов тыс.','true','false','null'].some(match))return error('Это служебное поле. Выберите другое название.')
 if(items.some(h=>match(h.name)))return error('Такой пункт уже есть.')
 if(items.length>=40)return error('Можно добавить до 40 пунктов.')
 const existing=habitItems().find(h=>match(h.name))
 items.push(existing||{id:'h-'+crypto.randomUUID(),name})
 habitDraft=items
 input.value=''
 el('habitError').textContent=''
 renderSettings()
}
el('habitName').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();el('habitAdd').click()}}
el('habitCancel').onclick=()=>{
 habitDraft=null
 el('habitName').value=el('habitError').textContent=''
 renderSettings()
}
el('habitSave').onclick=()=>{
 if(!habitDraft)return
 const items=habitDraft
 if(db.live){
  if(!enqueue({op:'routine',field:'items',value:items,day:db.today,key:crypto.randomUUID()}))return
 }else localStorage.todayHabits=JSON.stringify(items)
 habitDraft=null
 el('habitError').textContent=''
 renderSettings()
}

const habitNames={sport:'Спорт',study:'Учеба',english:'Английский',book:'Чтение'}
function routineData(){
 if(db.live)return db.routine
 return JSON.parse(localStorage['routine.'+db.day]||'{"entries":[]}')
}
function renderRoutine(){
 const panel=el('routine')
 el('habitSettings').hidden=!!db.live&&!db.routine
 if(page==='settings'&&!el('habitSettings').hidden)renderSettings()
 panel.hidden=page!=='daily'||db.day!==db.today||db.live&&!db.routine
 if(panel.hidden)return
 const daily=routineData()
 const items=habitItems()
 const count=items.filter(h=>daily[h.id]).length
 el('habitCount').textContent=count+' / '+items.length
 el('routineDate').textContent=fmt(db.day)+' · Выполнено '+count+' из '+items.length
 el('habits').innerHTML=habitItems().map(({id:field,name})=>'<button data-habit="'+field+'" aria-pressed="'+!!daily[field]+'">'+(daily[field]?'✓ ':'')+esc(name)+'</button>').join('')
 if(!items.length)el('habits').textContent='Добавьте первый пункт в кабинете.'
 const log=el('messages')
 log.replaceChildren(...daily.entries.map(value=>{const p=document.createElement('p');p.textContent=value;return p}))
 log.scrollTop=log.scrollHeight
 el('journal').querySelector('summary').textContent='Запись дня'+(daily.entries.length?' · '+daily.entries.length:'')
}
function routineInput(field,value){
 if(db.live)return enqueue({op:'routine',field,value,key:crypto.randomUUID(),day:db.day})
 const daily=routineData()
 if(field==='entry')daily.entries.push(value)
 else daily[field]=value
 localStorage['routine.'+db.day]=JSON.stringify(daily)
 renderRoutine()
 return true
}
el('openRoutine').onclick=()=>el('routineDialog').showModal()
el('closeRoutine').onclick=()=>el('routineDialog').close()
el('editHabits').onclick=()=>{
 el('routineDialog').close()
 navigate('settings')
 el('habitSettings').scrollIntoView({block:'start'})
}
el('habits').onclick=e=>{
 const field=e.target.dataset.habit
 if(field)routineInput(field,!routineData()[field])

}
el('sendEntry').onclick=()=>{
 const input=el('quick')
 if(input.value.trim()&&routineInput('entry',input.value.trim()))input.value=''
}
el('quick').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();el('sendEntry').click()}}
// Cancel the second tap before Safari can zoom or activate a newly exposed row.
let touchStart,previousTap
function resetTouch(){touchStart=previousTap=null}
document.addEventListener('touchstart',event=>{
 if(event.touches.length!==1){resetTouch();return}
 const t=event.touches[0]
 touchStart={x:t.clientX,y:t.clientY,id:t.identifier,time:performance.now()}
},{capture:true,passive:true})
document.addEventListener('touchmove',event=>{
 const t=event.touches[0]
 if(!touchStart||event.touches.length!==1||Math.hypot(t.clientX-touchStart.x,t.clientY-touchStart.y)>12)resetTouch()
},{capture:true,passive:true})
document.addEventListener('touchcancel',resetTouch,{capture:true,passive:true})
document.addEventListener('touchend',event=>{
 const start=touchStart,t=event.changedTouches[0],time=performance.now()
 touchStart=null
 if(!start||event.touches.length||!t||t.identifier!==start.id||time-start.time>400){resetTouch();return}
 const prev=previousTap
 previousTap={x:t.clientX,y:t.clientY,time}
 if(prev&&time-prev.time<420&&Math.hypot(t.clientX-prev.x,t.clientY-prev.y)<34&&event.cancelable){
  event.preventDefault()
 }
},{capture:true,passive:false})
let lastTap
document.addEventListener('click',event=>{
 if(!event.isTrusted||event.detail===0||!(event.pointerType==='touch'||event.sourceCapabilities?.firesTouchEvents))return
 const control=event.target.closest('button,summary')
 if(!control)return
 const now=performance.now()
 if(lastTap&&now-lastTap.time<330&&Math.hypot(lastTap.x-event.clientX,lastTap.y-event.clientY)<22){
  event.preventDefault()
  event.stopImmediatePropagation()
  return
 }
 lastTap={time:now,x:event.clientX,y:event.clientY}
},true)

let reading=false
async function autoUpdate(){
 if(document.hidden||reading||outbox.length||busy||$('dialog[open]'))return

 if(!db)return request()
 const previous=db
 reading=true
 try{
  const res=await fetch(api(db.day),{headers:{'X-Demo':'1'}})
  if(!res.ok)throw Error()
  const next=await res.json()
  if(outbox.length||busy||db!==previous||$('dialog[open]'))return
  if(el('notice').textContent.startsWith('Нет связи.'))el('notice').textContent=''
  if(next.version!==db.version||next.today!==db.today||JSON.stringify(next.books)!==JSON.stringify(db.books)){
   db=next
   render()
  }
 }catch{if(!busy)el('notice').textContent='Нет связи. Повторим автоматически.'}
 finally{reading=false}
}
setInterval(autoUpdate,5000)
document.addEventListener('visibilitychange',autoUpdate)
window.addEventListener('online',autoUpdate)
window.addEventListener('focus',autoUpdate)

request()



})()