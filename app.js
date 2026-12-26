const $=s=>document.querySelector(s), el=id=>$('#'+id)
const demoMode=new URLSearchParams(location.search).get('demo')==='1'
const api=day=>'/api?'+new URLSearchParams({...(day?{day}:{}),demo:demoMode?'1':'0'})
const theme=el('theme'), modal=$('dialog'), form=$('form')
theme.value=localStorage.theme||'retro'
const system=matchMedia('(prefers-color-scheme: dark)')
function colors(){
 document.documentElement.classList.toggle('retro',theme.value==='retro')
 document.documentElement.classList.toggle('dark',theme.value==='dark'||theme.value==='auto'&&system.matches)
}
theme.onchange=()=>{localStorage.theme=theme.value;colors()}
system.onchange=colors
colors()
let page='daily',db,home=false,range=0,busy=false,edit
const shift=(d,n)=>new Date(Date.parse(d)+86400000*n).toISOString().slice(0,10)
const fmt=(d,options={day:'numeric',month:'short'})=>new Date(d).toLocaleDateString('ru',{...options,timeZone:'UTC'})
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const options=list=>list.map(x=>'<option>'+x+'</option>').join('')
const filters=['Все','Сегодня','Завтра','7 дней','30 дней','В работе','Ожидание','Без даты','Просрочено','Выполнено за неделю']
function render(){
 showRank()
 const {today,day,tasks,sections,projects,notes}=db
 $('header small').textContent=db.local?'Локально':db.live?(db.probe?'Тест Drive':'Obsidian'):'Демо'
 el('switchMode').href=db.live?'/?demo=1':'/'
 el('switchMode').textContent=db.live?'Открыть демо':'Вернуться к основному списку'
 el('switchMode').hidden=!db.live&&!demoMode
 el('source').hidden=!db.live
 el('source').textContent=(db.probe?'Тестовый файл':'Актуальные задачи.md')+' · '+(db.writable?'Google Drive':'Только чтение')
 el('add').disabled=!!db.live&&!db.writable
 if(db.local)el('source').textContent='Локальные данные · Без Google Drive'
 else if(db.synced)el('source').textContent='Google Drive · Задачи, проекты и конспекты'
 else if(db.live)el('source').textContent+=' · Проекты и конспекты хранятся на сайте'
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
 el('ranges').innerHTML=filters.map((x,i)=>'<button data-range="'+i+'" aria-pressed="'+(range===i)+'">'+x+'</button>').join('')
 const selected=tasks.filter(t=>{
  if(!home)return t.plan===day||!t.plan&&t.due===day
  const p=el('project').selectedIndex
  if(p&&t.project!==el('project').value||!t.title.toLowerCase().includes(el('query').value.toLowerCase()))return false
  const date=t.plan||t.due
  return [true,date===today,date===shift(today,1),date>=today&&date<shift(today,7),date>=today&&date<shift(today,30),t.state==='/',t.state==='?',!t.plan,t.state!=='x'&&!!t.due&&t.due<today,t.state==='x'&&t.done>=shift(today,-6)&&t.done<=today][range]
 }).sort((a,b)=>(a.plan||a.due||'z').localeCompare(b.plan||b.due||'z'))
 const done=selected.filter(t=>t.state==='x').length
 function row(t){
  const count=db.books.filter(n=>linked(n,t)).length
  const related=count?'<button class="linkBook" data-related="'+t.id+'">Открыть ('+count+')</button>':''
  const assign=t.assignable?'<button class="linkBook" data-assign="'+t.id+'">'+(t.step?'Этап · '+esc(t.step):'＋ Этап')+'</button>':''
  const closed=t.state==='x'
  const state=closed?'Выполнено':t.state==='/'?'В работе':t.state==='?'?'Ожидание':''
  const action=closed?'Открыть заново ':'Завершить '
  return '<article><button class="check" aria-label="'+action+esc(t.title).replaceAll('"','&quot;')+'" data-close="'+t.id+'" '+((t.locked&&!t.reopenable||db.live&&!db.writable)?'disabled':'')+'>'+(closed?'✓':t.locked?'–':'')+'</button><div>'+
   (closed?'<s>'+esc(t.title)+'</s>':esc(t.title))+'<small>'+[t.project==='Личное'?'':esc(t.project),state,t.locked&&!closed&&!t.assignable?'Только чтение':'',t.due?'Срок '+fmt(t.due):'',t.done?fmt(t.done):''].filter(Boolean).join(' · ')+'</small>'+(assign+'<button class="linkBook" data-book="'+t.id+'">＋ Конспект</button>'+related)+'</div>'+
   '<button data-move="'+t.id+'" '+(t.locked||db.live&&!db.writable?'disabled':'')+'>'+(t.plan?fmt(t.plan):'Без даты')+'</button></article>'
 }
 el('results').innerHTML='<div class="row summary">Выполнено '+done+' из '+selected.length+'<progress max="'+(selected.length||1)+'" value="'+done+'"></progress></div><div class="grid">'+
 (['Задачи','Обучение']).map((name,i)=>{
  const list=selected.filter(t=>isStudy(t)===Boolean(i))
  return '<section><h2>'+name+' · '+list.length+'</h2>'+(list.map(row).join('')||'<small>Задач нет</small>')+'</section>'
 }).join('')+'</div>'+(home||db.live?'':'<section><h2>Записи дня</h2>'+sections.map((s,i)=>'<div class="row"><b>'+s+'</b><button data-note="'+i+'">＋ Запись</button></div><p>'+esc(notes[i].trim())+'</p>').join('')+'</section>')
}
function openForm(op,t,p=0,book){
 if(!db||busy)return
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
async function request(day='',q){
 if(busy)return
 busy=true
 el('notice').textContent=q?'Сохраняется…':'Обновление…'
 el('cancel').disabled=el('save').disabled=true
 try{
  const res=await fetch(api(day),{headers:{'X-Demo':'1'},method:q?'POST':'GET',body:JSON.stringify(q)})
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
   if(q&&db.live&&['add','move','close','reopen'].includes(q.op)){
    const action={add:'Задача добавлена',move:'Дата плана обновлена',close:'Задача выполнена',reopen:'Задача снова в работе'}[q.op]
    el('notice').textContent='✓ '+action+(db.local?' · Проверено локально · ':' · Проверено в Google Drive · ')+stamp()
   }
   if(previous&&['close','reopen'].includes(q?.op)){
    const next=rankFor(db.tasks)
    const delta=next.xp-previous.xp
    if(delta)el('notice').textContent+=' · '+(delta>0?'+':'')+delta+' XP'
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
 if(!db||!b||busy)return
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
function navigate(id){
 if(id!=='library')relatedTask=null
 page=id
 if(page==='settings')syncDrive()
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
 select.replaceChildren(new Option('Без задачи',''),...db.tasks.filter(x=>x.assignable!==false||!db.live).map(x=>new Option((x.state==='x'?'✓ Выполнено · ':'')+x.project+' · '+x.title,x.id)))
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
 const items=db.books.filter(n=>(!relatedTask||linked(n,relatedTask))&&n.raw.toLowerCase().includes(query))
 el('books').innerHTML=bookCards(items)||
 '<p>'+(query?'Ничего не найдено':db.synced?'Конспекты сохраняются в «Конспекты.md»':'Здесь появятся конспекты проектов.')+'</p>'
}
function bookCards(items){
 return items.map((n,i)=>'<details '+(!i?'open':'')+'><summary>'+esc(n.subject)+'<small>'+
 esc([n.project,n.step,n.tags].filter(Boolean).join(' · '))+'</small></summary>'+
 (n.body===null?'<small>Структура файла изменилась. Только чтение.</small>':'<button class="linkBook" data-edit-book="'+db.books.indexOf(n)+'">Редактировать</button>')+
 '<p>'+esc(n.raw)+'</p><small>'+esc(db.synced?'Конспекты.md':n.file)+'</small></details>').join('')
}
el('findBook').oninput=showBooks
el('newBook').onclick=()=>openForm('book')
modal.oncancel=e=>{if(busy)e.preventDefault()}

const ranks=['Рекрут','Страж','Рыцарь','Герой','Легенда','Властелин','Божество','Титан']
const isStudy=t=>['AI','AQA','Обучение'].includes(t.project)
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
 el('rankButton').setAttribute('aria-label','Мой ранг · '+label)
 el('rankButton').title=label
 el('points').textContent=r.xp+' XP'
 el('rankName').textContent=r.name
 el('rankStars').textContent=r.top?'Высший ранг':'★'.repeat(r.stars)+'☆'.repeat(5-r.stars)
 el('rankSummary').textContent=label
 el('rankBar').value=r.top?starXP:r.xp%starXP
 el('rankNext').textContent=r.top?'Высший ранг достигнут':r.remaining+' XP до '+(r.stars===5?'ранга «'+ranks[r.tier+1]+'»':'следующей звезды')
 el('ladder').innerHTML=ranks.map((name,i)=>'<li '+(i===r.tier?'aria-current="step"':'')+'><span>'+name+'</span><span>'+i*5*starXP+' XP</span></li>').join('')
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
 const booksOf=c=>db.books.filter(n=>n.project===c.name)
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

let driveHandle
const testName='На сегодня — тест синхронизации.md'
el('pickDrive').onclick=async()=>{
 try{
  const [handle]=await window.showOpenFilePicker({multiple:false,types:[{description:'Markdown',accept:{'text/markdown':['.md']}}]})
  if(handle.name!==testName){driveState.textContent='Выберите только файл «'+testName+'»';return}
  if(await handle.requestPermission({mode:'readwrite'})!=='granted')throw Error()
  driveHandle=handle
  el('pickDrive').hidden=true
  await syncDrive()
 }catch(e){if(e.name!=='AbortError')driveState.textContent='Не удалось получить доступ к файлу.'}
}
async function browserNote(save,rev){
 async function read(){
  const file=await driveHandle.getFile()
  if(file.name!==testName||file.size>65536)throw Error()
  const bytes=await file.arrayBuffer()
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)
  const revision=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).join('-')
  return {text,revision}
 }
 if(save){
  const stream=await driveHandle.createWritable()
  try{
   if((await read()).revision!==rev){
    await stream.abort()
    return Response.json({},{status:409})
   }
   await stream.write(driveText.value)
   await stream.close()
  }catch(error){await stream.abort().catch(()=>{});throw error}
 }
 return Response.json(await read())
}

const stamp=()=>new Date().toLocaleTimeString('ru-RU')
let receipt=''
el('driveEdit').onclick=()=>{
 driveText.hidden=driveSave.hidden=true
 receipt=''
 syncDrive(false,true)
}
let syncing=false,baseline=null,dirty=false,reading=false
const driveText=el('driveText'),driveSave=el('driveSave'),driveState=el('driveState')
driveText.oninput=()=>{
 dirty=true
 driveSave.disabled=false
 driveState.textContent='Есть несохранённые изменения'
}
driveSave.onclick=()=>syncDrive(true)
el('driveReset').onclick=()=>syncDrive(false,true)
async function syncDrive(save=false,reset=false){
 if(db?.local){driveState.textContent='Локальная проверка. Google Drive отключён.';return}
 if(syncing)return
 syncing=true
 driveSave.disabled=true
 const rev=baseline?.revision
 if(save){
  driveText.readOnly=true
  driveSave.disabled=true
  driveState.textContent='Сохраняется…'
 }
 try{
  const res=driveHandle?await browserNote(save,rev):await fetch('/drive-test',{method:save?'POST':'GET',headers:{'X-Demo':'1'},body:save?JSON.stringify({revision:rev,text:driveText.value}):undefined})
  if(res.status===503){
   driveState.textContent='Подключение Google Drive API ещё не настроено.'
   return
  }
  if(res.status===404){
   el('pickDrive').hidden=!window.showOpenFilePicker
   driveState.textContent=window.showOpenFilePicker?'Выберите этот файл на диске Google Drive. Синхронизация работает, пока вкладка открыта.':'Для выбора файла откройте сайт в Chrome или Edge на ПК с Google Drive.'
   return
  }
  if(!res.ok&&res.status!==409)throw Error()
  const data=await res.json()
  if(res.status===409||(!reset&&!save&&dirty&&data.revision!==rev)){
   driveState.textContent='Конфликт. Скопируйте свой текст перед загрузкой новой версии.'
   el('driveReset').hidden=false
   driveSave.disabled=true
   return
  }
  if(!dirty||reset||save){
   if(save){
    receipt='✓ Сохранено и проверено · '+stamp()
   }else if(receipt&&baseline?.revision!==data.revision){
    receipt='Файл изменился в Drive · '+stamp()
   }
   if(reset)receipt=''
   baseline=data
   el('driveEdit').hidden=!receipt
   if(receipt){
    driveText.value=''
    dirty=false
    driveSave.hidden=driveText.hidden=el('driveReset').hidden=true
    driveState.textContent=receipt
    return
   }
   if(driveText.value!==data.text)driveText.value=data.text
   dirty=false
   driveSave.hidden=driveText.hidden=false
   driveSave.disabled=true
   el('driveReset').hidden=true
   driveState.textContent=data.pending?'Ожидает записи на ПК':data.message||'Файл доступен · автообновление включено'
  }
 }catch{
  driveState.textContent='Нет связи с файлом. Повторим автоматически.'
  driveSave.disabled=!dirty
 }finally{driveText.readOnly=false;syncing=false;if(dirty&&el('driveReset').hidden)driveSave.disabled=false}
}
async function autoUpdate(){
 if(document.hidden||reading||busy||$('dialog[open]'))return
 if(page==='settings')syncDrive()
 if(!db)return request()
 const previous=db
 reading=true
 try{
  const res=await fetch(api(db.day),{headers:{'X-Demo':'1'}})
  if(!res.ok)throw Error()
  const next=await res.json()
  if(busy||db!==previous||$('dialog[open]'))return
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


// Рисуем панораму в пиксельной сетке при изменении размера.
function landscape(){
 const canvas=$('canvas')
 if(!canvas.clientWidth)return
 const w=canvas.width=Math.round(canvas.clientWidth*.9),h=canvas.height=Math.round(canvas.clientHeight*.9)
 const c=canvas.getContext('2d'), horizon=Math.floor(h*.66)
 let seed=79
 const rand=()=> (seed=seed*16807%2147483647)/2147483647
 function gradient(g,stops){
  stops.forEach(([at,color])=>g.addColorStop(at,color))
  c.fillStyle=g
 }
 gradient(c.createLinearGradient(0,0,0,horizon),[[0,'#10074f'],[.32,'#3521c3'],[.54,'#495cff'],[.8,'#a297ff'],[.96,'#ffdae8'],[1,'#fffbea']])
 c.fillRect(0,0,w,horizon)
 for(let i=0;i<w*.17;i++){
  c.fillStyle='rgba(245,251,255,'+rand()*.8+')'
  c.fillRect(rand()*w,rand()*horizon*.8,1,1)
 }
 function star(x,y,r){
  gradient(c.createRadialGradient(x,y,0,x,y,r),[[0,'white'],[.15,'#e0ffff99'],[1,'#aabbff00']])
  c.fillRect(x-r,y-r,2*r,2*r)
  c.fillStyle='white'
  c.fillRect(x-.5,y-r,1,2*r)
  c.fillRect(x-r,y-.5,r*2,1)
 }
 star(w*.52,h*.29,5)
 function face(color,...points){
  c.beginPath()
  points.forEach(([x,y])=>c.lineTo(x,y))
  c.closePath()
  c.fillStyle=color
  c.fill()
 }
 for(let i=0;i<60;i++){
  const x=rand()*w,s=rand()*h*.07
  face('#7774c65c',[x-2*s,horizon],[x,horizon-s],[x+3*s,horizon])
 }
 const x=w*.69,y=h*.13,b=h*.14
 face('#1c1079',[x,y],[x+b,horizon],[x-b,horizon])
 face('#eceaff',[x,y],[x-b,horizon],[x-b*.55,horizon])
 face('#8874fe',[x,y],[x-b*.55,horizon],[x-b*.15,horizon])
 face('#090743',[x,y],[x+b*.25,horizon],[x+b,horizon])
 face('#5440dc',[x+b*1.6,h*.4],[x+b*1.1,horizon],[x+b*2.3,horizon])
 face('#ffebfb',[x+b*1.6,h*.4],[x+b*1.1,horizon],[x+b*1.5,horizon])
 const cx=w*.26,cy=h*.438,r=h*.185
 c.save()
 c.translate(cx,cy)
 c.beginPath()
 c.arc(0,0,r,0,Math.PI*2)
 c.clip()
 gradient(c.createLinearGradient(0,-r,0,r),[[0,'#fff'],[.05,'#726aff'],[.18,'#110944'],[.38,'#515bea'],[.5,'#fefbff'],[.52,'#fff0eb'],[.53,'#070531'],[.63,'#291db1'],[.81,'#abbaff'],[.94,'#392caa'],[1,'#fff']])
 c.fillRect(-r,-r,r*2,r*2)
 for(let i=0;i<150;i++){
  c.fillStyle='rgba(255,255,255,'+rand()*.5+')'
  c.fillRect((rand()*2-1)*r,rand()*.85*r+.08*r,rand()*r*.35,.8)
 }
 gradient(c.createRadialGradient(0,0,0,0,0,r),[[0,'#fff0'],[.65,'#09004000'],[.92,'#130838aa'],[1,'#f4ffff']])
 c.fillRect(-r,-r,2*r,2*r)
 c.restore()
 star(cx-r*.54,cy-r*.67,r*.47)
 // Вода отражает полосы неба со сдвигом по горизонтали.
 const mirror=document.createElement('canvas')
 mirror.width=w;mirror.height=horizon
 mirror.getContext('2d').drawImage(canvas,0,0)
 for(let i=0;i<h-horizon;i++){
  const t=i/(h-horizon),sy=Math.max(0,horizon-1-Math.round(i*1.32))
  c.drawImage(mirror,0,sy,w,1,0,horizon+i,w,1)
  for(let j=0;j<w;){
   const len=Math.ceil(2+rand()*(4+t*28)),offset=Math.round((rand()-.5)*(3+t*45))
   c.drawImage(mirror,j+offset,sy,len,1,j,horizon+i,len,1)
   c.fillStyle=rand()<.2?'rgba(227,242,255,'+rand()*.6+')':'rgba(11,4,119,'+(rand()*.48+t*.22)+')'
   c.fillRect(j,horizon+i,len,1)
   j+=len
  }
 }
}
new ResizeObserver(landscape).observe($('canvas'))

