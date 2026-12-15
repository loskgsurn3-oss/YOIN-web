// Pure, network-free functions shared by the browser and the Edge Function.
export function shanghaiWeek(now = new Date()) {
  const local = new Date(+now + 8 * 3600000);
  const monday = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - (local.getUTCDay()+6)%7);
  const date = ms => new Date(ms).toISOString().slice(0,10);
  return {week:date(monday), end:date(monday+6*86400000)};
}
export const norm = v => String(v??'').normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\s]/gu,'');
export function sameWork(a,b) {
  if(!a || !b || a.cat!==b.cat)return false;
  if((a.link && a.link===b.link)||(a.isbn && norm(a.isbn)===norm(b.isbn)))return true;
  const titles=[a.title,a.original,...(a.aliases||[])].map(norm).filter(Boolean);
  return [b.title,b.original,...(b.aliases||[])].some(t=>titles.includes(norm(t)));
}
const media={books:'书籍',films:'电影',music:'音乐',games:'游戏',stage:'舞台',notes:'随笔'};
const modes={books:'Pages',films:'Frames',music:'Sound',games:'Play',stage:'Stage',notes:'Fragments'};
const atmospheres=[
 ['静谧','Stillness',/宁静|静谧|安静|极简|ambient|minimal|quiet/i],
 ['怀旧','Memory',/怀旧|回忆|记忆|复古|nostalg|memory|retro/i],
 ['悬疑','Suspense',/悬疑|推理|惊悚|mystery|thriller|noir/i],
 ['明快','Lightness',/喜剧|轻快|欢快|comedy|upbeat/i],
 ['梦幻','Dreams',/梦幻|梦境|奇幻|fantasy|dream|shoegaze/i],
 ['忧郁','Melancholy',/悲伤|忧郁|孤独|melanchol|sadness/i],
 ['浪漫','Romance',/浪漫|爱情|romance|romantic/i],
 ['实验','Experiment',/先锋|实验|avant.garde|experimental/i]
];
const split=v=>String(v||'').split(/[,，、;；|/\n]+/).map(t=>t.trim().slice(0,64)).filter(Boolean);
export function analyse(entries,feedback=[],at=new Date().toISOString()) {
  const rows=entries.filter(x=>x?.title && Object.hasOwn(media,x.cat));
  if(!rows.length)return null;
  const score={},bridges=new Map();
  function put(key,label,weight) {
    if(!label)return;
    const table=score[key]??=new Map();
    table.set(label,(table.get(label)||0)+weight);
  }
  const rank=key=>[...(score[key]||[])].sort((a,b)=>b[1]-a[1]).map(pair=>pair[0]);
  let finished=0,stars=0;
  for(const x of rows){
    const rating=Math.max(0,Math.min(5,Number(x.rating)||0));
    const complete=x.status==='已完成';
    if(complete)finished++;
    if(rating>=4)stars++;
    const weight=(complete?2:x.status==='想体验'?0.5:1)*(rating?[0,.2,.5,1,1.6,2][Math.round(rating)]||1:1);
    put('media',x.cat,weight);
    put('titles',String(x.title).slice(0,60),weight);
    const themes=new Set([...split(x.genre),...split(x.tags)]);
    const creators=split(x.creator);
    for(const creator of creators)put('creators',creator,weight);
    for(const topic of themes)put('themes',topic,weight);
    for(const term of [...themes,...creators]){
      if(!bridges.has(term))bridges.set(term,new Set());
      bridges.get(term).add(x.cat);
    }
    for(const place of [...split(x.region),...split(x.language)])put('origins',place,weight);
    const year=String(x.year||x.published||'').match(/\b(1[0-9]{3}|20[0-9]{2})/);
    if(year)put('eras',year[1].slice(0,3)+'0s',weight);
    for(const [label,,pattern] of atmospheres)if(pattern.test([...themes].join(' ')))put('moods',label,weight);
  }
  const top=rank('media'), topics=rank('themes'), moods=rank('moods'), people=rank('creators');
  const places=rank('origins'),eras=rank('eras');
  const avoid=feedback.filter(f=>f.choice==='skip');
  const declined=new Set(avoid.map(f=>norm(f.creator)).filter(Boolean));
  const direction=topics[0]||people.find(c=>!declined.has(norm(c)))||media[top[0]];
  const next=['books','films','music'].find(c=>!top.includes(c))||[...top].reverse().find(c=>c!==top[0]);
  const connections=[...bridges].filter(([,set])=>set.size>1).slice(0,3).map(([k,set])=>k+' · '+[...set].map(c=>media[c]).join(' × '));
  const theme=[modes[top[0]],atmospheres.find(a=>a[0]===moods[0])?.[1]||modes[top[1]]].filter(Boolean).join(' & ');
  const keywords=[...new Set([...topics.slice(0,3),...moods.slice(0,2),...places.slice(0,2),...eras.slice(0,1),...top.map(k=>media[k]),...people,...topics])].slice(0,8);
  return {at,count:rows.length,theme,keywords,
    description:'记录中有 '+finished+' 部已完成，'+stars+' 部获四星或五星。结合评分和状态，'+media[top[0]]+'的权重最高。'+
      (topics.length?'常见线索包括「'+topics.slice(0,2).join('」「')+'」。':'')+'可从《'+rank('titles')[0]+'》回看这段兴趣。'+
      (feedback.length?' 已记录 '+feedback.length+' 条周刊反馈，其中 '+avoid.length+' 条为不感兴趣。':''),
    themes:topics.slice(0,5),atmosphere:moods.slice(0,4),origins:[...places.slice(0,4),...eras.slice(0,2)],
    creators:people.slice(0,5),connections,
    directions:['试着从「'+direction+'」出发，找一部'+(media[next]||'不同媒介的作品')+'，比较它如何表达同一主题。',
      ...(avoid.length?['后续选片会排除已拒绝的作品。']:[])]};
}
