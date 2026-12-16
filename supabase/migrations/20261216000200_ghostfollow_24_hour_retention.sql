alter table public.ghostfollow_runs
  alter column expires_at set default (now() + interval '23 hours 59 minutes');

select cron.unschedule(jobid)
from cron.job
where jobname = 'ghostfollow-24-hour-data-cleanup';

select cron.schedule(
  'ghostfollow-24-hour-data-cleanup',
  '* * * * *',
  $job$delete from public.ghostfollow_runs where expires_at <= now();$job$
);
