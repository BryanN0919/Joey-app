-- Girl / boy look per baby (null = not set, the neutral look).
alter table public.babies add column sex text check (sex in ('girl', 'boy'));
-- Weeks of pregnancy at birth, for adjusted age on growth charts (null = full term / not set).
alter table public.babies add column weeks_at_birth int check (weeks_at_birth between 22 and 42);

-- Same as in 20261202000000_family_sync.sql, plus the sex column for babies.
-- create or replace keeps the function's existing grants.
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
  if p_table not in ('babies', 'entries', 'active_timers', 'caregivers') then raise exception 'unknown_table'; end if;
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
    if p_table = 'entries' and me.permission = 'log' and (old ->> 'created_by')::uuid <> me.id then raise exception 'not_allowed'; end if;
    if del is null and (upd, ver) <= ((old ->> 'updated_at')::bigint, (old ->> 'version')::int) then return 'stale'; end if;
  end if;

  if p_table = 'caregivers' then
    update public.caregivers set display_name = r ->> 'display_name', role = coalesce(r ->> 'role', role),
      avatar_color = r ->> 'avatar_color', updated_at = upd, version = ver where id = rid;

  elsif p_table = 'babies' then
    insert into public.babies (id, family_id, name, birth_date, sex, weeks_at_birth, created_at, updated_at, deleted_at, version)
    values (rid, me.family_id, r ->> 'name', (r ->> 'birth_date')::date, r ->> 'sex', (r ->> 'weeks_at_birth')::int, (r ->> 'created_at')::bigint, upd, del, ver)
    on conflict (id) do update set name = excluded.name, birth_date = excluded.birth_date,
      -- Phones from before this column don't send it: keep what's there.
      sex = case when r ? 'sex' then excluded.sex else public.babies.sex end,
      weeks_at_birth = case when r ? 'weeks_at_birth' then excluded.weeks_at_birth else public.babies.weeks_at_birth end,
      updated_at = excluded.updated_at, deleted_at = excluded.deleted_at, version = excluded.version;

  elsif p_table = 'entries' then
    insert into public.entries (id, family_id, baby_id, type, start_time, end_time, notes, data, created_by, updated_by, created_at, updated_at, deleted_at, version)
    values (rid, me.family_id, (r ->> 'baby_id')::uuid, r ->> 'type', (r ->> 'start_time')::bigint, (r ->> 'end_time')::bigint,
      r ->> 'notes', r -> 'data', me.id, me.id, (r ->> 'created_at')::bigint, upd, del, ver)
    on conflict (id) do update set start_time = excluded.start_time, end_time = excluded.end_time, notes = excluded.notes,
      data = excluded.data, updated_by = excluded.updated_by, updated_at = excluded.updated_at,
      deleted_at = excluded.deleted_at, version = excluded.version;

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
