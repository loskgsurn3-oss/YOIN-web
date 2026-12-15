-- Review before running. Does not alter yoin_entries.
begin;
create table public.yoin_discovery_users (
 user_id uuid primary key references auth.users(id) on delete cascade,
 enabled boolean not null default false,
 notes boolean not null default false,
 profile jsonb,
 source_version text,
 last_analysis timestamptz,
 next_number integer not null default 1,
 token uuid,
 lease_until timestamptz,
 retry_after timestamptz,
 attempts integer not null default 0,
 attempt_week date,
 published_week date
);
create table public.yoin_editions (
 user_id uuid not null references public.yoin_discovery_users(user_id) on delete cascade,
 week date not null check(extract(isodow from week)=1),
 number int not null check(number>0),
 edition jsonb not null check(jsonb_typeof(edition->'picks')='array' and jsonb_array_length(edition->'picks')=3),
 created_at timestamptz not null default now(),
 primary key(user_id,week),unique(user_id,number)
);
create table public.yoin_discovery_feedback (
 user_id uuid not null,
 week date not null,
 cat text not null check(cat in ('books','films','music')),
 choice text not null check(choice in ('seen','skip')),
 changed_at timestamptz not null default now(),
 primary key(user_id,week,cat),
 foreign key(user_id,week) references public.yoin_editions(user_id,week) on delete cascade
);
-- Deny browser access, including reads. Only the authenticated Edge Function
-- calls the service-only RPC below. No direct table policies are needed.
alter table public.yoin_discovery_users enable row level security;
alter table public.yoin_editions enable row level security;
alter table public.yoin_discovery_feedback enable row level security;
revoke all on public.yoin_discovery_users, public.yoin_editions, public.yoin_discovery_feedback from public, anon, authenticated;

create function public.yoin_discovery(p_user uuid,p_action text,p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u public.yoin_discovery_users%rowtype;
 monday date := date_trunc('week',now() at time zone 'Asia/Shanghai')::date;
 editions jsonb;
 feedback jsonb;
 ticket uuid;
begin
 if p_action<>'state' then
  insert into public.yoin_discovery_users(user_id) values(p_user) on conflict do nothing;
 end if;
 select * into u from public.yoin_discovery_users where user_id=p_user for update;
 if p_action='settings' then
  if p->>'field'='enabled' then
   update public.yoin_discovery_users set enabled=(p->>'value')::boolean,
     notes=notes and (p->>'value')::boolean,token=null,lease_until=null where user_id=p_user;
  elsif p->>'field'='notes' then
   update public.yoin_discovery_users set notes=enabled and (p->>'value')::boolean,
     token=null,lease_until=null where user_id=p_user;
  end if;
 elsif p_action='clear' then
  delete from public.yoin_editions where user_id=p_user;
  update public.yoin_discovery_users set enabled=false,notes=false,profile=null,source_version=null,
    token=null,lease_until=null where user_id=p_user;
 elsif p_action='feedback' then
  if p->>'choice'='undo' then
   delete from public.yoin_discovery_feedback where user_id=p_user and week=(p->>'week')::date and cat=p->>'cat';
  else
   insert into public.yoin_discovery_feedback(user_id,week,cat,choice)
   values(p_user,(p->>'week')::date,p->>'cat',p->>'choice')
   on conflict(user_id,week,cat) do update set choice=excluded.choice,changed_at=now();
  end if;
  update public.yoin_discovery_users set profile=null,source_version=null,token=null,lease_until=null where user_id=p_user;
 elsif p_action='analyse' then
  if not u.enabled then return jsonb_build_object('error','disabled');end if;
  if u.last_analysis>now()-interval '10 minutes' then return jsonb_build_object('error','cooldown');end if;
  update public.yoin_discovery_users set profile=p->'profile',source_version=p->>'version',last_analysis=now() where user_id=p_user;
 elsif p_action='claim' then
  if not u.enabled then return jsonb_build_object('error','disabled');end if;
  if not exists(select 1 from public.yoin_editions where user_id=p_user and week=monday) then
   if u.lease_until>now() then return jsonb_build_object('error','busy');end if;
   if u.published_week=monday or (u.attempt_week=monday and u.attempts>=3) then return jsonb_build_object('error','limit');end if;
   if u.attempt_week=monday and u.attempts>0 and coalesce((p->>'auto')::boolean,false) then
    return jsonb_build_object('error','manual');
   end if;
   if u.retry_after>now() then return jsonb_build_object('error','cooldown');end if;
   ticket:=gen_random_uuid();
   update public.yoin_discovery_users set token=ticket,lease_until=now()+interval '3 minutes',
    attempts=case when attempt_week=monday then attempts+1 else 1 end,attempt_week=monday,
    retry_after=now()+interval '5 minutes' where user_id=p_user;
  end if;
 elsif p_action='finish' then
  if not u.enabled or u.token is null or u.token is distinct from (p->>'ticket')::uuid
    or u.lease_until<=now() or monday is distinct from (p->>'week')::date then
   return jsonb_build_object('error','expired');
  end if;
  insert into public.yoin_editions(user_id,week,number,edition)
    values(p_user,monday,u.next_number,p->'edition');
  update public.yoin_discovery_users set published_week=monday,next_number=next_number+1,profile=p->'profile',source_version=p->>'version',
    token=null,lease_until=null,retry_after=null where user_id=p_user;
 elsif p_action='fail' then
  update public.yoin_discovery_users set token=null,lease_until=null where user_id=p_user and token=(p->>'ticket')::uuid;
 elsif p_action<>'state' then raise exception 'invalid action';
 end if;
 select * into u from public.yoin_discovery_users where user_id=p_user;
 select jsonb_agg(edition||jsonb_build_object('week',week,'end',week+6,'number',number) order by week desc)
  into editions from public.yoin_editions where user_id=p_user;
 select jsonb_agg(jsonb_build_object('week',f.week,'cat',f.cat,'choice',f.choice,'creator',pick->>'creator') order by f.changed_at desc)
  into feedback from public.yoin_discovery_feedback f join public.yoin_editions e using(user_id,week)
  cross join lateral jsonb_array_elements(e.edition->'picks') pick
  where f.user_id=p_user and pick->>'cat'=f.cat;
 return jsonb_build_object('enabled',coalesce(u.enabled,false),'notes',coalesce(u.notes,false),
  'editions',coalesce(editions,'[]'::jsonb),'feedback',coalesce(feedback,'[]'::jsonb),
  'attempted',coalesce(u.attempt_week=monday,false),
  'profile',u.profile,'version',u.source_version,'week',monday,'ticket',ticket);
end $$;
revoke all on function public.yoin_discovery(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.yoin_discovery(uuid,text,jsonb) to service_role;
commit;
