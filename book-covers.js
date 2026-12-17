// Only public bibliographic fields go to the catalogues. No archive writes here.
(() => {
 const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\s]/gu,'');
 const author=s=>norm(String(s||'').split(/\s*[/&、]\s*/)[0].replace(/^\s*[【\[(（][^】\])）]{1,12}[】\])）]/,'').replace(/[著编]$/,''));
 const cache=new Map(),pending=new Map(),queue=[];
 let active=0;
 function run(){
  while(active<3&&queue.length){
   const start=queue.shift();
   active++;
   start().finally(()=>{active--;run()});
  }
 }
 function valid(url){
  try{
   const u=new URL(url);
   return !!catalogArt(url)&&u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&
    /^(img\d*\.doubanio\.com|cdn\.weread\.qq\.com|wfqqreader-1252317822\.image\.myqcloud\.com|covers\.openlibrary\.org|books\.google\.com|is\d+(-ssl)?\.mzstatic\.com)$/.test(u.hostname);
  }catch{return false}
 }
 const requests=new Map();
 function json(base,params){
  const key=base+'?'+new URLSearchParams(params);
  const cached=requests.get(key);
  if(cached&&cached.until>Date.now())return cached.promise;
  const promise=requestJSON(key);
  requests.set(key,{promise,until:Date.now()+60000});
  if(requests.size>80)requests.delete(requests.keys().next().value);
  return promise;
 }
 async function requestJSON(url){
  const r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(4200)});
  if(!r.ok)throw Error('catalog');
  return r.json();
 }
 function usable(url){
  if(!valid(url))return Promise.resolve(false);
  return new Promise(resolve=>{
   const image=new Image();
   const timer=setTimeout(()=>resolve(false),4500);
   image.referrerPolicy='no-referrer';
   image.onload=image.onerror=()=>{clearTimeout(timer);resolve(image.naturalWidth>40&&image.naturalHeight>60)};
   image.src=url;
  });
 }
 const google=async x=>{
  const q='isbn:'+x.isbn;
  const data=await json('https://www.googleapis.com/books/v1/volumes',{q,maxResults:6});
  return (data.items||[]).map(({volumeInfo:v})=>({title:v.title,creator:v.authors?.[0],
   publisher:v.publisher,year:v.publishedDate?.slice(0,4),
   isbn:v.industryIdentifiers?.find(i=>editionISBN(i.identifier)===x.isbn)?.identifier,
   cover:v.imageLinks?.thumbnail?.replace(/^http:/,'https:')}));
 };
 // Reuse already returned editions before issuing another network query.
 const pool=new Map();
 window.rememberBookArt=rows=>{
  for(const r of rows){
   if(!valid(r.cover))continue;
   pool.set(r.cover,{publisher:r.publisher,translator:r.translator,year:r.year,isbn:editionISBN(r.isbn),cover:r.cover});
   if(pool.size>150)pool.delete(pool.keys().next().value);
  }
 };
 // Cache only validated public catalogue URLs. Never persist a query or an uploaded image here.
 const storeKey='yoin-book-art-v2';
 async function cachedFind(x,key){
  let id;
  try{
   const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
   id=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
   const saved=JSON.parse(localStorage.getItem(storeKey)||'[]').find(v=>v.id===id&&v.until>Date.now());
   if(saved&&saved.url!==x.failed&&await usable(saved.url))return {url:saved.url,other:saved.other};
  }catch{}
  const result=await find(x);
  if(result&&id)try{
   const entries=JSON.parse(localStorage.getItem(storeKey)||'[]').filter(v=>v.id!==id&&v.until>Date.now());
   localStorage.setItem(storeKey,JSON.stringify([{id,...result,until:Date.now()+7*86400000},...entries.slice(0,99)]));
  }catch{}
  return result;
 }
 function subject(link){
  return /^https:\/\/book\.douban\.com\/subject\/(\d+)\/?(?:[?#].*)?$/.exec(link||'')?.[1];
 }
 function sameSubject(x,r){
  if(!subject(x.link)||subject(x.link)!==subject(r.link)||norm(x.title)!==norm(r.title))return false;
  if(!author(x.creator)||author(x.creator)!==author(r.creator))return false;
  if(x.isbn&&r.isbn&&!sameEdition(x,r))return false;
  return ['year','publisher','translator'].every(k=>!x[k]||!r[k]||norm(x[k])===norm(r[k]));
 }
 async function find(x){
  const seen=new Set([x.failed]);
  async function choose(rows){
   for(const r of rows){
    if(!sameEdition(x,r)||!valid(r.cover)||seen.has(r.cover))continue;
    seen.add(r.cover);
    if(await usable(r.cover))return {url:r.cover};
   }
  }
  if(x.discovery&&subject(x.link)&&typeof doubanBooks==='function'){
   const rows=await doubanBooks(x.title).catch(()=>[]);
   for(const r of rows){
    if(!sameSubject(x,r)||seen.has(r.cover)||!valid(r.cover))continue;
    if(await usable(r.cover))return {url:r.cover,other:'subject'};
   }
  }
  if(!editionISBN(x.isbn))return;
  return await choose(pool.values())||await choose(await google(x).catch(()=>[]));
 }
 function lookup(x,node){
  const key=JSON.stringify([norm(x.title),author(x.creator),x.isbn,x.publisher,x.translator,x.year,x.failed,subject(x.link),!!x.discovery]);
  const hit=cache.get(key);
  if(hit&&hit.until>Date.now())return Promise.resolve(hit.value);
  if(pending.has(key)){
   pending.get(key).nodes.add(node);
   return pending.get(key).promise;
  }
  const nodes=new Set([node]);
  const promise=new Promise(resolve=>queue.push(async()=>{
   let value;
   try{
    if(![...nodes].some(el=>el.isConnected))return;
    value=await cachedFind(x,key);
    if(value)cache.set(key,{value,until:Date.now()+3600000});
    if(cache.size>120)cache.delete(cache.keys().next().value);
   }catch{ /* Leave the placeholder when a catalogue is unavailable. */ }finally{pending.delete(key);resolve(value)}
  }));
  pending.set(key,{nodes,promise});run();
  return promise;
 }
 const observer=new IntersectionObserver(items=>{
  for(const entry of items)if(entry.isIntersecting){
   observer.unobserve(entry.target);
   entry.target.recover();
  }
 },{rootMargin:'120px'});
 customElements.define('book-fallback',class extends HTMLElement{
  connectedCallback(){observer.observe(this)}
  disconnectedCallback(){observer.unobserve(this)}
  async recover(){
   const x=JSON.parse(this.dataset.lookup);
   const uploaded=db.entries.find(r=>r.cat==='books'&&/^data:image\/(png|jpeg|webp|gif);base64,/i.test(r.cover)&&
    ((sameEdition(x,r))||(x.discovery&&sameSubject(x,r))||(!x.isbn&&!r.isbn&&x.link&&x.link===r.link&&norm(x.title)===norm(r.title)&&author(x.creator)===author(r.creator))));
   // Don't export the title of a private, manually written entry with no book source.
   const saved=x.discovery&&db.entries.find(r=>r.cat==='books'&&valid(r.cover)&&r.cover!==x.failed&&
    (sameSubject(x,r)||sameEdition(x,r)));
   if(!saved&&!uploaded&&!editionISBN(x.isbn)&&!(x.discovery&&subject(x.link)))return;
   const result=uploaded?{url:uploaded.cover,local:true}:saved&&await usable(saved.cover)?{url:saved.cover,other:'archive'}:await lookup(x,this);
   if(!result||!this.isConnected)return;
   const img=new Image();
   img.referrerPolicy='no-referrer';
   img.alt=x.title;
   if(x.preview)img.className='preview-cover';
   img.title=result.local?'已上传的封面':result.other==='subject'?'同一豆瓣版本封面':'ISBN 匹配封面';
   img.dataset.recovered=result.local?'local':result.other||'isbn';
   img.onload=()=>{
    if(!this.isConnected)return;
    this.replaceWith(img);
    img.dispatchEvent(new CustomEvent('bookart',{bubbles:true,detail:x}));
   };
   img.onerror=()=>{if(this.isConnected)this.textContent='NO COVER'};
   img.src=result.url;
  }
 });
})();
