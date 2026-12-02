-- Private task photo access for signed-in staff.
-- The task-photos bucket is created separately in Supabase and must remain private.
-- Uploads are scoped to a user's own UUID folder. No update/delete policy is defined;
-- the app uploads with upsert=false and uses unique object names.

update storage.buckets
set public = false
where id = 'task-photos';

-- These checks make reruns safe. Existing policies are never dropped or replaced.
-- A same-name policy is left untouched and reported for manual inspection.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Authenticated staff can read task photos'
  ) then
    execute $policy$
      create policy "Authenticated staff can read task photos"
        on storage.objects
        for select
        to authenticated
        using (bucket_id = 'task-photos')
    $policy$;
  else
    raise notice 'Policy "Authenticated staff can read task photos" already exists and was left unchanged. Inspect its definition before relying on it.';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Staff can upload task photos to own folder'
  ) then
    execute $policy$
      create policy "Staff can upload task photos to own folder"
        on storage.objects
        for insert
        to authenticated
        with check (
          bucket_id = 'task-photos'
          and cardinality(storage.foldername(name)) = 1
          and (storage.foldername(name))[1] = (select auth.uid())::text
        )
    $policy$;
  else
    raise notice 'Policy "Staff can upload task photos to own folder" already exists and was left unchanged. Inspect its definition before relying on it.';
  end if;
end
$$;
