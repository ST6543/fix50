-- FIX50: opruimen van de verweesde tabel public."Diagnose".
--
-- Die tabel is een restant uit de eerste Excel-verkenning: hij komt in geen enkele
-- migratie voor, bevat 0 rijen en niets verwijst ernaar — niet in de app, niet in
-- de Edge Functions en niet in de database (geen views, functies, FK's, triggers
-- of policies). De echte kennisbank staat in diagnosis_categories/diagnosis_entries
-- en wordt via search_diagnosis() doorzocht.
--
-- "if exists" houdt een database die volledig vanaf de migraties is opgebouwd
-- zonder kleerscheuren, want daar is de tabel nooit aangemaakt.

drop table if exists public."Diagnose";
