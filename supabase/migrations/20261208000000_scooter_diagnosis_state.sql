-- FIX50: diagnose-dossier per scooter.
--
-- De chat leidde de checks tot nu toe af uit de laatste acht berichten. Zodra
-- een gesprek langer werd of de gebruiker een nieuw gesprek begon, waren
-- "vonk is er" en "compressie is goed" weer onbekend en vroeg de chat er
-- opnieuw naar. Dit dossier houdt per scooter bij wat bevestigd is, sinds
-- wanneer, of er een startklacht speelde en welke check nog openstaat.
--
-- Alleen de Edge Function (service-role) leest en schrijft dit: de app toont het
-- dossier nog niet, dus authenticated krijgt bewust geen rechten.

create table if not exists public.scooter_diagnosis_state (
  scooter_id uuid primary key references public.scooters (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- { "vonk": { "state": "aanwezig", "at": "2026-12-08T12:00:00.000Z" }, ... }
  findings jsonb not null default '{}'::jsonb,
  start_complaint boolean not null default false,
  next_check text check (next_check is null or char_length(next_check) <= 400),
  updated_at timestamptz not null default now()
);

create index if not exists idx_scooter_diagnosis_state_user
  on public.scooter_diagnosis_state (user_id, updated_at desc);

alter table public.scooter_diagnosis_state enable row level security;

revoke all on table public.scooter_diagnosis_state from anon;
revoke all on table public.scooter_diagnosis_state from authenticated;
grant select, insert, update, delete on table public.scooter_diagnosis_state to service_role;
