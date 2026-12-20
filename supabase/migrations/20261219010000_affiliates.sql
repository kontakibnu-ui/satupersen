-- Afiliasi langganan (PRD.md AFF). Requested by the user on 2026-12-18; the new
-- data (affiliates, referrals, commissions, the `ref` cookie, no bank details)
-- and what happens on deletion were approved on 2026-12-19:
-- - deleting the affiliate's account deletes everything of the programme for
--   them, unpaid commissions included;
-- - deleting an invited account keeps the affiliate's commissions, without any
--   link to who paid (`referred_user_id` becomes null).
--
-- Every write goes through the server with the service role (AFF-6). An
-- affiliate reads their own code and commissions; nobody can read who was
-- invited by whom, so the screen only ever gets counts.

create table public.affiliates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  -- 8 characters without the ones that look alike (src/lib/affiliate/code.ts).
  code text not null unique check (code ~ '^[a-hjkmnp-z2-9]{8}$'),
  -- Set to paused by the operator in the database: the code stops recording new
  -- accounts, and what was earned stays (AFF-1).
  status text not null default 'active' check (status in ('active', 'paused')),
  created_at timestamptz not null default now()
);

-- Who invited an account: one row per invited account, written once (AFF-2, AFF-7).
create table public.referrals (
  user_id uuid primary key references auth.users (id) on delete cascade,
  affiliate_id uuid not null references public.affiliates (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index referrals_affiliate on public.referrals (affiliate_id);

create table public.affiliate_commissions (
  id uuid primary key default gen_random_uuid(),
  affiliate_id uuid not null references public.affiliates (id) on delete cascade,
  -- Never sent to a screen. Kept only to count how many invited accounts paid.
  referred_user_id uuid references auth.users (id) on delete set null,
  -- The payment provider's reference: one commission per payment, however often
  -- the provider repeats its webhook (AFF-3).
  provider_ref text not null unique check (char_length(provider_ref) between 1 and 200),
  plan_months smallint not null check (plan_months in (1, 3, 6, 12)),
  base_amount integer not null check (base_amount > 0),
  amount integer not null check (amount >= 0 and amount <= base_amount),
  status text not null default 'earned' check (status in ('earned', 'requested', 'paid', 'void')),
  requested_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  check (status <> 'requested' or requested_at is not null),
  check (status <> 'paid' or (requested_at is not null and paid_at is not null))
);

create index affiliate_commissions_affiliate on public.affiliate_commissions (affiliate_id, created_at desc);

alter table public.affiliates enable row level security;
alter table public.referrals enable row level security;
alter table public.affiliate_commissions enable row level security;

revoke all on public.affiliates from anon, authenticated;
revoke all on public.referrals from anon, authenticated;
revoke all on public.affiliate_commissions from anon, authenticated;

grant select on public.affiliates to authenticated;
-- Without who paid and the provider's reference (AFF-4, AFF-6).
grant select (id, affiliate_id, plan_months, base_amount, amount, status, requested_at, paid_at, created_at)
  on public.affiliate_commissions to authenticated;

grant select, insert, update, delete on public.affiliates to service_role;
grant select, insert, update, delete on public.referrals to service_role;
grant select, insert, update, delete on public.affiliate_commissions to service_role;

create policy affiliates_owner_select on public.affiliates
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy affiliate_commissions_owner_select on public.affiliate_commissions
  for select to authenticated
  using (
    exists (
      select 1 from public.affiliates a
      where a.id = affiliate_commissions.affiliate_id and a.user_id = (select auth.uid())
    )
  );

-- No policy on referrals: no user may read it (AFF-6).

-- Records who invited a new account (AFF-2, AFF-7). Only an active code counts,
-- never the account's own code, and only the first time. Answers whether a row
-- was written.
create function public.record_referral(p_user uuid, p_code text)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  found_affiliate uuid;
  written integer;
begin
  select a.id into found_affiliate
  from public.affiliates a
  where a.code = p_code and a.status = 'active' and a.user_id <> p_user;

  if found_affiliate is null then
    return false;
  end if;

  insert into public.referrals (user_id, affiliate_id)
  values (p_user, found_affiliate)
  on conflict (user_id) do nothing;

  get diagnostics written = row_count;
  return written > 0;
end;
$$;

-- One commission for one premium payment of an invited account, renewals
-- included (AFF-3). The server computes the amount from src/config; a repeated
-- webhook finds the payment already recorded. Answers the commission id, or null
-- when the payer was not invited by anyone or the payment is already recorded.
create function public.record_affiliate_commission(
  p_payer uuid,
  p_provider_ref text,
  p_plan_months smallint,
  p_base_amount integer,
  p_amount integer
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  found_affiliate uuid;
  created uuid;
begin
  select r.affiliate_id into found_affiliate
  from public.referrals r
  where r.user_id = p_payer;

  if found_affiliate is null then
    return null;
  end if;

  insert into public.affiliate_commissions (affiliate_id, referred_user_id, provider_ref, plan_months, base_amount, amount)
  values (found_affiliate, p_payer, p_provider_ref, p_plan_months, p_base_amount, p_amount)
  on conflict (provider_ref) do nothing
  returning id into created;

  return created;
end;
$$;

-- A refunded payment cancels its commission, unless it was already paid out
-- (AFF-3). Answers whether a commission was cancelled.
create function public.void_affiliate_commission(p_provider_ref text)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  changed integer;
begin
  update public.affiliate_commissions
  set status = 'void'
  where provider_ref = p_provider_ref and status in ('earned', 'requested');

  get diagnostics changed = row_count;
  return changed > 0;
end;
$$;

-- Locks every commission that is past the hold into one payout request (AFF-5).
-- The affiliate row is locked first, so two taps at once cannot ask twice for
-- the same commissions. Raises below_minimum when the total is too small and
-- not_affiliate when the user has no code. The server passes the minimum and the
-- hold from src/config/affiliate.ts. Answers the total asked for.
create function public.request_affiliate_payout(p_user uuid, p_minimum integer, p_hold_days integer)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  found_affiliate uuid;
  total integer;
  asked_at timestamptz := now();
begin
  select a.id into found_affiliate
  from public.affiliates a
  where a.user_id = p_user
  for update;

  if found_affiliate is null then
    raise exception 'not_affiliate';
  end if;

  select coalesce(sum(c.amount), 0)::integer into total
  from public.affiliate_commissions c
  where c.affiliate_id = found_affiliate
    and c.status = 'earned'
    and c.created_at <= asked_at - make_interval(days => p_hold_days);

  if total < p_minimum then
    raise exception 'below_minimum';
  end if;

  update public.affiliate_commissions c
  set status = 'requested', requested_at = asked_at
  where c.affiliate_id = found_affiliate
    and c.status = 'earned'
    and c.created_at <= asked_at - make_interval(days => p_hold_days);

  return total;
end;
$$;

revoke all on function public.record_referral(uuid, text) from public, anon, authenticated;
revoke all on function public.record_affiliate_commission(uuid, text, smallint, integer, integer) from public, anon, authenticated;
revoke all on function public.void_affiliate_commission(text) from public, anon, authenticated;
revoke all on function public.request_affiliate_payout(uuid, integer, integer) from public, anon, authenticated;

grant execute on function public.record_referral(uuid, text) to service_role;
grant execute on function public.record_affiliate_commission(uuid, text, smallint, integer, integer) to service_role;
grant execute on function public.void_affiliate_commission(text) to service_role;
grant execute on function public.request_affiliate_payout(uuid, integer, integer) to service_role;
