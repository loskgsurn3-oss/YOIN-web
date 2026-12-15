import {norm,sameWork} from './core.js';

async function get(url,headers={}){
 const r=await fetch(url,{headers,signal:AbortSignal.timeout(6500),redirect:'error'});
 if(!r.ok)throw Error('http_'+r.status);
 return r.json();
}
function trusted(url,host){
 try{
  const u=new URL(url);
  return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&host.test(u.hostname);
 }catch{return false}
}
function nameKey(v){
 return norm(String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,''));
}
function matches(x,title,creator,year){
 return norm(x.original)===norm(title)&&nameKey(creator)===nameKey(x.creator)&&String(year)===String(x.year);
}
// Reuse the signed-in reader's existing endpoint. Never send the service key.
async function chineseEdition(x,{base,anon,auth}){
 const title=String(x.zh||x.original).trim();
 if(!/[\u3400-\u9fff]/.test(title)||title.length>120)return;
 const response=await fetch(base+'/functions/v1/book-search',{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(7500),
  headers:{apikey:anon,Authorization:auth,'Content-Type':'application/json'},
  body:JSON.stringify({query:title})
 });
 if(!response.ok)throw Error('http_'+response.status);
 const data=await response.json();
 if(!data.success||!Array.isArray(data.results))return;
 const authors=[x.creator,x.authorZh].map(nameKey).filter(Boolean);
 for(const b of data.results){
  if(norm(b.title)!==norm(title)||!/^https:\/\/book\.douban\.com\/subject\/\d+\/?(?:\?.*)?$/.test(b.url))continue;
  const info=String(b.pubInfo||b.pub_info||b.abstract||b.author||'').split(/\s*\/\s*/);
  const creator=String(b.author||info[0]).split('/')[0].replace(/^\s*[\[【（(][^\]】）)]{1,16}[\]】）)]\s*/,'').trim();
  if(!authors.includes(nameKey(creator)))continue;
  const published=[b.publishDate,b.year,...info].map(v=>String(v??'').trim()).find(v=>/^\d{4}(-|年|$)/.test(v))||'';
  const year=Number(published.match(/^(1\d{3}|20\d{2})/)?.[1]);
  if(!year||year>new Date().getUTCFullYear())continue;
  const isbn=String(b.isbn13||b.isbn||'').replace(/[ -]/g,'');
  const cover=trusted(b.cover,/^img\d*\.doubanio\.com$/)?b.cover:'';
  const original=b.originalTitle||b.original_title||b.originTitle;
  if(original&&norm(original)!==norm(x.original))continue;
  return {cat:'books',title:b.title,original:original||b.title,creator,year,published,
   publisher:b.publisher||info.find(v=>/(出版社|出版公司|印书馆|书局|书店|书社)$/.test(v))||'',
   translator:b.translator||'',isbn:/^(\d{13}|\d{9}[\dX])$/.test(isbn)?isbn:'',
   link:b.url,cover};
 }
}
// Only use a volume if the actual edition supplies its own author and publication date.
async function googleEdition(x){
 const title=x.zh||x.original;
 const query=new URLSearchParams({q:'intitle:"'+title+'" inauthor:"'+(x.authorZh||x.creator)+'"',maxResults:'10'});
 const data=await get('https://www.googleapis.com/books/v1/volumes?'+query);
 for(const item of data.items||[]){
  const v=item.volumeInfo;
  if(!v||!/^[-\w]+$/.test(item.id)||norm(v.title)!==norm(title))continue;
  const creator=v.authors?.find(a=>[x.creator,x.authorZh].filter(Boolean).some(b=>nameKey(a)===nameKey(b)));
  const year=Number(v.publishedDate?.match(/^(1\d{3}|20\d{2})/)?.[1]);
  if(!creator||!year||year>new Date().getUTCFullYear())continue;
  const isbn=v.industryIdentifiers?.find(i=>i.type==='ISBN_13'&&/^\d{13}$/.test(i.identifier))?.identifier||'';
  const image=v.imageLinks?.thumbnail?.replace(/^http:/,'https:');
  return {cat:'books',title:v.title,original:v.title,creator,year,published:v.publishedDate,
   publisher:v.publisher||'',isbn,link:'https://books.google.com/books?id='+item.id,
   cover:trusted(image,/^books\.google\.com$/)?image:''};
 }
}
async function resolve(cat,x,cfg){
 if(cat==='books'){
  const q=new URLSearchParams({title:x.original,author:x.creator,limit:'8',fields:'key,title,author_name,first_publish_year,cover_i'});
  const result=await get('https://openlibrary.org/search.json?'+q,{'User-Agent':'YOIN/1.0 ('+cfg.contact+')'});
  for(const w of result.docs||[]){
   if(!/^\/works\/OL\d+W$/.test(w.key))continue;
   const creator=w.author_name?.find(a=>matches(x,w.title,a,w.first_publish_year));
   if(creator)return {cat,title:w.title,original:w.title,creator,year:w.first_publish_year,
    link:'https://openlibrary.org'+w.key,cover:Number.isInteger(w.cover_i)&&w.cover_i>0?'https://covers.openlibrary.org/b/id/'+w.cover_i+'-M.jpg?default=false':''};
  }
 }else if(cat==='films'){
  const base='https://api.themoviedb.org/3/';
  const h={Authorization:'Bearer '+cfg.tmdb};
  const q=new URLSearchParams({query:x.original,primary_release_year:String(x.year),language:'zh-CN',include_adult:'false'});
  const result=await get(base+'search/movie?'+q,h);
  const titles=[x.original,...x.aliases].map(norm).filter(Boolean);
  const item=result.results?.find(v=>[v.original_title,v.title].some(t=>titles.includes(norm(t)))&&Number.isInteger(v.id)&&!v.adult);
  if(!item)return;
  const film=await get(base+'movie/'+item.id+'?append_to_response=credits&language=zh-CN',h);
  const year=Number(film.release_date?.slice(0,4));
  if(!film.original_title||![film.title,film.original_title].some(t=>titles.includes(norm(t))))return;
  const director=film.credits?.crew?.find(c=>c.job==='Director'&&[c.name,c.original_name].some(n=>matches({...x,original:film.original_title},film.original_title,n,year)));
  if(!film.adult&&director)return {cat,title:film.title||film.original_title,
    original:film.original_title,creator:director.original_name||director.name,year,
    link:'https://www.themoviedb.org/movie/'+item.id,cover:/^\/[\w-]+\.jpg$/.test(film.poster_path)?'https://image.tmdb.org/t/p/w500'+film.poster_path:''};
 }
}
// Match catalogue identities, never publish model-supplied names or dates.
function musicNames(x){
 const variants=(first,others)=>[...new Set([first,...(Array.isArray(others)?others:[])])]
  .filter(v=>typeof v==='string'&&v.length<=160&&nameKey(v)).slice(0,5);
 return {titles:variants(x.original,x.aliases),artists:variants(x.creator,x.artistAliases)};
}
function musicTitle(v){
 return nameKey(v.replace(/\s*(?:-\s*|\()(?:single|ep|(?:\d{4} )?remaster(?:ed)?(?: \d{4})?)\)?$/i,''));
}
function recordingMatch(x,kind,title,artist,year,classical=false){
 const {titles,artists}=musicNames(x);
 if(!title||!artist)return 'metadata';
 const names=artists.map(nameKey);
 if(![artist,...artist.split(/, | & | feat\. /i)].some(n=>names.includes(nameKey(n))))return 'artist';
 const movement=classical&&kind==='song'?title.match(/:\s*(?:[IVX]+|\d+)\.\s+(.+)$/i)?.[1]:null;
 if(!titles.some(t=>musicTitle(t)===musicTitle(title)||(movement&&nameKey(movement)===nameKey(t))))return 'title';
 // Regional releases may straddle a calendar year. Use the verified release date.
 if(!Number.isInteger(year)||year>new Date().getUTCFullYear()||Math.abs(year-x.year)>1)return 'year';
 return '';
}
async function apple(x,report,count,deadline){
 const kind=['song','track','single'].includes(String(x.kind).toLowerCase())?'song':'album';
 const song=kind==='song';
 const {titles,artists}=musicNames(x);
 const country=['CN','JP','KR','US','GB','FR','DE','TW','HK'].includes(x.country)?x.country:'US';
 const regional={CN:'TW',TW:'HK',HK:'TW'}[country];
 const queries=[[country,titles[0],artists[0]]];
 if(regional)queries.push([regional,titles[0],artists[1]||artists[0]]);
 queries.push(['US',titles[1]||titles[0],artists.at(-1)]);
 if(!regional)queries.push(['US',titles[0],artists[0]]);
 const seen=new Set();
 let alternate;
 for(const [store,titleTerm,artistTerm] of queries){
  if(Date.now()>deadline)break;
  const q=new URLSearchParams({term:titleTerm+' '+artistTerm,media:'music',entity:kind,country:store,limit:'20'});
  if(seen.has(String(q)))continue;
  seen.add(String(q));
  const data=await get('https://itunes.apple.com/search?'+q).catch(e=>{report('apple',e);return null});
  if(!data)continue;
  if(!data.results?.length){count('apple_empty');continue}
  const misses=new Set();
  for(const item of data.results){
   if(song&&item.kind!=='song')continue;
   const year=Number(item.releaseDate?.slice(0,4));
   const title=song?item.trackName:item.collectionName;
   const link=song?item.trackViewUrl:item.collectionViewUrl;
   const mismatch=recordingMatch(x,kind,title,item.artistName,year,/classical|古典/i.test(item.primaryGenreName));
   if(mismatch){misses.add(mismatch);continue}
   if(!trusted(link,/^(music|itunes)\.apple\.com$/)){misses.add('link');continue}
   const work={cat:'music',title,original:title,creator:item.artistName,year,kind,link,
    cover:trusted(item.artworkUrl100,/^is\d+(-ssl)?\.mzstatic\.com$/)?item.artworkUrl100.replace('100x100bb','600x600bb'):''};
   if(year===x.year)return work;
   alternate??=work;
  }
  for(const reason of misses)count('apple_mismatch_'+reason);
 }
 return alternate;
}
// Independent fallback only when Apple cannot resolve any candidate.
async function musicBrainz(x,contact){
 const song=['song','track','single'].includes(String(x.kind).toLowerCase());
 const entity=song?'recording':'release-group';
 const clean=v=>v.replace(/[^\p{L}\p{N} ]/gu,' ').trim();
 const query=(song?'recording':'releasegroup')+':"'+clean(x.original)+'" AND artist:"'+clean(x.creator)+'"';
 const q=new URLSearchParams({query,fmt:'json',limit:'10'});
 const data=await get('https://musicbrainz.org/ws/2/'+entity+'/?'+q,{'User-Agent':'YOIN/1.0 ('+contact+')'});
 for(const item of data[entity+'s']||[]){
  if(!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(item.id))continue;
  if(!song&&!['Album','EP'].includes(item['primary-type']))continue;
  if(item.disambiguation&&/live|remix|karaoke/i.test(item.disambiguation))continue;
  const year=Number(item['first-release-date']?.slice(0,4));
  const credits=item['artist-credit']||[];
  const kind=song?'song':'album';
  if(!credits.some(a=>!recordingMatch(x,kind,item.title,a.name||a.artist?.name,year)))continue;
  const creator=credits.map(a=>a.name||a.artist?.name).filter(Boolean).join(' / ');
  return {cat:'music',title:item.title,original:item.title,creator,year,kind,cover:'',
   link:'https://musicbrainz.org/'+entity+'/'+item.id};
 }
}
// Open Library hands off covers to Internet Archive. Never forward credentials.
async function checkCover(work){
 let url=work.cover;
 for(let i=0;i<=3;i++){
  const r=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(4000)});
  await r.body?.cancel();
  if(r.ok)return /^image\/(jpeg|png|webp|avif)\b/i.test(r.headers.get('content-type')||'');
  const location=r.headers.get('location');
  if(work.cat!=='books'||![301,302,303,307,308].includes(r.status)||!location)return false;
  url=new URL(location,url).href;
  if(!trusted(url,/^(covers\.openlibrary\.org|(?:ia\d+\.[a-z]+\.)?archive\.org)$/))return false;
 }
 return false;
}
// Log only fixed categories, source labels, status codes and counts.
export async function verify(cat,candidates,excluded,cfg){
 const counts={};
 const count=key=>{counts[key]=(counts[key]||0)+1};
 const report=(source,e)=>count(source+'_'+(/^http_\d{3}$/.test(e?.message)?e.message:
  e?.name==='TimeoutError'?'timeout':'unavailable'));
 const deadline=Date.now()+39000;
 let fallback;
 const unresolved=[];
 async function accept(source,load){
  let work;
  try{work=await load()}catch(e){report(source,e);return}
  if(!work){count(source+'_no_match');return}
  if(excluded.some(x=>sameWork(x,work))){count('duplicate');return}
  const covers=[work.cover];
  if(work.isbn)covers.push('https://covers.openlibrary.org/b/isbn/'+work.isbn+'-M.jpg?default=false');
  for(const cover of covers.filter(Boolean)){
   if(Date.now()>deadline)break;
   if(await checkCover({...work,cover}).catch(()=>false))return {...work,cover};
  }
  count(source+'_cover_missing');
  fallback??={...work,cover:''};
 }
 for(const [i,raw] of candidates.slice(0,4).entries()){
  if(Date.now()>deadline){count('timeout');break}
  const c={...raw,year:Number(raw?.year),aliases:Array.isArray(raw?.aliases)?raw.aliases.filter(v=>typeof v==='string'):[]};
  if(typeof c.original!=='string'||typeof c.creator!=='string'||!norm(c.original)||!norm(c.creator)||c.original.length>160||c.creator.length>100||
     !Number.isInteger(c.year)||c.year<1000||c.year>new Date().getUTCFullYear()){
   count('invalid_candidate');continue;
  }
  const proposed={cat,original:c.original,aliases:[c.zh,...c.aliases]};
  if(excluded.some(x=>sameWork(x,proposed))){count('duplicate');continue}
  if(i>0&&cat==='books')await new Promise(r=>setTimeout(r,1100));
  if(cat==='books'&&cfg.book){
   const edition=await accept('book_search',()=>chineseEdition(c,cfg.book));
   if(edition)return edition;
   if(!fallback&&i<2&&Date.now()<deadline){
    const google=await accept('google_books',()=>googleEdition(c));
    if(google)return google;
   }
  }
  if(Date.now()>deadline)break;
  if(cat==='music'){
   const found=await accept('apple',()=>apple(c,report,count,deadline));
   if(found)return found;
   unresolved.push(c);
   continue;
  }
  const work=await accept(cat==='books'?'open_library':'tmdb',()=>resolve(cat,c,cfg));
  if(work)return work;
 }
 if(fallback)return fallback;
 if(cat==='music'&&cfg.contact){
  for(const [i,c] of unresolved.entries()){
   if(Date.now()>deadline)break;
   if(i)await new Promise(r=>setTimeout(r,1100));
   try{
    const work=await musicBrainz(c,cfg.contact);
    if(work&&!excluded.some(x=>sameWork(x,work)))return work;
    count(work?'duplicate':'musicbrainz_no_match');
   }catch(e){report('musicbrainz',e);break}
  }
 }
 console.error(JSON.stringify({event:'discovery_verification',cat,counts}));
 throw Error('verification');
}
