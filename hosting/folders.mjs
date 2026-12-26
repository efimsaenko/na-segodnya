const folderMime='application/vnd.google-apps.folder'
async function driveIndex(auth){
 const index=new Map()
 let pageToken=''
 do{
  const args=new URLSearchParams({q:'trashed = false',pageSize:'1000',fields:'nextPageToken,files(id,name,mimeType,parents,md5Checksum,modifiedTime)',...(pageToken?{pageToken}:{})})
  const res=await fetch(google+'/drive/v3/files?'+args,{headers:auth,cache:'no-store',redirect:'error'})
  if(!res.ok)throw Error('index')
  const data=await res.json()
  for(const entry of data.files)index.set(entry.id,entry)
  pageToken=data.nextPageToken
 }while(pageToken)
 return index
}
function noteWorkspace(env,inventory,auth,read,patch,mode){
 const root=env.DRIVE_NOTES_ROOT,reserve=env.DRIVE_RESERVE
 const folders=new Map(),notes=new Map()
 const entries=[...inventory.values()]
 for(const entry of entries){
  if(entry.mimeType===folderMime&&entry.parents?.includes(root)&&/^[\p{L}\p{M}\p{N} ()_.,!+—-]{1,70}$/u.test(entry.name))folders.set(entry.id,entry.name)
 }
 const lookup=name=>[...folders].find(([,title])=>title===name)?.[0]
 async function metadata(path,method,data){
  const res=await fetch(google+'/drive/v3/files'+path,{method,headers:{...auth,'Content-Type':'application/json'},body:JSON.stringify(data),redirect:'error'})
  if(!res.ok)throw Error('metadata '+res.status)
  return res.json()
 }
 async function ensure(name){
  if(lookup(name))return lookup(name)
  const folder=await metadata('?fields=id','POST',{name,mimeType:folderMime,parents:[root]})
  folders.set(folder.id,name)
  return folder.id
 }
 function importNote(entry,doc,project){
  const text=doc.text.replaceAll('\r\n','\n')
  const file='Конспект — '+entry.id+'.md'
  let raw
  if(/^<!-- \{.*\} -->\n# /.test(text)){
   const parts=text.split('\n')
   const info=JSON.parse(parts[0].slice(5,-4))
   if(info.project!==project){
    info.project=project
    info.step=''
    parts[0]='<!-- '+JSON.stringify(info)+' -->'
    parts[3]='Проект: [[Проект — '+project+'|'+project+']]'
    if(parts[4]?.startsWith('Этап: [['))parts.splice(4,1)
   }
   raw=decodePages([headings[0],headings[1]+separator+parts.join('\n')]).files[0][1]
  }else{
   const title=text.match(/^# (.+)/)?.[1]||entry.name.slice(0,-3)
   const info={subject:title,project,step:'',tags:'',taskId:'',created:Date.parse(entry.modifiedTime),updated:Date.parse(entry.modifiedTime)}
   raw='<!-- '+JSON.stringify(info)+' -->\n# '+title+'\n\nПроект: [[Проект — '+project+'|'+project+']]\n\n'+text.replace(/^# .+\n\n?/,'')
  }
  notes.set(file,{entry,doc,raw,project})
  return [file,raw]
 }
 async function load(){
  const children=entries.filter(e=>folders.has(e.parents?.[0])&&/\.md$/i.test(e.name)&&!e.mimeType.startsWith('application/vnd.google-apps.'))
  return Promise.all(children.map(async e=>importNote(e,await read(mode,e.id),folders.get(e.parents[0]))))
 }
 async function save(files){
  for(const [file,raw] of [...files]){
   if(!file.startsWith('Конспект — '))continue
   const old=notes.get(file)
   if(old?.raw===raw)continue
   const meta=JSON.parse(raw.split('\n')[0].slice(5,-4))
   const parent=await ensure(meta.project)
   let entry=old?.entry
   if(!entry){
    entry=entries.find(e=>e.parents?.includes(reserve)&&/^slot-\d+\.txt$/.test(e.name)&&e.md5Checksum===createHash('md5').update('reserve').digest('hex'))
    if(!entry)return 507
   }
   const doc=old?.doc||await read(mode,entry.id,true)
   if(!doc.etag||!old&&doc.text!=='reserve')return 409
   if(old)await env.BUCKET.put('drive/previous-'+entry.id,doc.text)
   const result=await patch(doc,raw,doc.etag,entry.id)
   if(result.status===412)return 409
   if(!result.ok)throw Error('note write')
   if(entry.parents[0]!==parent){
    const base=meta.subject.replace(/[\\/:*?"<>|#^[\]]/g,' ').trim().slice(0,90)||'Конспект'
    let name=old?entry.name:base+'.md'
    if(entries.some(e=>e.parents?.includes(parent)&&e.name===name))name=base+' '+entry.id.slice(-6)+'.md'
    const args=new URLSearchParams({addParents:parent,removeParents:entry.parents[0],fields:'id,name,parents,mimeType,modifiedTime,md5Checksum'})
    entry=await metadata('/'+entry.id+'?'+args,'PATCH',{name,mimeType:'text/markdown'})
    if(!entry.parents?.includes(parent))throw Error('move')
   }
   const fresh=await read(mode,entry.id,true)
   if(fresh.text!==raw)return 409
   const [key]=importNote(entry,fresh,meta.project)
   if(file!==key){files.delete(file);files.set(key,raw)}
  }
  return 200
 }
 const version=()=>[...notes].map(([key,n])=>key+n.doc.version+n.project+n.entry.name).sort().join()
 const path=file=>{const n=notes.get(file);return n&&n.project+'/'+n.entry.name}
 return {load,save,version,path,ensure,folders}
}
