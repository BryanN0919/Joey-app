-- Reminders (spec §8), synced like entries so every caregiver sees the same list.
-- Each phone schedules its own notifications from them. recipients: caregiver ids, empty = everyone.

create table public.reminders (
  id uuid primary key,
  family_id uuid not null references public.families (id) on delete cascade,
  baby_id uuid not null,
  type text not null check (length(type) <= 30),
  data jsonb not null check (length(data::text) <= 20000),
  recipients jsonb not null default '[]' check (jsonb_typeof(recipients) = 'array' and length(recipients::text) <= 5000),
  enabled boolean not null default true,
  created_by uuid not null,
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  version int not null default 1,
  server_seq bigint not null default 0,
  foreign key (baby_id, family_id) references public.babies (id, family_id) on delete cascade,
  foreign key (created_by, family_id) references public.caregivers (id, family_id)
);
create index reminders_pull on public.reminders (family_id, server_seq);
create trigger stamp before insert or update on public.reminders for each row execute function private.stamp_seq();

alter table public.reminders enable row level security;
revoke all on public.reminders from anon, authenticated;
grant select on public.reminders to authenticated;
create policy "members read" on public.reminders for select to authenticated using (family_id in (select private.my_family_ids()));

-- Same as before, plus reminders: anyone who can log may add them; "can log only" changes only their own.
create or replace function private.apply_change(me public.caregivers, p_table text, r jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare
  rid uuid := (r ->> 'id')::uuid;
  t bigint := private.now_ms();
  -- A phone whose clock runs ahead must not win every future conflict.
  upd bigint := least((r ->> 'updated_at')::bigint, t);
  -- least() skips nulls, so a plain least(deleted_at, t) would delete everything.
  del bigint := case when r ->> 'deleted_at' is not null then least((r ->> 'deleted_at')::bigint, t) end;
  ver int := (r ->> 'version')::int;
  old jsonb;
  rival public.active_timers;
begin
  if p_table not in ('babies', 'entries', 'active_timers', 'caregivers', 'reminders') then raise exception 'unknown_table'; end if;
  execute format('select to_jsonb(x) from public.%I x where id = $1', p_table) into old using rid;

  if old is not null and (old ->> 'family_id')::uuid <> me.family_id then raise exception 'not_allowed'; end if;
  if p_table = 'caregivers' then
    -- Only your own name, role and color. Joining, leaving and permissions have their own functions.
    if old is null or rid <> me.id then raise exception 'not_allowed'; end if;
  elsif me.permission = 'view' or (p_table = 'babies' and me.permission <> 'full') then
    raise exception 'not_allowed';
  end if;

  if old is not null then
    if old ->> 'deleted_at' is not null then return 'stale'; end if;  -- deletes win
    if p_table in ('entries', 'reminders') and me.permission = 'log' and (old ->> 'created_by')::uuid <> me.id then raise exception 'not_allowed'; end if;
    if del is null and (upd, ver) <= ((old ->> 'updated_at')::bigint, (old ->> 'version')::int) then return 'stale'; end if;
  end if;

  if p_table = 'caregivers' then
    update public.caregivers set display_name = r ->> 'display_name', role = coalesce(r ->> 'role', role),
      avatar_color = r ->> 'avatar_color', updated_at = upd, version = ver where id = rid;

  elsif p_table = 'babies' then
    insert into public.babies (id, family_id, name, birth_date, created_at, updated_at, deleted_at, version)
    values (rid, me.family_id, r ->> 'name', (r ->> 'birth_date')::date, (r ->> 'created_at')::bigint, upd, del, ver)
    on conflict (id) do update set name = excluded.name, birth_date = excluded.birth_date,
      updated_at = excluded.updated_at, deleted_at = excluded.deleted_at, version = excluded.version;

  elsif p_table = 'entries' then
    insert into public.entries (id, family_id, baby_id, type, start_time, end_time, notes, data, created_by, updated_by, created_at, updated_at, deleted_at, version)
    values (rid, me.family_id, (r ->> 'baby_id')::uuid, r ->> 'type', (r ->> 'start_time')::bigint, (r ->> 'end_time')::bigint,
      r ->> 'notes', r -> 'data', me.id, me.id, (r ->> 'created_at')::bigint, upd, del, ver)
    on conflict (id) do update set start_time = excluded.start_time, end_time = excluded.end_time, notes = excluded.notes,
      data = excluded.data, updated_by = excluded.updated_by, updated_at = excluded.updated_at,
      deleted_at = excluded.deleted_at, version = excluded.version;

  elsif p_table = 'reminders' then
    insert into public.reminders (id, family_id, baby_id, type, data, recipients, enabled, created_by, created_at, updated_at, deleted_at, version)
    values (rid, me.family_id, (r ->> 'baby_id')::uuid, r ->> 'type', r -> 'data', coalesce(r -> 'recipients', '[]'),
      coalesce((r ->> 'enabled')::boolean, true), me.id, (r ->> 'created_at')::bigint, upd, del, ver)
    on conflict (id) do update set type = excluded.type, data = excluded.data, recipients = excluded.recipients,
      enabled = excluded.enabled, updated_at = excluded.updated_at, deleted_at = excluded.deleted_at, version = excluded.version;

  else
    if del is null then
      select * into rival from public.active_timers
        where baby_id = (r ->> 'baby_id')::uuid and family_id = me.family_id and type = r ->> 'type' and id <> rid and deleted_at is null;
      if found then
        -- Two phones started the same timer: the earliest start wins.
        if (private.timer_start(r -> 'segments'), rid) < (private.timer_start(rival.segments), rival.id) then
          update public.active_timers set deleted_at = t, updated_at = t, version = version + 1 where id = rival.id;
        else
          del := t;
        end if;
      end if;
    end if;
    insert into public.active_timers (id, family_id, baby_id, type, segments, started_by, created_at, updated_at, deleted_at, version)
    values (rid, me.family_id, (r ->> 'baby_id')::uuid, r ->> 'type', r -> 'segments', me.id, (r ->> 'created_at')::bigint, upd, del, ver)
    on conflict (id) do update set segments = excluded.segments, updated_at = excluded.updated_at,
      deleted_at = excluded.deleted_at, version = excluded.version;
    if del is not null and r ->> 'deleted_at' is null then return 'stale'; end if;
  end if;
  return 'ok';
end $$;

-- Same as before, with reminders in the list of tables whose server copy is sent back.
create or replace function public.sync_push(p_family uuid, p_changes jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me public.caregivers; ch jsonb; st text; why text; cur jsonb; results jsonb := '[]';
begin
  if jsonb_array_length(p_changes) > 500 then raise exception 'too_many_changes'; end if;
  perform 1 from public.families where id = p_family for update;
  me := private.me_in(p_family);
  if me.id is null then raise exception 'not_a_member'; end if;
  for ch in select * from jsonb_array_elements(p_changes) loop
    why := null; cur := null;
    begin
      st := private.apply_change(me, ch ->> 'table', ch -> 'row');
    exception when others then
      st := 'rejected'; why := sqlerrm;
    end;
    if st <> 'ok' and ch ->> 'table' in ('babies', 'entries', 'active_timers', 'caregivers', 'reminders') then
      begin
        execute format('select to_jsonb(x) from public.%I x where id = $1 and family_id = $2', ch ->> 'table')
          into cur using (ch -> 'row' ->> 'id')::uuid, p_family;
      exception when invalid_text_representation then cur := null;
      end;
    end if;
    results := results || jsonb_build_object('table', ch ->> 'table', 'id', ch -> 'row' ->> 'id', 'status', st, 'reason', why, 'row', cur);
  end loop;
  perform private.ping(p_family);
  return results;
end $$;

-- Same as before, and reminders go with the rest of the family's data.
create or replace function private.wipe_family(p_family uuid) returns void language plpgsql security definer set search_path = '' as $$
declare t bigint := private.now_ms();
begin
  delete from public.invites where family_id = p_family;
  delete from public.reminders where family_id = p_family;
  delete from public.active_timers where family_id = p_family;
  delete from public.entries where family_id = p_family;
  delete from public.babies where family_id = p_family;
  update public.caregivers set display_name = 'Removed', role = 'other', avatar_color = null,
    deleted_at = coalesce(deleted_at, t), updated_at = t, version = version + 1 where family_id = p_family;
  update public.families set name = '', deleted_at = t, updated_at = t, version = version + 1 where id = p_family;
  perform private.ping(p_family);
end $$;

revoke execute on function private.apply_change(public.caregivers, text, jsonb), private.wipe_family(uuid) from public, anon, authenticated;
revoke execute on function public.sync_push(uuid, jsonb) from public, anon;
grant execute on function public.sync_push(uuid, jsonb) to authenticated;
