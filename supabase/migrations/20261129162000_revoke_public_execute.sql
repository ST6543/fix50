-- FIX50: de EXECUTE-rechten op de functies in public komen van PUBLIC, niet van
-- een directe grant aan anon.
--
-- De vorige migratie trok EXECUTE van anon in, maar elke functie had daarnaast
-- de standaardgrant aan de pseudo-rol PUBLIC (de `=X` in de ACL). Anon erft die
-- en hield dus gewoon toegang. Deze migratie trekt het recht van PUBLIC in en
-- geeft het alleen terug aan authenticated, dat is de rol waarmee de app werkt.
--
-- Let op: dit is bewust een aparte migratie, zodat de eerdere al toegepaste
-- migratie niet hoeft te worden herschreven.

revoke execute on all routines in schema public from public;

grant execute on all functions in schema public to authenticated;
