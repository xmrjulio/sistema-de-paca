-- Pacas Store: sincronización privada por usuario.
-- Ejecuta este archivo completo en Supabase > SQL Editor.
create table if not exists public.business_records (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  record_type text not null check (record_type in ('sale','payment','inventory')),
  payload jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.business_records enable row level security;

drop policy if exists "Users can read their own business records" on public.business_records;
create policy "Users can read their own business records"
on public.business_records for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "Users can insert their own business records" on public.business_records;
create policy "Users can insert their own business records"
on public.business_records for insert
to authenticated
with check (auth.uid() = user_id);

drop policy if exists "Users can update their own business records" on public.business_records;
create policy "Users can update their own business records"
on public.business_records for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own business records" on public.business_records;
create policy "Users can delete their own business records"
on public.business_records for delete
to authenticated
using (auth.uid() = user_id);

create index if not exists business_records_user_type_idx
on public.business_records(user_id, record_type);
