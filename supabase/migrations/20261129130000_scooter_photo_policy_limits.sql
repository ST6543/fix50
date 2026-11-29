-- FIX50 migratie: fotobucket strakker afstellen.
-- 1) De update-policy controleerde alleen het mappad, niet de bucket: een rij in
--    een andere bucket met een pad als {user_id}/… kwam er dus door. Nu geldt
--    dezelfde bucket_id-check als bij insert en delete.
-- 2) Uploads krijgen een redelijke limiet en alleen beeldformaten die de app
--    echt uploadt.

update storage.buckets
   set public = true,
       file_size_limit = 10485760, -- 10 MB
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
 where id = 'scooter-photos';

drop policy if exists "scooter-photos: eigenaar update" on storage.objects;
create policy "scooter-photos: eigenaar update"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'scooter-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'scooter-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
