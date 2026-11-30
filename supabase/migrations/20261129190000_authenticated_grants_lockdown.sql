-- FIX50: authenticated krijgt per tabel alleen wat de app echt doet.
--
-- Tot nu toe had authenticated van Supabase op elke tabel alle rechten
-- (select/insert/update/delete); RLS beperkte alleen de rijen. Dat betekent dat
-- een policy die te ruim staat meteen schrijfrechten geeft. Deze migratie maakt
-- de bedoeling expliciet, net als eerder bij het factuurregister:
--
--   * eerst alles intrekken;
--   * daarna per tabel alleen de bewerkingen die in src/ daadwerkelijk
--     voorkomen (services, hooks en schermen).
--
-- De policies blijven ongewijzigd en blijven de rijbeperking doen. anon had al
-- nergens toegang en houdt dat zo.
--
-- Wat de app niet gebruikt en dus geen recht krijgt:
--   ai_insights      → de Edge Function schrijft met de service-role
--   app_settings     → wordt door de app niet gelezen
--   invoice_sequences→ alleen via register_invoice (security definer)
--   push_tokens      → alleen via de register-push-token Edge Function
--
-- chat_messages en chat_sessions worden door de diagnose-chat Edge Function
-- gevuld; de app leest ze en verwijdert alleen een sessie.

revoke all on table
  public.ai_insights,
  public.app_settings,
  public.chat_messages,
  public.chat_sessions,
  public.diagnosis_categories,
  public.diagnosis_entries,
  public.diagnosis_keywords,
  public.error_reports,
  public.fuel_logs,
  public.invoice_sequences,
  public.invoices,
  public.maintenance_items,
  public.maintenance_records,
  public.maintenance_reminders,
  public.maintenance_schedules,
  public.notifications,
  public.performance_runs,
  public.profiles,
  public.push_tokens,
  public.scooter_setups,
  public.scooters,
  public.tuning_changes,
  public.tuning_setups,
  public.user_settings
from authenticated;

-- ── Alleen lezen ─────────────────────────────────────────────
-- Kennistabellen (diagnose, onderhoudsitems) en het factuurregister.
grant select on table
  public.diagnosis_categories,
  public.diagnosis_entries,
  public.diagnosis_keywords,
  public.maintenance_items,
  public.invoices
to authenticated;

-- ── Lezen + eigen sessies opruimen ───────────────────────────
grant select, delete on table public.chat_sessions to authenticated;
grant select on table public.chat_messages to authenticated;

-- ── Lezen + toevoegen ────────────────────────────────────────
grant select, insert on table public.maintenance_records to authenticated;

-- Foutenlog: alleen invoegen, nooit lezen (zie 20261129180000).
grant insert on table public.error_reports to authenticated;

-- ── Lezen + wijzigen ─────────────────────────────────────────
grant select, update on table public.profiles to authenticated;
grant select, update on table public.user_settings to authenticated;
grant select, update on table public.maintenance_reminders to authenticated;

-- ── Onderhoud: planning aanmaken en bijwerken ────────────────
grant select, insert, update on table public.maintenance_schedules to authenticated;

-- ── Meldingen: lezen, markeren als gelezen, lokaal aanmaken ──
grant select, insert, update on table public.notifications to authenticated;

-- ── Tanken en metingen: loggen en verwijderen ────────────────
grant select, insert, delete on table public.fuel_logs to authenticated;
grant select, insert, delete on table public.performance_runs to authenticated;

-- ── Scooter en setup ─────────────────────────────────────────
grant select, insert, update, delete on table public.scooters to authenticated;
grant select, insert, update on table public.scooter_setups to authenticated;

-- ── Tuning: setups en wissels volledig beheren ───────────────
grant select, insert, update, delete on table public.tuning_setups to authenticated;
grant select, insert, update, delete on table public.tuning_changes to authenticated;
