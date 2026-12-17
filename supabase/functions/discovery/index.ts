import { analyse } from './core.js';
import { generate } from './ai.js';

const env=(name:string)=>Deno.env.get(name)||'';
const base=env('SUPABASE_URL');
const origin=env('YOIN_ORIGIN')||'https://loskgsurn3-oss.github.io';
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type',
 'Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store','Vary':'Origin'};
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers});
async function read(path:string,key:string,authorization:string,body?:unknown){
 const response=await fetch(base+path,{method:body?'POST':'GET',
  headers:{apikey:key,Authorization:authorization,'Content-Type':'application/json'},
  body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error('storage');
 return response.json();
}

Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers});
 if(req.method!=='POST'||(req.headers.get('origin')&&req.headers.get('origin')!==origin))return reply({error:'forbidden'},403);
 const auth=req.headers.get('authorization')||'';
 const anon=env('SUPABASE_ANON_KEY'),service=env('SUPABASE_SERVICE_ROLE_KEY');
 if(!auth.startsWith('Bearer '))return reply({error:'authentication'},401);
 const user=await read('/auth/v1/user',anon,auth).catch(()=>null);
 if(!user?.id)return reply({error:'authentication'},401);
 const uid=user.id;
 const rpc=async(action:string,p:unknown={})=>{
  const result=await read('/rest/v1/rpc/yoin_discovery',service,'Bearer '+service,{p_user:uid,p_action:action,p});
  if(result.error)throw Error(result.error);
  return result;
 };
 const send=(state:Record<string,unknown>)=>{delete state.ticket;return reply(state)};
 const path='/rest/v1/yoin_entries?user_id=eq.'+encodeURIComponent(uid)+'&id=eq.archive-v1&select=';
 let ticket:string|null=null;
 try{
  const input=await req.json();
  const {action,field,value,week,cat,choice}=input;
  if(action==='state'||action==='clear')return send(await rpc(action));
  if(action==='settings'&&['enabled','notes'].includes(field)&&typeof value==='boolean')return send(await rpc(action,{field,value}));
  if(action==='feedback'&&/^\d{4}-\d\d-\d\d$/.test(week)&&['books','films','music'].includes(cat)&&['seen','skip','undo'].includes(choice))
   return send(await rpc(action,{week,cat,choice}));
  if(!['generate','analyse'].includes(action))return reply({error:'invalid'},400);
  const cfg={deepseek:env('DEEPSEEK_API_KEY'),book:{base,anon,auth},tmdb:env('TMDB_READ_TOKEN'),contact:env('YOIN_CONTACT')};
  if(action==='generate'&&!env('YOIN_AI_USER_IDS').split(',').map(id=>id.trim()).includes(uid))return reply({error:'offline'},403);
  if(action==='generate'&&(env('YOIN_AI_ENABLED')!=='true'||!cfg.deepseek||!cfg.tmdb||!cfg.contact))return reply({error:'offline'},503);
  const [row]=await read(path+'data,updated_at',anon,auth);
  const entries=row?.data?.entries?.filter((x:{title?:string,cat?:string})=>x?.title&&['books','films','music','stage'].includes(x.cat||''));
  if(!entries?.length)throw Error('empty');
  const state=await rpc(action==='generate'?'claim':'state',{auto:input.auto===true});
  ticket=state.ticket;
  if(action==='generate'&&!ticket)return send(state);
  const profile=analyse(entries,state.feedback);
  const version=row.updated_at;
  if(!profile)throw Error('empty');
  if(action==='analyse'){
   if(state.version===version&&state.profile?.insight){
    Object.assign(profile,{insight:state.profile.insight});
    profile.connections.unshift(state.profile.insight);
   }
   return send(await rpc('analyse',{profile,version}));
  }
  async function stillAllowed(){
   const latest=await rpc('state');
   const [check]=await read(path+'updated_at',anon,auth);
   if(!latest.enabled||latest.notes!==state.notes||check?.updated_at!==version)throw Error('expired');
  }
  const edition=await generate(cfg,entries,state,profile,stillAllowed);
  await stillAllowed();
  return send(await rpc('finish',{ticket,week:state.week,edition,profile,version}));
 }catch(err){
  if(ticket)await rpc('fail',{ticket}).catch(()=>null);
  const code=err instanceof Error?err.message:'failed';
  const safe=['empty','busy','cooldown','disabled','verification','expired','model','budget','limit','manual'].includes(code)?code:'failed';
  return reply({error:safe},safe==='cooldown'?429:409);
 }
});
