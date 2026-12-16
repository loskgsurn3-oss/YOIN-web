// Pure projections. No access to credentials, storage, network or the archive writer.
const text=v=>typeof v==='string'?v.trim():'';
const norm=v=>text(v).normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'');
const seconds=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const timestamp=(v,now)=>seconds(v)&&v<=now?v:null;
export function dayCN(seconds){
 return new Date((seconds+8*3600)*1000).toISOString().slice(0,10);
}
export function duration(n){
 if(seconds(n)===null)return '时长未知';
 if(n>0&&n<60)return '不足 1 分钟';
 return Math.floor(n/3600)+' 小时 '+Math.floor(n%3600/60)+' 分钟';
}
function isbn(value){
 const v=text(value).replace(/[\s-]/g,'').toUpperCase();
 if(/^\d{9}[0-9X]$/.test(v)&&[...v].reduce((s,a,i)=>s+(10-i)*(a==='X'?10:+a),0)%11===0){
  const base='978'+v.slice(0,9);
  return base+(10-[...base].reduce((s,a,i)=>s+(i%2?3:1)*a,0)%10)%10;
 }
 if(/^97[89]\d{10}$/.test(v)&&[...v].reduce((s,a,i)=>s+(i%2?3:1)*a,0)%10===0)return v;
 return '';
}
export function candidates(book,entries){
 const books=entries.filter(e=>e.cat==='books');
 const code=isbn(book.isbn);
 const exact=code?books.filter(e=>isbn(e.isbn)===code):[];
 if(exact.length)return exact;
 return books.filter(e=>norm(book.creator)&&norm(book.creator)===norm(e.creator)&&norm(book.title)===norm(e.title));
}
export function official(v,image=false){
 try{
  const u=new URL(image&&typeof v==='string'&&v.startsWith('//')?'https:'+v:v);
  if(image&&u.protocol==='http:'&&!u.port)u.protocol='https:';
  const domains=image?/^(?:[\w-]+\.)*(?:qpic\.cn|weread\.qq\.com|qlogo\.cn)$/:/^(?:[\w-]+\.)*weread\.qq\.com$/;
  const allowed=domains.test(u.hostname)||
   (image&&u.hostname==='wfqqreader-1252317822.image.myqcloud.com')||
   (image&&u.hostname==='wfqqreader-1252317822.picgz.myqcloud.com'&&u.pathname.startsWith('/cover/'));
  if(u.protocol==='https:'&&allowed&&!u.username&&!u.password&&!u.port)return u.href;
 }catch{}
 return '';
}
export function infoCover(id,info){
 return info?.bookId===id&&!info.errcode?official(info.cover,true):'';
}
export function shelfRows(shelf){
 if(!Array.isArray(shelf?.books)||shelf.errcode)throw Error('shelf');
 const seen=new Set();
 const excluded=new Set(shelf.books.filter(b=>b?.secret!==0).map(b=>b?.bookId));
 return shelf.books.filter(b=>{
  if(!text(b?.bookId)||!text(b.title))throw Error('invalid shelf row');
  if(seen.has(b.bookId))return false;
  seen.add(b.bookId);
  return !excluded.has(b.bookId);
 });
}
export function changes(shelf,previous=[],limit=5){
 const saved=new Map(previous.map(x=>[x.bookId,x]));
 return shelfRows(shelf).filter(x=>{
  const old=saved.get(x.bookId);
  return !old||old.progress===null||old.readStamp!==x.readUpdateTime||old.bookStamp!==x.updateTime||old.flag!==x.finishReading;
 }).sort((a,b)=>(b.readUpdateTime||0)-(a.readUpdateTime||0)).slice(0,limit);
}
export function brief(row){
 return {bookId:row.bookId,title:text(row.title),creator:text(row.author),cover:official(row.cover,true),
  reader:official(row.readerLink),deep:official(row.deepLink),progress:null,finish:'',chapter:'',duration:null};
}
export function normalize(row,progress,info={},directory={},now=Math.floor(Date.now()/1000)){
 const id=text(row.bookId),p=progress?.book;
 if(!id||row.secret!==0||!text(row.title)||progress?.errcode||progress?.bookId!==id||
    !Number.isInteger(p?.progress)||p.progress<0||p.progress>100)throw Error('invalid progress');
 if(info.bookId!==id||info.errcode)info={};
 const chapter=directory.bookId===id&&!directory.errcode&&p.chapterUid!=null?
  directory.chapters?.find(x=>String(x.chapterUid)===String(p.chapterUid)):null;
 const reading=seconds(p.readingTime),recorded=seconds(p.recordReadingTime);
 const finish=p.progress===100?timestamp(p.finishTime,now):null;
 return {bookId:id,title:text(row.title),creator:text(row.author)||text(info.author),
  isbn:isbn(info.isbn),publisher:text(info.publisher),translator:text(info.translator),
  cover:infoCover(id,info)||official(row.cover,true),
  reader:official(row.readerLink)||official(info.readerLink),deep:official(row.deepLink)||official(info.deepLink),
  progress:p.progress,chapter:text(chapter?.title),
  // Some gateway responses report zero recorded seconds even for active readers.
  duration:reading>0?reading:(recorded??reading),
  last:timestamp(p.updateTime,now)||timestamp(row.readUpdateTime,now),finish:finish?dayCN(finish):'',
  readStamp:row.readUpdateTime,bookStamp:row.updateTime,flag:row.finishReading,synced:now};
}
// Only return display copies. Never place API data in db.entries or in Discover inputs.
export function project(entries,books,decisions){
 const linked=new Map(),added=[],pending=[],ignored=[],used=new Set();
 const originals=new Map(entries.filter(e=>e.cat==='books').map(e=>[e.id,e]));
 for(const book of books){
  const d=decisions.find(d=>d.bookId===book.bookId);
  if(d?.action==='ignore'){ignored.push(book);continue}
  let entry;
  if(d?.action==='link')entry=originals.get(d.entryId);
  if(d?.action==='add'&&/^wr-[a-f0-9-]+$/.test(d.entryId)&&/^\d{4}-\d{2}-\d{2}$/.test(d.date)){
   entry={cat:'books',id:d.entryId,title:book.title,creator:book.creator,cover:book.cover,
    date:d.date,status:book.finish?'已完成':book.progress===null?'进度待同步':book.progress?'进行中':'想体验',rating:0,
    isbn:book.isbn,manual:true,wrLocal:true};
  }
  if(!entry||used.has(entry.id)){pending.push(book);continue}
  used.add(entry.id);
  if(entry.wrLocal)added.push(entry);
  linked.set(entry.id,book);
 }
 const archive=entries.concat(added);
 const journal=archive.slice();
 for(const [i,e] of archive.entries()){
  const date=linked.get(e.id)?.finish;
  if(!date)continue;
  const completion={...e,date,status:'已完成',wrFinish:true};
  if(date===e.date)journal[i]=completion;
  else journal.push(completion);
 }
 // One mention per entry per issue, even if recorded and finished in the same month.
 const issues=journal.length===entries.length&&!added.length?journal:
  [...new Map(journal.map(e=>[e.id+'|'+e.date.slice(0,7),e])).values()];
 return {archive,journal,issues,linked,pending,ignored,added};
}
export function syncDue(state,now,manual=false){
 if(!state.enabled||state.busy||state.retryAfter>now)return false;
 if(manual)return !state.attempt||now-state.attempt>=900;
 return !state.attempt||dayCN(state.attempt)!==dayCN(now);
}
