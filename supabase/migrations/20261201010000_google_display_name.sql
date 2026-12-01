-- FIX50: Google-accounts krijgen de naam uit hun Google-profiel.
--
-- handle_new_user() vulde display_name met het deel vóór de @ van het
-- e-mailadres. Bij registreren met e-mail is dat een bewuste keuze (de app
-- vraagt de naam mee en stuurt die als display_name), maar bij inloggen met
-- Google is het een onbedoelde bijnaam: "sanne.devries" in plaats van
-- "Sanne de Vries".
--
-- Google zet de naam in raw_user_meta_data als full_name (en name). Die
-- gebruiken we nu vóór de e-mail-fallback. display_name houdt voorrang: dat
-- is wat de app zelf meestuurt bij registreren.
--
-- Alleen de triggerfunctie verandert. Bestaande profielen blijven staan, zodat
-- een naam die iemand zelf heeft aangepast nooit wordt overschreven.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (user_id, display_name)
  values (
    new.id,
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
      split_part(new.email, '@', 1)
    )
  )
  on conflict (user_id) do nothing;

  insert into public.user_settings (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end;
$$;
