const headings=['# Проекты и этапы','# Конспекты']
const separator='\n\n<!-- next -->\n\n'
function encodePages(files,links){
 const pages=headings.map(h=>[h])
 pages[0].push('<!-- links '+JSON.stringify(links)+' -->')
 for(const [name,raw] of files){
  if(raw.includes(separator))throw Error('separator')
  if(name.startsWith('Проект — '))pages[0].push(raw)
  else pages[1].push('<!-- file '+encodeURIComponent(name)+' -->\n'+raw)
 }
 return pages.map(parts=>parts.join(separator))
}
function decodePages(texts){
 const files=new Map()
 let links={}
 for(const [i,text] of texts.entries()){
  const parts=text.replaceAll('\r\n','\n').split(separator)
  if(parts.shift().trimEnd()!==headings[i])throw Error('heading')
  for(let raw of parts){
   if(!i){
    const map=raw.match(/^<!-- links (.+) -->\s*$/)
    if(map){
     links=JSON.parse(map[1])
     for(const [key,val] of Object.entries(links)){
      if(!/^[a-f0-9]{64}$/.test(key)||typeof val.project!=='string'||typeof val.step!=='string'||Object.keys(val).length!==2)throw Error('link')
     }
     continue
    }
    const title=raw.match(/^# ([\p{L}\p{M}\p{N} ()_.,!+—-]{1,70})\n/u)?.[1]
    const file='Проект — '+title+'.md'
    if(!title||files.has(file))throw Error('project')
    files.set(file,raw)
   }else{
    const header=raw.match(/^<!-- file (.+) -->\n/)
    const file=header?decodeURIComponent(header[1]):'Конспект — '+hashText(raw)+'.md'
    if(files.has(file)||!/^Конспект — [^/\\\n]+\.md$/.test(file))throw Error('file')
    raw=raw.slice(header?.[0].length||0)
    const old=raw.match(/^<!-- (.+) -->\n/)
    const meta=old?JSON.parse(old[1]):{created:0,updated:0,taskId:''}
    const lines=raw.slice(old?.[0].length||0).split('\n')
    const subject=lines[0]?.match(/^# (.+)$/)?.[1]
    const project=lines[2]?.match(/^Проект: \[\[Проект — ([^|\]]+)(?:\|[^\]]+)?\]\]$/)?.[1]
    if(!subject||!project||lines[1]!=='')throw Error('book')
    let j=3
    const step=lines[j]?.match(/^Этап: \[\[Проект — [^#]+#([^|\]]+)(?:\|[^\]]+)?\]\]$/)?.[1]||''
    if(step)j++
    if(lines[j]?.startsWith('Задача: [['))j++
    else meta.taskId=''
    const tags=lines[j+1]?.startsWith('#')&&lines[j+2]===''?lines[j+1]:''
    Object.assign(meta,{subject,project,step,tags})
    lines[2]='Проект: [[Проект — '+project+'|'+project+']]'
    if(step)lines[3]='Этап: [[Проект — '+project+'#'+step+'|'+step+']]'
    files.set(file,'<!-- '+JSON.stringify(meta)+' -->\n'+lines.join('\n'))
   }
  }
 }
 return {files:[...files],links}
}
