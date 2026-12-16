import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const code=readFileSync(new URL('../book-covers.js',import.meta.url),'utf8');
function browser(results=[],entries=[]){
 let Component;
 const urls=[];
 class Image {
  dataset={};naturalWidth=400;naturalHeight=600;
  set src(v){this.url=v;this.onload()}
  dispatchEvent(){}
 }
 const window={};
 vm.runInNewContext(readFileSync('book-catalog.js','utf8')+'\n'+code,{location:{origin:''},window,URL,URLSearchParams,Image,crypto,TextEncoder,AbortSignal,CustomEvent,
  setTimeout,clearTimeout,HTMLElement:class{},IntersectionObserver:class{},
  localStorage:{getItem:()=>null,setItem(){}},db:{entries},bookISBN:v=>v,
  customElements:{define:(name,c)=>{Component=c}},
  fetch:async url=>{urls.push(url);return {ok:true,json:async()=>({results,items:[],docs:[]})}}
 });
 async function show(x){
  const el=new Component();
  el.dataset={lookup:JSON.stringify(x)};el.isConnected=true;
  el.replaceWith=img=>el.img=img;
  await el.recover();
  return el.img;
 }
 return {show,urls,window};
}
const book={title:'厨房',creator:'[日] 吉本芭娜娜',publicBook:true};
const art='https://is1-ssl.mzstatic.com/book/100x100bb.jpg';
test('translated covers never substitute for another edition',async()=>{
 const item={trackName:'キッチン',artistName:'吉本ばなな',artworkUrl100:art};
 const {show,urls}=browser([{...item,artistName:'other'},{...item,artworkUrl100:'https://example.invalid/bad'},item]);
 const [a,b]=await Promise.all([show(book),show(book)]);
 assert.equal(urls.length,0);
 assert.equal(a,undefined);
 assert.equal(b,undefined);
 assert.equal(await show({...book,creator:'Other'}),undefined);
});
test('manual uploads and matched ISBN take priority, private entries stay local',async()=>{
 const {show,urls,window}=browser([],[{cat:'books',isbn:'9780140328721',cover:'data:image/jpeg;base64,YQ=='}]);
 assert.equal((await show({...book,isbn:'9780140328721'})).dataset.recovered,'local');
 window.rememberBookArt([{isbn:'9787532763689',cover:art}]);
 assert.equal((await show({...book,isbn:'9787532763689'})).dataset.recovered,'isbn');
 assert.equal(await show({...book,publicBook:false}),undefined);
 assert.equal(urls.length,0);
});
