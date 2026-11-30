-- FIX50: RLS-policies in public gelden voor authenticated, niet voor public.
--
-- De policies stonden op rol public. Dat was verdedigbaar zolang RLS de enige
-- barrière was, maar met de grants van de vorige migraties is het nu een
-- dubbele bedoeling: anon mag nergens bij en de policy hoeft dat dus niet meer
-- te suggereren. Deze migratie zet elk policy dat nu op public staat over naar
-- authenticated.
--
-- De diagnose-kennistabellen (diagnosis_categories, diagnosis_entries,
-- diagnosis_keywords) en maintenance_items blijven leesbaar, maar alleen voor
-- ingelogde gebruikers. De app toont niets zonder sessie (de navigatie
-- toont het loginscherm tot er een sessie is), dus publiek lezen had geen
-- gebruiker. De app_settings-tabel idem: een globale instelling die de app
-- pas leest nadat er is ingelogd.
--
-- De voorwaarden (auth.uid() = user_id, active, auth.role() = 'authenticated')
-- blijven staan; ze zijn nu redundant maar onschadelijk en houden een tweede
-- verdedigingslinie.

do $$
declare
  p record;
begin
  for p in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and roles::text like '%public%'
  loop
    execute format(
      'alter policy %I on %I.%I to authenticated',
      p.policyname, p.schemaname, p.tablename
    );
  end loop;
end $$;
