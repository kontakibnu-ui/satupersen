-- Dompet, kategori sendiri, budget per kategori, target tabungan, and transaksi
-- rutin (PRD.md EXP-12 to EXP-16), approved by the user on 2026-12-21. The plan
-- limits were decided on 2026-11-12 and live in src/config/plans.ts: free has 3
-- active wallets, 1 active savings goal, and 3 active recurring rules; custom
-- categories and category budgets are premium. The database repeats them,
-- because a signed in user can call PostgREST directly (PRD.md §7).

-- Shared limit --------------------------------------------------------------------
-- Arguments: the free limit, and the column that is null while a row is active.
-- Premium has no limit on screen; 200 is only a safety net. Like the habit
-- limit, an account whose premium ended keeps what it already has (SUB-3).
create function public.enforce_money_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_plan text;
  active_count integer;
  allowed integer;
begin
  if (to_jsonb(new) ->> tg_argv[1]) is not null then
    return new;
  end if;

  -- Two requests at once must not both see room for the last slot.
  perform pg_advisory_xact_lock(hashtextextended(tg_table_name || ':' || new.user_id::text, 0));

  select plan into owner_plan from public.profiles where id = new.user_id;
  allowed := case when owner_plan = 'premium' then 200 else tg_argv[0]::integer end;

  execute format(
    'select count(*) from public.%I where user_id = $1 and %I is null and id <> $2',
    tg_table_name,
    tg_argv[1]
  )
  into active_count
  using new.user_id, new.id;

  if active_count >= allowed then
    raise exception 'money_limit_reached';
  end if;

  return new;
end;
$$;

-- wallets (EXP-12) ----------------------------------------------------------------
create table public.wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 30),
  -- What was in it when the user started recording; entries are added on top.
  opening_balance integer not null default 0 check (opening_balance between -1000000000 and 1000000000),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, user_id)
);

create unique index wallets_active_name on public.wallets (user_id, lower(name)) where archived_at is null;

create trigger wallets_enforce_limit
  before insert or update of archived_at on public.wallets
  for each row execute function public.enforce_money_limit('3', 'archived_at');

-- Moving money between two own wallets is neither income nor spending.
create table public.wallet_transfers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  from_wallet uuid not null,
  to_wallet uuid not null,
  amount integer not null check (amount between 1 and 1000000000),
  date date not null,
  created_at timestamptz not null default now(),
  check (from_wallet <> to_wallet),
  foreign key (from_wallet, user_id) references public.wallets (id, user_id) on delete cascade,
  foreign key (to_wallet, user_id) references public.wallets (id, user_id) on delete cascade
);

create index wallet_transfers_user on public.wallet_transfers (user_id, date desc);
create index wallet_transfers_from on public.wallet_transfers (from_wallet);
create index wallet_transfers_to on public.wallet_transfers (to_wallet);

-- money_categories (EXP-13) ---------------------------------------------------------
-- `expenses.category` holds 'custom:' and the id, so renaming one renames it
-- everywhere and archiving one keeps the name on old entries.
create table public.money_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (type in ('expense', 'income')),
  name text not null check (char_length(btrim(name)) between 1 and 30),
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index money_categories_active_name
  on public.money_categories (user_id, type, lower(name)) where archived_at is null;

create function public.enforce_custom_category_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  active_count integer;
begin
  if new.archived_at is not null then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('money_categories:' || new.user_id::text, 0));

  if not exists (select 1 from public.profiles where id = new.user_id and plan = 'premium') then
    raise exception 'category_premium_only';
  end if;

  select count(*) into active_count
  from public.money_categories
  where user_id = new.user_id and archived_at is null and id <> new.id;

  if active_count >= 30 then
    raise exception 'category_limit_reached';
  end if;

  return new;
end;
$$;

-- Renaming stays possible after premium ended; adding and restoring do not.
create trigger money_categories_rules
  before insert or update of archived_at on public.money_categories
  for each row execute function public.enforce_custom_category_rules();

