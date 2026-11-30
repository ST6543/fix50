-- FIX50: foutmonitoring — fouten uit de app landen in public.error_reports.
--
-- De app vangt op veel plekken fouten stil af (offline-wachtrij, PDF-export,
-- AI-verwoording). Dit is het kanaal waarlangs zulke fouten zichtbaar worden
-- zonder dat de gebruiker er iets van merkt.
--
-- Bewust geen leesrechten voor gebruikers: alleen invoegen. Lezen gebeurt via
-- het dashboard of de service-role. Zo kan niemand anders zijn fouten inzien.

create table if not exists public.error_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  screen text not null,
  message text not null,
  context text,
  stack text,
  platform text,
  created_at timestamptz not null default now()
);

create index if not exists error_reports_created_at_idx
  on public.error_reports (created_at desc);

alter table public.error_reports enable row level security;

drop policy if exists "error_reports: eigenaar voegt toe" on public.error_reports;
create policy "error_reports: eigenaar voegt toe"
  on public.error_reports for insert to authenticated
  with check (user_id = auth.uid());

-- Alleen invoegen, niets meer: geen select/update/delete voor de app.
revoke all on table public.error_reports from anon;
revoke all on table public.error_reports from authenticated;
grant insert on table public.error_reports to authenticated;
