import test from 'node:test';
import assert from 'node:assert/strict';
import {snapshot,newCode,seal,unseal,exchange} from '../weread-mobile.js';
const owner='abc',code=newCode();
const state={owner,connected:true,enabled:true,synced:400,books:[
 {bookId:'w1',title:'已确认',progress:16,chapter:'第一章',notes:'PRIVATE',cover:'https://wrong.test/a'},
 {bookId:'w2',title:'pending'},{bookId:'w3',title:'ignored'}],
 decisions:[{bookId:'w1',action:'add',date:'2026-12-01',entryId:'wr-1'},{bookId:'w3',action:'ignore'}]};
test('encrypted reading mirror is scoped to account and confirmed entries',async()=>{
 const box=await seal(state,code,owner);
 assert.doesNotMatch(JSON.stringify(box),/已确认|PRIVATE/);
 const restored=await unseal(box,code,owner);
 assert.deepEqual(restored,snapshot(state));
 assert.doesNotMatch(JSON.stringify(restored),/pending|ignored|PRIVATE|wrong.test/);
 await assert.rejects(unseal(box,newCode(),owner));
 await assert.rejects(unseal(box,code,'other'));
 await assert.rejects(unseal({...box,data:box.data.slice(4)},code,owner));
});
test('mirror only updates its own row and rejects stale or conflicting writes',async()=>{
 let row,writes=0;
 const request=async(path,method,body)=>{
  assert.ok(!path.includes('archive-v1'));
  if(method==='POST')assert.equal(body.id,'weread-mobile-v1');
  else assert.ok(path.includes('user_id=eq.abc&id=eq.weread-mobile-v1'));
  if(!method)return row?[row]:[];
  if(method!=='POST')assert.ok(path.includes('updated_at=eq.'));
  writes++;row=body;return [body];
 };
 const run=(action,changes={})=>exchange({owner,code,state,request,action,...changes});
 await run('create');await run('publish');assert.equal(writes,1);
 await assert.rejects(run('publish',{code:newCode()}));
 await assert.rejects(run('publish',{state:{...state,synced:300}}));
 await run('publish',{state:{...state,synced:500}});
 assert.equal((await run('read')).synced,500);
 await run('remove');assert.equal(await run('read'),null);
 await assert.rejects(run('publish'));
});
test('expanded encrypted shelf keeps pending books separate and rejects private or unverified rows',async()=>{
 const books=state.books.map(b=>({...b,publicShelf:true,progress:b.progress??null,highlights:'PRIVATE',publisher:'版'}));
 books.push({...books[1],bookId:'hidden',secret:1},{...books[1],bookId:'unknown',publicShelf:undefined});
 const full={...state,fullShelf:true,books};
 const result=await unseal(await seal(full,code,owner),code,owner);
 assert.deepEqual(result.books.map(b=>b.bookId),['w1','w2','w3']);
 assert.equal(result.decisions.length,1);
 assert.equal(result.books[1].progress,null);
 assert.doesNotMatch(JSON.stringify(result),/PRIVATE|hidden|unknown/);
 assert.deepEqual(snapshot(result),result);
 assert.equal(snapshot({...full,fullShelf:false}).books.length,1);
});
