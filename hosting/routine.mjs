const dailyStart='<!-- today:routine -->',dailyEnd='<!-- /today:routine -->'
const baseHabits={sport:'Спорт',study:'Учеба',english:'Английский',book:'Чтение'}
const defaultItems=()=>Object.entries(baseHabits).map(([id,name])=>({id,name}))
const habitKey=s=>s.toLowerCase().replaceAll('ё','е')
function validateItems(items){
 if(!Array.isArray(items)||items.length>40)throw Error('items')
 const names=new Set(),ids=new Set()
 return items.map(({id,name})=>{
  if(typeof name!=='string'||!/^([\p{L}\p{N}]|\p{Extended_Pictographic})/u.test(name)||!name||name!==name.trim()||name.length>60||/[:\r\n#<>[\]{}]/.test(name)||/^[\-!?&*%|@'">]/.test(name))throw Error('name')
  if(typeof id!=='string'||!(Object.hasOwn(baseHabits,id)||/^h-[a-f0-9-]{36}$/.test(id)))throw Error('id')
  const key=habitKey(name)
  if(['tags','aliases','cssclasses','встал в','потратил','уснул в','оценка','фокус дня','первый шаг','шаги','кол-во шагов тыс.','true','false','null'].includes(key)||names.has(key)||ids.has(id))throw Error('reserved')
  names.add(key)
  ids.add(id)
  return {id,name}
 })
}
function splitDaily(text){
 const nl=text.includes('\r\n')?'\r\n':'\n'
 const bom=text.startsWith('\uFEFF')?'\uFEFF':''
 const lines=text.slice(bom.length).split(nl)
 const end=lines[0]==='---'?lines.indexOf('---',1):0
 if(end<0)throw Error('frontmatter')
 return {nl,bom,fields:end?lines.slice(1,end):[],body:lines.slice(end?end+1:0).join(nl)}
}
function parseRoutine(text,items){
 const data={items,entries:[]}
 const {fields,body}=splitDaily(text)
 for(const {id,name} of items){
  const field=fields.find(line=>habitKey(line.split(':')[0])===habitKey(name))
  data[id]=field?/^\s*true\s*(#.*)?$/i.test(field.slice(field.indexOf(':')+1)):
    body.split(/\r?\n/).some(line=>habitKey(line.trim())==='- [x] '+habitKey(name))
 }
 data.entries=body.split(/\r?\n/).filter(l=>l.startsWith('- 💬 ')).map(l=>l.slice(5))
 return data
}
function dailyChange(text,q,items,template){
 const {field,value}=q
 const previous=parseRoutine(text,items)
 const next=field==='items'?validateItems(value):items
 if(field==='entry'){
  if(typeof value!=='string'||!value.trim()||value.length>800||/[\r\n]|<!--/.test(value))throw Error('entry')
 }else if(field!=='items'){
  if(!items.some(item=>item.id===field)||typeof value!=='boolean')throw Error('value')
  previous[field]=value
 }
 const {nl,bom,fields,body}=splitDaily(text||template.replaceAll('{{date:YYYY-MM-DD}}',q.day))
 const known=new Set([...items,...next].map(h=>habitKey(h.name)))
 const values=new Map()
 let position=-1
 const keep=fields.filter(line=>{
  const key=habitKey(line.split(':')[0])
  if(!known.has(key)||!line.includes(':'))return true
  if(!/^[^:]+:\s*(true|false)?\s*$/i.test(line)||values.has(key))throw Error('property collision')
  if(position<0)position=fields.indexOf(line)
  values.set(key,/:\s*true\s*$/i.test(line))
  return false
 })
 const rows=next.map(({name,id})=>name+': '+(previous[id]??values.get(habitKey(name))??false))
 keep.splice(position<0?keep.length:position,0,...rows)
 let content=body
 if(field==='entry'){
  if(!content.includes(dailyStart))content+=nl+nl+dailyStart+nl+'### Записи дня'+nl+dailyEnd+nl
  if(content.split(dailyEnd).length!==2||content.split(dailyStart).length!==2)throw Error('format')
  content=content.replace(dailyEnd,()=>'- 💬 '+value.trim()+nl+dailyEnd)
 }
 return bom+['---',...keep,'---',content].join(nl)
}

async function dailyStore(env,index,auth,mode,read,patch,today){
 const root=env.DRIVE_DAILY_ID
 const key='routine/settings-'+root
 const saved=await env.BUCKET.get(key)
 let items=saved?validateItems(await saved.json()):defaultItems()
 const template=['---','tags: [daily, journal]','---','',dailyStart,'### Записи дня',dailyEnd,''].join('\n')
 const all=[...index.values()]
 const name=today+'.md'
 const matches=all.filter(e=>e.parents?.includes(root)&&[name,today.split('-').reverse().join('-')+'.md'].includes(e.name))
 if(matches.length>1)throw Error('duplicate date')
 let entry=matches[0]
 let record=entry?await read(mode,entry.id):null
 async function write(q){
  if(q.day!==today)return 409
  let text
  try{text=dailyChange(record?.text||'',q,items,template)}catch{return 400}
  if(Buffer.byteLength(text)>512000)return 413
  if(!entry)entry=all.find(e=>e.parents?.includes(env.DRIVE_RESERVE)&&/^slot-\d+\.txt$/.test(e.name)&&e.md5Checksum===createHash('md5').update('reserve').digest('hex'))
  if(!entry)return 507
  const doc=record||await read(mode,entry.id,true)
  if(!doc.etag||!record&&doc.text!=='reserve')return 409
  if(record)await env.BUCKET.put('drive/previous-'+entry.id,doc.text)
  const result=await patch(doc,text,doc.etag,entry.id)
  if(!result.ok)return result.status===412?409:502
  if(!record){
   const params=new URLSearchParams({addParents:root,removeParents:env.DRIVE_RESERVE,fields:'parents'})
   const moved=await fetch(google+'/drive/v3/files/'+entry.id+'?'+params,{method:'PATCH',headers:{...auth,'Content-Type':'application/json'},body:JSON.stringify({name,mimeType:'text/markdown'}),redirect:'error'})
   if(!moved.ok||!(await moved.json()).parents?.includes(root))return 502
  }
  record=await read(mode,entry.id,true)
  if(record.text!==text)return 409
  if(q.field==='items'){
   items=validateItems(q.value)
   const onlyIf=saved?{etagMatches:saved.etag}:{etagDoesNotMatch:'*'}
   if(!await env.BUCKET.put(key,JSON.stringify(items),{onlyIf}))return 409
  }
  return 200
 }
 return {write,get version(){return (record?.version||'')+JSON.stringify(items)},get data(){return parseRoutine(record?.text||'',items)}}
}
