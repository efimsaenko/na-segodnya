import {chromium} from 'playwright-core'
import {createServer} from 'node:http'
import fs from 'node:fs'
import {once} from 'node:events'
import assert from 'node:assert/strict'
const srv=createServer((req,res)=>{
 const f=req.url.slice(1)||'index.html'
 if(!['index.html','app.js','app.css','icon.svg','ranks.jpg','apple-touch-icon.png'].includes(f)){res.writeHead(404);res.end();return}
 res.setHeader('content-type',({js:'text/javascript',css:'text/css',html:'text/html',svg:'image/svg+xml',jpg:'image/jpeg',png:'image/png'})[f.split('.').pop()])
 res.end(fs.readFileSync('docs/'+f))
}).listen(0,'127.0.0.1')
await once(srv,'listening')
const b=await chromium.launch({channel:'chrome'})
try{
 const p=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2})
 p.setDefaultTimeout(4000)
 p.on('pageerror',e=>console.log(e.message))
 const shot=async n=>{assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);await p.screenshot({path:'docs/'+n+'.png'})}
 await p.goto('http://127.0.0.1:'+srv.address().port)
 await p.waitForSelector('article')
 await p.click('#openRoutine')
 await p.click('[data-habit="sport"]')
 await p.click('#closeRoutine')
 await p.click('#journal summary')
 await p.fill('#quick','Разобрал метрики. Завтра проверю на примере.')
 await p.click('#sendEntry')
 await p.click('#journal summary')
 await shot('day')
 await p.click('#projects')
 await p.locator('[data-card]').nth(1).click()
 await shot('project')
 await p.click('#library')
 await p.click('#newBook')
 await p.fill('#subject','Метрики качества')
 await p.fill('#body','Сравнить точность и полноту на двух примерах.')
 await p.click('#save')
 await p.waitForSelector('details summary:has-text("Метрики")')
 await p.click('#settings')
 await p.selectOption('#theme','dark')
 await shot('account')
 await p.click('#rankButton')
 assert.equal(await p.locator('#ladder .outfit').count(),8)
 await shot('ranks')
 await p.click('#rankClose')
 await p.click('#home')
 await p.click('#completed')
 await shot('history')
 await p.reload()
 await p.waitForSelector('article')
 assert.equal(await p.getAttribute('[data-habit=sport]','aria-pressed'),'true')
 console.log('Demo OK')
}finally{await b.close();srv.close()}