-- An entry or a recurring rule may only carry a custom category of its own user
-- and its own type, and only a premium account may choose one. A row that
-- already has it keeps it, and a recurring rule keeps writing it
-- (`satupersen.recurring_write`), so nothing breaks when premium ends (SUB-3).
create function public.guard_custom_category()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  found_category public.money_categories;
begin
  if new.category not like 'custom:%' then
    return new;
  end if;

  if tg_op = 'UPDATE' and new.category = old.category and new.type = old.type and new.user_id = old.user_id then
    return new;
  end if;

  select * into found_category
  from public.money_categories c
  where 'custom:' || c.id::text = new.category and c.user_id = new.user_id and c.type = new.type;

  if found_category.id is null then
    raise exception 'category_unknown';
  end if;

  if coalesce(current_setting('satupersen.recurring_write', true), '') = 'on' then
    return new;
  end if;

  if found_category.archived_at is not null then
    raise exception 'category_unknown';
  end if;

  if not exists (select 1 from public.profiles where id = new.user_id and plan = 'premium') then
    raise exception 'category_premium_only';
  end if;

  return new;
end;
$$;

create trigger expenses_guard_custom_category
  before insert or update on public.expenses
  for each row execute function public.guard_custom_category();

-- category_budgets (EXP-14) ----------------------------------------------------------
-- Like `budgets`: the amount set for a month applies until a later month sets
-- another. Written only by the server after it checked the plan.
create table public.category_budgets (
  user_id uuid not null references auth.users (id) on delete cascade,
  month date not null check (date_trunc('month', month)::date = month),
  category text not null check (char_length(category) between 1 and 60),
  amount integer not null check (amount between 1 and 1000000000),
  primary key (user_id, category, month)
);

-- savings_goals (EXP-15) --------------------------------------------------------------
-- Money set aside is still the user's, so it never enters `expenses` and never
-- changes what is left of the month.
create table public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  target_amount integer not null check (target_amount between 1 and 1000000000),
  target_date date,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, user_id)
);

create trigger savings_goals_enforce_limit
  before insert or update of archived_at on public.savings_goals
  for each row execute function public.enforce_money_limit('1', 'archived_at');

-- Money put in is positive, money taken back out negative.
create table public.savings_moves (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  amount integer not null check (amount <> 0 and amount between -1000000000 and 1000000000),
  created_at timestamptz not null default now(),
  foreign key (goal_id, user_id) references public.savings_goals (id, user_id) on delete cascade
);

create index savings_moves_goal on public.savings_moves (goal_id, date desc);

-- recurring_rules (EXP-16) ------------------------------------------------------------
create table public.recurring_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (type in ('expense', 'income')),
  amount integer not null check (amount between 1 and 1000000000),
  category text not null check (char_length(category) between 1 and 60),
  note text check (note is null or char_length(note) between 1 and 200),
  wallet_id uuid,
  frequency text not null check (frequency in ('weekly', 'monthly')),
  -- Monthly: the day of the month, 31 meaning the last day of a shorter month.
  -- Weekly: the ISO weekday, 1 Monday to 7 Sunday.
  anchor_day smallint not null check (anchor_day between 1 and 31),
  next_date date not null,
  ends_on date,
  paused_at timestamptz,
  created_at timestamptz not null default now(),
  check (frequency <> 'weekly' or anchor_day <= 7),
  check (category not in ('dipinjamkan', 'bayar_hutang', 'pinjaman', 'pinjaman_kembali')),
  unique (id, user_id),
  foreign key (wallet_id, user_id) references public.wallets (id, user_id)
);

create index recurring_rules_due on public.recurring_rules (next_date) where paused_at is null;
create index recurring_rules_user on public.recurring_rules (user_id);

create trigger recurring_rules_enforce_limit
  before insert or update of paused_at on public.recurring_rules
  for each row execute function public.enforce_money_limit('3', 'paused_at');

create trigger recurring_rules_guard_custom_category
  before insert or update on public.recurring_rules
  for each row execute function public.guard_custom_category();

-- expenses: which wallet, and which rule wrote it ----------------------------------------
-- A wallet is archived, never deleted, so the first key has no delete rule: a
-- `set null` would rewrite loan rows during an account deletion, which the loan
-- guard refuses.
alter table public.expenses
  add column wallet_id uuid,
  add column recurring_id uuid,
  add foreign key (wallet_id, user_id) references public.wallets (id, user_id),
  add foreign key (recurring_id, user_id) references public.recurring_rules (id, user_id) on delete set null (recurring_id);

