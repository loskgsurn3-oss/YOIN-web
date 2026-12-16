import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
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
test('a Chinese edition with no image outranks a foreign WeRead record, no bookId crossover',()=>{
 const zh={title:'金阁寺（典藏版）',creator:'[日]三岛由纪夫',source:'Douban Books'};
 const rows=[{...zh,title:'金阁寺',source:'WeRead',language:'en',cover:'https://x/cover'},zh];
 assert.equal(rankedBooks(rows,'金阁寺（三岛由纪夫）')[0],zh);
 assert.equal(sameEdition({isbn:'9780140328721',bookId:'a'},{isbn:'9780140328721',bookId:'b'}),false);
});
test('title, author and ISBN combined favor verified editions',()=>{
 const q='《金阁寺》三岛由纪夫 ISBN 9780140328721';
 const {title,author,isbn}=context.catalogQuery(q);
 assert.equal(title,'金阁寺');assert.equal(author,'三岛由纪夫');assert.equal(isbn,'9780140328721');
 const book={title,creator:author,isbn};
 assert.equal(rankedBooks([{...book,isbn:'9787532763689'},book],q)[0],book);
});
test('ISBN queries exclude mismatches and unrelated books without metadata',()=>{
 const exact={title:'少年來了',isbn:'9789864892341'};
 const items=rankedBooks([exact,{title:'竇娥寃',source:'Apple Books TW'},{...exact,isbn:'9780140328721'}],'《少年來了》韓江 ISBN 9789864892341');
 assert.equal(items.length,1);assert.equal(items[0],exact);
});
