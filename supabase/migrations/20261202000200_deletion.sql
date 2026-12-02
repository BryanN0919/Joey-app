-- Deleting a family's data, and deleting an account (both stores require it in the app).

-- Everything about the baby is erased for real. Blank, removed caregiver rows stay behind so
-- each person's phone learns at its next sync that it must clear this family.
create function private.wipe_family(p_family uuid) returns void language plpgsql security definer set search_path = '' as $$
declare t bigint := private.now_ms();
begin
  delete from public.invites where family_id = p_family;
  delete from public.active_timers where family_id = p_family;
  delete from public.entries where family_id = p_family;
  delete from public.babies where family_id = p_family;
  update public.caregivers set display_name = 'Removed', role = 'other', avatar_color = null,
    deleted_at = coalesce(deleted_at, t), updated_at = t, version = version + 1 where family_id = p_family;
  update public.families set name = '', deleted_at = t, updated_at = t, version = version + 1 where id = p_family;
  perform private.ping(p_family);
end $$;

create function public.delete_family(p_family uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.families where id = p_family for update;
  if (private.me_in(p_family)).permission is distinct from 'full' then raise exception 'not_allowed'; end if;
  perform private.wipe_family(p_family);
end $$;

-- Families with another full-access caregiver stay, with this person's name removed. Where this
-- is the last one, the data is deleted, but only if the person agreed (p_wipe lists those families).
create function public.delete_account(p_wipe uuid[] default '{}') returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); c public.caregivers; t bigint := private.now_ms();
begin
  if me is null then raise exception 'not_signed_in'; end if;
  perform 1 from public.families where id in (select family_id from public.caregivers where account_id = me) order by id for update;
  for c in select * from public.caregivers where account_id = me and deleted_at is null order by family_id loop
    if not exists (select 1 from public.caregivers o where o.family_id = c.family_id and o.id <> c.id
                   and o.permission = 'full' and o.deleted_at is null and o.account_id is not null) then
      if not c.family_id = any (p_wipe) then raise exception 'confirm_needed'; end if;
      perform private.wipe_family(c.family_id);
    end if;
  end loop;
  update public.caregivers set display_name = 'Former caregiver', role = 'other', avatar_color = null,
    deleted_at = coalesce(deleted_at, t), updated_at = t, version = version + 1 where account_id = me;
  perform private.ping(f) from (select distinct family_id f from public.caregivers where account_id = me) x;
  delete from auth.users where id = me;  -- also ends every session; caregivers.account_id becomes null
end $$;

revoke execute on function private.wipe_family(uuid) from public, anon, authenticated;
revoke execute on function public.delete_family(uuid), public.delete_account(uuid[]) from public, anon;
grant execute on function public.delete_family(uuid), public.delete_account(uuid[]) to authenticated;
