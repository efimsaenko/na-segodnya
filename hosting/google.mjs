import {Buffer} from 'node:buffer'
const tokenUrl='https://oauth2.googleapis.com/token'
const google='https://www.googleapis.com'
let cached
async function googleToken(env){
 const now=Math.floor(Date.now()/1000)
 const account=JSON.parse(env.DRIVE_ACCOUNT)
 if(cached?.email===account.client_email&&cached.until>now+90)return cached.token
 const encode=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url')
 const payload=encode({alg:'RS256',typ:'JWT'})+'.'+encode({
  iss:account.client_email,scope:'https://www.googleapis.com/auth/drive',
  aud:tokenUrl,iat:now,exp:now+3600
 })
 const bytes=Buffer.from(account.private_key.replace(/-----[^-]+-----|\s/g,''),'base64')
 const key=await crypto.subtle.importKey('pkcs8',bytes,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign'])
 const sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,Buffer.from(payload))
 const assertion=payload+'.'+Buffer.from(sig).toString('base64url')
 const res=await fetch(tokenUrl,{method:'POST',redirect:'error',body:new URLSearchParams({
  grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion
 })})
 if(!res.ok)throw Error('auth')
 const data=await res.json()
 cached={email:account.client_email,token:data.access_token,until:now+data.expires_in}
 return cached.token
}
async function cloudNote(req,env){
 const post=req.method==='POST'
 if(req.headers.get('X-Demo')!=='1'||(post?req.headers.get('origin')!==new URL(req.url).origin:req.method!=='GET'))return reply({},403)
 if(!env.DRIVE_ACCOUNT||!env.DRIVE_TEST_ID)return reply({},503)
 const path='/drive/v3/files/'+encodeURIComponent(env.DRIVE_TEST_ID)
 const auth={Authorization:'Bearer '+await googleToken(env)}
 async function read(){
  const response=await fetch(google+path+'?alt=media',{headers:auth,redirect:'error',cache:'no-store'})
  if(!response.ok){if(response.status===401)cached=null;throw Error('read')}
  const bytes=await response.arrayBuffer()
  if(bytes.byteLength>65536)throw Error('size')
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)
  return {text,revision:createHash('sha256').update(new Uint8Array(bytes)).digest('hex'),etag:response.headers.get('etag')}
 }
 let current=await read()
 if(post){
  const raw=await req.text()
  if(raw.length>100000)return reply({},413)
  const {revision,text}=JSON.parse(raw)
  if(typeof text!=='string'||text.length>16000)return reply({},400)
  if(text!==current.text){
   if(current.revision!==revision)return reply({},409)
   const headers={...auth,'Content-Type':'text/markdown; charset=utf-8'}
   if(current.etag)headers['If-Match']=current.etag
   const response=await fetch(google+'/upload'+path+'?uploadType=media&fields=id,version',{
    method:'PATCH',headers,body:text,redirect:'error'
   })
   if(response.status===412)return reply({},409)
   if(!response.ok)throw Error('write')
   current=await read()
   if(current.text!==text)return reply({},409)
  }
 }
 return reply({revision:current.revision,text:current.text,message:post?'Сохранено и проверено в Google Drive':'Google Drive API · автообновление включено'})
}
