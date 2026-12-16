import {service,runningRoom} from '../local/weread.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
test('loopback preview isolates the owner and retains only approved fields',async t=>{
 const owner='12345678-1234-1234-1234-123456789012';
 const dir=await mkdtemp(join(tmpdir(),'wr-'));
 const calls=[];
 const server=await service({owner,key:'wrk-test',dir,delay:0,request:async(url,opts)=>{
  if(url.endsWith('/auth/v1/user'))return Response.json({id:opts.headers.Authorization==='Bearer owner'?owner:'other'});
  assert.equal(opts.headers.Authorization,'Bearer wrk-test');
  const {api_name}=JSON.parse(opts.body);
  calls.push(api_name);
  return Response.json({
   '/store/search':{results:[{scope:17,books:[{bookInfo:{title:'Store',bookId:'not-in-shelf',notes:'PRIVATE'}}]}]},
   '/shelf/sync':{books:[{bookId:'one',secret:0,title:'Book'},{bookId:'two',secret:1,title:'Hidden'}]},
   '/book/getprogress':{bookId:'one',book:{progress:30,readingTime:11707,chapterUid:2,summary:'PRIVATE'}},
   '/book/info':{bookId:'one'},
   '/book/chapterinfo':{bookId:'one',chapters:[{chapterUid:2,title:'Chapter'}]}
  }[api_name]);
 }});
 await new Promise(resolve=>server.listen(18736,'127.0.0.1',resolve));
 t.after(async()=>{server.close();await rm(dir,{recursive:true,force:true})});
 const origin='http://127.0.0.1:18736';
 assert.equal(await runningRoom(),true);
 assert.equal(await runningRoom(async()=>new Response("unrelated service")),false);
 const send=(action,authorization='Bearer owner',site=origin)=>fetch(origin+'/weread-sync',{method:'POST',
  headers:{origin:site,authorization,'content-type':'application/json'},body:JSON.stringify({user:owner,action,args:{manual:true}})});
 assert.equal((await send('load','Bearer other')).status,403);
 assert.equal((await send('connect','Bearer owner','https://example.com')).status,403);
 assert.equal((await send('connect')).status,200);
 const state=await (await send('sync')).json();
 assert.equal(state.books.length,1);
 assert.equal(state.books[0].duration,11707);
 assert.equal(state.books[0].chapter,'Chapter');
 assert.equal((await send('sync')).status,403);
 assert.equal(calls.length,4);
 assert.doesNotMatch(await readFile(join(dir,owner+'.json'),'utf8'),/PRIVATE|Hidden|wrk-test|Bearer/);
 assert.equal((await fetch(origin+'/local/start.ps1')).status,403);
 const search=token=>fetch(origin+'/weread-search',{method:'POST',headers:{origin,authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({user:owner,args:{query:'Store'}})});
 assert.equal((await search('other')).status,403);
 const result=await (await search('owner')).json();
 assert.equal(result[0].bookId,'not-in-shelf');
 assert.doesNotMatch(JSON.stringify(result),/PRIVATE|wrk-test/);
 assert.deepEqual(await (await send('load')).json(),state);
 assert.equal((await send('disconnect')).status,200);
 assert.deepEqual((await (await send('load')).json()).books,[]);
});