create index expenses_wallet on public.expenses (wallet_id) where wallet_id is not null;
-- One entry per rule per day, however often the tick runs.
create unique index expenses_recurring_once on public.expenses (recurring_id, date) where recurring_id is not null;

-- Privileges and policies ---------------------------------------------------------------
alter table public.wallets enable row level security;
alter table public.wallet_transfers enable row level security;
alter table public.money_categories enable row level security;
alter table public.category_budgets enable row level security;
alter table public.savings_goals enable row level security;
alter table public.savings_moves enable row level security;
alter table public.recurring_rules enable row level security;

revoke all on public.wallets, public.wallet_transfers, public.money_categories, public.category_budgets,
  public.savings_goals, public.savings_moves, public.recurring_rules from anon, authenticated;

grant select on public.wallets, public.wallet_transfers, public.money_categories, public.category_budgets,
  public.savings_goals, public.savings_moves, public.recurring_rules to authenticated;
grant insert (user_id, name, opening_balance) on public.wallets to authenticated;
grant update (name, opening_balance, archived_at) on public.wallets to authenticated;
grant insert (user_id, from_wallet, to_wallet, amount, date) on public.wallet_transfers to authenticated;
grant delete on public.wallet_transfers to authenticated;
grant insert (user_id, type, name) on public.money_categories to authenticated;
grant update (name, archived_at) on public.money_categories to authenticated;
grant insert (user_id, name, target_amount, target_date) on public.savings_goals to authenticated;
grant update (name, target_amount, target_date, archived_at) on public.savings_goals to authenticated;
grant delete on public.savings_goals to authenticated;
grant insert (user_id, type, amount, category, note, wallet_id, frequency, anchor_day, next_date, ends_on)
  on public.recurring_rules to authenticated;
grant update (amount, category, note, wallet_id, frequency, anchor_day, next_date, ends_on, paused_at)
  on public.recurring_rules to authenticated;
grant delete on public.recurring_rules to authenticated;

grant select, insert, update, delete on public.wallets, public.wallet_transfers, public.money_categories,
  public.category_budgets, public.savings_goals, public.savings_moves, public.recurring_rules to service_role;

create policy wallets_owner on public.wallets
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy wallet_transfers_owner on public.wallet_transfers
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy money_categories_owner on public.money_categories
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy category_budgets_owner_select on public.category_budgets
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy savings_goals_owner on public.savings_goals
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy savings_moves_owner_select on public.savings_moves
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy recurring_rules_owner on public.recurring_rules
  for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Balances --------------------------------------------------------------------------------
-- What each wallet of the signed in user holds now: the opening balance, its
-- entries, and its transfers. Runs with the caller's rights, so row level
-- security applies; summing here spares the screen from reading every entry.
create function public.wallet_balances()
returns table (wallet_id uuid, balance bigint)
language sql
stable
set search_path = ''
as $$
  select
    w.id,
    w.opening_balance::bigint
      + coalesce((
          select sum(case when e.type = 'income' then e.amount else -e.amount end)
          from public.expenses e
          where e.wallet_id = w.id
        ), 0)
      + coalesce((select sum(t.amount) from public.wallet_transfers t where t.to_wallet = w.id), 0)
      - coalesce((select sum(t.amount) from public.wallet_transfers t where t.from_wallet = w.id), 0)
  from public.wallets w
  where w.user_id = (select auth.uid());
$$;

-- Savings moves ------------------------------------------------------------------------------
-- Through functions, so what was set aside can never drop below zero.
create function public.add_savings_move(p_user uuid, p_goal uuid, p_amount integer, p_date date)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  saved bigint;
  move uuid;
begin
  perform 1 from public.savings_goals where id = p_goal and user_id = p_user and archived_at is null for update;

  if not found then
    raise exception 'savings_missing';
  end if;

  select coalesce(sum(amount), 0) into saved from public.savings_moves where goal_id = p_goal;

  if saved + p_amount < 0 then
    raise exception 'savings_below_zero';
  end if;

  insert into public.savings_moves (goal_id, user_id, date, amount)
  values (p_goal, p_user, p_date, p_amount)
  returning id into move;

  return move;
