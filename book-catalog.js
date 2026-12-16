'use strict';
const hostedCatalog=false;
const localCatalog=location.origin==='http://127.0.0.1:18736';
const catalogueEnabled=()=>!!cloudSession&&(localCatalog||hostedCatalog);
async function weReadCatalog(args){
 if(!catalogueEnabled())return [];
 const user=cloudSession.user.id;
 await refreshSession();
 if(user!==cloudSession?.user.id)throw Error('account');
 const res=await fetch(localCatalog?'/weread-search':cloudURL+'/functions/v1/weread-search',{
  method:'POST',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000),
  headers:{'Content-Type':'application/json',Authorization:'Bearer '+cloudSession.access_token,...(localCatalog?{}:{apikey:cloudKey})},
  body:JSON.stringify(localCatalog?{user,args}:args)});
 if(!res.ok||cloudSession?.user.id!==user)throw Error('search');
 return res.json();
}
function editionISBN(v){
 const n=String(v||'').replace(/^isbn:?/i,'').replace(/[\s-]/g,'').toUpperCase();
 const sum=(s,fn)=>[...s].reduce((a,c,i)=>a+fn(c==='X'?10:Number(c),i),0);
 if(/^\d{9}[0-9X]$/.test(n)&&sum(n,(v,i)=>v*(10-i))%11===0){
  const s='978'+n.slice(0,9);
  return s+(10-sum(s,(v,i)=>v*(1+2*(i%2)))%10)%10;
 }
 return /^97[89]\d{10}$/.test(n)&&sum(n,(v,i)=>v*(1+2*(i%2)))%10===0?n:'';
}
const bookNorm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\s]/gu,'');
function catalogQuery(q){
 const raw=q.normalize('NFKC').trim();
 const m=raw.match(/(?:ISBN(?:-1[03])?[:：]?\s*)?((?:97[89][ -]?)?(?:\d[ -]?){9}[0-9X])(?!\d)/i);
 const isbn=m?editionISBN(m[1]):'';
 const rest=isbn?raw.replace(m[0],' ').replace(/^[,，\s]+|[,，\s]+$/g,'').trim():raw;
 const [title,author]=queryParts(rest);
 return {title,author,isbn};
}
function queryParts(q){
 const m=q.match(/^《([^》]+)》\s*(.*)$|^(.+?)[（(]([^()（）]+)[)）]$/);
 if(m)return [m[1]||m[3],m[2]||m[4]||''];
 const parts=q.split(/\s+/);
 return /[\u3400-\u9fff]/.test(q)&&parts.length===2?parts:[q,''];
}
function sameEdition(a,b){
 if(a.bookId&&b.bookId&&a.bookId!==b.bookId)return false;
 const isbn=editionISBN(a.isbn);
 return !!isbn&&isbn===editionISBN(b.isbn)&&['publisher','translator','year'].every(k=>!a[k]||!b[k]||bookNorm(a[k])===bookNorm(b[k]));
}
function catalogArt(url){
 return /^https:\/\//i.test(url||'')&&!/(?:default[_-]?(?:book|cover)|no[_-]?(?:cover|image|pic)|placeholder|book[_-]default|subject[_-]default|\/default\.(?:png|jpg))/i.test(url)?url:'';
}
const aliasAuthors={
 'Human Acts':/hankang|kanghan|韩江|한강/i,
 'The Temple of the Golden Pavilion':/mishima|三島由紀夫|三岛由纪夫/i,
 'The Gender Knot':/allang?johnson|艾伦约翰逊/i,
 'Das Glasperlenspiel':/hesse|黑塞/i,
 'Death and the Penguin':/kurkov|库尔科夫/i,
 'Netochka Nezvanova':/dosto|досто|陀思/i,
 'A Perfect Day to Be Alone':/aoyama|青山/i
};
function rankedBooks(rows,q){
 const parsed=catalogQuery(q),work=bookNorm(parsed.title),by=bookNorm(parsed.author),isbn=parsed.isbn,seen=new Set();
 const chinese=/[\u3400-\u9fff]/.test(q);
 const priority=['WeRead','Douban Books','Google Books','Open Library','Apple Books'];
 function score(x){
  const t=bookNorm(x.title),a=bookNorm(String(x.creator||'').replace(/^\s*[【[(（][^】\])）]{1,12}[】\])）]/,'').replace(/著$/,''));
  const title=t===work||t===bookNorm(q),author=by&&a===by;
  const edition=bookNorm(String(x.title).split(/[（(【:：]/)[0])===work;
  const authorMatch=by&&a&&(a.includes(by)||by.endsWith(a)&&a.length>=2);
  const foreign=chinese&&(!/[一-鿿]/.test(t)||/^(en|de|ru|fr|ko|ja)(-|$)/i.test(x.language||'')||/英文版|英語版|外文版|英语版|日文版|韩文版|原版英文/.test(t));
  const match=isbn&&isbn===editionISBN(x.isbn)?10:title&&author?9:(title||edition)&&authorMatch?8:title?7:
   t.startsWith(work)&&author?6:t.startsWith(work)?5:t.includes(work)?4:a.includes(work)?3:
   x.alias&&t===bookNorm(x.alias)?2:bookNorm([x.publisher,x.translator,x.isbn].join(' ')).includes(work)?1:0;
  const i=priority.findIndex(s=>x.source?.startsWith(s));
  const identified=editionISBN(x.isbn);
  const isbnWeight=isbn&&identified?(isbn===identified?3000:-3000):0;
  return isbnWeight+match*100-(foreign?900:0)+(chinese&&i>=0?10-i:0);
 }
 return rows.filter(x=>{
  const k=[x.source,x.bookId||x.doubanId||x.link,x.title,x.creator,x.publisher,x.translator,x.isbn,x.published,x.year].join('|');
  if(isbn&&editionISBN(x.isbn)!==isbn){
   // Only live store results can supply a missing ISBN at selection time.
   if(editionISBN(x.isbn)||x.source!=='WeRead'||x.fromFile)return false;
   if(work&&!bookNorm(x.title).includes(work)&&!bookNorm(x.creator).includes(work))return false;
  }
  if(!x.title||seen.has(k))return false;
  if(x.alias&&(bookNorm(x.title)!==bookNorm(x.alias)||!aliasAuthors[x.alias]?.test(bookNorm(x.creator))))return false;
  if(chinese&&!x.alias&&x.source?.startsWith('Apple')&&!bookNorm(x.title).includes(work)&&!bookNorm(x.creator).includes(work)&&!isbn)return false;
  seen.add(k);return true;
 }).sort((a,b)=>score(b)-score(a)).slice(0,60);
}
async function lookupBooks(q,form,out,seq,other=false){
 const user=cloudSession?.user?.id;
 const current=()=>seq===lookupSeq&&$('#editor')===form&&$('#modal').open&&user===cloudSession?.user?.id;
 if(/wrk-|bearer\s|eyJ[\w-]+\./i.test(q)||q.length>120){out.textContent='请只输入书名、作者或 ISBN。';return}
 const {title,author,isbn}=catalogQuery(q);
 const matches=other?[]:localMatches(title,author,isbn);
 const key=JSON.stringify([user,q,!!matches.length]);
 let cached=bookCache.get(key);
 if(!cached||Date.now()-cached.time>45000){
  const jobs=matches.length?[]:bookJobs(title||isbn);
  if(!matches.length&&isbn&&title)jobs.push(doubanBooks(isbn),extraCatalog('books','isbn:'+isbn));
  if(catalogueEnabled())jobs.unshift(weReadCatalog({query:q}));
  cached={time:Date.now(),jobs};
  if(bookCache.size>=12)bookCache.delete(bookCache.keys().next().value);
  bookCache.set(key,cached);
 }
 const nodesByRow=new Map();
 const rows=matches,nav=document.createElement('div'),grid=document.createElement('div'),note=document.createElement('div');
 let filter=rows.length?'WeRead':'All',done=false,selecting=false,failed=false;
 nav.className='book-sources';grid.className='lookup-grid';note.setAttribute('role','status');
 out.replaceChildren(nav,note,grid);
 const group=x=>x.source==='WeRead'?'WeRead':x.source==='Douban Books'?'Douban':'Other';
 for(const name of rows.length?['WeRead']:['All',...(catalogueEnabled()?['WeRead']:[]),'Douban','Other']){
  const btn=document.createElement('button');btn.type='button';btn.textContent=name;
  btn.onclick=()=>{filter=name;draw()};nav.append(btn);
 }
 if(matches.length){
  const more=document.createElement('button');more.type='button';more.textContent='补充搜索其他来源';
  more.onclick=()=>lookupBooks(q,form,out,seq,true);
  nav.append(more);
 }
 async function select(x,btn){
  if(!current()||selecting)return;
  selecting=true;
  const img=btn.querySelector('img');
  let detail=x,warning='';
  if(!x.fromFile&&x.bookId&&x.source==='WeRead'){
   note.textContent='正在核对版本…';
   try{
    const [info]=await weReadCatalog({bookId:x.bookId});
    if(info.bookId!==x.bookId)throw Error();
    detail={...x,...Object.fromEntries(Object.entries(info).filter(([,v])=>v))};
   }catch{warning='版本详情暂不可用，已保留搜索信息'}
  }
  if(!current())return;
  if(isbn&&editionISBN(detail.isbn)!==isbn){
   selecting=false;note.textContent='ISBN 不一致或未提供，未填入。请选择其他版本，或清除 ISBN 后重试。';return;
  }
  if(detail.fromFile&&!confirm('将所选公开书目填入编辑器？保存后按普通图书同步至私人档案，并适用现有 Discover 设置。')){selecting=false;return}
  lookupSeq++;
  const preferred=rows.find(r=>r.source==='WeRead'&&catalogArt(r.cover)&&sameEdition(detail,r));
  const verified=!detail.bookId||!x.isbn||!detail.isbn||sameEdition(x,detail);
  const cover=verified&&img?.naturalWidth>40?img.src:catalogArt(detail.cover)||catalogArt(preferred?.cover);

  for(const k of ['title','creator','cover','link','year','genre','runtime','language','description','publisher','translator','isbn','published','bookId']){
   if(form.elements[k])form.elements[k].value=(k==='cover'?cover:detail[k])||'';
  }
  form.previewCover([detail.fromFile?'WeRead · 本机报告':detail.source,detail.soldout?'已下架':'',detail.publisher,detail.translator,detail.published||detail.year,detail.isbn,warning].filter(Boolean).join(' · '),img?.dataset.recovered);
 }
 function draw(){
  if(!current()||selecting)return;
  for(const btn of nav.children)btn.setAttribute('aria-pressed',btn.textContent===filter);
  const items=rankedBooks(rows.filter(x=>filter==='All'||group(x)===filter),q);
  note.textContent=filter==='WeRead'&&rows.some(r=>r.fromFile)?'仅本机报告 · 非实时检索':filter==='WeRead'&&!catalogueEnabled()?(localCatalog?'请先登录本人账号。':'微信读书云端搜索尚未启用。'):
   filter==='WeRead'&&failed?'微信读书暂不可用，请稍后重试。':filter==='Douban'&&!user?'登录后可搜索豆瓣。':
   items.length?'':done?'暂无可用结果，可更换关键词或手动上传封面。':'正在搜索…';
  const nodes=items.map(x=>{
   const wr=rows.find(r=>r.source==='WeRead'&&catalogArt(r.cover)&&sameEdition(x,r));
   const cover=catalogArt(wr?.cover)||catalogArt(x.cover);
   const saved=nodesByRow.get(x);if(saved&&saved.cover===cover)return saved.btn;
   const btn=document.createElement('button');btn.type='button';
   nodesByRow.set(x,{btn,cover});
   btn.innerHTML=bookImage({...x,cover,cat:'books',manual:!!x.fromFile,isbn:x.fromFile?'':x.isbn})+'<strong>'+esc(x.title)+'</strong><small>'+esc(x.creator)+'</small>';
   const image=btn.querySelector('img');
   if(image&&catalogArt(x.cover)&&x.cover!==cover)image.dataset.backup=x.cover;
   btn.onclick=()=>select(x,btn);return btn;
  });
  grid.replaceChildren(...nodes);
 }
 draw();
 await Promise.allSettled(cached.jobs.map(async(job,i)=>{
  try{
   const batch=await job;
   if(!current()||!batch.length)return;
   window.rememberBookArt?.(batch);rows.push(...batch);draw();
  }catch{if(i===0&&catalogueEnabled()){failed=true;bookCache.delete(key)}}
 }));
 done=true;draw();
 if(!rows.length)bookCache.delete(key);
}

