// Only public bibliographic fields go to the catalogues. No archive writes here.
(() => {
 const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\s]/gu,'');
 const author=s=>norm(String(s||'').split(/\s*[/&、]\s*/)[0].replace(/^\s*[【\[(（][^】\])）]{1,12}[】\])）]/,'').replace(/[著编]$/,''));
 // Cross-language searches need BOTH a known title and a known author.
 const translations=[
  [['厨房','廚房'],['吉本芭娜娜','吉本芭纳纳','吉本香蕉','吉本ばなな','Banana Yoshimoto'],'キッチン','吉本ばなな','JP'],
  [['一个人的好天气','一個人的好天氣'],['青山七惠','青山七恵','Nanae Aoyama'],'A Perfect Day to Be Alone','Nanae Aoyama','US'],
  [['涅朵奇卡','涅托奇卡','涅朵奇卡·涅兹万诺娃'],['陀思妥耶夫斯基','费奥多尔·陀思妥耶夫斯基','Fyodor Dostoyevsky'],'Netochka Nezvanova','Fyodor Dostoyevsky','US']
 ];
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
   return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&
    /^(covers\.openlibrary\.org|books\.google\.com|is\d+(-ssl)?\.mzstatic\.com)$/.test(u.hostname);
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
 const apple=async(term,country)=>{
  const data=await json('https://itunes.apple.com/search',{term,country,entity:'ebook',media:'ebook',limit:12});
  return data.results.map(v=>({title:v.trackName,creator:v.artistName,cover:v.artworkUrl100?.replace('100x100bb','600x600bb')}));
 };
 const google=async x=>{
  const q=x.isbn?'isbn:'+x.isbn:'intitle:"'+x.title+'" inauthor:"'+x.creator+'"';
  const data=await json('https://www.googleapis.com/books/v1/volumes',{q,maxResults:6});
  return (data.items||[]).map(({volumeInfo:v})=>({title:v.title,creator:v.authors?.[0],
   exact:!!x.isbn&&v.industryIdentifiers?.some(i=>i.identifier===x.isbn),
   cover:v.imageLinks?.thumbnail?.replace(/^http:/,'https:')}));
 };
 const library=async x=>{
  const data=await json('https://openlibrary.org/search.json',{title:x.title,author:x.creator,fields:'title,author_name,cover_i',limit:5});
  return data.docs.filter(v=>v.cover_i>0).map(v=>({title:v.title,creator:v.author_name?.[0],cover:'https://covers.openlibrary.org/b/id/'+v.cover_i+'-M.jpg?default=false'}));
 };
 // Reuse already returned editions before issuing another network query.
 const pool=new Map();
 window.rememberBookArt=rows=>{
  for(const r of rows){
   if(!valid(r.cover))continue;
   pool.set(r.cover,{title:r.title,creator:r.creator,isbn:bookISBN(r.isbn),cover:r.cover});
   if(pool.size>150)pool.delete(pool.keys().next().value);
  }
 };
 // Cache only validated public catalogue URLs. Never persist a query or an uploaded image here.
 const storeKey='yoin-book-art-v1';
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
 async function find(x){
  const seen=new Set([x.failed]);
  const match=translations.find(([titles,names])=>titles.map(norm).includes(norm(x.title))&&names.map(author).includes(author(x.creator)));
  async function choose(rows,title=x.title,creator=x.creator){
   for(const r of rows){
    const exact=r.exact||!!(x.isbn&&x.isbn===r.isbn);
    if(!exact&&(!author(creator)||norm(title)!==norm(r.title)||author(creator)!==author(r.creator)))continue;
    if(!valid(r.cover)||seen.has(r.cover))continue;
    seen.add(r.cover);
    if(await usable(r.cover))return {url:r.cover,other:!exact};
   }
  }
  const local=[...pool.values()];
  let result=await choose(local.filter(r=>x.isbn&&x.isbn===r.isbn));
  if(result)return result;
  if(x.isbn){
   result=await choose(await google(x).catch(()=>[]));
   if(result)return result;
  }
  result=await choose(local);
  if(result)return result;
  if(match){
   const [,,title,creator,region]=match;
   result=await choose(await apple(title+' '+creator,region).catch(()=>[]),title,creator);
   if(result)return result;
  }
  if(!author(x.creator))return;
  const region=/[ぁ-ヿ]/.test(x.title)?'JP':/[\u3400-\u9fff]/.test(x.title)?'TW':'US';
  const sources=[()=>apple(x.title+' '+x.creator,region),()=>library(x)];
  if(!x.isbn)sources.push(()=>google(x));
  for(const source of sources){
   result=await choose(await source().catch(()=>[]));
   if(result)return result;
  }
 }
 function lookup(x,node){
  const key=JSON.stringify([norm(x.title),author(x.creator),x.isbn,x.failed]);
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
    cache.set(key,{value,until:Date.now()+(value?3600000:60000)});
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
    ((x.isbn&&bookISBN(r.isbn)===x.isbn)||(x.link&&x.link===r.link&&norm(x.title)===norm(r.title)&&author(x.creator)===author(r.creator))));
   // Don't export the title of a private, manually written entry with no book source.
   if(!uploaded&&!x.publicBook&&!x.isbn)return;
   const result=uploaded?{url:uploaded.cover,local:true}:await lookup(x,this);
   if(!result||!this.isConnected)return;
   const img=new Image();
   img.referrerPolicy='no-referrer';
   img.alt=x.title;
   if(x.preview)img.className='preview-cover';
   img.title=result.local?'已上传的封面':result.other?'同一作品的其他版本封面':'ISBN 匹配封面';
   img.dataset.recovered=result.local?'local':result.other?'other':'isbn';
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