end;
$$;

create function public.delete_savings_move(p_user uuid, p_move uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  owner_goal uuid;
  move_amount integer;
  saved bigint;
begin
  select goal_id, amount into owner_goal, move_amount
  from public.savings_moves where id = p_move and user_id = p_user;

  if owner_goal is null then
    raise exception 'savings_missing';
  end if;

  perform 1 from public.savings_goals where id = owner_goal for update;
  select coalesce(sum(amount), 0) into saved from public.savings_moves where goal_id = owner_goal;

  if saved - move_amount < 0 then
    raise exception 'savings_below_zero';
  end if;

  delete from public.savings_moves where id = p_move;
end;
$$;

-- Recurring entries ---------------------------------------------------------------------------
create function public.next_recurring_date(p_frequency text, p_anchor smallint, p_from date)
returns date
language sql
immutable
set search_path = ''
as $$
  select case
    when p_frequency = 'weekly' then p_from + 7
    else (
      select m.first_day + least(p_anchor, extract(day from m.first_day + interval '1 month' - interval '1 day')::integer) - 1
      from (select (date_trunc('month', p_from) + interval '1 month')::date as first_day) m
    )
  end;
$$;

-- Writes every entry that is due by the user's own calendar and moves each rule
-- on. Called by the tick for everyone and right after a rule is saved for its
-- owner. Safe to repeat and to overlap: a rule is locked while it is worked on,
-- and one entry per rule per day is unique. After an outage it catches up, at
-- most 60 entries per rule per call. One rule that fails never stops the others.
create function public.run_recurring_entries(p_now timestamptz, p_user uuid default null)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  rule record;
  local_today date;
  due date;
  steps integer;
  inserted integer;
  written integer := 0;
begin
  perform set_config('satupersen.recurring_write', 'on', true);

  for rule in
    select r.*, p.timezone
    from public.recurring_rules r
    join public.profiles p on p.id = r.user_id
    where r.paused_at is null
      and (p_user is null or r.user_id = p_user)
      -- No time zone is further ahead; the exact day is checked per rule below.
      and r.next_date <= ((p_now at time zone 'UTC') + interval '14 hours')::date
    order by r.next_date
    limit 2000
    for update of r skip locked
  loop
    begin
      begin
        local_today := (p_now at time zone rule.timezone)::date;
      exception when others then
        -- A time zone name the database does not know must not stop the rule.
        local_today := (p_now at time zone 'Asia/Jakarta')::date;
      end;

      due := rule.next_date;
      steps := 0;

      while due <= local_today and steps < 60 and (rule.ends_on is null or due <= rule.ends_on) loop
        insert into public.expenses (user_id, date, type, amount, category, note, wallet_id, recurring_id)
        values (rule.user_id, due, rule.type, rule.amount, rule.category, rule.note, rule.wallet_id, rule.id)
        on conflict (recurring_id, date) where recurring_id is not null do nothing;

        get diagnostics inserted = row_count;
        written := written + inserted;
        steps := steps + 1;
        due := public.next_recurring_date(rule.frequency, rule.anchor_day, due);
      end loop;

      if due <> rule.next_date or (rule.ends_on is not null and due > rule.ends_on) then
        update public.recurring_rules
        set next_date = due,
            -- A finished rule stops taking a slot.
            paused_at = case when rule.ends_on is not null and due > rule.ends_on then p_now end
        where id = rule.id;
      end if;
    exception when others then
      raise warning 'recurring rule % failed: %', rule.id, sqlstate;
    end;
  end loop;

  perform set_config('satupersen.recurring_write', 'off', true);
  return written;
end;
$$;

-- Hutang & piutang can now name the wallet the money left or entered ---------------------------
-- Recreated with one more argument. It has a default, so the version of the app
-- that is live while this migration runs keeps working.
drop function public.create_debt(uuid, text, text, integer, date, date, text, boolean);
drop function public.add_debt_payment(uuid, uuid, integer, date, boolean);

create function public.create_debt(
  p_user uuid,
  p_direction text,
  p_person text,
  p_amount integer,
  p_date date,
  p_due date,
  p_note text,
  p_record boolean,
  p_wallet uuid default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  owner_plan text;
  open_count integer;
  entry record;
  cash uuid;
  debt uuid;
begin
  select plan into owner_plan from public.profiles where id = p_user;

  if owner_plan is distinct from 'premium' then
    raise exception 'debt_premium_only';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('debts:' || p_user::text, 0));

  select count(*) into open_count from public.debts where user_id = p_user and settled_on is null;

  if open_count >= 200 then
    raise exception 'debt_limit_reached';
  end if;

  if p_record then
    select * into entry from public.debt_cash_entry(p_direction, 'loan');
    perform set_config('satupersen.debt_write', 'on', true);

    insert into public.expenses (user_id, date, type, amount, category, wallet_id)
    values (p_user, p_date, entry.entry_type, p_amount, entry.entry_category, p_wallet)
    returning id into cash;

    perform set_config('satupersen.debt_write', 'off', true);
  end if;

  insert into public.debts (user_id, direction, person_name, amount, date, due_date, note, expense_id)
  values (p_user, p_direction, p_person, p_amount, p_date, p_due, p_note, cash)
  returning id into debt;

  return debt;
end;
$$;

create function public.add_debt_payment(
  p_user uuid,
  p_debt uuid,
  p_amount integer,
  p_date date,
  p_record boolean,
  p_wallet uuid default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  current_debt public.debts;
  paid integer;
  entry record;
  cash uuid;
  payment uuid;
begin
  select * into current_debt from public.debts where id = p_debt and user_id = p_user for update;

  if current_debt.id is null then
    raise exception 'debt_missing';
  end if;

  if p_date < current_debt.date then
    raise exception 'debt_payment_before_date';
  end if;

  select coalesce(sum(amount), 0) into paid from public.debt_payments where debt_id = p_debt;

  if p_amount < 1 or paid + p_amount > current_debt.amount then
    raise exception 'debt_payment_too_much';
  end if;

  if p_record then
    select * into entry from public.debt_cash_entry(current_debt.direction, 'payment');
    perform set_config('satupersen.debt_write', 'on', true);

    insert into public.expenses (user_id, date, type, amount, category, wallet_id)
    values (p_user, p_date, entry.entry_type, p_amount, entry.entry_category, p_wallet)
    returning id into cash;

    perform set_config('satupersen.debt_write', 'off', true);
  end if;

  insert into public.debt_payments (debt_id, user_id, date, amount, expense_id)
  values (p_debt, p_user, p_date, p_amount, cash)
  returning id into payment;

  perform public.refresh_debt_settled(p_debt);

  return payment;
end;
$$;

-- Who may run what --------------------------------------------------------------------------------
revoke all on function public.enforce_money_limit() from public, anon, authenticated;
revoke all on function public.enforce_custom_category_rules() from public, anon, authenticated;
revoke all on function public.guard_custom_category() from public, anon, authenticated;
revoke all on function public.wallet_balances() from public, anon;
revoke all on function public.add_savings_move(uuid, uuid, integer, date) from public, anon, authenticated;
revoke all on function public.delete_savings_move(uuid, uuid) from public, anon, authenticated;
revoke all on function public.next_recurring_date(text, smallint, date) from public, anon, authenticated;
revoke all on function public.run_recurring_entries(timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.create_debt(uuid, text, text, integer, date, date, text, boolean, uuid) from public, anon, authenticated;
revoke all on function public.add_debt_payment(uuid, uuid, integer, date, boolean, uuid) from public, anon, authenticated;
grant execute on function public.wallet_balances() to authenticated;
grant execute on function public.add_savings_move(uuid, uuid, integer, date) to service_role;
grant execute on function public.delete_savings_move(uuid, uuid) to service_role;
grant execute on function public.next_recurring_date(text, smallint, date) to service_role;
grant execute on function public.run_recurring_entries(timestamptz, uuid) to service_role;
grant execute on function public.create_debt(uuid, text, text, integer, date, date, text, boolean, uuid) to service_role;
grant execute on function public.add_debt_payment(uuid, uuid, integer, date, boolean, uuid) to service_role;
