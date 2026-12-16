import {catalog} from '../supabase/functions/weread-search/catalog.js';
import {writeFile} from 'node:fs/promises';
import {setTimeout as wait} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';

// Search ebooks by author as well as by translated and original title.
// No shelf, progress, pairing store, browser, or archive access.
export async function verify(search,pause=wait){
 const report={来源:'WeRead',范围:'公开书城电子书首屏',检索:[]};
 for(const query of ['韩江','少年來了','소년이 온다']){
  if(report.检索.length)await pause(2400);
  try{
   const books=await search({query});
   const candidates=books.filter(x=>/少年[来來]了|소년이온다/.test(x.title.replace(/\s/g,'')));
   report.检索.push({关键词:query,本页结果数:books.length,书名候选:candidates.map(b=>({
    bookId:b.bookId,书名:b.title,作者:b.creator,出版社:b.publisher,官方链接:b.link,封面:b.cover,下架:b.soldout
   })),说明:candidates.length?'请核对作者及版本':'本页未命中，不代表未收录'});
  }catch{report.检索.push({关键词:query,说明:'请求失败，已停止'});break}
 }
 return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  let key='';
  for await(const part of process.stdin)key+=part;
  if(!/^wrk-\S+$/.test(key.trim()))throw Error();
  const report=await verify(catalog(key.trim()));
  const path='YOIN-Han-'+Date.now()+'.json';
  await writeFile(path,JSON.stringify(report,null,2),{flag:'wx',mode:0o600});
  console.log('Search requests completed: '+report.检索.filter(x=>x.书名候选).length+'/3. Report: '+path);
 }catch{console.error('Check the saved Windows credential and write access.');process.exitCode=1}
}
