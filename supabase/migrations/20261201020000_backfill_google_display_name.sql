-- FIX50: bestaande Google-accounts krijgen alsnog hun echte naam.
--
-- De trigger (20261201010000_google_display_name) regelt dit alleen voor
-- nieuwe accounts. Wie vóór die migratie met Google binnenkwam, heeft nog het
-- deel vóór de @ van het e-mailadres als display_name. Deze migratie zet die
-- om naar de naam uit de Google-metadata.
--
-- De voorwaarde is bewust streng: alleen als de naam nog exact het automatisch
-- gegenereerde deel vóór de @ is. Heeft iemand de naam zelf aangepast, dan
-- blijft die staan — we overschrijven nooit een bewuste keuze.
--
-- Alleen Google-identiteiten: een e-mailaccount waarvan de display_name per
-- toeval gelijk is aan de e-mailprefix blijft ongemoeid.
--
-- Idempotent: na deze update wijkt de naam af van de prefix, dus opnieuw
-- draaien doet niets. updated_at wordt door trg_profiles_updated bijgewerkt.

update public.profiles p
set display_name = coalesce(
      nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(u.raw_user_meta_data ->> 'name'), '')
    )
from auth.users u
where p.user_id = u.id
  and exists (
    select 1
    from auth.identities i
    where i.user_id = u.id
      and i.provider = 'google'
  )
  and (p.display_name is null or btrim(p.display_name) = split_part(u.email, '@', 1))
  and coalesce(
        nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
        nullif(btrim(u.raw_user_meta_data ->> 'name'), '')
      ) is distinct from btrim(p.display_name);
