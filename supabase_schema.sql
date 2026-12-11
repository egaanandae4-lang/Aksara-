-- AKSARA: Supabase database
-- Jalankan seluruh SQL ini di Supabase Dashboard > SQL Editor.

create table if not exists public.app_data (
  user_id uuid not null references auth.users(id) on delete cascade,
  data_key text not null,
  data_value jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, data_key)
);

alter table public.app_data enable row level security;

drop policy if exists "Users can read their own app data" on public.app_data;
create policy "Users can read their own app data"
on public.app_data for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "Users can insert their own app data" on public.app_data;
create policy "Users can insert their own app data"
on public.app_data for insert
to authenticated
with check (auth.uid() = user_id);

drop policy if exists "Users can update their own app data" on public.app_data;
create policy "Users can update their own app data"
on public.app_data for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own app data" on public.app_data;
create policy "Users can delete their own app data"
on public.app_data for delete
to authenticated
using (auth.uid() = user_id);

create index if not exists app_data_user_id_idx on public.app_data(user_id);
