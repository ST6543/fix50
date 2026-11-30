-- FIX50: fotobucket privé — foto's alleen via signed URLs.
--
-- De bucket stond op public en had een leespolicy voor iedereen. Wie het pad
-- kende (het begint met het user-id) kon de foto zonder login ophalen, ook
-- nadat de URL ergens was beland. Dat is precies wat een kentekenfoto niet
-- moet doen.
--
-- Deze migratie:
--   1) zet de bucket op privé;
--   2) vervangt de publieke leespolicy door een policy voor de eigenaar;
--   3) zet de opgeslagen waarden in scooters.image_url en profiles.avatar_url
--      om van publieke URL naar het pad binnen de bucket. De app maakt daar
--      zelf een tijdelijke signed URL van, zodat er geen langlevende URL in de
--      database staat.
--
-- De upload-, update- en verwijderpolicies blijven ongewijzigd: die eisen al
-- de eigen map {user_id}/….

update storage.buckets
   set public = false
 where id = 'scooter-photos';

drop policy if exists "scooter-photos: publiek lezen" on storage.objects;

drop policy if exists "scooter-photos: eigenaar lezen" on storage.objects;
create policy "scooter-photos: eigenaar lezen"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'scooter-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Oude publieke URLs → pad. Alleen rijen die naar deze bucket wijzen.
update public.scooters
   set image_url = regexp_replace(
         image_url,
         '^.*/storage/v1/object/(public|sign)/scooter-photos/',
         ''
       )
 where image_url like '%/storage/v1/object/%/scooter-photos/%';

update public.profiles
   set avatar_url = regexp_replace(
         avatar_url,
         '^.*/storage/v1/object/(public|sign)/scooter-photos/',
         ''
       )
 where avatar_url like '%/storage/v1/object/%/scooter-photos/%';
