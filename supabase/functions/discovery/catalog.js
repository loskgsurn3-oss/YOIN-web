import {norm,sameWork} from './core.js';

async function get(url,headers={}){
 const r=await fetch(url,{headers,signal:AbortSignal.timeout(6500),redirect:'error'});
 if(!r.ok)throw Error('catalog');
 return r.json();
}
function trusted(url,host){
 try{
  const u=new URL(url);
  return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&host.test(u.hostname);
 }catch{return false}
}
function matches(x,title,creator,year){
 return norm(x.original)===norm(title)&&norm(creator)===norm(x.creator)&&String(year)===String(x.year);
}
async function resolve(cat,x,cfg){
 if(cat==='books'){
  const q=new URLSearchParams({title:x.original,author:x.creator,limit:'8',fields:'key,title,author_name,first_publish_year,cover_i'});
  const result=await get('https://openlibrary.org/search.json?'+q,{'User-Agent':'YOIN/1.0 ('+cfg.contact+')'});
  for(const w of result.docs||[]){
   if(!/^\/works\/OL\d+W$/.test(w.key)||!Number.isInteger(w.cover_i)||w.cover_i<=0)continue;
   const creator=w.author_name?.find(a=>matches(x,w.title,a,w.first_publish_year));
   if(creator)return {cat,title:w.title,original:w.title,creator,year:w.first_publish_year,
    link:'https://openlibrary.org'+w.key,cover:'https://covers.openlibrary.org/b/id/'+w.cover_i+'-M.jpg?default=false'};
  }
 }else if(cat==='films'){
  const base='https://api.themoviedb.org/3/';
  const h={Authorization:'Bearer '+cfg.tmdb};
  const q=new URLSearchParams({query:x.original,primary_release_year:String(x.year),language:'zh-CN',include_adult:'false'});
  const result=await get(base+'search/movie?'+q,h);
  const item=result.results?.find(v=>norm(v.original_title)===norm(x.original)&&Number.isInteger(v.id)&&!v.adult);
  if(!item)return;
  const film=await get(base+'movie/'+item.id+'?append_to_response=credits&language=zh-CN',h);
  const year=Number(film.release_date?.slice(0,4));
  const director=film.credits?.crew?.find(c=>c.job==='Director'&&[c.name,c.original_name].some(n=>matches(x,film.original_title,n,year)));
  if(!film.adult&&director&&/^\/[\w-]+\.jpg$/.test(film.poster_path))return {cat,title:film.title||film.original_title,
    original:film.original_title,creator:director.original_name||director.name,year,
    link:'https://www.themoviedb.org/movie/'+item.id,cover:'https://image.tmdb.org/t/p/w500'+film.poster_path};
 }else if(cat==='music'){
  const q=new URLSearchParams({term:x.original+' '+x.creator,entity:'album',country:'US',limit:'12'});
  const result=await get('https://itunes.apple.com/search?'+q);
  for(const album of result.results||[]){
   const year=Number(album.releaseDate?.slice(0,4));
   if(matches(x,album.collectionName,album.artistName,year)&&trusted(album.artworkUrl100,/^is\d+(-ssl)?\.mzstatic\.com$/)&&trusted(album.collectionViewUrl,/^(music|itunes)\.apple\.com$/)){
    return {cat,title:album.collectionName,original:album.collectionName,creator:album.artistName,year,
     cover:album.artworkUrl100.replace('100x100bb','600x600bb'),link:album.collectionViewUrl};
   }
  }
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
export async function verify(cat,candidates,excluded,cfg){
 for(const [i,c] of candidates.slice(0,4).entries()){
  if(!c.original?.trim()||!c.creator?.trim()||c.original.length>160||c.creator.length>100||!Number.isInteger(c.year))continue;
  const proposed={...c,cat};
  if(excluded.some(x=>sameWork(x,proposed)))continue;
  if(i>0&&cat==='books')await new Promise(r=>setTimeout(r,1100));
  try{
   const work=await resolve(cat,c,cfg);
   if(!work||excluded.some(x=>sameWork(x,work)))continue;
   if(await checkCover(work))return work;
  }catch{ /* Try the next candidate. No unverified fallback. */ }
 }
 throw Error('verification');
}
