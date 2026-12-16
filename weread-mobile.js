// Private, single-publisher mirror. The WeRead credential never enters this module.
import {official} from './weread-core.js';
const id='weread-mobile-v1',root='/rest/v1/yoin_entries';
const encode=s=>new TextEncoder().encode(s);
const hex=a=>Array.from(a,n=>n.toString(16).padStart(2,'0')).join('');
const bytes=s=>Uint8Array.from(s.match(/../g),x=>parseInt(x,16));
export const newCode=()=>hex(crypto.getRandomValues(new Uint8Array(16)));
const clean=s=>String(s).replace(/[\s-]/g,'').toLowerCase();
const check=ok=>{if(!ok)throw Error('Invalid mirror')};
const date=s=>/^\d{4}-\d\d-\d\d$/.test(s)&&new Date(s+'T00:00Z').toISOString().startsWith(s);
const seconds=n=>Number.isSafeInteger(n)&&n>=0&&n<1e11?n:null;
const text=s=>typeof s==='string'?s.slice(0,512):'';
export function snapshot(state){
 const books=[],decisions=[],seen=new Set();
 const fullShelf=state.fullShelf===true;
 const byId=new Map(state.decisions.map(d=>[d.bookId,d]));
 for(const b of state.books){
  const d=byId.get(b.bookId);
  const linked=d?.action==='add'||d?.action==='link';
  if(b.secret!=null&&b.secret!==0)continue;
  if(fullShelf?b.publicShelf!==true:!linked)continue;
  check(typeof b.bookId==='string'&&b.bookId&&text(b.title)&&!seen.has(b.bookId));
  seen.add(b.bookId);
  check(b.progress===null||Number.isInteger(b.progress)&&b.progress>=0&&b.progress<=100);
  if(linked){
  check(typeof d.entryId==='string'&&d.entryId);
  if(d.action==='add')check(/^wr-[a-f0-9-]+$/.test(d.entryId)&&date(d.date));
  decisions.push({action:d.action,bookId:b.bookId,entryId:d.entryId,date:d.action==='add'?d.date:''});
  }
  const edition=fullShelf?{publicShelf:true,firstSeen:seconds(b.firstSeen),finished:b.finished===true,
   publisher:text(b.publisher),translator:text(b.translator),isbn:text(b.isbn)}:{};
  books.push({...edition,bookId:b.bookId,title:text(b.title),creator:text(b.creator),cover:official(b.cover,true),
   reader:official(b.reader),deep:official(b.deep),chapter:text(b.chapter),progress:b.progress,
   duration:seconds(b.duration),last:seconds(b.last),synced:seconds(b.synced),
   finish:b.progress===100&&date(b.finish)?b.finish:''});
 }
 return {fullShelf,books,decisions,synced:seconds(state.synced)};
}
async function cipher(code,owner,iv){
 check(/^[0-9a-f]{32}$/.test(code)&&owner&&iv.length===12);
 const key=await crypto.subtle.importKey('raw',bytes(code),'AES-GCM',false,['encrypt','decrypt']);
 return [{name:'AES-GCM',iv,additionalData:encode(id+'/'+owner)},key];
}
export async function seal(payload,code,owner){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const buf=await crypto.subtle.encrypt(...await cipher(code,owner,iv),encode(JSON.stringify(snapshot(payload))));
 const a=new Uint8Array(buf);
 let raw='';
 for(let i=0;i<a.length;i+=8192)raw+=String.fromCharCode(...a.subarray(i,i+8192));
 return {v:1,iv:hex(iv),data:btoa(raw)};
}
export async function unseal(box,code,owner){
 check(box?.v===1&&/^[0-9a-f]{24}$/.test(box.iv)&&box.data.length<4000000);
 const buf=await crypto.subtle.decrypt(...await cipher(code,owner,bytes(box.iv)),Uint8Array.from(atob(box.data),c=>c.charCodeAt(0)));
 return snapshot(JSON.parse(new TextDecoder().decode(buf)));
}
export async function exchange({owner,code,state,action,request}){
 const path=root+'?user_id=eq.'+encodeURIComponent(owner)+'&id=eq.'+id;
 const rows=await request(path+'&select=data,updated_at');
 check(Array.isArray(rows)&&rows.length<=1);
 const old=rows[0];
 if(!old&&action==='read')return null;
 if(!old&&action==='remove')return;
 check(old||action==='create');
 const prior=old?await unseal(old.data,code,owner):null;
 if(action==='read')return prior;
 const cas=old?path+'&updated_at=eq.'+encodeURIComponent(old.updated_at):'';
 if(action==='remove'){
  check((await request(cas,'DELETE',undefined,'return=representation'))?.length===1);return;
 }
 check(['create','publish'].includes(action)&&state?.owner===owner&&state.connected&&state.enabled&&state.synced);
 const payload=snapshot(state);
 if(prior){
  check(payload.synced>=prior.synced);
  check(!prior.fullShelf||payload.fullShelf);
  if(JSON.stringify(payload)===JSON.stringify(prior))return payload;
 }
 const data=await seal(payload,code,owner);
 check(data.data.length<4000000);
 const body={data,updated_at:new Date().toISOString()};
 const result=old?await request(cas,'PATCH',body,'return=representation'):
  await request(root,'POST',{...body,user_id:owner,id},'return=representation');
 check(result?.length===1);
 return payload;
}

