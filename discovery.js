import {analyse, sameWork, shanghaiWeek} from './supabase/functions/discovery/core.js';

const kinds={books:'READ',films:'WATCH',music:'LISTEN'};
const sections=[['themes','Themes'],['atmosphere','Atmosphere'],['origins','Origins'],['creators','Creators'],['connections','Cross-media Connections'],['directions','New Directions']];
const headings=['Editor’s Picks','Cultural DNA','Past Editions'];
const account=()=>cloudSession?.user?.id||'';
const empty=()=>({enabled:false,notes:false,editions:[],feedback:[]});
let owner='',state=empty(),online=false,busy='',error='',chosen='',year='',lastRead=0,retry=0,request=0;
let profile=null,lastEntries=null,lastFeedback='',lastWeek='',lastManual=0;
const current=()=>state.editions.find(e=>e.week===shanghaiWeek().week);
const safeUrl=v=>/^https:\/\//i.test(v||'')?esc(v):'';
const issueName=e=>'Nº '+String(e.number).padStart(3,'0')+' · '+e.week+' — '+e.end;
const btn=(action,text,value='',disabled=false)=>`<button type="button" data-discovery="${action}" data-value="${esc(value)}" ${disabled?'disabled':''}>${text}</button>`;
const cover=x=>`<div class="pick-art ${x.cat==='music'?'square':''}">${bookImage({...x,source:'Discovery',cover:safeUrl(x.cover)?x.cover:''})}</div>`;
function match(x){return db.entries.find(a=>sameWork(a,x))}
function feedbackFor(e,x){return state.feedback.find(f=>f.week===e.week&&f.cat===x.cat)?.choice}
const priorFeedback=new Map();
function actions(e,x){
 const existing=match(x),response=feedbackFor(e,x),key=e.week+'|'+x.cat;
 const disabled=!!busy||!online;
 const undo=priorFeedback.get(key);
 return `<div class="pick-actions">
    ${existing?btn('entry',existing.status==='想体验'?'● In Wishlist':'In Archive',existing.id):btn('wish','● Wishlist',key,!!busy)}
    ${btn('seen',(response==='seen'?'✓ ':'')+'Already experienced',key,disabled||response==='seen')}
    ${btn('skip',(response==='skip'?'✓ ':'')+'Not for me',key,disabled||response==='skip')}
    ${response?btn('undo',undo?.to===response&&undo.from?'撤销上次更改':'撤销反馈',key,disabled):''}
   </div>`;
}
function edition(e){
 return `<div class="edition"><small>${issueName(e)}</small><h4>${esc(e.theme)}</h4>
 <div class="pick-columns">${e.picks.map(x=>{
  return `<article class="pick">
   <div><small>${kinds[x.cat]}</small>${cover(x)}</div>
   <div class="pick-copy"><h5>${esc(x.title)}</h5>
   ${x.original!==x.title?`<em lang="en">${esc(x.original)}</em>`:''}
   <div>${esc(x.creator)} · ${esc(x.year)}</div>
   <p>${esc(x.summary)}</p><a href="${safeUrl(x.link)}" target="_blank" rel="noreferrer noopener">Source ↗</a>
   <details><summary>Why this pick?</summary><p>${esc(x.reason)}</p></details></div>
   ${actions(e,x)}
  </article>`;
 }).join('')}</div></div>`;
}
function dna(){
 if(!profile)return '<p>添加第一条文化记录后，这里会根据真实档案梳理你的兴趣。</p>';
 const x=profile;
 return `<div class="dna-card"><small>Analysis · ${esc(x.at.slice(0,10))} · ${x.count} ${x.count===1?'work':'works'}</small>
 <h4>${esc(x.theme)}</h4><p>${esc(x.description)}</p>
 <div class="keywords">${x.keywords.map(k=>`<span>${esc(k)}</span>`).join('')}</div>
 ${x.keywords.length<5?'<p>目前可提取的关键词较少。补充流派、标签或语言后会显示更多线索。</p>':''}
 <dl>${sections.map(([key,title])=>`<div><dt>${title}</dt><dd>${esc(x[key].join(' / ')||'暂无足够线索')}</dd></div>`).join('')}</dl>
 ${btn('analyse','Reanalyse','',!!busy)}</div>`;
}
function past(){
 const previous=state.editions.filter(e=>e.week!==shanghaiWeek().week);
 if(!previous.length)return '<p>暂无往期。新的一周开始后，本期会自动收录在这里。</p>';
 const years=[...new Set(previous.map(e=>e.week.slice(0,4)))];
 if(!years.includes(year))year=years[0];
 return `<div class="edition-years">${years.map(y=>btn('year',y,y,year===y)).join('')}</div>
 <div class="edition-shelf">${previous.filter(e=>e.week.startsWith(year)).map(e=>
  `<button type="button" data-discovery="open" data-value="${e.week}">
   <small>YOIN / Nº ${String(e.number).padStart(3,'0')}</small><strong>${esc(e.theme)}</strong>
   ${cover(e.picks[0])}<small>${e.week} — ${e.end}</small></button>`).join('')}</div>`;
}
function picks(){
 const issue=state.editions.find(e=>e.week===chosen)||current()||state.editions[0];
 let message='';
 if(!owner)message='登录后可查看周刊服务状态。审美画像可在本机生成。';
 else if(!online)message=busy?'正在读取周刊…':'周刊服务尚未连接。下方仍可查看本机的审美画像。';
 else if(!state.enabled)message='个性化推荐已关闭。可在 Settings → Discovery 中启用。';
 else if(!db.entries.some(coreEntry))message='请先添加并同步一条作品记录。';
 else if(!cloudReady||syncMeta.dirty)message='请先在 Settings 确认档案已同步。';
 const generate=!current()&&!message;
 return `${message?`<p>${esc(message)}</p>`:''}
 ${generate?btn('generate',state.editions.length?'Generate this week':'Generate first edition','',!!busy):''}
 ${!owner||!state.enabled?btn('settings','Discovery settings →'):''}
 ${issue&&issue.week!==shanghaiWeek().week?`<p>往期周刊 · ${current()?btn('latest','Back to this week'):'本周尚未发布'}</p>`:''}
 ${issue?edition(issue):''}`;
}
function settings(){
 const disabled=!!busy||!online;
 return `<h3>Discovery</h3><p>文化画像可在本机计算。开启周刊后，服务端会把精选档案字段和推荐反馈发送给 DeepSeek，生成时向公开目录核对作品。首次生成后每周首次访问自动更新。</p>
 ${!owner?'<p>登录并同步档案后可设置云端推荐。</p>':!online&&!busy?'<p>周刊服务尚未连接，云端选项暂不可用。</p>':''}
 <label><input type="checkbox" data-pref="enabled" ${state.enabled?'checked':''} ${disabled?'disabled':''}> 启用每周个性化推荐</label>
 <label><input type="checkbox" data-pref="notes" ${state.notes?'checked':''} ${disabled||!state.enabled?'disabled':''}> 允许将私人笔记节选发送给 DeepSeek 参与分析（默认关闭）</label>
 <p>最近分析 · ${profile?esc(new Date(profile.at).toLocaleString()):'—'} ${btn('analyse','Reanalyse','',!!busy||!profile)}</p>
 ${btn('clear','清除推荐历史及反馈','',disabled||!state.editions.length)}<p>Open Library · Apple Music · This product uses the TMDB API but is not endorsed or certified by TMDB.</p>`;
}
function paint(feedbackOnly=false){
 const root=$('#discoveryRoot'),preferences=$('#discoverySettings'),home=$('#weeklyPreview');
 if(root||preferences){
  const feedback=JSON.stringify(state.feedback);
  if(db.entries!==lastEntries||lastFeedback!==feedback){
   lastEntries=db.entries;lastFeedback=feedback;
   profile=analyse(db.entries.filter(coreEntry),state.feedback);
  }
  const notice=`<div class="discovery-status" role="status">${esc(busy||error)}
    ${error&&!busy&&owner?btn('refresh','Refresh'):''}</div>`;
  const sectionsMarkup=()=>headings.map((h,i)=>`<section class="discovery-section">
    <div class="discovery-heading"><i>0${i+1}</i><h3>${h}</h3></div>${[picks,dna,past][i]()}</section>`).join('');
  if(root&&feedbackOnly&&root.querySelectorAll('.pick-actions').length===3){
   const issue=state.editions.find(e=>e.week===chosen)||current()||state.editions[0];
   root.querySelector('.discovery-status').outerHTML=notice;
   root.querySelectorAll('.pick-actions').forEach((node,i)=>node.outerHTML=actions(issue,issue.picks[i]));
   const dnaSection=root.querySelectorAll('.discovery-section')[1];
   dnaSection.innerHTML=dnaSection.querySelector('.discovery-heading').outerHTML+dna();
   root.yoinMarkup=sectionsMarkup();
  }else if(root){
   const markup=sectionsMarkup();
   if(root.yoinMarkup!==markup){root.innerHTML=notice+markup;root.yoinMarkup=markup}
   else root.querySelector('.discovery-status').outerHTML=notice;
  }
  if(preferences)preferences.innerHTML=notice+settings();
 }
 if(home){
  const e=current();
  home.hidden=!e||!state.enabled;
  const markup=home.hidden?'':`<small>Editor’s Picks · ${issueName(e)}</small>
   <div class="preview-trio">${e.picks.map(x=>`<div>${cover(x)}<small>${kinds[x.cat]}</small>
   <strong>${esc(x.title)}</strong><span>${esc(x.creator)}</span></div>`).join('')}</div>
   ${btn('explore','Explore this edition →',e.week)}`;
  if(home.yoinMarkup!==markup){home.yoinMarkup=markup;home.innerHTML=markup}
 }
}
function reset(){
 priorFeedback.clear();
 owner=account();state=empty();online=false;busy=error=chosen=year='';lastRead=lastManual=retry=0;
 profile=lastEntries=null;request++;
}
function canGenerate(){
 return online&&state.enabled&&cloudReady&&!syncMeta.dirty&&db.entries.some(coreEntry)&&!current()&&Date.now()>=retry;
}
function valid(data){
 return Array.isArray(data?.editions)&&Array.isArray(data.feedback)&&data.editions.every(e=>
  /^\d{4}-\d\d-\d\d$/.test(e.week)&&/^\d{4}-\d\d-\d\d$/.test(e.end)&&Number.isInteger(e.number)&&
  e.picks?.length===3&&e.picks.every((x,i)=>x.cat===Object.keys(kinds)[i]&&x.title&&x.creator&&x.original&&(x.cover===""||safeUrl(x.cover))&&safeUrl(x.link)));
}
async function call(action,fields={}){
 if(!owner||busy||owner!==account())return;
 const id=++request,feedback=action==='feedback';
 const key=fields.week+'|'+fields.cat;
 const before=feedback&&state.feedback.find(f=>f.week===fields.week&&f.cat===fields.cat)?.choice;
 const undo=feedback&&fields.choice==='undo';
 if(undo&&before&&priorFeedback.get(key)?.to===before)fields.choice=priorFeedback.get(key).from||'undo';
 let patch=feedback;
 busy=action==='generate'?'正在核对作品并编排本周精选…':action==='state'?'正在读取周刊…':'正在保存…';
 error='';if(action!=='state'||!online)paint(patch);
 try{
  if(cloudBusy)throw Error('sync');
  await refreshSession();
  if(id!==request||account()!==owner)return;
  const res=await fetch(cloudURL+'/functions/v1/discovery',{
   method:'POST',cache:'no-store',signal:AbortSignal.timeout(115000),
   headers:{apikey:cloudKey,Authorization:'Bearer '+cloudSession.access_token,'Content-Type':'application/json'},
   body:JSON.stringify({action,...fields})
  });
  const data=await res.json().catch(()=>null);
  if(id!==request||account()!==owner)return;
  if(!res.ok||!valid(data))throw Error(res.status===404?'offline':data?.error||'failed');
  if(feedback){
   const after=data.feedback.find(f=>f.week===fields.week&&f.cat===fields.cat)?.choice;
   if(after!==(fields.choice==='undo'?undefined:fields.choice))throw Error('feedback');
   if(undo)priorFeedback.delete(key);else priorFeedback.set(key,{from:before,to:after});
   patch=JSON.stringify(data.editions)===JSON.stringify(state.editions);
  }else if(action!=='state'||JSON.stringify(data.feedback)!==JSON.stringify(state.feedback))priorFeedback.clear();
  state=data;online=true;lastRead=Date.now();
  if(action==='generate'||action==='clear')chosen='';
  if(action==='clear'){year='';retry=0;lastEntries=null}
  if(data.profile&&db.entries.every(coreEntry)&&data.version===cloudVersion&&!syncMeta.dirty&&cloudReady){
   profile=data.profile;lastEntries=db.entries;lastFeedback=JSON.stringify(data.feedback);
  }
 }catch(e){
  if(id!==request)return;
  const messages={manual:'本周已尝试生成，稍后可手动重试。',limit:'本周生成次数已达上限。',budget:'输入超出本次分析预算，已停止生成。',model:'DeepSeek 未返回可用内容，已保留原有周刊。',offline:'周刊服务尚未开启或当前账号未获授权。',sync:'正在同步档案，请稍后重试。',empty:'请先同步档案。',busy:'本期正在生成，请稍后刷新。',cooldown:'操作过于频繁，请稍后重试。',disabled:'请先启用推荐。',verification:'没有找到足够的可核实新作品，稍后可重试。'};
  error=messages[e.message]||'暂时无法完成操作，已保留原有内容。请稍后再试。';
  if(action==='generate')retry=Date.now()+(e.message==='manual'?0:300000);
  if(action==='state')lastRead=Date.now();
  return;
 }finally{
  if(id===request){busy='';paint(patch)}
 }
 if(action==='state'&&state.editions.length&&!state.attempted&&canGenerate())void call('generate',{auto:true});
}
function mount(force=false){
 if(owner!==account())reset();
 const week=shanghaiWeek().week;
 if(lastWeek!==week){lastWeek=week;lastRead=0;chosen=''}
 paint();
 if(!owner||busy)return;
 if(cloudBusy){clearTimeout(mount.timer);mount.timer=setTimeout(()=>mount(force),800);return}
 if(force||Date.now()-lastRead>60000)void call('state');
 else if(state.editions.length&&!state.attempted&&canGenerate())void call('generate',{auto:true});
}
function reanalyse(){
 const key='yoin-discovery-analysis/'+(owner||'local');
 let last=lastManual;
 try{last=Math.max(last,Number(localStorage.getItem(key))||0)}catch{}
 if(Date.now()-last<600000){error='每 10 分钟可手动分析一次。';paint();return}
 lastManual=Date.now();
 try{localStorage.setItem(key,lastManual)}catch{}
 profile=analyse(db.entries.filter(coreEntry),state.feedback);error='本机画像已更新。';paint();
 if(online&&state.enabled&&cloudReady&&!syncMeta.dirty)void call('analyse');
}
document.addEventListener('change',e=>{
 const field=e.target.dataset.pref;
 if(!field||!e.target.closest('#discoverySettings'))return;
 const value=e.target.checked;
 if(value&&!confirm(field==='notes'?'同意以后生成周刊时将私人笔记节选发送给 DeepSeek？':'启用推荐并允许将作品资料、评分、标签和反馈发送给 DeepSeek？首次生成需另行点击，之后每周首次访问自动更新。')){paint();return}
 void call('settings',{field,value});
});
document.addEventListener('click',e=>{
 const b=e.target.closest('button[data-discovery]');
 if(!b||b.disabled)return;
 const {discovery:action,value}=b.dataset;
 if(action==='settings')return go('settings');
 if(action==='entry')return detail(value);
 if(action==='refresh')return mount(true);
 if(action==='analyse')return reanalyse();
 if(action==='year'){year=value;paint();return}
 if(['open','explore','latest'].includes(action)){
  chosen=value;
  if(view!=='discover')go('discover');
  else{paint();$('#discoveryRoot').scrollIntoView({block:'start'})}
  return;
 }
 if(action==='clear'){
  if(confirm('清除所有周刊、画像与反馈并停止自动生成？已有档案和 Wishlist 将保留。'))void call('clear');
  return;
 }
 if(action==='generate'){
  if(Date.now()<retry){error='生成失败后请等待 5 分钟再试。';paint();return}
  if(canGenerate())void call('generate');
  return;
 }
 const [week,cat]=value.split('|');
 const x=state.editions.find(ed=>ed.week===week)?.picks.find(x=>x.cat===cat);
 if(!x)return;
 if(action==='wish'){
  if(match(x)){paint();return}
  edit(null,x.cat,undefined,{pick:x,week,owner});
 }else if(['seen','skip','undo'].includes(action))void call('feedback',{week,cat,choice:action});
});
window.discovery={mount,match,sameWork,account};
let resumeTimer;
function resume(){
 clearTimeout(resumeTimer);
 if(!document.hidden)resumeTimer=setTimeout(()=>{if(!document.hidden)mount(!online)},500);
}
window.addEventListener('focus',resume);
window.addEventListener('online',resume);
document.addEventListener('visibilitychange',resume);
setInterval(()=>{if(!document.hidden&&lastWeek!==shanghaiWeek().week)mount()},60000);
mount();
