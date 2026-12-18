-- Documenta a tabela de sincronização que já existe em produção (criada pelo painel).
-- Idempotente: pode rodar em ambiente novo sem alterar o que já está no ar.
create table if not exists public.meridian_user_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.meridian_user_state enable row level security;

drop policy if exists meridian_user_state_own on public.meridian_user_state;
create policy meridian_user_state_own
  on public.meridian_user_state
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