// Different origins (localhost and Pages), partitioned further by signed-in owner.
export function device(owner,value){
 return new Promise((resolve,reject)=>{
  const op=indexedDB.open('yoin-private-reading',1);
  op.onupgradeneeded=()=>op.result.createObjectStore('devices');
  op.onerror=()=>reject(op.error);
  op.onsuccess=()=>{
   const db=op.result,tx=db.transaction('devices',value===undefined?'readonly':'readwrite');
   const store=tx.objectStore('devices');
   const cmd=value===undefined?store.get(owner):value===null?store.delete(owner):store.put(value,owner);
   tx.oncomplete=()=>{db.close();resolve(cmd.result)};
   tx.onabort=()=>{db.close();reject(tx.error)};
  };
 });
}
// Stable private references, never book titles or raw IDs in the archive.
async function references(snapshot,code,owner){
 const seed=await crypto.subtle.digest('SHA-256',encode('YOIN links/v1/'+owner+'/'+code));
 const key=await crypto.subtle.importKey('raw',seed,{name:'HMAC',hash:'SHA-256'},false,['sign']);
 await Promise.all(snapshot.books.map(async b=>{
  b.ref=hex(new Uint8Array(await crypto.subtle.sign('HMAC',key,encode(b.bookId))));
 }));
 return snapshot;
}
export function mirror({owner,desktop,account,current,update}){
 let code='',status='',running=false,queued=false,stamp=0;
 const cacheKey='snapshot/'+owner;
 let cached=false;
 const valid=()=>owner&&owner===account();
 const request=(...args)=>{check(valid());return cloudRequest(...args)};
 const notify=()=>{if(valid())update()};
 function showCode(){
  if(code&&desktop&&valid())prompt('仅在自己的手机 YOIN 中输入配对码。请勿分享或截图。',code.match(/.{4}/g).join('-'));
 }
 async function run(action){
  if(!valid())return;
  const allowed=desktop?['init','create','pair','publish','auto','show','remove']:['init','pair','read','auto','forget'];
  if(!allowed.includes(action))return;
  if(running){if(action==='auto')queued=true;return}
  running=true;
  try{
   if(action==='init'){
    code=await device(owner)||'';
    if(!code||!valid())return;
    if(!desktop){
     try{
      const box=await device(cacheKey);
      if(box&&valid()){
       const saved=await references(await unseal(box,code,owner),code,owner);
       if(!valid())return;
       cached=true;status='本机缓存 · 正在检查云端副本';update(saved);
      }
     }catch{} // A corrupt cache must not prevent a fresh read.
    }
    action='auto';
   }
   if(action==='show'){showCode();return}
   if(action==='forget'){
    await device(owner,null);code='';cached=false;await device(cacheKey,null);status='已解除本机配对。';
    if(valid())update(null);return;
   }
   if(action==='auto'){
    if(!code||desktop&&(!current().enabled||!current().synced))return;
    if(!desktop&&Date.now()-stamp<15000)return;
    action=desktop?'publish':'read';
   }
   let candidate=code;
   if(action==='create'){
    if(!desktop||!confirm('将授权范围内的书目和进度加密保存到自己的 Supabase，并在本机同步后自动更新？配对码会保存在此浏览器。'))return;
    check(current().enabled&&current().synced);
    const existing=await request(root+'?user_id=eq.'+encodeURIComponent(owner)+'&id=eq.'+id+'&select=id');
    if(existing.length){
     status='已有加密副本，请用原配对码 Restore pairing。';return;
    }
    candidate=newCode();
    await device(owner,candidate);
    code=candidate;
   }
   if(action==='pair'){
    const entered=prompt('请输入电脑 YOIN 显示的配对码，仅在私人设备操作。请勿输入微信读书密钥。');
    if(!entered)return;
    candidate=clean(entered);
    check(/^[0-9a-f]{32}$/.test(candidate));
    action='read';
   }
   if(action==='remove'&&!confirm('删除云端加密阅读副本并停止发布？保留电脑书架和原有档案。'))return;
   check(valid()&&candidate);
   status='正在同步…';notify();
   const result=await exchange({owner,code:candidate,state:current(),action,request});
   if(!valid())return;
   if(action==='remove'){
    await device(owner,null);code='';status='已删除云端阅读副本。';return;
   }
   if(!result){
    status='电脑尚未发布或已停止同步。';
    if(!desktop){cached=false;update(null);stamp=Date.now();await device(cacheKey,null)}
    return;
   }
   if(code!==candidate){await device(owner,candidate);code=candidate}
   if(desktop&&action==='read'){status='配对已恢复，请点击 Sync to phone 更新。';return}
   if(!valid())return;
   stamp=Date.now();
   status=(desktop?'已发布':'已接收')+' · '+result.books.length+' 本';
   if(!desktop){
    cached=true;
    status='已核对云端副本 · '+result.books.length+' 本 · '+new Date().toLocaleString();
    try{await device(cacheKey,await seal(result,code,owner))}
    catch{status+=' · 本机缓存失败'}
    await references(result,code,owner);
    if(valid())update(result);
   }
   if(action==='create')showCode();
  }catch{
   if(action==='create'&&code&&valid()){
    // Preserve the code if the insert succeeded but its response was lost.
    try{
     const rows=await request(root+'?user_id=eq.'+encodeURIComponent(owner)+'&id=eq.'+id+'&select=id');
     if(Array.isArray(rows)&&!rows.length){await device(owner,null);code=''}
    }catch{}
   }
   status=(!desktop&&cached?'本机缓存 · 未核对最新副本。':'')+'同步未完成。请检查登录、网络和配对码，已有数据保留。';
  }finally{
   running=false;notify();
   if(queued&&valid()){queued=false;void run('auto')}
  }
 }
 return {run,paired:()=>!!code,summary:()=>!desktop&&cached?(navigator.onLine?status:'离线 · 本机缓存'):'',ui(btn){
  const b=(a,label)=>btn('mobile-'+a,label,running);
  const controls=desktop?(code?b('publish','Sync to phone')+b('show','Pairing code')+b('remove','Stop & remove')+b('pair','Restore pairing'):
   b('create','Enable phone sync'))+(code?'':b('pair','Restore pairing')) :
   code?b('read','Refresh')+b('forget','Unpair'):b('pair','Pair with computer');
  return '<div class="wr-foot">'+controls+'</div><small role="status">'+(!desktop&&cached&&!navigator.onLine?'离线 · 本机缓存':status)+'</small>';
 }};
}
