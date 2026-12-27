import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs'
const read=f=>readFileSync(f,'utf8').replace(/^\uFEFF/,'')
mkdirSync('docs',{recursive:true})
for(const f of ['icon.svg','ranks.jpg','apple-touch-icon.png','app.css'])copyFileSync(f,'docs/'+f)
const html=read('index.html').replaceAll('="/','="./').replace('</header>','<small>Демо · Данные в браузере</small></header>').replace('<title>','<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; connect-src \'none\'; object-src \'none\'; base-uri \'none\'"><title>')
writeFileSync('docs/index.html',html)
function wrap(file,exports){
 const body=read(file+'.mjs').replace(/^import .*$/gm,'').replace(/^export /gm,'')
 return 'const {'+exports+'}=(()=>{\n'+body+'\nreturn {'+exports+'}})()\n'
}
const implementation=wrap('notebooks','catalog,notebooks')+'const seedsCatalog=catalog\n'+wrap('projects','deriveProgress,projectStore')+wrap('demo','demo,today')
const vault=read('hosting/worker.mjs').split('const path=')[1].split('const headers=')[0].replace('/* ADAPTER */',()=>implementation)
const browser=`
const randomUUID=()=>crypto.randomUUID()
// Local version comparisons only. The demo never sends file contents to a server.
const createHash=()=>({update:value=>({digest:()=>value})})
const path=${vault}
async function fetch(uri,opts){
 const params=new URL(uri,location.href).searchParams
 const files=new Map(JSON.parse(localStorage.todayDemo||'[]'))
 const {db,today}=openVault(files)
 try{
  const result=opts.method==='POST'?db.write(JSON.parse(opts.body)):db.get(params.get('day')||today())
  localStorage.todayDemo=JSON.stringify([...files])
  return Response.json(result)
 }catch(e){return Response.json({},{status:e.message==='Конфликт'?409:400})}
}
`
writeFileSync('docs/app.js','(()=>{\n'+browser+'\n'+read('app.js')+'\n})()')
