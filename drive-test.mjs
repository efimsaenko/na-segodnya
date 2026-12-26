import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
export const name='На сегодня — тест синхронизации.md'
export function testNote(dir,change){
 const file=path.join(dir,name)
 const stat=fs.lstatSync(file)
 if(!stat.isFile()||stat.size>65536)throw Error('Файл недоступен')
 const bytes=fs.readFileSync(file)
 const revision=createHash('sha256').update(bytes).digest('hex')
 const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)
 if(!change)return {revision,text}
 if(revision!==change.revision)throw Error('Конфликт')
 if(typeof change.text!=='string'||change.text.length>16000)throw Error('Размер')
 const next=Buffer.from(change.text)
 if(!fs.readFileSync(file).equals(bytes))throw Error('Конфликт')
 fs.writeFileSync(file,next,{flag:'r+'})
 fs.truncateSync(file,next.length)
 return testNote(dir)
}
