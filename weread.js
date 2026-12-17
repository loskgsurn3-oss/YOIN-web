import {mirror,device} from './weread-mobile.js';
import provider from './weread-provider.js';
import {candidates,dayCN,duration,project,syncDue} from './weread-core.js';

const empty=()=>({books:[],decisions:[],enabled:false});
const account=()=>cloudSession?.user?.id||'';
const now=()=>Math.floor(Date.now()/1000);
let owner='',state=empty(),busy=false,message='',generation=0;
let phone=null;
const connected=()=>!!(owner&&owner===account()&&state.connected);
let query='',art=new Map();
const artKey=()=> 'manual-covers/'+owner;
function illustrated(b){
 return art.has(b.bookId)?{...b,cover:art.get(b.bookId)}:b;
}
function webChoice(b){
 if(provider||!b.ref||!connected()||syncMeta.user!==owner)return;
 const d=db.readingLinks?.[b.ref];
 if(d?.action==='link'&&!db.entries.some(e=>e.id===d.entryId&&e.cat==='books'))return;
 if(d)return {...d,bookId:b.bookId};
}
function choice(b){
 return webChoice(b)||state.decisions.find(d=>d.bookId===b.bookId);
}
function model(){
 if(!connected())return project(db.entries,[],[]);
 return project(db.entries,state.books.map(illustrated),state.books.map(choice).filter(Boolean));
}
function saveChoice(b,d){
 if(!connected()||!b.ref||!state.books.includes(b)||!cloudReady||syncMeta.user!==owner||cloudBusy||syncMeta.dirty){
  alert('请先确认私人档案已同步，重新打开书籍后再试。');return;
 }
 const previous=db.readingLinks;
 const next={...previous};
 if(d){
  if(d.action==='link'&&(!db.entries.some(e=>e.id===d.entryId&&e.cat==='books')||model().linked.has(d.entryId)))return;
  next[b.ref]={action:d.action,entryId:d.entryId,date:d.date};
 }else delete next[b.ref];
 db.readingLinks=next;
 if(!save(true)){db.readingLinks=previous;alert('保存失败，请检查本机空间。');return}
 closeModal();render();
}
const button=(a,label,disabled=false)=>`<button type="button" data-wr="${a}" ${disabled?'disabled':''}>${label}</button>`;
const stamp=s=>s?dayCN(s):'—';
const synced=s=>s?stamp(s)+' '+new Date((s+28800)*1000).toISOString().slice(11,16):'—';
const reader=b=>b.reader||b.deep?`<a rel="noreferrer noopener" target="_blank" href="${esc(b.reader||b.deep)}">${b.reader?'打开阅读':'查看详情'} <svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="#111"><path d="M2 14L14 2M3 2H14V13"/></svg></a>`:'';
function progress(b){
 if(b.progress==null)return `<p>阅读进度待同步。<br>${esc(b.chapter)||'章节未提供'} · ${duration(b.duration)}</p>`;
 return `<div class="wr-progress"><em>${b.progress}<span>%</span></em>
 <progress max="100" value="${b.progress}" aria-label="阅读进度"></progress>
 <div>${esc(b.chapter)||'章节未提供'} · ${duration(b.duration)}</div>
 <small class="wr-times"><span>Last read　${stamp(b.last)}</span><span>Synced　${synced(b.synced)}</span></small></div>`;
}
function current(entries,m){
 const active=entries.filter(e=>{
  const b=m.linked.get(e.id);
  if(e.readPercent||e.readChapter||e.readPage||e.readTotal)return e.cat==='books'&&e.status==='进行中';
  if(b?.finished)return false;
  return b?.progress!=null?b.progress>0&&b.progress<100:e.cat==='books'&&e.status==='进行中';
 }).sort((a,b)=>(m.linked.get(b.id)?.last||0)-(m.linked.get(a.id)?.last||0)||b.date.localeCompare(a.date));
 const result=active.map(e=>{
  const b=m.linked.get(e.id);
  const manual=window.readingDisplay?.(e,true);
  const art=e.cover?e:{...e,cover:b?.cover||'',manual:!!b};
  return `<article class="wr-work">
    <button class="wr-art" data-wr="open" data-entry="${esc(e.id)}" aria-label="${esc(e.title)}">${bookImage(art)}</button>
    <div><button data-wr="open" data-entry="${esc(e.id)}" class="wr-title">${esc(e.title)}</button>
    <div class="wr-author">${esc(e.creator)}</div>
    ${manual?manual+(b?reader(b):''):b?progress(b)+reader(b):`<p class="wr-unsynced">In progress</p><small>Recorded　${esc(e.date)}</small>`}
    ${window.readingButton?.(e)||''}
    </div></article>`;
 }).join('');
 return `<header><h3>Currently Reading</h3><small>01 / ${active.length} in progress</small></header>
 ${result?`<div class="wr-works">${result}</div>`:`<p class="wr-empty">将书籍标为「进行中」，就会出现在这里。</p>`}
 ${!connected()?`<div class="wr-foot">${button('settings','WeRead · Integrations →')}</div>`:''}`;
}
function thumb(b){
 b=illustrated(b);
 return b.cover?`<img class="wr-thumb" src="${esc(b.cover)}" loading="lazy" referrerpolicy="no-referrer" alt="" onerror="window.weread.missingCover(this.closest('[data-book]').dataset.book,true);this.replaceWith(document.createTextNode('点击补图'))">`:'';
}
let filter='all',order='activity',expanded=false;
function statusOf(b){
 if(b.finished||b.finish||b.progress===100)return 'done';
 if(b.progress>0||b.duration>0)return 'reading';
 return b.progress===0?'unread':'pending';
}
function shelf(){
 if(!connected())return '';
 const recent=b=>Math.max(b.last||0,b.firstSeen||0);
 const rank={reading:0,unread:1,done:2,pending:3};
 const score={activity:recent,recent:b=>b.last||0,added:b=>b.firstSeen||0,progress:b=>b.progress??-1,status:b=>-rank[statusOf(b)]}[order];
 const term=query.trim().toLowerCase();
 const items=state.books.filter(b=>(filter==='all'||statusOf(b)===filter)&&
  [b.title,b.creator,b.isbn,b.publisher].some(v=>String(v||'').toLowerCase().includes(term)))
  .sort((a,b)=>score(b)-score(a)||recent(b)-recent(a));
 const filters=[['all','All books'],['reading','Reading'],['unread','Unread'],['done','Finished']];
 return `<section class="wr-shelf">
 <header><h3>WeRead Shelf.</h3><small>02 / ${state.books.length} ${provider||state.fullShelf?'Books':'Synced books'}</small></header>
 <p>上次同步　${synced(state.synced)} · 北京时间${!provider&&!state.fullShelf?' · 仅已确认书籍':''}</p>
 <input id="wrSearch" aria-label="搜索微信读书书架" type="search" value="${esc(query)}" placeholder="搜索书名、作者、ISBN 或出版社">
 <div class="wr-tools"><div>${filters.map(([k,label])=>`<button data-wr="filter" data-value="${k}" aria-pressed="${filter===k}">${label}</button>`).join('')}</div>
 <select aria-label="书架排序" id="wrSort">${[['activity','最近动态'],['recent','最近阅读'],['added','最近加入（首次发现）'],['progress','阅读进度'],['status','完成状态']].map(([k,label])=>`<option value="${k}" ${order===k?'selected':''}>${label}</option>`).join('')}</select></div>
 ${order==='added'?'<p>按首次发现时间排序，历史加入时间未知。</p>':''}
 <div class="wr-grid ${expanded?'':'wr-preview'}">${items.slice(0,expanded?items.length:4).map(b=>`<button class="wr-tile" data-wr="book" data-book="${esc(b.bookId)}">
 <span class="wr-image">${thumb(b)||'<small>点击补图</small>'}${choice(b)?.entryId?'<small class="wr-badge">Archived</small>':''}</span>
 <strong>${esc(b.title)}</strong><span>${esc(b.creator)}</span>
 <i>${b.progress==null?'待同步':b.progress+'%'}${statusOf(b)==='done'?'<small>已读完</small>':''}</i>
 ${b.progress==null?'':`<progress aria-label="阅读百分比" max="100" value="${b.progress}"></progress>`}</button>`).join('')||'<p>暂无符合条件的书籍。</p>'}</div>
 ${state.books.length>0||expanded?`<button class="wr-all" data-wr="expand" aria-expanded="${expanded}">${expanded?'SHOW LESS':'VIEW ALL BOOKS'}　/　${items.length}</button>`:''}</section>`;
}
function shelfDetail(b){
 const decision=choice(b);
 const webActions=(decision?.entryId?'<p>Archived</p>':button('add','Add to Archive'))+
  (decision?.action==='link'?'':button('link','Link existing'))+
  (webChoice(b)?button('reset','撤销网页决定'):'')+
  '<p>只将关联决定保存至私人档案。书目由配对副本提供，不写回微信读书。</p>';
 const actions=decision?.action==='ignore'?button('restore','Restore'):decision?button('unlink','Remove link'):
  button('add','Add to Archive')+button('link','Link existing')+button('ignore','Ignore');
 show(`<section class="wr" data-book="${esc(b.bookId)}"><small>WeRead Shelf</small><h2>${esc(b.title)}</h2>
 <div class="wr-spread"><div class="wr-image">${thumb(b)}</div><div>${esc(b.creator)}
 <p>${[b.publisher,b.translator,b.isbn].filter(Boolean).map(esc).join(' · ')||'暂无版本信息'}</p>
 ${progress(b)}${statusOf(b)==='done'?'<p>已读完</p>':''}${reader(b)}</div></div>
 <input type="file" hidden id="wrFile" accept="image/*">
 ${button('art','手动补图 · 仅此浏览器')} ${provider?actions:webActions}</section>`);
 const file=$('#wrFile'),key=artKey(),session=art;
 file.onchange=async()=>{
  if(!file.files[0])return;
  try{
   const image=await prepareCover(file.files[0]);
   if(!connected()||session!==art)return;
   const next=new Map(art).set(b.bookId,image);
   await device(key,[...next]);
   if(session!==art||!connected())return;
   art.set(b.bookId,image);
   if(file.isConnected)shelfDetail(b);
   paint();
  }catch{alert('补图失败，请检查图片和浏览器空间。')}
 };
}
function paint(){
 const settings=$('#wrSettings'),room=$('#wrRoom');
 if(settings){
  const live=connected();
  if(!provider){
   settings.innerHTML=`<h3>Integrations</h3><header><em>WeRead</em><small>${!owner?'请登录':phone?.paired()?'Paired':'未配对'}</small></header>
    <p>${owner?(phone?.paired()?'刷新会读取云端加密副本。新进度由电脑同步。':'用电脑显示的配对码连接此浏览器。'):'请先登录与电脑相同的 YOIN 账号。'}</p>
    <small>上次微信读书同步（北京时间） <span style="white-space:nowrap">${live?synced(state.synced):'—'}</span></small>
    ${phone?.ui(button)||''}
    <p>已确认书籍 · 阅读进度与时长<br>完整书架云端同步、微信读书实时搜索暂未开放。</p>
    ${button('room','Reading Room →')}`;
  }else settings.innerHTML=`<h3>Integrations</h3><header><em>WeRead</em><small>${live?state.enabled?'Connected':'Paused':'Not connected'}</small></header>
   <p>${provider?.personal?'<p>本机预览 · 主档案仅可下载，网页修改仅在当前标签页有效。阅读进度保存在本机。</p>':''}
   ${live?'仅同步阅读进度与书目信息。不会同步私人笔记或发送给 DeepSeek。':provider?.personal?'仅本机保存。先登录本人账号，再连接微信读书。': '微信读书 · 尚未开放连接。现有在读书籍仍可在 Reading Room 查看。'}</p>
   <div class="wr-foot"><small>上次微信读书同步（北京时间）　${synced(state.synced)}</small>
    ${live?button('sync',busy?'Syncing…':'Sync now',busy||!state.enabled)+button('toggle',state.enabled?'Pause sync':'Resume sync',busy)+button('disconnect','Disconnect',busy):provider?.personal?button('connect','Connect locally',busy||!owner):button('room','Reading Room →')}</div>
   <div role="status">${esc(message)}</div>
   ${provider.personal&&phone&&live?'<h4>Phone sync</h4><p>'+(state.fullShelf?'完整非私密书架':'仅已确认书籍')+' · 网页只读加密副本，密钥留在本机。</p>'+phone.ui(button):''}`;
 }
 if(room){
  if(document.activeElement?.id==='wrSearch'&&connected()){
   document.activeElement.addEventListener('blur',()=>setTimeout(()=>{
    if(room.isConnected&&document.activeElement?.id!=='wrSearch'&&!$('#modal').open)paint();
   },300),{once:true});
   return;
  }
  const m=model();
  const offset=room.querySelector('.wr-preview')?.scrollLeft;
  const info=!provider&&connected()?`<p role="status">上次微信读书同步（北京时间） ${synced(state.synced)}<br>${esc(phone?.summary()||'')} · ${button('mobile-read','刷新副本')}</p>`:'';
  const roomHTML=current(m.archive,m)+shelf()+'<div role="status">'+esc(message)+'</div><header><h3>The Collection</h3><small>'+(connected()?'03':'02')+' / Books</small></header>';
  if(room.yoinMarkup===roomHTML){
   const previous=room.querySelector(':scope > .wr-sync-info');
   if(previous)previous.innerHTML=info;
   return;
  }
  room.yoinMarkup=roomHTML;
  room.innerHTML='<div class="wr-sync-info">'+info+'</div>'+roomHTML;
  if(offset&&room.querySelector('.wr-preview'))room.querySelector('.wr-preview').scrollLeft=offset;
  const search=room.querySelector('#wrSearch');
  if(search)search.oninput=()=>{
   query=search.value;expanded=true;
   const template=document.createElement('template');
   room.yoinMarkup=null;template.innerHTML=shelf();
   room.querySelector('.wr-grid').replaceWith(template.content.querySelector('.wr-grid'));
   room.querySelector('.wr-all')?.remove();
   room.querySelector('.wr-shelf').append(template.content.querySelector('.wr-all'));
  };
  const sort=room.querySelector('#wrSort');
  if(sort)sort.onchange=()=>{order=sort.value;paint()};
 }
}
const failedArt=new Set(),checkedArt=new Set();
let artTimer;
function missingCover(id,thumbnail=false){
 const bookId=thumbnail?id:state.decisions?.find(d=>d.entryId===id)?.bookId;
 if(!bookId||failedArt.has(bookId))return;
 failedArt.add(bookId);
 scheduleArt();
}
function scheduleArt(){
 if(!provider?.personal||!connected()||!state.enabled)return;
 clearTimeout(artTimer);
 artTimer=setTimeout(()=>{
  if(busy||!connected()||!state.enabled)return;
  if(document.activeElement?.id==='wrSearch'){
   document.activeElement.addEventListener('blur',scheduleArt,{once:true});return;
  }
  if((state.coverAttempts||[]).filter(t=>t>now()-900).length>=5)return;
  const needs=b=>!checkedArt.has(b.bookId)&&!(b.coverAttempt>now()-900)&&(!b.cover||failedArt.has(b.bookId));
  const added=new Set(state.decisions.filter(d=>d.action==='add').map(d=>d.bookId));
  const book=state.books.find(b=>added.has(b.bookId)&&needs(b))||
   ($('#wrRoom .wr-grid')&&model().pending.find(needs));
  if(!book)return;
  checkedArt.add(book.bookId);
  void run('cover',{bookId:book.bookId});
 },350);
}
async function run(action,args={}){
 if(!provider||busy||!owner||owner!==account())return;
 if(action==='sync'&&!syncDue(state,now(),args.manual)){
  message='同步暂不可用，请稍后再试。';paint();return;
 }
 const token=++generation;
 busy=true;message='';paint();
 try{
  const previous=state;
  const next=await provider(action,args,owner);
  if(token!==generation||owner!==account())return;
  if(!next||next.owner!==owner||!Array.isArray(next.books)||!Array.isArray(next.decisions))throw Error();
  state=next;
  if(provider.personal&&state.enabled&&['load','sync','decide','cover','toggle'].includes(action))void phone?.run('auto');
  if(action==='cover'){
   const b=state.books.find(x=>x.bookId===args.bookId);
   if(!b?.cover||previous.books.find(x=>x.bookId===args.bookId)?.cover===b.cover){
    scheduleArt();return;
   }
   failedArt.delete(b.bookId);
   const section=$('#modal .wr[data-book]');
   if(b?.cover&&section?.dataset.book===b.bookId){
    const box=$('#modal .detail-spread .cover');
    if(box)box.innerHTML=bookImage({...b,wrLocal:true,manual:true});
   }
  }
 }catch{
  if(token!==generation)return;
  if(action==='sync')state={...state,attempt:now()};
  if(action!=='cover')message='操作未完成，已保留上次成功的数据。';
 }finally{
  if(token===generation){busy=false;paint()}
 }
 if(token!==generation||owner!==account())return;
 if(action==='cover'&&$('#modal').open)$('#modal').addEventListener('close',()=>{
  if(owner===account()&&['books','index','issues','calendar'].includes(view))render();
 },{once:true});
 if(document.activeElement?.id==='wrSearch'&&action==='cover'){scheduleArt();return}
 if(!message&&['books','index','issues','calendar'].includes(view)&&!$('#modal').open){
  const y=scrollY;render();window.scrollTo(0,y);
 }
 scheduleArt();
 if(['load','connect'].includes(action)&&connected()&&syncDue(state,now()))void run('sync');
}
let lastView;
function mount(){
 if(owner!==account()){
  failedArt.clear();checkedArt.clear();clearTimeout(artTimer);
  generation++;expanded=false;filter='all';order='activity';owner=account();state=empty();busy=false;message='';
  if($('#modal .wr'))closeModal();
  query='';art=new Map();
  const id=owner,session=art;
  if(id)device(artKey()).then(rows=>{
   if(art!==session||!rows)return;
   for(const [k,v] of rows)if(!art.has(k))art.set(k,v);
   paint();
  }).catch(()=>{});
  let active;
  phone=owner&&(provider?.personal||!provider)?active=mirror({
   owner:id,desktop:!!provider,account:()=>phone===active?account():'',current:()=>state,
   update:data=>{
    if(owner!==id||phone!==active)return;
    if(data!==undefined&&!provider){
     const next=data?{...data,owner:id,connected:true,enabled:false}:empty();
     const changed=JSON.stringify(state)!==JSON.stringify(next);
     state=next;
     if(!data&&$('#modal .wr'))closeModal();
     if(changed&&['books','index','issues','calendar'].includes(view)){
      const y=scrollY;render();window.scrollTo(0,y);return;
     }
    }
    paint();
   }
  }):null;
  if(phone)void phone.run('init');
  if(owner&&provider)void run('load');
 }else if(!provider&&lastView!==view&&['books','settings','calendar','issues'].includes(view)){
  void phone?.run('auto');
 }
 lastView=view;
 paint();
}
function choose(b,action){
 const m=model();
 const existing=db.entries.filter(e=>e.cat==='books'&&!m.linked.has(e.id));
 const matches=candidates(b,existing);
 const list=[...matches,...existing.filter(e=>!matches.includes(e))];
 const options=list.map((e,i)=>`<option value="${i}">${matches.includes(e)?'★ ':''}${esc([e.title,e.creator,e.publisher,e.year,e.isbn,e.date].filter(Boolean).join(' / '))}</option>`).join('');
 show(`<section class="wr" data-book="${esc(b.bookId)}">${thumb(b)}<small>From WeRead</small><h2>${esc(b.title)}</h2>
  <p>${esc([b.creator,b.publisher,b.translator,b.isbn].filter(Boolean).join(' / '))}</p>
  ${progress(b)}
  ${action==='link'?`<label>选择已有档案<select id="wrExisting"><option value="">请选择书籍</option>${options}</select></label><p>${list.length?'只关联进度，保留原有日期、评分、笔记与封面。':'没有可关联的书籍，请先在正式档案中添加。'}</p>`:
  `<label>记录日期<input type="date" id="wrDate" value="${b.finish}"></label>
   <p>${b.finish?'已预填微信读书的读完日期。':'请指定记录日期，不会用同步日期作为读完日期。'}</p>
   ${matches.length?'<p>发现可能的重复作品，请先核对版本。</p>':''}`}
  ${button('confirm',action==='link'?'Confirm link':'Confirm import')} ${button('cancel','Cancel')}</section>`);
 $('#modal [data-wr=confirm]').onclick=()=>{
  if(!connected()||provider&&!model().pending.some(x=>x.bookId===b.bookId))return;
  const decision={bookId:b.bookId,action};
  if(action==='link'){
   if(!$('#wrExisting').value)return;
   decision.entryId=list[Number($('#wrExisting').value)].id;
  }else{
   const date=$('#wrDate').value;
   if(!date){$('#wrDate').focus();return}
   if(matches.length&&!confirm('已有相似档案，仍要作为新版本导入吗？'))return;
   decision.date=date;decision.entryId='wr-'+crypto.randomUUID();
  }
  if(!provider)return saveChoice(b,decision);
  closeModal();void run('decide',decision);
 };
}
function detailBlock(id){
 const b=model().linked.get(id);
 if(!b)return '';
 return `<section class="wr" data-book="${esc(b.bookId)}"><small>WeRead</small>
 ${progress(b)}${b.finish?`<p>Finished · ${b.finish}</p>`:''}${reader(b)}
 ${provider?button('unlink','Remove link'):''}</section>`;
}
document.addEventListener('click',event=>{
 const el=event.target.closest('[data-wr]');
 if(!el||el.disabled)return;
 const a=el.dataset.wr;
 if(a.startsWith('mobile-'))return void phone?.run(a.slice(7));
 if(a==='settings'){go('settings');$('#wrSettings').scrollIntoView();return}
 if(a==='room')return go('books');
 if(a==='open')return detail(el.dataset.entry);
 if(a==='cancel')return closeModal();
 if(connected()){
  const selected=state.books.find(b=>b.bookId===el.closest('[data-book]')?.dataset.book);
  if(a==='art')return $('#wrFile').click();
  if(!provider&&selected){
   if(a==='reset'&&confirm('撤销网页决定并恢复启动器中的关联？'))return saveChoice(selected,null);
   if(a==='link'||a==='add'&&!choice(selected)?.entryId)return choose(selected,a);
  }
  if(a==='filter'){filter=el.dataset.value;paint();return}
  if(a==='expand'){expanded=!expanded;query='';filter='all';paint();if(!expanded)$('#wrRoom .wr-shelf').scrollIntoView();return}
  if(a==='book'){
   const book=state.books.find(x=>x.bookId===el.dataset.book);
   if(book)shelfDetail(book);
   return;
  }
 }
 if(!provider)return;
 if(a==='connect'&&provider?.personal&&owner&&!busy)return void run('connect');
 if(!connected()||busy)return;
 if(a==='sync')return void run('sync',{manual:true});
 if(a==='toggle')return void run('toggle',{enabled:!state.enabled});
 if(a==='disconnect'&&confirm('断开并清除微信读书缓存与关联？原有私人档案会保留。如需删除手机副本，请先取消并点击 Stop & remove。'))return void run('disconnect');
 const bookId=el.closest('[data-book]')?.dataset.book;
 const b=state.books.find(x=>x.bookId===bookId);
 if(!b)return;
 if(['link','add'].includes(a))choose(b,a);
 if(a==='unlink'&&confirm('移除关联并返回待导入列表？原有档案不变。')){closeModal();void run('decide',{bookId,action:'restore'})}
 if(['ignore','restore'].includes(a)){closeModal();void run('decide',{bookId,action:a})}
});
window.weread={missingCover,model,mount,detailBlock};
function resumePhone(){
 if(!provider&&document.visibilityState==='visible')void phone?.run('auto');
}
document.addEventListener('visibilitychange',resumePhone);
window.addEventListener('pageshow',resumePhone);
window.addEventListener('offline',()=>{if(!provider)paint()});
window.addEventListener('online',()=>{if(!provider&&connected())void phone?.run('read')});
window.addEventListener('focus',resumePhone);
window.addEventListener('focus',()=>{if(owner!==account())mount();if(connected()&&syncDue(state,now()))void run('sync')});
mount();
