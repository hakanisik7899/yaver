-- Task reminders: an optional time of day on a task (Türkiye local time on
-- its due_date). A timed task gets a push at that time; a task with only a
-- date gets one on that morning. Pro only, like every notification.

alter table public.tasks add column due_time time;
alter table public.tasks
  add constraint tasks_time_needs_date check (due_time is null or due_date is not null);

-- "Görev hatırlatmaları" switch in the Trust Center, on by default.
alter table public.notification_prefs add column task_reminders boolean not null default true;
