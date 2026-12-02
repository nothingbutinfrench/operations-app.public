-- Compressor Room Logs. Apply this migration in the Supabase SQL Editor.
-- Authenticated staff may read logs and insert records. Log data has no update/delete policy.

create table if not exists public.compressor_room_log_entries (
  id uuid primary key default gen_random_uuid(),
  log_date date not null,
  shift text not null check (shift in ('6 AM', '2 PM', '10 PM')),
  employee_initials text not null check (length(trim(employee_initials)) > 0),
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.compressor_room_log_measurements (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.compressor_room_log_entries(id) on delete cascade,
  field_id text not null,
  display_label text not null,
  numeric_value numeric,
  status_value text,
  constraint compressor_measurement_one_value check (num_nonnulls(numeric_value, status_value) = 1),
  constraint compressor_measurement_status_color check (status_value is null or status_value in ('Green', 'Blue', 'Red', 'Yellow')),
  constraint compressor_measurement_value_kind check (
    (field_id like '%\_status' escape '\' and status_value is not null)
    or (field_id not like '%\_status' escape '\' and numeric_value is not null)
  ),
  constraint compressor_measurement_unique_field unique (entry_id, field_id)
);

create table if not exists public.compressor_room_field_orders (
  user_id uuid primary key references auth.users(id) on delete cascade,
  field_order jsonb not null check (jsonb_typeof(field_order) = 'array'),
  updated_at timestamptz not null default now()
);

create index if not exists compressor_room_entries_date_created_idx
  on public.compressor_room_log_entries (log_date desc, created_at desc);
create index if not exists compressor_room_measurements_entry_idx
  on public.compressor_room_log_measurements (entry_id);

alter table public.compressor_room_log_entries enable row level security;
alter table public.compressor_room_log_measurements enable row level security;
alter table public.compressor_room_field_orders enable row level security;

drop policy if exists compressor_entries_authenticated_read on public.compressor_room_log_entries;
create policy compressor_entries_authenticated_read on public.compressor_room_log_entries
  for select to authenticated using (auth.uid() is not null);
drop policy if exists compressor_entries_authenticated_insert on public.compressor_room_log_entries;
create policy compressor_entries_authenticated_insert on public.compressor_room_log_entries
  for insert to authenticated with check (created_by = auth.uid());

drop policy if exists compressor_measurements_authenticated_read on public.compressor_room_log_measurements;
create policy compressor_measurements_authenticated_read on public.compressor_room_log_measurements
  for select to authenticated using (auth.uid() is not null);
drop policy if exists compressor_measurements_owner_insert on public.compressor_room_log_measurements;
create policy compressor_measurements_owner_insert on public.compressor_room_log_measurements
  for insert to authenticated with check (
    exists (
      select 1 from public.compressor_room_log_entries entry
      where entry.id = entry_id and entry.created_by = auth.uid()
    )
  );

drop policy if exists compressor_orders_owner_read on public.compressor_room_field_orders;
create policy compressor_orders_owner_read on public.compressor_room_field_orders
  for select to authenticated using (user_id = auth.uid());
drop policy if exists compressor_orders_owner_insert on public.compressor_room_field_orders;
create policy compressor_orders_owner_insert on public.compressor_room_field_orders
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists compressor_orders_owner_update on public.compressor_room_field_orders;
create policy compressor_orders_owner_update on public.compressor_room_field_orders
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.compressor_room_log_entries from anon, public;
revoke all on public.compressor_room_log_measurements from anon, public;
revoke all on public.compressor_room_field_orders from anon, public;
grant select, insert on public.compressor_room_log_entries to authenticated;
grant select, insert on public.compressor_room_log_measurements to authenticated;
grant select, insert, update on public.compressor_room_field_orders to authenticated;

create or replace function public.compressor_room_log_schema_version()
returns integer
language sql
stable
security invoker
set search_path = ''
as $$ select 1 $$;

create or replace function public.create_compressor_room_log(
  p_log_date date,
  p_shift text,
  p_employee_initials text,
  p_measurements jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  new_entry_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if p_log_date is null or p_shift not in ('6 AM', '2 PM', '10 PM') or length(trim(coalesce(p_employee_initials, ''))) = 0 then
    raise exception 'Date, shift, and employee initials are required';
  end if;
  if jsonb_typeof(p_measurements) <> 'array' or jsonb_array_length(p_measurements) = 0 then
    raise exception 'At least one measurement is required';
  end if;

  insert into public.compressor_room_log_entries (log_date, shift, employee_initials, created_by)
  values (p_log_date, p_shift, trim(p_employee_initials), auth.uid())
  returning id into new_entry_id;

  insert into public.compressor_room_log_measurements
    (entry_id, field_id, display_label, numeric_value, status_value)
  select
    new_entry_id,
    item.field_id,
    item.display_label,
    item.numeric_value,
    item.status_value
  from jsonb_to_recordset(p_measurements) as item(
    field_id text,
    display_label text,
    numeric_value numeric,
    status_value text
  );

  if not found then
    raise exception 'At least one measurement is required';
  end if;
  return new_entry_id;
end;
$$;

revoke all on function public.compressor_room_log_schema_version() from public, anon;
grant execute on function public.compressor_room_log_schema_version() to authenticated;
revoke all on function public.create_compressor_room_log(date, text, text, jsonb) from public, anon;
grant execute on function public.create_compressor_room_log(date, text, text, jsonb) to authenticated;
