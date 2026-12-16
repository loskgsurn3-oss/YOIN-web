// Only book metadata crosses this boundary. No gateway passthrough.
const clean=v=>typeof v==='string'?v.trim().slice(0,5000):'';
function url(s,image=false){
 try{
  const u=new URL(image?clean(s).replace(/^http:/,'https:').replace(/^\/\//,'https://'):s);
  if(u.protocol!=='https:'||u.username||u.password||u.port)return '';
  if(/(^|\.)weread\.qq\.com$/.test(u.hostname)||image&&(/(^|\.)qpic\.cn$/.test(u.hostname)||/^wfqqreader-1252317822\.(?:image|picgz)\.myqcloud\.com$/.test(u.hostname)))return u.href;
 }catch{}
 return '';
}
function isPublic(b){
 return !!b&&[b.secret,b.isPrivate,b.isUpload].every(v=>v==null||v===false||v===0||v==='0');
}
function edition(b){
 const raw=String(b.publishTime??'').trim();
 const published=/^\d{9,10}$/.test(raw)||/^\d{13}$/.test(raw)?
  new Date(Number(raw)*(raw.length===13?1:1000)+28800000).toISOString().slice(0,10):
  /^\d{4}(?:$|年|[-./])/.test(raw)?raw:'';
 return {source:'WeRead',soldout:b.soldout===1,bookId:clean(b.bookId),title:clean(b.title),creator:clean(b.author),cover:url(b.cover,true),
  link:url(b.readerLink)||url(b.deepLink),description:clean(b.intro),publisher:clean(b.publisher),
  translator:clean(b.translator),isbn:clean(b.isbn),published,year:published.match(/\d{4}/)?.[0]||''};
}
export function catalog(key,request=fetch,clock=Date.now){
 let next=0,running=false;
 return async input=>{
  const query=clean(input?.query),id=clean(input?.bookId);
  if(!!query===!!id||query.length>120||/wrk-|bearer\s|eyJ[\w-]+\./i.test(query)||id&&!/^[\w-]{1,128}$/.test(id))throw Error('invalid');
  if(!key||running||clock()<next&&(!id||next-clock()>1000))throw Error('busy');
  running=true;
  try{
   if(next>clock())await new Promise(resolve=>setTimeout(resolve,next-clock()));
   next=clock()+1000;
   const withoutISBN=query.replace(/(?:ISBN(?:-1[03])?[:：]?\s*)?(?:97[89][ -]?)?(?:\d[ -]?){9}[0-9X](?!\d)/i,'').trim();
   const term=withoutISBN||query.replace(/^ISBN(?:-1[03])?[:：]?/i,'').replace(/[ -]/g,'');
   const keyword=term.match(/^[《]?([^《》【（(]+)[》】（(]/)?.[1]?.trim()||(/^[一-鿿]+\s+[一-鿿·]+$/.test(term)?term.split(/\s/)[0]:term);
   const params=id?{api_name:'/book/info',bookId:id}:{api_name:'/store/search',keyword,scope:10,context:query};
   const res=await request('https://i.weread.qq.com/api/agent/gateway',{method:'POST',redirect:'error',
    headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},signal:AbortSignal.timeout(12000),
    body:JSON.stringify({...params,skill_version:'1.0.6'})});
   if(res.status===429)next=clock()+Math.max(60,Number(res.headers.get('retry-after'))||0)*1000;
   if(!res.ok)throw Error('unavailable');
   const data=await res.json();
   if(data.errcode)throw Error('unavailable');
   if(id){
    if(!isPublic(data)||data.bookId!==id)throw Error('edition');
    return [edition(data)];
   }
   return data.results.flatMap(g=>Array.isArray(g.books)?g.books:[]).map(x=>x.bookInfo)
    .filter(b=>isPublic(b)&&clean(b?.title)&&/^[\w-]{1,128}$/.test(clean(b.bookId))).map(edition);
  }finally{running=false}
 };
}
