-- FIX50: ook geen EXECUTE meer voor anon op de functies in public.
--
-- De voorgaande migratie trok de tabelrechten in, maar anon hield van Supabase
-- de standaard EXECUTE op elke functie in public. In de praktijk valt dat mee:
-- de triggerfuncties (handle_new_user, recalc_schedules_on_km, rls_auto_enable)
-- kun je niet direct aanroepen en search_diagnosis leest tabellen waar anon nu
-- geen rechten meer op heeft. Toch hoort dat recht er niet te zijn: één functie
-- met security definer en een parameter is genoeg om er alsnog bij te kunnen.
--
-- authenticated houdt alles wat de app gebruikt, waaronder search_diagnosis en
-- register_invoice.

revoke execute on all routines in schema public from anon;

-- Nieuwe functies niet stilzwijgend voor anon openzetten.
alter default privileges in schema public revoke execute on functions from anon;
