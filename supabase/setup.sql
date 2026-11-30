create table if not exists public.user_budget_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  state jsonb not null default '{}'::jsonb check (jsonb_typeof(state) = 'object'),
  updated_at timestamptz not null default now()
);

alter table public.user_budget_data enable row level security;

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.user_budget_data to authenticated;
revoke all on public.user_budget_data from anon;

drop policy if exists "Users can read their own budget data" on public.user_budget_data;
create policy "Users can read their own budget data"
  on public.user_budget_data for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own budget data" on public.user_budget_data;
create policy "Users can create their own budget data"
  on public.user_budget_data for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own budget data" on public.user_budget_data;
create policy "Users can update their own budget data"
  on public.user_budget_data for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own budget data" on public.user_budget_data;
create policy "Users can delete their own budget data"
  on public.user_budget_data for delete
  to authenticated
  using ((select auth.uid()) = user_id);
