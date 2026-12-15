import test from 'node:test';
import assert from 'node:assert/strict';
import {analyse,sameWork,shanghaiWeek} from '../supabase/functions/discovery/core.js';
import {features,generate} from '../supabase/functions/discovery/ai.js';
import {verify} from '../supabase/functions/discovery/catalog.js';

test('Shanghai Monday and year boundary',()=>{
 assert.equal(shanghaiWeek(new Date('2024-12-29T15:59:59Z')).week,'2024-12-23');
 assert.deepEqual(shanghaiWeek(new Date('2024-12-29T16:00Z')),{week:'2024-12-30',end:'2025-01-05'});
});
test('Sparse profiles, negative feedback and notes consent',()=>{
 assert.equal(analyse([]),null);
 const rows=[{cat:'books',title:'Book',notes:'private',firstImpression:'private',rating:4,tags:['quiet']}];
 assert.equal(analyse(rows).count,1);
 assert.match(analyse(rows,[{choice:'skip'}]).description,/1 条为不感兴趣/);
 assert.doesNotMatch(JSON.stringify([analyse(rows),features(rows,false)]),/private/);
 assert.equal(features(rows,true)[0].notes,'private');
 assert.equal(features(rows,true)[0].firstImpression,undefined);
 assert.ok(sameWork(rows[0],{cat:'books',original:'书',aliases:['BOOK!']}));
 assert.ok(!sameWork(rows[0],{cat:'films',title:'Book'}));
});
const candidate={original:'Example',creator:'Artist',year:2001,aliases:[]};
test('Two model calls, three catalogues, redirects, duplicates and mismatches',async t=>{
 let calls=0,redirect='https://archive.org/download/example',year=2001;
 const cats=['books','films','music'];
 t.mock.method(globalThis,'fetch',async (input,options)=>{
  const u=new URL(input);
  switch(u.hostname){
   case 'api.deepseek.com':{
    const body=JSON.parse(options.body);
    assert.equal(body.model,'deepseek-flash');
    assert.equal(body.max_tokens,calls===0?2000:1200);
    assert.equal(body.response_format.type,'json_object');
    assert.equal(body.thinking.type,'disabled');
    calls++;
    const data=Object.fromEntries(cats.map(k=>[k,calls===1?[candidate]:{summary:'简介',reason:'理由'}]));
    return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({...data,theme:'Paper Trails',insight:'静谧的旋律与留白'})}}]});
   }
   case 'openlibrary.org':return Response.json({docs:[{key:'/works/OL1W',title:'Example',author_name:['Artist'],first_publish_year:year,cover_i:1}]});
   case 'covers.openlibrary.org':return Response.redirect(redirect);
   case 'api.themoviedb.org':{
    const film={id:1,original_title:'Example',poster_path:'/example.jpg',release_date:'2001-01-01',credits:{crew:[{job:'Director',name:'Artist'}]}};
    return Response.json(u.pathname.includes('search')?{results:[film]}:film);
   }
   case 'itunes.apple.com':return Response.json({results:[{collectionName:'Example',artistName:'Artist',releaseDate:'2001',collectionViewUrl:'https://music.apple.com/a',artworkUrl100:'https://is1.mzstatic.com/a.jpg'}]});
   case 'archive.org':case 'image.tmdb.org':case 'is1.mzstatic.com':return new Response(null,{headers:{'content-type':'image/jpeg'}});
   default:throw Error('unexpected network');
  }
 });
 const profile={keywords:['静谧'],connections:[]};
 const result=await generate({},[],{feedback:[],editions:[],notes:false},profile,async()=>{});
 assert.equal(profile.connections[0],'静谧的旋律与留白');
 assert.deepEqual(result.picks.map(x=>x.cat),cats);
 assert.equal(calls,2);
 const check=(excluded=[])=>verify('books',[candidate],excluded,{});
 await assert.rejects(check(result.picks),/verification/);
 year=2002;
 await assert.rejects(check(),/verification/);
 year=2001;redirect='https://example.invalid/img';
 assert.equal((await check()).cover,'');
 assert.ok(!fetch.mock.calls.some(x=>String(x.arguments[0]).includes('example.invalid')));
});
test('Douban uses reader JWT, handles translated edition and ISBN fallback',async t=>{
 const cfg={book:{base:'https://project.invalid',anon:'public',auth:'Bearer user'}};
 const x={...candidate,original:'채식주의자',zh:'素食者',creator:'한강',authorZh:'韩江'};
 t.mock.method(globalThis,'fetch',async (url,options)=>{
  if(url.startsWith('https://project.invalid')){
   assert.equal(options.headers.Authorization,'Bearer user');
   assert.equal(JSON.parse(options.body).query,'素食者');
   return Response.json({success:true,results:[{title:'素食者',author:'[韩] 韩江',url:'https://book.douban.com/subject/123/',
    publisher:'测试出版社',publishDate:'2021-09',originalTitle:'채식주의자',cover:'https://img3.doubanio.com/a.jpg',isbn:'9781234567890'}]});
  }
  assert.ok(!options.headers);
  if(url.includes('doubanio'))return new Response(null,{status:403});
  if(url.includes('/isbn/'))return new Response(null,{headers:{'Content-Type':'image/jpeg'}});
  throw Error('unexpected');
 });
 const result=await verify('books',[x],[],cfg);
 assert.equal(result.year,2021);
 assert.equal(result.original,x.original);
 assert.equal(result.title,x.zh);
 assert.match(result.cover,/isbn/);
 await assert.rejects(verify('books',[x],[{cat:'books',title:x.zh}],cfg),/verification/);
 assert.equal(fetch.mock.calls.length,3);
});
test('Multilingual songs use the chosen storefront and track URL',async t=>{
 t.mock.method(globalThis,'fetch',async url=>{
  if(url.startsWith('https://itunes.')){
   const q=new URL(url).searchParams;
   assert.equal(q.get('country'),'KR');
   assert.equal(q.get('entity'),'song');
   return Response.json({results:[{trackName:'밤편지',artistName:'아이유',releaseDate:'2017-03-24',kind:'song',trackViewUrl:'https://music.apple.com/kr/track',artworkUrl100:'https://is1-ssl.mzstatic.com/example.jpg'}]});
  }
  return new Response(null,{headers:{'Content-Type':'image/jpeg'}});
 });
 const x=await verify('music',[{kind:'song',country:'KR',creator:'아이유',original:'밤편지',year:2017}],[],{});
 assert.equal(x.kind,'song');
 assert.match(x.link,/track$/);
});
test('Invalid JSON or excessive input never triggers a paid retry',async t=>{
 t.mock.method(globalThis,'fetch',async()=>Response.json({choices:[{finish_reason:'stop',message:{content:'  '}}]}));
 const run=profile=>generate({},[],{feedback:[],editions:[]},profile,async()=>{});
 await assert.rejects(run({}),/model/);
 await assert.rejects(run({description:'你'.repeat(9000)}),/budget/);
 assert.equal(fetch.mock.calls.length,1);
});
test('TMDB failures give only category and status counts',async t=>{
 const log=t.mock.method(console,'error',()=>{});
 t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:401}));
 await assert.rejects(verify('films',[candidate],[],{tmdb:'test-secret'}),/verification/);
 assert.deepEqual(JSON.parse(log.mock.calls[0].arguments[0]),{event:'discovery_verification',cat:'films',counts:{tmdb_http_401:1}});
});
test('Chinese edition fallback accepts string years and keeps verified metadata without artwork',async t=>{
 t.mock.method(globalThis,'fetch',async url=>{
  if(url.startsWith('https://www.googleapis.com/books/'))return Response.json({items:[{id:'Test123',volumeInfo:{title:'测试书',authors:['测试作者'],publishedDate:'2020-08'}}]});
  return new Response(null,{status:403});
 });
 const x=await verify('books',[{...candidate,zh:'测试书',authorZh:'测试作者',year:'2001'}],[],{book:{base:'https://project.invalid'}});
 assert.equal(x.year,2020);
 assert.equal(x.cover,'');
 assert.equal(x.link,'https://books.google.com/books?id=Test123');
});
test('TMDB translated title matches when credits and actual release year agree',async t=>{
 t.mock.method(globalThis,'fetch',async url=>{
  const film={id:1,title:'译名',original_title:'Original',release_date:'2001-04-01',credits:{crew:[{job:'Director',name:'Artíst'}]}};
  return Response.json(url.includes('search')?{results:[film]}:film);
 });
 const film=await verify('films',[{...candidate,original:'译名'}],[],{});
 assert.equal(film.original,'Original');
 assert.equal(film.cover,'');
});
test('Regional aliases and release date use source fields, never wrong artist or live version',async t=>{
 const row={trackName:'Night',artistName:'Artist',releaseDate:'2000-06-30',kind:'song',trackViewUrl:'https://music.apple.com/us/track',artworkUrl100:'https://is1.mzstatic.com/image.jpg'};
 t.mock.method(globalThis,'fetch',async url=>{
  if(!url.includes('itunes.apple.com'))return new Response(null,{headers:{'Content-Type':'image/jpeg'}});
  const q=new URL(url).searchParams;
  const results=q.get('term')==='Night Artist'?[{...row,artistName:'Other'},{...row,trackName:'Night (Live)'},{...row,releaseDate:'1997'},row]:[];
  return Response.json({results});
 });
 const x={...candidate,kind:'song',country:'KR',original:'밤',creator:'가수',aliases:['Night'],artistAliases:['Artist']};
 const pick=await verify('music',[x],[],{});
 assert.deepEqual([pick.title,pick.creator,pick.year],['Night','Artist',2000]);
 await assert.rejects(verify('music',[x],[{cat:'music',title:'Night'}],{}),/verification/);
});
test('MusicBrainz fallback requires verified title, performer, release year and ID',async t=>{
 const id='12345678-aaaa-bbbb-cccc-123456789abc';
 t.mock.method(globalThis,'fetch',async url=>{
  if(url.startsWith('https://itunes.apple.com/'))return Response.json({results:[]});
  assert.match(url,/musicbrainz.org\/ws\/2\/recording/);
  const row={id,title:'Example','artist-credit':[{name:'Artist'}],'first-release-date':'2001'};
  return Response.json({recordings:[{...row,title:'Wrong'},row]});
 });
 const pick=await verify('music',[{...candidate,kind:'song'}],[],{contact:'test'});
 assert.equal(pick.link,'https://musicbrainz.org/recording/'+id);
 assert.equal(pick.title,'Example');
});