// Owner-scoped, in-memory, user-selected catalog only. Never inspect the shelf.
let fileCatalog=null;
function reportBooks(report){
 if(!Array.isArray(report?.结果)||report.结果.length>100)throw Error('format');
 const clean=v=>typeof v==='string'&&v!=='未提供'?v.slice(0,300).trim():'';
 const safe=(v,art=false)=>{
  try{
   const u=new URL(v);
   if(u.protocol!=='https:'||u.port||u.username||u.password)return '';
   if(/(^|\.)weread\.qq\.com$/.test(u.hostname)||art&&(/(^|\.)qpic\.cn$/.test(u.hostname)||/^wfqqreader-1252317822\.(?:image|picgz)\.myqcloud\.com$/.test(u.hostname)))return u.href;
  }catch{}
  return '';
 };
 return report.结果.filter(r=>r?.来源==='WeRead'&&r.核验==='中文书名作者命中'&&
  /^[\w-]{1,128}$/.test(clean(r.bookId))&&clean(r.书名)&&clean(r.作者)&&editionISBN(r.ISBN)&&
  r.secret===undefined&&!r.isPrivate&&!r.isUpload).map(r=>({
   source:'WeRead',fromFile:true,bookId:clean(r.bookId),title:clean(r.书名),creator:clean(r.作者),
   translator:clean(r.译者),publisher:clean(r.出版社),year:clean(r.出版年份),
   isbn:editionISBN(r.ISBN),cover:safe(r.封面,true),link:safe(r.官方链接)
  }));
}
function localMatches(title,author,isbn){
 if(!fileCatalog||fileCatalog.owner!==cloudSession?.user?.id)return [];
 const t=bookNorm(title),a=bookNorm(author);
 return fileCatalog.books.filter(x=>(!isbn||x.isbn===isbn)&&(!t||bookNorm(x.title).includes(t)||bookNorm(x.creator).includes(t))&&(!a||bookNorm(x.creator).includes(a)));
}
async function loadCatalogFile(input){
 const owner=cloudSession?.user?.id, file=input.files[0];
 if(!file)return;
 input.value='';
 if(!owner)return alert('请先登录本人 YOIN。');
 try{
  if(file.size>512000)throw Error();
  const books=reportBooks(JSON.parse(await file.text()));
  if(!books.length||owner!==cloudSession?.user?.id||!input.isConnected)throw Error();
  fileCatalog={owner,books};
  input.previousElementSibling.textContent='本机书目 · '+books.length+' 本';
  if($('#lookupQuery').value.trim())lookupWork();
 }catch{alert('未识别有效的 YOIN-editions.json 核验书目。')}
}
