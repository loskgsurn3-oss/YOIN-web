import {verify} from '../local/check-han.mjs';
import {catalog} from '../supabase/functions/weread-search/catalog.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
test('three public ebook queries only, including Korean spacing',async()=>{
 let now=0;
 const calls=[];
 const request=async(url,opts)=>{
  const args=JSON.parse(opts.body);
  calls.push(args.keyword);
  assert.equal(args.api_name,'/store/search');
  assert.equal(args.scope,10);
  const books=[{bookId:'1',title:'少年來了',author:'韓江',notes:'PRIVATE'},{bookId:'2',title:'少年来了',secret:1},{bookId:'3',title:'少年来了',isUpload:true}];
  return Response.json({results:[{scope:17,books:books.map(bookInfo=>({bookInfo}))}]});
 };
 const report=await verify(catalog('fake',request,()=>now),async ms=>{now+=ms});
 assert.deepEqual(calls,['韩江','少年來了','소년이 온다']);
 assert.ok(report.检索.every(x=>x.本页结果数===1&&x.书名候选.length===1));
 assert.doesNotMatch(JSON.stringify(report),/PRIVATE|fake/);
});
