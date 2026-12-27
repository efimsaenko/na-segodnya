import assert from 'node:assert/strict'
import worker from '../.site-work/dist/server/index.js'
const store=new Map()
const env={BUCKET:{
 async get(k){const v=store.get(k);return v&&{etag:v.etag,json:()=>JSON.parse(v.body)}},
 async put(k,body,{onlyIf}){
  if(store.get(k)?.etag!==onlyIf.etagMatches)return null
  store.set(k,{etag:crypto.randomUUID(),body})
  return true
 }
}}
const origin='https://test.invalid'
const send=(user,q)=>worker.fetch(new Request(origin+'/api',{headers:{'X-Demo':'1',Origin:origin,'oai-authenticated-user-id':user},method:q?'POST':'GET',body:JSON.stringify(q)}),env)
assert.equal((await send('')).status,403)
const a=await (await send('a')).json()
const q={key:crypto.randomUUID(),op:'close',id:'1-0',version:a.version,day:a.day,plan:''}
const statuses=await Promise.all([send('a',q),send('a',{...q,key:crypto.randomUUID()})])
assert.deepEqual(statuses.map(r=>r.status).sort(),[200,409])
assert.equal((await send('a',q)).status,200)
for(const user of ['a','b']){
 const db=await (await send(user)).json()
 assert.equal(db.tasks.find(t=>t.id==='1-0').state,user==='a'?'x':' ')
}
console.log('Worker OK')
import {generateKeyPairSync,createHash} from 'node:crypto'
env.DRIVE_MODE='live'
env.DRIVE_TASK_ID='fake'
env.DRIVE_ACCOUNT=JSON.stringify({client_email:'test@example.invalid',private_key:generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'pem',type:'pkcs8'})})
let md='1. [ ] Первая\n',revision=1
const get=env.BUCKET.get,put=env.BUCKET.put
env.BUCKET.get=k=>k==='drive/validated-etag-v1'?{text:()=> 'v2'}:get(k)
env.BUCKET.put=(k,v,o)=>o?put(k,v,o):store.set(k,{body:v})
const docs={projects:'# Проекты и этапы',books:'# Конспекты'}
env.DRIVE_PROJECTS_ID='projects'
env.DRIVE_BOOKS_ID='books'
globalThis.fetch=async (url,opts)=>{
 if(url.includes('oauth2'))return Response.json({access_token:'fake',expires_in:3600})
 const name=url.split('/files/')[1].split('?')[0]
 if(name!=='fake'){
  if(url.includes('upload')){docs[name]=opts.body;return Response.json({})}
  if(url.includes('alt=media'))return new Response(docs[name])
  return Response.json({etag:'doc',md5Checksum:createHash('md5').update(docs[name]).digest('hex')})
 }
 if(url.includes('upload')){
  assert.equal(opts.headers['If-Match'],String(revision++))
  md=opts.body
  return Response.json({})
 }
 if(url.includes('alt=media'))return new Response(md)
 return Response.json({etag:String(revision),md5Checksum:createHash('md5').update(md).digest('hex')})
}
let live=await (await send('a')).json()
async function save(op,fields){
 const r=await send('a',{op,day:live.day,key:crypto.randomUUID(),version:live.version,...fields})
 assert.equal(r.status,200,op+' '+r.status)
 live=await r.json()
}
assert.equal(live.tasks.length,1)
const project='Курс',step='Начало'
await save('project',{text:project})
await save('stage',{project,index:-1,text:step})
await save('add',{text:'Урок',p:2,step,plan:'',due:''})
assert.equal(store.get('drive/previous-fake').body,'1. [ ] Первая\n')
const id=live.tasks[1].id
const book={subject:'Урок',body:'Текст',tags:'#курс',project,step,taskId:id}
await save('book',book)
const {file,revision:rev}=live.books[0]
await save('book',{...book,file,revision:rev,body:'Правка'})
assert.equal(live.books[0].file,file)
await save('move',{id,p:2,step,plan:live.day})
await save('close',{id})
assert.equal(live.catalog[2].finished,true)
await save('reopen',{id})
assert.equal(live.catalog[2].finished,false)
await save('stage',{project,index:0,text:'Глава'})
md='- [ ] Из Obsidian\n'+md
assert.equal((await send('a',{...q,version:live.version})).status,409)
live=await (await send('a')).json()
assert.equal(live.tasks[2].step,'Глава')
assert.equal(live.books[0].step,'Глава')
assert.equal(live.tasks[2].id,live.books[0].taskId)
assert.equal(live.books[0].body,'Правка')
console.log('Live workspace OK (mock Drive)')
assert.match(docs.projects,/## Глава/)
assert.match(docs.books,/Правка/)
docs.books=docs.books.replace('Правка','Из файла')
docs.projects+='\n\n<!-- next -->\n\n# Новый\n\nВ работе\n\n## Шаг\n- [x] Этап выполнен\n'
live=await (await send('a')).json()
assert.equal(live.books[0].body,'Из файла')
assert.equal(live.catalog.find(c=>c.name==='Новый').done[0],true)
console.log('Pages OK')
env.DRIVE_NOTES_ROOT='notes'
env.DRIVE_RESERVE='reserve'
env.DRIVE_SOURCES=JSON.stringify([{id:'study',name:'Урок',project:'Курс',step:'Глава',study:true}])
docs.study='- [ ] Повторить урок ⏳ 2020-01-02\n'
docs.slot='reserve'
const folder={id:'folder',name:'Курс',mimeType:'application/vnd.google-apps.folder',parents:['notes']}
const slot={id:'slot',name:'slot-001.txt',parents:['reserve'],mimeType:'text/plain'}
const baseFetch=globalThis.fetch
let downloads=0
globalThis.fetch=async(url,opts)=>{
 if(url.includes('/files?'))return Response.json({files:[folder,...[slot,{id:'study'},{id:'projects'},{id:'fake'}].map(e=>({...e,md5Checksum:createHash('md5').update(e.id==='fake'?md:docs[e.id]).digest('hex')}))]})
 if(url.includes('addParents=')){
  Object.assign(slot,JSON.parse(opts.body),{parents:['folder']})
  return Response.json(slot)
 }
 if(url.includes('alt=media'))downloads++
 return baseFetch(url,opts)
}
live=await (await send('a')).json()
const study=live.tasks.find(t=>t.study)
assert.equal(study.plan,'2020-01-02')
const count=downloads
await send('a')
assert.equal(downloads,count)
await save('move',{id:study.id,p:live.catalog.findIndex(c=>c.name==='Курс'),step:'Глава',plan:'2027-01-01'})
assert.match(docs.study,/2027-01-01/)
await save('book',{...book,step:'Глава',taskId:study.id})
assert.equal(slot.name,'Урок.md')
assert.equal(live.books[0].path,'Курс/Урок.md')
docs.slot=docs.slot.replace('Текст','Ответ')
live=await (await send('a')).json()
assert.equal(live.books[0].body,'Ответ')
await save('book',{...book,step:'Глава',taskId:study.id,file:live.books[0].file,revision:live.books[0].revision,body:'Итог'})
assert.match(docs.slot,/Итог/)
console.log('Folders, linked sources and cache OK')
env.DRIVE_DAILY_ID='journal'
const firstFetch=globalThis.fetch
docs.day='---\ntags: day\n---\n\n## Итог дня\nЗапись из Obsidian\n'
const original=docs.day
globalThis.fetch=async (url,options)=>{
 const res=await firstFetch(url,options)
 if(!url.includes('/files?'))return res
 const index=await res.json()
 index.files.push({id:'day',parents:['journal'],name:live.today+'.md',md5Checksum:createHash('md5').update(docs.day).digest('hex')})
 return Response.json(index)
}
live=await (await send('a')).json()
await save('routine',{field:'sport',value:true})
await save('routine',{field:'entry',value:'Прогулка'})
assert.ok(docs.day.includes('tags: day'))
assert.ok(docs.day.includes(original.slice(original.indexOf('## Итог дня'))))
assert.ok(!docs.day.includes('Шаги:'))
assert.equal(live.routine.sport,true)
assert.deepEqual(live.routine.entries,['Прогулка'])
docs.day=docs.day.replace('tags: day','tags: day\nШаги: 4700').replace('Прогулка','Вечер')
live=await (await send('a')).json()
assert.deepEqual(live.routine.entries,['Вечер'])
await save('routine',{field:'english',value:true})
assert.ok(docs.day.includes('Шаги: 4700'))
console.log('Daily note OK')
const extraHabit={id:'h-'+crypto.randomUUID(),name:'Прогулка'}
const sport=live.routine.items.find(i=>i.id==='sport')
await save('routine',{field:'items',value:[extraHabit,sport]})
assert.ok(docs.day.includes('Прогулка: false\nСпорт: true'))
assert.ok(!docs.day.includes('Английский:'))
assert.deepEqual((await (await send('a')).json()).routine.items,[extraHabit,sport])
docs.day=docs.day.replace('Прогулка: false','Прогулка: true')
live=await (await send('a')).json()
assert.equal(live.routine[extraHabit.id],true)
await save('routine',{field:'items',value:[sport,extraHabit]})
assert.ok(docs.day.includes('Спорт: true\nПрогулка: true'))
assert.ok(docs.day.includes('Вечер'))
console.log('Custom habits OK')
