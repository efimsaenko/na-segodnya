const dailyStart='<!-- today:routine -->',dailyEnd='<!-- /today:routine -->'
const habits={sport:'Спорт',study:'Учёба',english:'Английский'}
function parseRoutine(text){
 const data={steps:0,sport:false,study:false,english:false,entries:[]}
 if(!text.includes(dailyStart))return data
 const body=text.split(dailyStart)[1].split(dailyEnd)[0]
 data.steps=Number(body.match(/^Шаги: (\d+)/m)?.[1]||0)
 for(const [key,label] of Object.entries(habits))data[key]=body.includes('- [x] '+label)
 data.entries=body.split(/\r?\n/).filter(l=>l.startsWith('- 💬 ')).map(l=>l.slice(5))
 return data
}
function dailyChange(text,q){
 const nl=text.includes('\r\n')?'\r\n':'\n'
 const {field,value}=q
 if(!text.includes(dailyStart)){
  if(text.includes(dailyEnd))throw Error('format')
  text+=(text?nl+nl:'# '+q.day+nl+nl)+[dailyStart,'## Рутина','Шаги: 0',...Object.values(habits).map(h=>'- [ ] '+h),'','### Записи дня',dailyEnd,''].join(nl)
 }
 const parts=text.split(dailyStart)
 const tail=parts[1].split(dailyEnd)
 if(parts.length!==2||tail.length!==2)throw Error('format')
 let body=tail[0]
 if(field==='entry'&&typeof value==='string'&&value.trim()&&value.length<=800&&!/[\r\n]|<!--/.test(value)){
  body+='- 💬 '+value.trim()+nl
 }else if(field==='steps'&&Number.isInteger(value)&&value>=0&&value<=200000&&/^Шаги: \d+/m.test(body)){
  body=body.replace(/^Шаги: \d+/m,'Шаги: '+value)
 }else if(Object.hasOwn(habits,field)&&typeof value==='boolean'){
  const line='- ['+(value?'x':' ')+'] '+habits[field]
  body=body.replace('- ['+(value?' ':'x')+'] '+habits[field],line)
  if(!body.includes(line))throw Error('format')
 }else throw Error('value')
 return parts[0]+dailyStart+body+dailyEnd+tail[1]
}
async function dailyStore(env,index,auth,mode,read,patch,today){
 const root=env.DRIVE_DAILY_ID
 const all=[...index.values()]
 const name=today+'.md'
 const matches=all.filter(e=>e.parents?.includes(root)&&[name,today.split('-').reverse().join('-')+'.md'].includes(e.name))
 if(matches.length>1)throw Error('duplicate date')
 let entry=matches[0]
 let record=entry?await read(mode,entry.id):null
 async function write(q){
  if(q.day!==today)return 409
  let text
  try{text=dailyChange(record?.text||'',q)}catch{return 400}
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
  return record.text===text?200:409
 }
 return {write,get version(){return record?.version||''},get data(){return parseRoutine(record?.text||'')}}
}
