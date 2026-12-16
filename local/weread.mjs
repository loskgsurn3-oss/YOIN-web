import {catalog} from '../supabase/functions/weread-search/catalog.js';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir,rename,rm} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {createProvider} from '../weread-provider.js';

const root=new URL('../',import.meta.url);
const host='127.0.0.1:18736';
const files=new Set('index.html edition-check.js book-catalog.js weread.js weread-core.js weread-mobile.js weread-provider.js weread.css discovery.js book-covers.js supabase/functions/discovery/core.js manifest.webmanifest icon-192.png icon-512.png cover.webp.png yoin-touch.png yoin-logo.svg'.split(' '));
const types={html:'text/html',js:'text/javascript',css:'text/css',png:'image/png',svg:'image/svg+xml',webmanifest:'application/manifest+json'};
const fail=()=>{throw Error('unavailable')};
export async function service({owner,key,dir,request=fetch,delay=2000}){
 if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(owner)||!/^wrk-\S+$/.test(key))fail();
 const html=await readFile(new URL('index.html',root),'utf8');
 const preview=html.replaceAll('localStorage.', 'sessionStorage.').replace('<script type="module" src="./discovery.js"></script>','')
  .replace('async function cloudPush(manual=false){', "async function cloudPush(manual=false){return cloudStatus('本机预览仅允许下载云端档案');");
 if(!preview.includes('本机预览仅允许下载云端档案')||preview.includes('src="./discovery.js"'))fail();
 const apiKey=html.match(/cloudKey='(sb_publishable_[\w-]+)'/)[1];
 const file=join(dir,owner+'.json');
 const blank=()=>({owner,connected:false,enabled:false,books:[],decisions:[]});
 async function load(){
  try{return JSON.parse(await readFile(file,'utf8'))}
  catch(e){if(e.code==='ENOENT')return blank();throw e}
 }
 async function save(state){
  await mkdir(dir,{recursive:true,mode:0o700});
  const temp=file+'.'+randomUUID();
  try{
   await writeFile(temp,JSON.stringify(state),{mode:0o600,flag:'wx'});
   await rename(temp,file);
  }finally{await rm(temp,{force:true})}
  return state;
 }
 async function gateway(api_name,bookId){
  if(bookId)await wait(delay);
  const res=await request('https://i.weread.qq.com/api/agent/gateway',{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
   headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
   body:JSON.stringify({api_name,bookId,skill_version:'1.0.6'})
  });
  if(!res.ok)fail();
  const data=await res.json();
  if(!data||data.errcode)fail();
  return data;
 }
 const provider=createProvider({load,save,clear:async()=>save({...blank(),attempt:(await load()).attempt}),
  shelf:()=>gateway('/shelf/sync'),progress:(_,id)=>gateway('/book/getprogress',id),
  info:(_,id)=>gateway('/book/info',id),chapters:(_,id)=>gateway('/book/chapterinfo',id)});
 let busy=false;
 const search=catalog(key,request);
 async function action(req,lookup=false){
  if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json'||!/^Bearer \S+$/.test(req.headers.authorization))fail();
  const auth=await request('https://qfdbfkrfssckzpccitlp.supabase.co/auth/v1/user',{
   headers:{apikey:apiKey,Authorization:req.headers.authorization},redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!auth.ok||(await auth.json()).id!==owner)fail();
  let body='';
  req.setEncoding('utf8');
  for await(const part of req){body+=part;if(body.length>4096)fail()}
  const {action,args,user}=JSON.parse(body);
  if(user!==owner)fail();
  if(lookup)return search(args);
  if(busy)fail();
  busy=true;
  try{
   if(action==='connect'){
    const state=await load();
    if(state.owner!==owner||state.connected)fail();
    return await save({...state,connected:true,enabled:true});
   }
   return await provider(action,args,owner);
  }finally{busy=false}
 }
 return createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  try{
   if(req.headers.host!==host)fail();
   if(req.method==='GET'&&req.url==='/yoin-local-ready'){
    res.setHeader('Content-Type','text/plain');
    res.end('YOIN-Reading-Room-v1');return;
   }
   if(req.method==='POST'&&req.url==='/weread-search'){
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify(await action(req,true)));return;
   }
   if(req.method==='POST'&&req.url==='/weread-sync'){
    res.setHeader('Content-Type','application/json');
    const state=await action(req);
    const fullShelf=process.env.YOIN_AUTHORIZED_SHELF_OWNER===owner&&state.books.every(b=>b.publicShelf===true);
    res.end(JSON.stringify({...state,fullShelf}));return;
   }
   const path=req.url.split('?')[0].slice(1)||'index.html';
   if(req.method!=='GET'||!files.has(path))fail();
   res.setHeader('Content-Type',types[path.split('.').pop()]+'; charset=utf-8');
   res.end(path==='index.html'?preview:await readFile(path==='weread-provider.js'?new URL('client.js',import.meta.url):new URL(path,root)));
  }catch{res.writeHead(403);res.end()}
 });
}
export async function runningRoom(request=fetch){
 try{
  const response=await request('http://'+host+'/yoin-local-ready',{redirect:'error',signal:AbortSignal.timeout(1600)});
  return response.status===200&&await response.text()==='YOIN-Reading-Room-v1';
 }catch{return false}
}
export async function launch(args){
 const desktop=args[0]==='--desktop';
 const {desktopLogin,openRoom,roomURL}=await import('./desktop.mjs');
 if(args[0]==='--forget'){desktopLogin(true);return}
 const autoOpen=desktop||args[0]==='--console';
 function showRoom(){
  console.log('Reading Room: '+roomURL);
  if(autoOpen&&!openRoom()){
   console.error('Windows could not open the browser. Paste the address above into Chrome.');
   process.exitCode=1;
  }
 }
 if(autoOpen&&await runningRoom()){
  console.log('YOIN is already running. Reopening Reading Room.');
  showRoom();return;
 }
 const skill=await readFile(join(homedir(),'.agents','skills','weread-skills','SKILL.md'),'utf8');
 if(!/^version:\s*1\.0\.6\s*$/m.test(skill))throw Error('skill');
 let pair;
 if(desktop){
  pair=desktopLogin();
  if(!pair)return;
 }else{
  let input='';
  for await(const part of process.stdin)input+=part;
  if(args[0]==='--console'){
   const [owner,key]=input.trim().split(/\r?\n/);
   pair={owner,key};
  }else pair={owner:args[0],key:input.trim()};
 }
 const server=await service({...pair,dir:join(homedir(),'.yoin-weread')});
 server.on('error',async error=>{
  if(autoOpen&&error.code==='EADDRINUSE'&&await runningRoom()){showRoom();return}
  console.error('Local port unavailable. Stop the previous YOIN window with Ctrl+C and try again.');
  process.exitCode=1;
 });
 server.listen(18736,'127.0.0.1',()=>{
  console.log('YOIN ready. Keep this window open. Ctrl+C to stop.');
  showRoom();
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{await launch(process.argv.slice(2))}
 catch{
  console.error('Check Node 24+, official skill 1.0.6 and your credentials. To reset saved credentials use Forget YOIN Key.cmd.');
  process.exitCode=1;
 }
}
