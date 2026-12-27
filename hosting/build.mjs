import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs'
const read=f=>readFileSync(f,'utf8').replace(/^\uFEFF/,'')
const assets=Object.fromEntries(['index.html','app.css','app.js','icon.svg'].map(f=>[f==='index.html'?'/':'/'+f,read(f)]))
assets['/ranks.jpg']=readFileSync('ranks.jpg').toString('base64')
assets['/apple-touch-icon.png']=readFileSync('apple-touch-icon.png').toString('base64')
// Reuse the local Markdown adapter with request-scoped virtual files.
function wrap(file,exports){
 const body=read(file+'.mjs').replace(/^import .*$/gm,'').replace(/^export /gm,'')
 return 'const {'+exports+'}=(()=>{\n'+body+'\nreturn {'+exports+'}})()\n'
}
const implementation=wrap('notebooks','catalog,notebooks')+
 'const seedsCatalog=catalog\n'+wrap('projects','deriveProgress,projectStore')+wrap('demo','demo,today')
const worker=read('routine.mjs')+'\n'+read('folders.mjs')+'\n'+read('pages.mjs')+'\n'+read('tasks.mjs')+'\n'+read('google.mjs')+'\n'+read('worker.mjs').replace('/* ASSETS */{}',()=>JSON.stringify(assets)).replace('/* ADAPTER */',()=>implementation)
mkdirSync('dist/server',{recursive:true})
mkdirSync('dist/.openai',{recursive:true})
copyFileSync('.openai/hosting.json','dist/.openai/hosting.json')
writeFileSync('dist/server/index.js',worker)


