import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {catalog} from '../supabase/functions/weread-search/catalog.js';
const context={location:{origin:'https://example.org'}};
vm.runInNewContext(readFileSync('book-catalog.js','utf8'),context);
const {rankedBooks,sameEdition,editionISBN,catalogArt}=context;
test('six titles: relevance first, preserve edition IDs and metadata',()=>{
 for(const [title,creator] of [['少年来了','韩江'],['涅朵奇卡','陀思妥耶夫斯基'],['玻璃球游戏','赫尔曼·黑塞'],['企鹅的忧郁','安德烈·库尔科夫'],['金阁寺','三岛由纪夫'],['性别打结','艾伦·约翰逊']]){
  const a={title,creator,source:'Douban Books'};
  const rows=[{...a,source:'WeRead',title:title+'导读'},{...a,source:'WeRead',creator:'Other'},a,{...a,translator:'译者'},{...a,publisher:'另版'},{...a,isbn:'9780140328721'}];
  const ranked=rankedBooks(rows,title+'（'+creator+'）');
  assert.equal(ranked.length,6);assert.equal(ranked[0],a);
  assert.equal(rankedBooks([...rows,{...a,source:'WeRead'}],title)[0].source,'WeRead');
 }
 assert.equal(rankedBooks([{title:'Human Acts',alias:'Human Acts',creator:'Eric'}],'少年来了').length,0);
});
test('ISBN validation, conflicting editions and placeholders',()=>{
 assert.equal(editionISBN('0-14-032872-6'),'9780140328721');
 assert.equal(editionISBN('9780140328720'),'');
 const a={isbn:'9780140328721',publisher:'P',translator:'A'};
 assert.ok(sameEdition(a,{isbn:'0140328726'}));
 for(const k of Object.keys(a))assert.ok(!sameEdition(a,{...a,[k]:'X'}));
 assert.equal(catalogArt('https://x/default_cover.jpg'),'');
});
test('official book groups, request constraints and detail identity',async()=>{
 let now=1000;
 const seen=[],bookInfo={title:'金阁寺',bookId:'1',readerLink:'https://weread.qq.com/web/reader/1',notes:'private',cover:'https://evil.invalid/'};
 const call=catalog('test',async(url,o)=>{
  const args=JSON.parse(o.body);seen.push(args);
  return Response.json(args.bookId?bookInfo:{results:[{scope:17,books:[{bookInfo}]}]});
 },()=>now);
 const [row]=await call({query:'金阁寺（三岛由纪夫）'});
 assert.equal(row.title,'金阁寺');assert.equal(row.cover,'');assert.ok(row.link);assert.ok(!row.notes);
 assert.deepEqual(seen[0],{api_name:'/store/search',keyword:'金阁寺',context:'金阁寺（三岛由纪夫）',scope:10,skill_version:'1.0.6'});
 await assert.rejects(call({query:'金阁寺'}));
 now+=1200;await call({bookId:'1'});assert.equal(seen[1].api_name,'/book/info');
 now+=1200;await assert.rejects(call({bookId:'2'}));
 await assert.rejects(call({query:'wrk-abc'}));
});
test('a Chinese edition with no image outranks a foreign WeRead record, no bookId crossover',()=>{
 const zh={title:'金阁寺（典藏版）',creator:'[日]三岛由纪夫',source:'Douban Books'};
 const rows=[{...zh,title:'金阁寺',source:'WeRead',language:'en',cover:'https://x/cover'},zh];
 assert.equal(rankedBooks(rows,'金阁寺（三岛由纪夫）')[0],zh);
 assert.equal(sameEdition({isbn:'9780140328721',bookId:'a'},{isbn:'9780140328721',bookId:'b'}),false);
});
test('combined title author and ISBN; verified reports reject unknown and private records',()=>{
 const row={来源:'WeRead',核验:'中文书名作者命中',书名:'金阁寺',作者:'三岛由纪夫',ISBN:'9780140328721',bookId:'test',封面:'https://evil.invalid/cover',notes:'private'};
 const books=context.reportBooks({结果:[row,{...row,secret:1},{...row,核验:'未命中'},{...row,ISBN:'9780140328722'}]});
 assert.equal(books.length,1);assert.equal(books[0].cover,'');assert.equal(books[0].notes,undefined);
 for(const q of ['《金阁寺》三岛由纪夫 ISBN 9780140328721','金阁寺 三岛由纪夫 0-14-032872-6','金阁寺（三岛由纪夫）9780140328721']){
  const {title,author,isbn}=context.catalogQuery(q);
  assert.equal(title,'金阁寺');assert.equal(author,'三岛由纪夫');assert.equal(isbn,'9780140328721');
  assert.equal(rankedBooks([{...books[0],isbn:'9787532763689'},books[0]],q)[0].isbn,isbn);
 }
});
test('ISBN queries exclude mismatches and unrelated books without metadata',()=>{
 const exact={title:'少年來了',isbn:'9789864892341'};
 const items=rankedBooks([exact,{title:'竇娥寃',source:'Apple Books TW'},{...exact,isbn:'9780140328721'}],'《少年來了》韓江 ISBN 9789864892341');
 assert.equal(items.length,1);assert.equal(items[0],exact);
});
