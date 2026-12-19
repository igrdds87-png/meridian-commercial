-- Contador diário de pedidos à IA por usuário (limite aplicado pela função meridian-llm).
create table if not exists public.llm_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  count integer not null default 0,
  primary key (user_id, day)
);

alter table public.llm_usage enable row level security;
-- Sem políticas: ninguém lê ou escreve pelo app. Só a função (service role) mexe.

-- Soma 1 ao contador do dia e devolve o total. Devolve NULL se o limite já foi atingido.
create or replace function public.llm_usage_bump(p_user uuid, p_day date, p_max integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  insert into public.llm_usage (user_id, day, count)
  values (p_user, p_day, 1)
  on conflict (user_id, day)
  do update set count = public.llm_usage.count + 1
  where public.llm_usage.count < p_max
  returning count into v_count;
  return v_count;
end;
$$;

revoke all on function public.llm_usage_bump(uuid, date, integer) from public, anon, authenticated;
grant execute on function public.llm_usage_bump(uuid, date, integer) to service_role;
