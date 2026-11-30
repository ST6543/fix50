-- FIX50: nieuwe objecten in public staan niet meer standaard open.
--
-- De rechten op bestaande tabellen zijn per migratie dichtgezet, maar de
-- default privileges van Supabase gaven elk nieuw object nog steeds alle
-- rechten: voor postgres (waar migraties als draaien) kreeg authenticated
-- arwdDxtm op een nieuwe tabel, en voor supabase_admin kregen anon én
-- authenticated alles. Eén nieuwe tabel en het gat stond weer open.
--
-- Vanaf nu krijgt een nieuw object niets: elke migratie die een tabel,
-- sequence of functie toevoegt, moet de rechten expliciet geven. Dat is
-- bewust streng — een vergeten grant valt meteen op in plaats van stil
-- schrijfrechten weg te geven.
--
-- Let op: dit geldt voor objecten die als postgres worden aangemaakt. Wat via
-- het dashboard als supabase_admin wordt aangemaakt, valt onder de defaults
-- van die rol; die proberen we hieronder ook dicht te zetten.

alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on tables from authenticated;

alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke all on sequences from authenticated;

alter default privileges in schema public revoke execute on functions from anon;
alter default privileges in schema public revoke execute on functions from authenticated;

-- Voor functies is dit niet genoeg: PostgreSQL houdt de ingebouwde EXECUTE voor
-- de pseudo-rol PUBLIC vast, ook als die uit de default privileges is gehaald
-- (gecontroleerd met een tijdelijke proeffunctie). Een nieuwe functie moet dus
-- na het aanmaken expliciet `revoke execute on function … from public` krijgen
-- en daarna gericht `grant execute … to authenticated` voor wie hem mag gebruiken.

-- De defaults van supabase_admin (dashboard-objecten). Dit lukt alleen als de
-- migratierol lid is van supabase_admin; anders blijft het bij de waarschuwing
-- hieronder en is "alles via migraties aanmaken" de blijvende regel.
do $$
begin
  execute 'alter default privileges for role supabase_admin in schema public revoke all on tables from anon';
  execute 'alter default privileges for role supabase_admin in schema public revoke all on tables from authenticated';
  execute 'alter default privileges for role supabase_admin in schema public revoke all on sequences from anon';
  execute 'alter default privileges for role supabase_admin in schema public revoke execute on functions from anon';
exception
  when insufficient_privilege then
    raise warning 'Default privileges van supabase_admin konden niet worden aangepast: maak nieuwe objecten via migraties.';
end $$;
