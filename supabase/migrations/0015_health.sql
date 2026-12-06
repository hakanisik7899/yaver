-- Health module (S1): measurements the user logs by chat or form.
-- Health data is special-category personal data (KVKK m. 6): nothing is
-- stored before the user gives explicit consent, and withdrawing consent
-- deletes every row. Writes go through the server (admin client) only, so
-- the consent check cannot be skipped; users may read and delete their own rows.

create table public.health_consents (
  user_id uuid primary key references auth.users (id) on delete cascade,
  general_at timestamptz not null default now(),
  -- Menstrual cycle tracking needs its own consent (later phase).
  cycle_at timestamptz,
  -- Version of the consent text the user saw.
  version integer not null default 1
);
alter table public.health_consents enable row level security;
create policy "Users read own health consent"
  on public.health_consents for select using (auth.uid() = user_id);

create table public.health_profile (
  user_id uuid primary key references auth.users (id) on delete cascade,
  height_cm numeric(4, 1) check (height_cm between 100 and 230),
  goal_weight_kg numeric(4, 1) check (goal_weight_kg between 20 and 400),
  updated_at timestamptz not null default now()
);
alter table public.health_profile enable row level security;
create policy "Users read own health profile"
  on public.health_profile for select using (auth.uid() = user_id);

create table public.health_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- All eleven planned metrics; code enables them phase by phase.
  metric text not null check (metric in (
    'heart', 'sport', 'sleep', 'spo2', 'weight', 'blood_pressure',
    'blood_sugar', 'burnout', 'respiration', 'activity', 'cycle'
  )),
  recorded_at timestamptz not null,
  -- Shape depends on the metric, validated by zod in src/lib/health/metrics.ts.
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  source text not null default 'manual' check (source in ('manual', 'chat')),
  note text check (char_length(note) <= 200),
  created_at timestamptz not null default now()
);
alter table public.health_entries enable row level security;
create policy "Users read own health entries"
  on public.health_entries for select using (auth.uid() = user_id);
create policy "Users delete own health entries"
  on public.health_entries for delete using (auth.uid() = user_id);

create index health_entries_user_metric_idx
  on public.health_entries (user_id, metric, recorded_at desc);
