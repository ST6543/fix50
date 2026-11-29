-- FIX50: brede standaardgrants op het factuurregister dichtzetten.
--
-- Supabase geeft nieuwe tabellen standaard alle rechten aan anon én
-- authenticated; tot nu toe was RLS de enige barrière. Deze migratie maakt de
-- bedoeling expliciet:
--   * anon krijgt nergens toegang: niet tot de tabellen en niet tot de functie;
--   * authenticated mag alleen SELECT op invoices (de RLS-policy beperkt dat
--     tot de eigen rijen) en EXECUTE op register_invoice.
-- invoice_sequences is uitsluitend bereikbaar via die security-definer-functie,
-- die het nummer atomair uitgeeft; de client heeft er niets te zoeken.

revoke all on table public.invoices from anon;
revoke all on table public.invoice_sequences from anon;

revoke all on table public.invoices from authenticated;
grant select on table public.invoices to authenticated;

revoke all on table public.invoice_sequences from authenticated;

revoke execute on function public.register_invoice(uuid, jsonb, jsonb, timestamptz) from anon;
grant execute on function public.register_invoice(uuid, jsonb, jsonb, timestamptz) to authenticated;
