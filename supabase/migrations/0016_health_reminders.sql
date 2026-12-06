-- Health module S4: measurement reminders (Pro) and their notification switch.
-- A reminder is "remind me to log <metric> at <time>". The menstrual cycle is deliberately
-- not allowed: a push would show it on the lock screen, and cycle data stays on its own page.

alter table public.notification_prefs
  add column health_reminders boolean not null default true;

create table public.health_reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  metric text not null check (metric in (
    'blood_pressure', 'blood_sugar', 'weight', 'heart', 'spo2', 'respiration',
    'sleep', 'activity', 'sport', 'burnout'
  )),
  -- Türkiye local time of day.
  remind_time time not null,
  created_at timestamptz not null default now(),
  unique (user_id, metric, remind_time)
);
alter table public.health_reminders enable row level security;
-- Writes go through the server (Pro and consent are checked there).
create policy "Users read own health reminders"
  on public.health_reminders for select using (auth.uid() = user_id);
create policy "Users delete own health reminders"
  on public.health_reminders for delete using (auth.uid() = user_id);
