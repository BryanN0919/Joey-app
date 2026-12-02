-- Newer Supabase projects give the server-side secret key no table access by default.
-- It needs to find and delete a family (which cascades to everything in it) for test
-- clean-up and, later, account deletion. The phone app never has this key.
grant select, delete on public.families to service_role;
