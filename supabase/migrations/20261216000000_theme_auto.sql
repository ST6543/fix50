-- Themakeuze: Automatisch toevoegen naast donker en licht.
-- Bestaande rijen stonden op de oude standaard 'dark'; die waarde is nooit een
-- gebruikerskeuze geweest, dus zet ze op 'auto' zodat nieuwe gebruikers het
-- toestelthema volgen. Een expliciete keuze (donker/licht) blijft staan.
alter table public.user_settings drop constraint if exists user_settings_theme_check;

update public.user_settings set theme = 'auto' where theme = 'dark';

alter table public.user_settings alter column theme set default 'auto';

alter table public.user_settings
  add constraint user_settings_theme_check check (theme in ('auto', 'dark', 'light'));
