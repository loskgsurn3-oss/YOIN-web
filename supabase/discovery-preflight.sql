-- Read-only. Returns schema flags only, never reads personal archive rows.
select
  to_regclass('public.yoin_entries') is not null as archive_exists,
  (select count(*)=4 from information_schema.columns
   where table_schema='public' and table_name='yoin_entries'
   and column_name in ('user_id','id','data','updated_at')) as columns_ok,
  (select relrowsecurity from pg_class
   where oid=to_regclass('public.yoin_entries')) as archive_rls,
  exists(select 1 from pg_policies where schemaname='public'
   and tablename='yoin_entries' and cmd in ('SELECT','ALL')) as read_policy_exists,
  to_regclass('public.yoin_discovery_users') is null
    and to_regclass('public.yoin_editions') is null
    and to_regclass('public.yoin_discovery_feedback') is null
    and to_regprocedure('public.yoin_discovery(uuid,text,jsonb)') is null
    as discovery_names_free;
