create table if not exists public.ghostfollow_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  export_format text not null check (export_format in ('JSON', 'HTML')),
  constraint ghostfollow_runs_id_user_unique unique (id, user_id)
);

create table if not exists public.ghostfollow_relationships (
  run_id uuid not null references public.ghostfollow_runs(id) on delete cascade,
  list_type text not null check (list_type in ('followers', 'following')),
  username text not null check (username = lower(username) and username ~ '^[a-z0-9._]{1,30}$'),
  primary key (run_id, list_type, username)
);

create index if not exists ghostfollow_runs_expiry_idx
  on public.ghostfollow_runs (expires_at);
create index if not exists ghostfollow_relationships_run_type_idx
  on public.ghostfollow_relationships (run_id, list_type);

alter table public.ghostfollow_runs enable row level security;
alter table public.ghostfollow_relationships enable row level security;

drop policy if exists ghostfollow_runs_select_own on public.ghostfollow_runs;
create policy ghostfollow_runs_select_own
  on public.ghostfollow_runs for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists ghostfollow_runs_insert_own on public.ghostfollow_runs;
create policy ghostfollow_runs_insert_own
  on public.ghostfollow_runs for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists ghostfollow_runs_delete_own on public.ghostfollow_runs;
create policy ghostfollow_runs_delete_own
  on public.ghostfollow_runs for delete to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists ghostfollow_relationships_select_own on public.ghostfollow_relationships;
create policy ghostfollow_relationships_select_own
  on public.ghostfollow_relationships for select to authenticated
  using (exists (
    select 1 from public.ghostfollow_runs r
    where r.id = run_id and r.user_id = (select auth.uid())
  ));

drop policy if exists ghostfollow_relationships_insert_own on public.ghostfollow_relationships;
create policy ghostfollow_relationships_insert_own
  on public.ghostfollow_relationships for insert to authenticated
  with check (exists (
    select 1 from public.ghostfollow_runs r
    where r.id = run_id and r.user_id = (select auth.uid())
  ));

drop policy if exists ghostfollow_relationships_delete_own on public.ghostfollow_relationships;
create policy ghostfollow_relationships_delete_own
  on public.ghostfollow_relationships for delete to authenticated
  using (exists (
    select 1 from public.ghostfollow_runs r
    where r.id = run_id and r.user_id = (select auth.uid())
  ));

grant select, delete on public.ghostfollow_runs to authenticated;
grant insert (user_id, export_format) on public.ghostfollow_runs to authenticated;
grant select, delete on public.ghostfollow_relationships to authenticated;
grant insert (run_id, list_type, username) on public.ghostfollow_relationships to authenticated;

create or replace function public.get_ghostfollow_results(p_run_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1 from public.ghostfollow_runs r
    where r.id = p_run_id and r.user_id = auth.uid()
  ) then
    raise exception 'Analysis not found or access denied';
  end if;

  select jsonb_build_object(
    'runId', r.id,
    'format', r.export_format,
    'createdAt', r.created_at,
    'expiresAt', r.expires_at,
    'followers', coalesce((
      select jsonb_agg(rel.username order by rel.username)
      from public.ghostfollow_relationships rel
      where rel.run_id = r.id and rel.list_type = 'followers'
    ), '[]'::jsonb),
    'following', coalesce((
      select jsonb_agg(rel.username order by rel.username)
      from public.ghostfollow_relationships rel
      where rel.run_id = r.id and rel.list_type = 'following'
    ), '[]'::jsonb),
    'notFollowingBack', coalesce((
      select jsonb_agg(f.username order by f.username)
      from public.ghostfollow_relationships f
      where f.run_id = r.id
        and f.list_type = 'following'
        and not exists (
          select 1 from public.ghostfollow_relationships x
          where x.run_id = r.id
            and x.list_type = 'followers'
            and x.username = f.username
        )
    ), '[]'::jsonb),
    'followersCount', (
      select count(*) from public.ghostfollow_relationships
      where run_id = r.id and list_type = 'followers'
    ),
    'followingCount', (
      select count(*) from public.ghostfollow_relationships
      where run_id = r.id and list_type = 'following'
    ),
    'notFollowingBackCount', (
      select count(*) from public.ghostfollow_relationships f
      where f.run_id = r.id and f.list_type = 'following'
        and not exists (
          select 1 from public.ghostfollow_relationships x
          where x.run_id = r.id and x.list_type = 'followers'
            and x.username = f.username
        )
    )
  ) into v_result
  from public.ghostfollow_runs r
  where r.id = p_run_id and r.user_id = auth.uid();

  return v_result;
end;
$$;

revoke all on function public.get_ghostfollow_results(uuid) from public;
revoke all on function public.get_ghostfollow_results(uuid) from anon;
grant execute on function public.get_ghostfollow_results(uuid) to authenticated;

do $$
declare
  old_job record;
begin
  for old_job in
    select jobid from cron.job
    where jobname in ('ghostfollow-expired-zip-cleanup', 'ghostfollow-24-hour-data-cleanup')
  loop
    perform cron.unschedule(old_job.jobid);
  end loop;
end;
$$;

select cron.schedule(
  'ghostfollow-24-hour-data-cleanup',
  '*/5 * * * *',
  $job$delete from public.ghostfollow_runs where expires_at <= now();$job$
);
