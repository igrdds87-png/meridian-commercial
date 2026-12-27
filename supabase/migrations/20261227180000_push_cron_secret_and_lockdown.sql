-- Segredo do agendador no cofre; send-web-push só responde a quem o conhece.
do $$
begin
  if not exists (select 1 from vault.decrypted_secrets where name = 'push_cron_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'push_cron_secret', 'Autoriza o agendador a chamar send-web-push');
  end if;
end $$;

create or replace function public.check_push_cron_secret(s text)
returns boolean language sql security definer set search_path = '' as $$
  select coalesce(s <> '' and exists (
    select 1 from vault.decrypted_secrets where name = 'push_cron_secret' and decrypted_secret = s
  ), false);
$$;
revoke all on function public.check_push_cron_secret(text) from public, anon, authenticated;
grant execute on function public.check_push_cron_secret(text) to service_role;

select cron.unschedule('meridian-web-push-every-minute');
select cron.schedule('meridian-web-push-every-minute', '* * * * *', $cmd$
  select net.http_post(
    url := 'https://ssaftopwmpdyvqirrlir.supabase.co/functions/v1/send-web-push',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name = 'push_cron_secret')),
    body := '{}'::jsonb);
$cmd$);

revoke all on public.meridian_user_state, public.push_subscriptions, public.llm_usage from anon;
revoke truncate, references, trigger on public.meridian_user_state, public.push_subscriptions, public.llm_usage from authenticated;
