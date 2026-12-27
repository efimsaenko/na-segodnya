import {chromium,webkit} from 'playwright-core'
import {server} from './server.mjs'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const root=fs.mkdtempSync('.vault-test-')
const srv=server(root).listen(0,'127.0.0.1')
await once(srv,'listening')
const b=process.env.TEST_WEBKIT?await webkit.launch():await chromium.launch({channel:'chrome'})
try{
 const p=await b.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true})
 p.setDefaultTimeout(5000)
 const url='http://127.0.0.1:'+srv.address().port
 const db=await (await fetch(url+'/api',{headers:{'X-Demo':'1'}})).json()
 db.live=true
 db.writable=true
 db.routine={entries:[]}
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

 await check.waitFor({state:'hidden'})
 assert.equal(await p.locator('[data-habit=sport]').isVisible(),false)
 await p.tap('#openRoutine')
 await p.locator('[data-habit=sport]').tap()
 await p.tap('#closeRoutine')
 await p.locator('#settings').tap()
 assert.equal(writes,1)
 release()
 await p.waitForSelector('#syncError')
 fail=false
 await p.click('#retry')
 await p.waitForFunction(()=>sessionStorage.getItem('today.pending.v1')===null)
 assert.equal(writes,3)
 assert.equal(db.routine.sport,true)
 await p.click('#home')
 assert.equal(await check.count(),0)
 await p.click('#completed')
 await check.waitFor()
 await p.click('#toToday')
 assert.equal(await p.locator('#stepsCount').count(),0)
 assert.equal(await p.getAttribute('[data-habit=sport]','aria-pressed'),'true')
 await p.evaluate(()=>{window.taps=[];document.addEventListener('touchend',e=>window.taps.push(e.defaultPrevented))})
 const title=await p.locator('h1').boundingBox()
 for(let n=0;n<2;n++)await p.touchscreen.tap(title.x+15,title.y+12)
 assert.deepEqual(await p.evaluate(()=>window.taps),[false,true])
 assert.equal(await p.evaluate(()=>visualViewport.scale),1)
 await p.click('#settings')
 await p.fill('#habitName','Прогулка')
 await p.click('#habitAdd')
 await p.click('#habitRows > div:last-child [data-order=up]')
 await p.click('#habitRows > div:last-child [data-order=remove]')
 await p.click('#habitSave')
 await p.waitForFunction(()=>sessionStorage.getItem('today.pending.v1')===null)
 await p.click('#toToday')
 assert.equal(await p.locator('#habits button:last-child').textContent(),'Прогулка')
 await p.reload()
 await p.click('#openRoutine')
 await p.waitForSelector('[data-habit=sport]')
 assert.equal(await p.locator('#habits button:last-child').textContent(),'Прогулка')
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),375)
 assert.deepEqual(errors,[])
 console.log('Mobile queue OK')
}finally{await b.close();srv.close();fs.rmSync(root,{recursive:true,force:true})}

