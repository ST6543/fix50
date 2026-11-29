-- FIX50: anon krijgt nergens in public toegang tot data.
--
-- Supabase geeft nieuwe tabellen standaard alle rechten aan anon. Tot nu toe was
-- RLS de enige barrière, en de policies staan op rol public: anon had dus in
-- principe het recht om te schrijven en moest alleen door een policy worden
-- tegengehouden. Eén policy met een te ruime check en het gat stond open.
--
-- De app leest nooit zonder sessie (de navigatie toont het loginscherm tot er
-- een sessie is), dus anon heeft op geen enkele tabel iets te zoeken.
--
-- Deze migratie trekt de rechten in op elke tabel die nu bestaat en zet de
-- default privileges uit, zodat een volgende migratie het gat niet opnieuw
-- opent. RLS en de rechten van authenticated blijven ongewijzigd.

do $$
declare
  t record;
begin
  for t in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
    order by c.relname
  loop
    execute format('revoke all on table public.%I from anon', t.relname);
  end loop;
end $$;

revoke all on all sequences in schema public from anon;

-- Nieuwe tabellen en sequences niet stilzwijgend voor anon openzetten.
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
