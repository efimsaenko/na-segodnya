import {chromium} from 'playwright-core'
import {server} from './server.mjs'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const root=fs.mkdtempSync('.vault-test-')
const srv=server(root).listen(0,'127.0.0.1')
await once(srv,'listening')
const b=await chromium.launch({channel:'chrome'})
try{
 const p=await b.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true})
 p.setDefaultTimeout(5000)
 const url='http://127.0.0.1:'+srv.address().port
 const db=await (await fetch(url+'/api',{headers:{'X-Demo':'1'}})).json()
 db.live=true
 db.writable=true
 db.routine={steps:0,entries:[]}
 let writes=0,fail=true
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 let release
 const blocked=new Promise(done=>{release=done})
 await p.route('**/api?*',async route=>{
  if(route.request().method()==='POST'){
   const q=route.request().postDataJSON()
   writes++
   await blocked
   if(fail)return route.fulfill({status:503})
   assert.equal(q.version,db.version)
   db.version=String(writes)
   if(q.op==='close')db.tasks.find(t=>t.id===q.id).state='x'
   else db.routine[q.field]=q.value
  }
  await route.fulfill({json:db})
 })
 await p.goto(url)
 const check=p.locator('[data-close="1-0"]')
 await check.evaluate(e=>e.scrollIntoView({block:'center'}))
 const pos=await check.boundingBox()
 for(let n=0;n<2;n++)await p.touchscreen.tap(pos.x+18,pos.y+20)
 console.log(errors,pos,writes)
 await check.waitFor({state:'hidden'})
 await p.locator('#stepsCount').fill('2400')
 await p.locator('#recordSteps').tap()
 await p.locator('#settings').tap()
 assert.equal(writes,1)
 release()
 await p.waitForSelector('#syncError')
 fail=false
 await p.click('#retry')
 await p.waitForFunction(()=>sessionStorage.getItem('today.pending.v1')===null)
 assert.equal(writes,3)
 assert.equal(db.routine.steps,2400)
 await p.click('#home')
 assert.equal(await check.count(),0)
 await p.click('#completed')
 await check.waitFor()
 await p.click('#toToday')
 assert.equal(await p.inputValue('#stepsCount'),'2400')
 assert.equal(await p.evaluate(()=>visualViewport.scale),1)
 assert.deepEqual(errors,[])
 console.log('Mobile queue OK')
}finally{await b.close();srv.close();fs.rmSync(root,{recursive:true,force:true})}

