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
 t.mock.method(globalThis,'fetch',async input=>{
  const u=new URL(input);
  switch(u.hostname){
   case 'api.openai.com':{
    calls++;
    const data=Object.fromEntries(cats.map(k=>[k,calls===1?[candidate]:{summary:'简介',reason:'理由'}]));
    return Response.json({choices:[{message:{content:JSON.stringify({...data,theme:'Paper Trails'})}}]});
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
 const result=await generate({},[],{feedback:[],editions:[],notes:false},{},async()=>{});
 assert.deepEqual(result.picks.map(x=>x.cat),cats);
 assert.equal(calls,2);
 const check=(excluded=[])=>verify('books',[candidate],excluded,{});
 await assert.rejects(check(result.picks),/verification/);
 year=2002;
 await assert.rejects(check(),/verification/);
 year=2001;redirect='https://example.invalid/img';
 await assert.rejects(check(),/verification/);
 assert.ok(!fetch.mock.calls.some(x=>String(x.arguments[0]).includes('example.invalid')));
});
