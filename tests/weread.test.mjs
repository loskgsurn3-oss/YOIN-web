import test from 'node:test';
import assert from 'node:assert/strict';
import {normalize,shelfRows,changes,candidates,project,duration,syncDue} from '../weread-core.js';
import provider,{createProvider} from '../weread-provider.js';
const row={bookId:'id',title:'Book',author:'Author',secret:0,readUpdateTime:10,readerLink:'https://weread.qq.com/web/reader/123',cover:'https://example.invalid/cover'};
const progress={bookId:'id',book:{progress:1,chapterUid:2,recordReadingTime:3670,updateTime:10,finishTime:11}};
const info={bookId:'id',isbn:'0-306-40615-2',notes:'PRIVATE'};
const book=normalize(row,progress,info,{bookId:'id',chapters:[{chapterUid:2,title:'Chapter'}]});
const entry=Object.freeze({id:'old',cat:'books',title:'Book',creator:'Author',isbn:'9780306406157',date:'2024-02-01',notes:'untouched',rating:5,cover:'manual',status:'进行中'});
test('production is disconnected, private, invalid and duplicate rows excluded',()=>{
 assert.equal(provider,null);
 assert.deepEqual(shelfRows({books:[row,row,{...row,bookId:'p',secret:1}],albums:[{}]}),[row]);
 assert.throws(()=>shelfRows({errcode:401}));
 assert.equal(book.cover,'');
 assert.equal(book.notes,undefined);
 assert.equal(book.reader,row.readerLink);
 assert.equal(normalize({...row,readerLink:'https://weread.qq.com.example.org'},progress).reader,'');
});
test('progress unit, chapter, seconds, timestamp and missing date',()=>{
 assert.equal(book.progress,1);
 assert.equal(book.chapter,'Chapter');
 assert.equal(duration(book.duration),'1 小时 1 分钟');
 assert.equal(book.finish,'');
 assert.throws(()=>normalize(row,{...progress,book:{progress:101}}));
 assert.equal(normalize(row,{...progress,book:{progress:100}}).finish,'');
 assert.equal(normalize(row,{...progress,book:{progress:100,finishTime:Date.parse('2024-02-28T16:00Z')/1000}}).finish,'2024-02-29');
});
test('ISBN conversion, ambiguous versions, explicit import only, archive unchanged',()=>{
 assert.equal(book.isbn,entry.isbn);
 assert.equal(candidates(book,[entry,{...entry,id:'2'}]).length,2);
 assert.equal(project([entry],[book],[]).pending.length,1);
 const links=[{bookId:'id',action:'link',entryId:'old'}];
 const same=project([entry],[{...book,finish:entry.date}],links);
 assert.equal(same.journal.length,1);
 assert.equal(same.journal[0].status,'已完成');
 const month=project([entry],[{...book,finish:'2024-02-29'}],links);
 assert.equal(month.issues.length,1);
 assert.equal(month.journal.length,2);
 assert.equal(month.archive[0],entry);
 assert.equal(project([entry],[{...book,finish:'2024-03-01'}],links).issues.length,2);
 assert.equal(project([], [book],links).pending.length,1);
});
test('incremental batch, Shanghai first visit, failure retention and account isolation',async()=>{
 assert.deepEqual(changes({books:[row]},[book]),[]);
 assert.equal(changes({books:[{...row,readUpdateTime:11}]},[book]).length,1);
 assert.ok(syncDue({attempt:57599,enabled:true},57600));
 let data={owner:'user',books:[book],decisions:[],enabled:true,connected:true,synced:1};
 const call=createProvider({load:()=>data,save:x=>data=x,shelf:()=>{throw Error('offline')}},()=>100000);
 await assert.rejects(call('load',{},'other'));
 await assert.rejects(call('sync',{},'user'),/offline/);
 assert.equal(data.synced,1);
 assert.deepEqual(data.books,[book]);
 await assert.rejects(call('sync',{manual:true},'user'),/cooldown/);
});
test('six shelf items, five detail calls, manual continuation, no write to source archive',async()=>{
 let clock=100000,reads=0;
 const books=Array.from({length:6},(_,i)=>({...row,bookId:'b'+i,readUpdateTime:100-i}));
 let state={owner:'a',connected:true,enabled:true,books:[],decisions:[]};
 const call=createProvider({load:()=>state,save:s=>state=s,shelf:()=>({books}),progress:(owner,bookId)=>{
  reads++;return {bookId,book:{progress:45}};
 },info:(owner,bookId)=>({bookId})},()=>clock);
 await call('sync',{},'a');
 assert.equal(reads,5);
 assert.equal(state.books.length,6);
 assert.equal(state.books.at(-1).progress,null);
 await call('decide',{action:'link',entryId:'old',bookId:'b5'},'a');
 assert.equal(project([entry],state.books,state.decisions).linked.get('old').progress,null);
 await call('decide',{action:'restore',bookId:'b5'},'a');
 const decision={action:'add',entryId:'wr-1',date:'2024-01-01',bookId:'b5'};
 await call('decide',decision,'a');
 assert.equal(project([],state.books,state.decisions).added[0].status,'进度待同步');
 clock+=901;
 await call('sync',{manual:true},'a');
 assert.equal(reads,6);
 assert.equal(project([],state.books,state.decisions).added[0].status,'进行中');
 await assert.rejects(call('decide',decision,'a'));
 const model=project([entry],state.books,state.decisions);
 assert.equal(model.archive.length,2);
 assert.equal(model.added[0].manual,true);
 assert.equal(model.archive[0],entry);
});
test('gateway reading time survives zero recorded seconds without double counting',()=>{
 const read=(readingTime,recordReadingTime,progress=16)=>normalize(row,{bookId:'id',book:{progress,readingTime,recordReadingTime}});
 assert.equal(duration(read(5545,0).duration),'1 小时 32 分钟');
 assert.equal(duration(read(11707,0,30).duration),'3 小时 15 分钟');
 assert.equal(read(230,0,0).duration,230);
 assert.equal(read(230,40).duration,230);
 assert.equal(read(-1,40).duration,40);
 assert.equal(read(0,0).duration,0);
 assert.equal(read(undefined,undefined).duration,null);
});
test('cover-only refresh checks identity, preserves progress and bounds requests',async()=>{
 let time=123456,calls=0;
 let state={owner:'a',connected:true,enabled:true,books:[{bookId:'id',cover:'',progress:null}],decisions:[{bookId:'id',action:'add',entryId:'wr-1',date:'2024-01-01'}]};
 const call=createProvider({load:()=>state,save:s=>state=s,info:async()=>{
  calls++;
  if(calls===1)return {bookId:'other',cover:'https://res.weread.qq.com/a'};
  if(calls===2)return {bookId:'id',cover:'//res.weread.qq.com/a'};
  throw Error('offline');
 }},()=>time);
 const run=()=>call('cover',{bookId:'id'},'a');
 await run();await run();
 assert.equal(calls,1);
 assert.equal(state.books[0].cover,'');
 time+=901;await run();
 assert.equal(state.books[0].cover,'https://res.weread.qq.com/a');
 time+=901;await assert.rejects(run());
 assert.equal(state.books[0].cover,'https://res.weread.qq.com/a');
 assert.equal(state.books[0].progress,null);
 assert.equal(state.synced,undefined);
 assert.equal(normalize({...row,cover:'http://cdn.qpic.cn.example.org/a'},progress).cover,'');
});
test('pending cover lookup excludes ignored and unknown IDs without touching progress',async()=>{
 let calls=0,state={owner:'a',enabled:true,connected:true,books:[{bookId:'pending',progress:null},{bookId:'ignored'}],decisions:[{bookId:'ignored',action:'ignore'}]};
 const call=createProvider({load:()=>state,save:x=>state=x,info:async(_,bookId)=>{
  calls++;return {bookId,cover:'https://res.weread.qq.com/cover',summary:'private'};
 }});
 for(const bookId of ['ignored','not-on-shelf'])await assert.rejects(call('cover',{bookId},'a'));
 await call('cover',{bookId:'pending'},'a');
 assert.equal(calls,1);
 assert.equal(state.books[0].cover,'https://res.weread.qq.com/cover');
 assert.equal(state.books[0].progress,null);
 assert.equal(state.books[0].summary,undefined);
 assert.equal(state.decisions.length,1);
});
test('official WeRead image host repairs old shelf rows outside the progress batch',async()=>{
 const host='wfqqreader-1252317822.image.myqcloud.com';
 const cover='https://'+host+'/cover/test?size=large';
 const books=Array.from({length:7},(_,i)=>({...row,bookId:'b'+i,cover,readUpdateTime:100-i}));
 let state={owner:'a',connected:true,enabled:true,decisions:[],books:books.map(b=>({bookId:b.bookId,progress:null,cover:''}))};
 const call=createProvider({load:()=>state,save:x=>state=x,shelf:()=>({books}),
  progress:(_,bookId)=>({bookId,book:{progress:16}}),info:(_,bookId)=>({bookId})});
 await call('sync',{},'a');
 assert.equal(state.books[6].progress,null);
 assert.ok(state.books.every(b=>b.cover===cover));
 assert.equal(normalize(row,progress,{...info,cover}).cover,cover);
 assert.equal(normalize({...row,readerLink:cover},progress).reader,'');
 for(const bad of [host+'.evil.org','another.image.myqcloud.com',host+':8888','abc@'+host])
  assert.equal(normalize({...row,cover:'https://'+bad+'/cover/test'},progress).cover,'');
});
