import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs';
const db=new PGlite();
await db.exec("create schema auth; create role anon;create role authenticated;create role service_role; create table auth.users(id uuid primary key);");
await db.exec(fs.readFileSync('supabase/discovery.sql','utf8'));
const uid=crypto.randomUUID(),other=crypto.randomUUID();
await db.query('insert into auth.users values ($1),($2)',[uid,other]);
const call=async (a,p={},u=uid)=>(await db.query("select public.yoin_discovery($1,$2,$3) result",[u,a,p])).rows[0].result;
const ok=(x,msg)=>{if(!x)throw Error(msg)};
console.log('initial',await call('state'));
ok((await call('claim')).error==='disabled','disabled');
await call('settings',{field:'enabled',value:true});
const [a,b]=await Promise.all([call('claim'),call('claim')]);
ok(a.ticket&&b.error==='busy','concurrent');
const e=await call('finish',{ticket:a.ticket,week:a.week,edition:{theme:'Test',picks:['books','films','music'].map(cat=>({cat,creator:'Example',cover:'https://example.org/cover.png'}))}});
ok(e.editions.length===1&&!(await call('claim')).ticket,'once');
const f=await call('feedback',{week:a.week,cat:'books',choice:'skip'});
ok(f.feedback[0].creator==='Example'&&!(await call('state',{},other)).editions.length,'feedback, ownership');
const undone=await call('feedback',{week:a.week,cat:'books',choice:'undo'});
ok(!undone.feedback.length&&JSON.stringify(undone.editions)===JSON.stringify(e.editions),'undo without touching artwork or edition');
await call('analyse',{profile:{count:2}});
ok((await call('analyse')).error==='cooldown','cooldown');
await call('clear');
ok(!(await call('state')).editions.length&&!(await call('state')).feedback.length,'clear');
await call('settings',{field:'enabled',value:true});
ok((await call('claim')).error==='limit','clear cannot bypass published week');
await call('settings',{field:'enabled',value:true},other);
const claim=()=>call('claim',{},other);
for(let i=0;i<3;i++){
 const token=(await claim()).ticket;
 ok(token,'allowed attempt');
 await call('fail',{ticket:token},other);
 if(i===0){
  ok((await claim()).error==='cooldown','manual cooldown');
  ok((await call('claim',{auto:true},other)).error==='manual','no automatic retry');
 }
 await db.query('update public.yoin_discovery_users set retry_after=null where user_id=$1',[other]);
}
ok((await claim()).error==='limit','weekly cap');
await db.query("update public.yoin_discovery_users set attempt_week=attempt_week-7 where user_id=$1",[other]);
const next=await claim();
ok(next.ticket,'new week');
await call('settings',{field:'enabled',value:false},other);
ok((await call('finish',{ticket:next.ticket,week:next.week},other)).error==='expired','revoked');
await db.exec('set role authenticated');
for(const q of ['select * from public.yoin_editions',"select public.yoin_discovery('"+uid+"','state')"]){
 let denied=false;try{await db.query(q)}catch(e){denied=e.code==='42501'}ok(denied,'permission')
}
console.log('SQL OK');
await db.close();
