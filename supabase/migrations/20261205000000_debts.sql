-- Hutang & piutang (PRD.md EXP-11), approved by the user on 2026-12-03: money
-- someone borrowed from the user ("lent", piutang) and money the user borrowed
-- ("borrowed", hutang), paid back in parts. A debt and each payment can write
-- an ordinary row of `expenses`, so the cash book, the month's totals, the money
-- analysis, and the finance score follow (the user's decision).
--
-- The user may only read these tables. Every write goes through one of the
-- functions below, called by the server with the service role after it checked
-- the input and the owner, so a debt, its payments, and their cash book rows
-- always change together. What is still owed is never stored: it is the amount
-- minus the payments (src/lib/debts.ts counts the same way).

-- debts ------------------------------------------------------------------------
create table public.debts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  direction text not null check (direction in ('lent', 'borrowed')),
  person_name text not null check (char_length(person_name) between 1 and 60),
  amount integer not null check (amount between 1 and 1000000000),
  date date not null,
  due_date date check (due_date is null or due_date >= date),
  note text check (note is null or char_length(note) between 1 and 200),
  -- The day of the last payment once nothing is left; kept by the functions below.
  settled_on date,
  -- The cash book row of the loan itself; null when the user chose not to record it.
  expense_id uuid references public.expenses (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);

create index debts_user_open on public.debts (user_id) where settled_on is null;
create index debts_expense on public.debts (expense_id) where expense_id is not null;

-- debt_payments ----------------------------------------------------------------
create table public.debt_payments (
  id uuid primary key default gen_random_uuid(),
  debt_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  date date not null,
  amount integer not null check (amount > 0),
  expense_id uuid references public.expenses (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (debt_id, user_id) references public.debts (id, user_id) on delete cascade
);

create index debt_payments_debt on public.debt_payments (debt_id);
create index debt_payments_expense on public.debt_payments (expense_id) where expense_id is not null;

-- Privileges and policies --------------------------------------------------------
alter table public.debts enable row level security;
alter table public.debt_payments enable row level security;

revoke all on public.debts, public.debt_payments from anon, authenticated;
grant select on public.debts, public.debt_payments to authenticated;
grant select, insert, update, delete on public.debts, public.debt_payments to service_role;

create policy debts_owner_select on public.debts
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy debt_payments_owner_select on public.debt_payments
  for select to authenticated
  using (user_id = (select auth.uid()));

-- The four loan categories of `expenses` ---------------------------------------
-- 'dipinjamkan' and 'bayar_hutang' are money out, 'pinjaman' and
-- 'pinjaman_kembali' money in. Only the functions below may write a row with
-- one of them, or change such a row: they set `satupersen.debt_write` for their
-- own transaction. Everything else (the user's session, a screenshot, a
-- statement) is refused, so the cash book never holds a loan row without its
-- debt. Deleting is not guarded, because an account deletion cascades through
-- `expenses`; a loan row deleted on its own only leaves the debt unrecorded.
-- No table is read here, so the cascade never needs more rights.
create function public.guard_loan_expense()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('satupersen.debt_write', true), '') = 'on' then
    return new;
  end if;

  if new.category in ('dipinjamkan', 'bayar_hutang', 'pinjaman', 'pinjaman_kembali') then
    raise exception 'loan_category_reserved';
  end if;

  if tg_op = 'UPDATE' and old.category in ('dipinjamkan', 'bayar_hutang', 'pinjaman', 'pinjaman_kembali') then
    raise exception 'loan_category_reserved';
  end if;

  return new;
end;
$$;

create trigger expenses_guard_loan
  before insert or update on public.expenses
  for each row execute function public.guard_loan_expense();

-- Internal helpers --------------------------------------------------------------

-- The cash book row of a debt event: lending is money out, borrowing money in,
-- and a payment goes the other way (src/lib/debts.ts cashEntryFor).
create function public.debt_cash_entry(p_direction text, p_event text, out entry_type text, out entry_category text)
language sql
immutable
set search_path = ''
as $$
  select
    case when (p_direction = 'lent') = (p_event = 'loan') then 'expense' else 'income' end,
    case
      when p_direction = 'lent' and p_event = 'loan' then 'dipinjamkan'
      when p_direction = 'lent' then 'pinjaman_kembali'
      when p_event = 'loan' then 'pinjaman'
      else 'bayar_hutang'
    end;
$$;

-- Writes the settled day of one debt from its payments: the last payment's day
-- once they cover the amount, else null.
create function public.refresh_debt_settled(p_debt uuid)
returns void
language sql
set search_path = ''
as $$
  update public.debts d
  set settled_on = (
        select case when coalesce(sum(p.amount), 0) >= d.amount then max(p.date) end
        from public.debt_payments p
        where p.debt_id = d.id
      ),
      updated_at = now()
  where d.id = p_debt;
$$;

revoke all on function public.debt_cash_entry(text, text) from public, anon, authenticated;
revoke all on function public.refresh_debt_settled(uuid) from public, anon, authenticated;
grant execute on function public.debt_cash_entry(text, text) to service_role;
grant execute on function public.refresh_debt_settled(uuid) to service_role;

-- Writes, each in one transaction. Callable only with the service role; the
-- server has validated the values (EXP-11) and passes the user from the session.

-- A new debt. Premium only (SUB-1), and at most 200 open per account; with
-- p_record the loan is also written to the cash book.
create function public.create_debt(
  p_user uuid,
  p_direction text,
  p_person text,
  p_amount integer,
  p_date date,
  p_due date,
  p_note text,
  p_record boolean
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

  -- Two requests at once must not both see room for the last slot.
  perform pg_advisory_xact_lock(hashtextextended('debts:' || p_user::text, 0));

  select count(*) into open_count from public.debts where user_id = p_user and settled_on is null;

  if open_count >= 200 then
    raise exception 'debt_limit_reached';
  end if;

  if p_record then
    select * into entry from public.debt_cash_entry(p_direction, 'loan');
    perform set_config('satupersen.debt_write', 'on', true);

    insert into public.expenses (user_id, date, type, amount, category)
    values (p_user, p_date, entry.entry_type, p_amount, entry.entry_category)
    returning id into cash;

    perform set_config('satupersen.debt_write', 'off', true);
  end if;

  insert into public.debts (user_id, direction, person_name, amount, date, due_date, note, expense_id)
  values (p_user, p_direction, p_person, p_amount, p_date, p_due, p_note, cash)
  returning id into debt;

  return debt;
end;
$$;

-- Edits the name, amount, due day, and note. The amount may not drop below what
-- was already paid; the loan's cash book row follows the new amount.
create function public.update_debt(
  p_user uuid,
  p_debt uuid,
  p_person text,
  p_amount integer,
  p_due date,
  p_note text
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  current_debt public.debts;
  paid integer;
begin
  select * into current_debt from public.debts where id = p_debt and user_id = p_user for update;

  if current_debt.id is null then
    raise exception 'debt_missing';
  end if;

  select coalesce(sum(amount), 0) into paid from public.debt_payments where debt_id = p_debt;

  if p_amount < paid then
    raise exception 'debt_below_paid';
  end if;

  if p_due is not null and p_due < current_debt.date then
    raise exception 'debt_due_before_date';
  end if;

  update public.debts
  set person_name = p_person, amount = p_amount, due_date = p_due, note = p_note, updated_at = now()
  where id = p_debt;

  if current_debt.expense_id is not null and current_debt.amount <> p_amount then
    perform set_config('satupersen.debt_write', 'on', true);
    update public.expenses set amount = p_amount where id = current_debt.expense_id and user_id = p_user;
    perform set_config('satupersen.debt_write', 'off', true);
  end if;

  perform public.refresh_debt_settled(p_debt);
end;
$$;

-- Deletes a debt with its payments and every cash book row they wrote.
create function public.delete_debt(p_user uuid, p_debt uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  cash_rows uuid[];
begin
  select array_remove(
           array_agg(distinct x.expense_id),
           null
         )
  into cash_rows
  from (
    select d.expense_id from public.debts d where d.id = p_debt and d.user_id = p_user
    union all
    select p.expense_id from public.debt_payments p where p.debt_id = p_debt and p.user_id = p_user
  ) x;

  delete from public.debts where id = p_debt and user_id = p_user;

  if not found then
    raise exception 'debt_missing';
  end if;

  delete from public.expenses where user_id = p_user and id = any (coalesce(cash_rows, '{}'));
end;
$$;

-- One payment. Never more than what is left (checked under a lock on the debt,
-- so two payments at once cannot both fit), never before the loan's day. Works
-- after premium ended, so an open debt can still be paid off (SUB-3).
create function public.add_debt_payment(
  p_user uuid,
  p_debt uuid,
  p_amount integer,
  p_date date,
  p_record boolean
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

    insert into public.expenses (user_id, date, type, amount, category)
    values (p_user, p_date, entry.entry_type, p_amount, entry.entry_category)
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

-- Deletes one payment and its cash book row; what is left rises again.
create function public.delete_debt_payment(p_user uuid, p_payment uuid)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  owner_debt uuid;
  cash uuid;
begin
  select debt_id, expense_id into owner_debt, cash
  from public.debt_payments
  where id = p_payment and user_id = p_user;

  if owner_debt is null then
    raise exception 'debt_payment_missing';
  end if;

  perform 1 from public.debts where id = owner_debt for update;

  delete from public.debt_payments where id = p_payment;

  if cash is not null then
    delete from public.expenses where id = cash and user_id = p_user;
  end if;

  perform public.refresh_debt_settled(owner_debt);

  return owner_debt;
end;
$$;

revoke all on function public.create_debt(uuid, text, text, integer, date, date, text, boolean) from public, anon, authenticated;
revoke all on function public.update_debt(uuid, uuid, text, integer, date, text) from public, anon, authenticated;
revoke all on function public.delete_debt(uuid, uuid) from public, anon, authenticated;
revoke all on function public.add_debt_payment(uuid, uuid, integer, date, boolean) from public, anon, authenticated;
revoke all on function public.delete_debt_payment(uuid, uuid) from public, anon, authenticated;
grant execute on function public.create_debt(uuid, text, text, integer, date, date, text, boolean) to service_role;
grant execute on function public.update_debt(uuid, uuid, text, integer, date, text) to service_role;
grant execute on function public.delete_debt(uuid, uuid) to service_role;
grant execute on function public.add_debt_payment(uuid, uuid, integer, date, boolean) to service_role;
grant execute on function public.delete_debt_payment(uuid, uuid) to service_role;
