-- FIX50: daglimiet per gebruiker voor de AI-endpoints die credits kosten.
--
-- diagnose-chat en ai-insights tellen hun eigen rijen om de limiet te bewaken.
-- De scan-endpoints (scan-invoice, scan-odometer, plug-photo) schrijven niets
-- weg en hadden daardoor geen teller: een ingelogde gebruiker kon onbeperkt
-- vision-calls doen. Deze tabel is die teller: één rij per gebruiker, per
-- functie, per dag (UTC, zoals current_date).
--
-- Geen enkele policy en geen rechten voor anon/authenticated: alleen de
-- Edge Functions (service-role) tellen en lezen. De app hoeft de teller niet
-- te kennen — die krijgt gewoon 429 met een nette melding.

create table if not exists public.ai_usage_daily (
  user_id uuid not null references auth.users (id) on delete cascade,
  feature text not null,
  day date not null default current_date,
  used integer not null default 0 check (used >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, feature, day)
);

alter table public.ai_usage_daily enable row level security;

revoke all on table public.ai_usage_daily from anon;
revoke all on table public.ai_usage_daily from authenticated;
grant select, insert, update, delete on table public.ai_usage_daily to service_role;

-- Atomisch één call bijboeken. De update is voorwaardelijk op de limiet, dus
-- twee gelijktijdige verzoeken kunnen er samen niet één te veel doorlaten:
-- de tweede wacht op de rij en ziet de opgehoogde stand.
create or replace function public.consume_ai_daily_quota(
  p_user_id uuid,
  p_feature text,
  p_limit integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_used integer;
begin
  if p_user_id is null or p_limit is null or p_limit < 1 then
    return false;
  end if;

  insert into public.ai_usage_daily as u (user_id, feature, day, used)
  values (p_user_id, p_feature, current_date, 1)
  on conflict (user_id, feature, day) do update
    set used = u.used + 1,
        updated_at = now()
    where u.used < p_limit
  returning u.used into v_used;

  -- Geen rij terug = de voorwaarde `u.used < p_limit` was onwaar: limiet op.
  return v_used is not null;
end;
$$;

-- Nieuwe functies erven EXECUTE van PUBLIC; dat hier expliciet dichtzetten.
revoke all on function public.consume_ai_daily_quota(uuid, text, integer) from public;
revoke all on function public.consume_ai_daily_quota(uuid, text, integer) from anon;
revoke all on function public.consume_ai_daily_quota(uuid, text, integer) from authenticated;
grant execute on function public.consume_ai_daily_quota(uuid, text, integer) to service_role;
