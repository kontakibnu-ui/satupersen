-- Notifikasi web push (PRD.md NOTIF), approved by the user on 2026-12-11.
--
-- Both tables are written by the server only. A subscription is what lets
-- somebody send a notification to one browser, so its address and keys are
-- never readable with a user session: the user may read when a device was
-- turned on, nothing more (NOTIF-8).

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The address at the browser maker's push service. One browser has one, so it is unique.
  endpoint text not null unique check (char_length(endpoint) between 1 and 2000),
  p256dh text not null check (char_length(p256dh) between 1 and 200),
  auth text not null check (char_length(auth) between 1 and 200),
  created_at timestamptz not null default now(),
  last_sent_at timestamptz
);

create index push_subscriptions_user on public.push_subscriptions (user_id, created_at);

create table public.push_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  results boolean not null default true,
  plan_morning boolean not null default true,
  write_evening boolean not null default true,
  -- The last local date each reminder was sent. The tick moves it forward before
  -- it sends, so a reminder goes out at most once a day however often the tick
  -- runs (NOTIF-3).
  plan_morning_sent_on date,
  write_evening_sent_on date,
  updated_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;
alter table public.push_settings enable row level security;

revoke all on public.push_subscriptions from anon, authenticated;
revoke all on public.push_settings from anon, authenticated;
grant select (id, user_id, created_at, last_sent_at) on public.push_subscriptions to authenticated;
grant select on public.push_settings to authenticated;
grant select, insert, update, delete on public.push_subscriptions to service_role;
grant select, insert, update, delete on public.push_settings to service_role;

create policy push_subscriptions_owner_select on public.push_subscriptions
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy push_settings_owner_select on public.push_settings
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Turns notifications on for one browser (NOTIF-1). Somebody else may have used
-- the same browser before, and then the subscription moves to the account that is
-- signed in now, so the earlier account's news never shows up here. Settings
-- appear with every kind on the first time (NOTIF-2) and are left alone after
-- that. An account keeps its 10 newest devices.
create function public.save_push_subscription(p_user uuid, p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  -- Two devices turned on at the same moment must not both count nine others.
  perform pg_advisory_xact_lock(hashtextextended('push:' || p_user::text, 0));

  insert into public.push_subscriptions as devices (user_id, endpoint, p256dh, auth)
  values (p_user, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set p256dh = excluded.p256dh,
        auth = excluded.auth,
        created_at = case when devices.user_id = excluded.user_id then devices.created_at else now() end,
        last_sent_at = case when devices.user_id = excluded.user_id then devices.last_sent_at end,
        user_id = excluded.user_id;

  delete from public.push_subscriptions
  where id in (
    select d.id
    from public.push_subscriptions d
    where d.user_id = p_user and d.endpoint <> p_endpoint
    order by d.created_at desc, d.id
    offset 9
  );

  insert into public.push_settings (user_id)
  values (p_user)
  on conflict (user_id) do nothing;
end;
$$;

revoke all on function public.save_push_subscription(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.save_push_subscription(uuid, text, text, text) to service_role;
