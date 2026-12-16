// Local launcher only. No mirror writes, private archive reads or third-party searches.
(()=>{
 const samples=[
  ['少年来了','韩江'],['涅朵奇卡','陀思妥耶夫斯基'],['玻璃球游戏','赫尔曼·黑塞'],
  ['企鹅的忧郁','安德烈·库尔科夫'],['金阁寺','三岛由纪夫'],['性别打结','艾伦·约翰逊']
 ];
 const fold=s=>bookNorm(s).replace(/[來遊戲企鵝憂鬱閣島紀韓別結倫遜]/g,c=>'来游戏企鹅忧郁阁岛纪韩别结伦逊'['來遊戲企鵝憂鬱閣島紀韓別結倫遜'.indexOf(c)]);
 function matches(b,title,author){
  const t=fold(String(b.title).split(/[（(【:：]/)[0]);
  const a=fold(b.creator);
  return t===fold(title)&&!/(英文|外文|日文|韩文|英语|韩语|英語)版/.test(b.title)&&
   (a.includes(fold(author))||author==='赫尔曼·黑塞'&&a.includes('黑塞'));
 }
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 async function checkImage(url,parent){
  if(!catalogArt(url))return '无可验证封面';
  const image=new Image();
  image.width=84;image.alt='版本封面';image.referrerPolicy='no-referrer';
  parent.append(image);image.src=url;
  try{
   await Promise.race([image.decode(),wait(10000).then(()=>{throw Error()})]);
   if(image.naturalWidth>40&&image.naturalHeight>60)return '加载成功';
  }catch{}
  image.remove();return '加载失败或疑似占位';
 }
 let active=false;
 window.runEditionCheck=async()=>{
  if(!localCatalog||active)return;
  if(!catalogueEnabled()){alert('请先登录本机 YOIN 账号。无需重新配对。');return}
  const user=cloudSession.user.id;
  show('<h2>Edition check.</h2><p>仅查询微信读书目录，最多 12 次请求。关闭即可停止后续请求。电子版信息不能证明特定纸版已收录。</p><p id="checkStatus" role="status"></p><button id="exportCheck" disabled>下载核验报告</button><div id="checkResults"></div>');
  const list=$('#checkResults'),summary=$('#checkStatus'),download=$('#exportCheck');
  const valid=()=>list.isConnected&&$('#modal').open&&cloudSession?.user?.id===user;
  const rows=[];
  active=true;
  try{
   for(const [title,author] of samples){
    if(!valid())return;
    summary.textContent='正在核验 '+(rows.length+1)+' / 6 · '+title;
    const row={查询:title,目标作者:author,来源:'WeRead',纸质版:'未指定目标纸版 ISBN，无法确认'};
    const section=document.createElement('section');
    section.className='wr';list.append(section);
    rows.push(row);
    try{
     const q=title+'（'+author+'）';
     const results=rankedBooks(await weReadCatalog({query:q}),q);
     const candidate=results.find(x=>matches(x,title,author));
     if(!candidate)row.核验='本页未命中可核对的中文书名和作者，不代表未收录';
     else{
      await wait(2200);
      if(!valid())return;
      const [detail]=await weReadCatalog({bookId:candidate.bookId});
      if(detail?.bookId!==candidate.bookId)throw Error();
      const b={...candidate,...Object.fromEntries(Object.entries(detail).filter(([,v])=>v))};
      const hit=matches(b,title,author)&&!!detail.title&&!!detail.creator;
      Object.assign(row,{核验:hit?'中文书名作者命中':'详情不完整或不一致，需人工核对',书名:b.title,作者:b.creator,
       译者:b.translator||'未提供',出版社:b.publisher||'未提供',出版年份:b.year||'未提供',
       ISBN:b.isbn||'未提供',ISBN校验:editionISBN(b.isbn)?'通过':'未通过或缺失',bookId:b.bookId,
       封面:b.cover||'未提供',官方链接:b.link||'未提供'});
      if(!valid())return;
      row.本机封面=await checkImage(b.cover,section);
     }
    }catch{row.核验='接口失败，停止后续请求'}
    const p=document.createElement('p');p.style.whiteSpace='pre-line';
    p.textContent=Object.entries(row).filter(([k])=>!['封面','官方链接'].includes(k)).map(([k,v])=>k+'　'+v).join('\n');
    section.append(p);
    if(row.核验.startsWith('接口失败'))break;
    if(rows.length<samples.length)await wait(2200);
   }
   const checked=rows.filter(r=>!r.核验.startsWith('接口失败')).length;
   const hits=rows.filter(r=>r.核验==='中文书名作者命中');
   const images=hits.filter(r=>r.本机封面==='加载成功').length;
   const ratio=(n,d)=>d?n+'/'+d+' ('+Math.round(n*100/d)+'%)':'未测';
   summary.textContent='成功查询 '+checked+'/6 · 中文书名作者 '+ratio(hits.length,checked)+' · 命中书目本机封面 '+ratio(images,hits.length);
   download.disabled=false;
   download.onclick=()=>{
    const url=URL.createObjectURL(new Blob([JSON.stringify({时间:new Date().toISOString(),统计:summary.textContent,结果:rows},null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='YOIN-editions.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
   };
  }finally{active=false}
 };
})();
