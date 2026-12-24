-- Photo sync: photos on entries are shared with the family through a private Storage bucket.
-- Each photo is stored at "<family id>/<photo file name>". Members of that family can see it;
-- members who can log (full or log, not view) can add and remove photos. Nobody else can list,
-- read or change anything. Photos are never public and are fetched with short-lived signed links.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('family-photos', 'family-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/heic'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

/** Families where the signed-in person can log (and so add or remove photos). */
create function private.my_logging_family_ids() returns setof uuid language sql stable security definer set search_path = '' as
$$ select family_id from public.caregivers where account_id = auth.uid() and deleted_at is null and permission in ('full', 'log') $$;
grant execute on function private.my_logging_family_ids() to authenticated;

-- The first folder of the path is the family. Compared as text, so a bad path is simply refused.
create policy "family photos: members view" on storage.objects for select to authenticated
  using (bucket_id = 'family-photos' and (storage.foldername(name))[1] in (select f::text from private.my_family_ids() f));

create policy "family photos: loggers add" on storage.objects for insert to authenticated
  with check (bucket_id = 'family-photos' and (storage.foldername(name))[1] in (select f::text from private.my_logging_family_ids() f));

create policy "family photos: loggers remove" on storage.objects for delete to authenticated
  using (bucket_id = 'family-photos' and (storage.foldername(name))[1] in (select f::text from private.my_logging_family_ids() f));
