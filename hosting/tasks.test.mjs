import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import vm from 'node:vm'
const ctx=vm.createContext({})
vm.runInContext(readFileSync(new URL('./tasks.mjs',import.meta.url),'utf8'),ctx)
const {changeTask,parseTasks}=ctx
const today='2026-12-22'
const src='1. [ ] Первая [[Ссылка]] #тест 📅 2027-01-03  \r\n2. [x] Закрытая\r\n- [ ] Повтор 🔁 every week\r\n- [ ] Задача ⏳ 2026-12-21 ^id\r\n'
assert.equal(parseTasks(src).length,4)
const q={id:'line-0',op:'move',plan:today}
const next=changeTask(src,q,today)
assert.equal(next,src.replace('03  ','03 ⏳ '+today+'  '))
assert.equal(changeTask(next,{...q,plan:''},today),src)
assert.equal(changeTask(src,{op:'close',id:'line-3'},today),src.replace('Задача ⏳ 2026-12-21','Задача ⏳ 2026-12-21 ✅ '+today).replace('[ ] Задача','[x] Задача'))
assert.equal(changeTask(src,{op:'add',text:'Телефон',plan:today,due:''},today),src+'- [ ] Телефон ⏳ '+today+'\r\n')
for(const id of ['line-1','line-2','line-12'])assert.throws(()=>changeTask(src,{...q,id},today))
console.log('Task format OK')
