-- Joey step 2: families, caregivers, synced records, invites.
-- Clients can only SELECT (limited by row-level security). Every write goes through a
-- security definer function below, which checks the caller's permission.
-- Times are epoch milliseconds, the same as on the phone.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create function private.now_ms() returns bigint language sql volatile set search_path = '' as
$$ select (extract(epoch from clock_timestamp()) * 1000)::bigint $$;

-- ---------- tables ----------

create table public.families (
  id uuid primary key,
  name text not null default '' check (length(name) <= 100),
  sync_seq bigint not null default 1,      -- counter shared by every record in the family
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  version int not null default 1,
  server_seq bigint not null default 1
);

create table public.caregivers (
  id uuid primary key,
  family_id uuid not null references public.families (id) on delete cascade,
  account_id uuid references auth.users (id) on delete set null,
  display_name text not null check (length(display_name) between 1 and 100),
  role text not null default 'parent' check (role in ('mom', 'dad', 'parent', 'grandparent', 'nanny', 'other')),
  avatar_color text check (length(avatar_color) <= 20),
  permission text not null check (permission in ('full', 'log', 'view')),
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  version int not null default 1,
  server_seq bigint not null default 0,
  unique (id, family_id)
);
create unique index caregivers_one_per_account on public.caregivers (family_id, account_id) where deleted_at is null;
create index caregivers_account on public.caregivers (account_id);
create index caregivers_pull on public.caregivers (family_id, server_seq);

create table public.babies (
  id uuid primary key,
  family_id uuid not null references public.families (id) on delete cascade,
  name text not null check (length(name) between 1 and 100),
  birth_date date not null,
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  version int not null default 1,
  server_seq bigint not null default 0,
  unique (id, family_id)
);
create index babies_pull on public.babies (family_id, server_seq);

-- The two-column foreign keys stop a record pointing at another family's baby or caregiver.
create table public.entries (
  id uuid primary key,
  family_id uuid not null references public.families (id) on delete cascade,
  baby_id uuid not null,
  type text not null check (length(type) <= 30),
  start_time bigint not null,
  end_time bigint,
  notes text check (length(notes) <= 5000),
  data jsonb not null check (length(data::text) <= 20000),
  created_by uuid not null,
  updated_by uuid not null,
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  version int not null default 1,
  server_seq bigint not null default 0,
  foreign key (baby_id, family_id) references public.babies (id, family_id) on delete cascade,
  foreign key (created_by, family_id) references public.caregivers (id, family_id),
  foreign key (updated_by, family_id) references public.caregivers (id, family_id)
);
create index entries_pull on public.entries (family_id, server_seq);

create table public.active_timers (
  id uuid primary key,
  family_id uuid not null references public.families (id) on delete cascade,
  baby_id uuid not null,
  type text not null check (length(type) <= 30),
  segments jsonb not null check (jsonb_typeof(segments) = 'array' and length(segments::text) <= 20000),
  started_by uuid not null,
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint,
  version int not null default 1,
  server_seq bigint not null default 0,
  foreign key (baby_id, family_id) references public.babies (id, family_id) on delete cascade,
  foreign key (started_by, family_id) references public.caregivers (id, family_id)
);
create unique index active_timers_one_live on public.active_timers (baby_id, type) where deleted_at is null;
create index active_timers_pull on public.active_timers (family_id, server_seq);

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  permission text not null check (permission in ('full', 'log', 'view')),
  role text not null default 'other' check (role in ('mom', 'dad', 'parent', 'grandparent', 'nanny', 'other')),
  code_hash bytea not null unique,         -- the code itself is never stored
  created_by uuid not null,
  created_at bigint not null,
  expires_at bigint not null,
  accepted_by uuid,
  revoked_at bigint,
  foreign key (created_by, family_id) references public.caregivers (id, family_id)
);
create index invites_family on public.invites (family_id);

-- ---------- change numbering ----------

-- Updating the family row locks it until commit, so server_seq is in commit order and a
-- phone that pulls "everything after N" can't miss a change that commits late.
create function private.stamp_seq() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.families set sync_seq = sync_seq + 1 where id = new.family_id returning sync_seq into new.server_seq;
  return new;
end $$;

create trigger stamp before insert or update on public.caregivers for each row execute function private.stamp_seq();
create trigger stamp before insert or update on public.babies for each row execute function private.stamp_seq();
create trigger stamp before insert or update on public.entries for each row execute function private.stamp_seq();
create trigger stamp before insert or update on public.active_timers for each row execute function private.stamp_seq();

create function private.stamp_family() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.sync_seq := old.sync_seq + 1;
  new.server_seq := new.sync_seq;
  return new;
end $$;
create trigger stamp before update on public.families for each row
  when (old.version is distinct from new.version) execute function private.stamp_family();

-- ---------- who is calling ----------

create function private.my_family_ids() returns setof uuid language sql stable security definer set search_path = '' as
$$ select family_id from public.caregivers where account_id = (select auth.uid()) and deleted_at is null $$;

create function private.my_full_family_ids() returns setof uuid language sql stable security definer set search_path = '' as
$$ select family_id from public.caregivers where account_id = (select auth.uid()) and deleted_at is null and permission = 'full' $$;

create function private.me_in(p_family uuid) returns public.caregivers language sql stable security definer set search_path = '' as
$$ select c from public.caregivers c where c.family_id = p_family and c.account_id = (select auth.uid()) and c.deleted_at is null $$;

-- Tells the family's open phones to pull. Carries no baby data.
create function private.ping(p_family uuid) returns void language sql security definer set search_path = '' as
$$ select realtime.send('{}'::jsonb, 'changed', 'family:' || p_family::text, true) $$;

-- ---------- read access ----------

alter table public.families enable row level security;
alter table public.caregivers enable row level security;
alter table public.babies enable row level security;
alter table public.entries enable row level security;
alter table public.active_timers enable row level security;
alter table public.invites enable row level security;

revoke all on public.families, public.caregivers, public.babies, public.entries, public.active_timers, public.invites from anon, authenticated;
grant select on public.families, public.caregivers, public.babies, public.entries, public.active_timers to authenticated;
grant select (id, family_id, permission, role, created_by, created_at, expires_at, accepted_by, revoked_at) on public.invites to authenticated;

create policy "members read" on public.families for select to authenticated using (id in (select private.my_family_ids()));
-- Your own row stays readable after removal, so the phone learns it was removed.
create policy "members read" on public.caregivers for select to authenticated
  using (family_id in (select private.my_family_ids()) or account_id = (select auth.uid()));
create policy "members read" on public.babies for select to authenticated using (family_id in (select private.my_family_ids()));
create policy "members read" on public.entries for select to authenticated using (family_id in (select private.my_family_ids()));
create policy "members read" on public.active_timers for select to authenticated using (family_id in (select private.my_family_ids()));
create policy "full access reads" on public.invites for select to authenticated using (family_id in (select private.my_full_family_ids()));

create policy "family members listen" on realtime.messages for select to authenticated
  using (realtime.topic() in (select 'family:' || f::text from private.my_family_ids() f));

-- ---------- families and caregivers ----------

create function public.create_family(p_family uuid, p_caregiver uuid, p_display_name text, p_role text default 'parent')
returns void language plpgsql security definer set search_path = '' as $$
declare t bigint := private.now_ms();
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  -- Safe to retry after a dropped connection.
  if exists (select 1 from public.caregivers where id = p_caregiver and family_id = p_family and account_id = auth.uid()) then return; end if;
  insert into public.families (id, created_at, updated_at) values (p_family, t, t);
  insert into public.caregivers (id, family_id, account_id, display_name, role, permission, created_at, updated_at)
  values (p_caregiver, p_family, auth.uid(), p_display_name, p_role, 'full', t, t);
end $$;

create function private.require_other_full(p_family uuid, p_except uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.caregivers where family_id = p_family and id <> p_except
                 and permission = 'full' and deleted_at is null and account_id is not null) then
    raise exception 'last_full_caregiver';
  end if;
end $$;

create function public.set_caregiver_permission(p_caregiver uuid, p_permission text)
returns void language plpgsql security definer set search_path = '' as $$
declare fam uuid; target public.caregivers;
begin
  select family_id into fam from public.caregivers where id = p_caregiver;
  perform 1 from public.families where id = fam for update;
  if (private.me_in(fam)).permission is distinct from 'full' then raise exception 'not_allowed'; end if;
  select * into target from public.caregivers where id = p_caregiver and deleted_at is null;
  if not found then raise exception 'not_found'; end if;
  if target.permission = 'full' and p_permission <> 'full' then perform private.require_other_full(fam, p_caregiver); end if;
  update public.caregivers set permission = p_permission, updated_at = private.now_ms(), version = version + 1 where id = p_caregiver;
  perform private.ping(fam);
end $$;

-- Full-access caregivers can remove anyone; everyone can remove themselves (leave).
create function public.remove_caregiver(p_caregiver uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare fam uuid; me public.caregivers; target public.caregivers; t bigint := private.now_ms();
begin
  select family_id into fam from public.caregivers where id = p_caregiver;
  perform 1 from public.families where id = fam for update;
  me := private.me_in(fam);
  if me.id is null or (me.permission <> 'full' and me.id <> p_caregiver) then raise exception 'not_allowed'; end if;
  select * into target from public.caregivers where id = p_caregiver and deleted_at is null;
  if not found then return; end if;
  if target.permission = 'full' then perform private.require_other_full(fam, p_caregiver); end if;
  update public.caregivers set deleted_at = t, updated_at = t, version = version + 1 where id = p_caregiver;
  perform private.ping(fam);
end $$;

-- ---------- invites ----------

create function private.hash_code(p_code text) returns bytea language sql immutable set search_path = '' as
$$ select sha256(convert_to(regexp_replace(upper(p_code), '[^A-Z0-9]', '', 'g'), 'UTF8')) $$;

create function public.create_invite(p_family uuid, p_permission text, p_role text default 'other')
returns table (id uuid, code text, expires_at bigint) language plpgsql security definer set search_path = '' as $$
declare
  me public.caregivers := private.me_in(p_family);
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- 32 characters, no 0/O/1/I
  bytes bytea := sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8'));
  c text := '';
  t bigint := private.now_ms();
begin
  if me.permission is distinct from 'full' then raise exception 'not_allowed'; end if;
  for i in 0..9 loop c := c || substr(alphabet, (get_byte(bytes, i) & 31) + 1, 1); end loop;
  return query
    insert into public.invites as i (family_id, permission, role, code_hash, created_by, created_at, expires_at)
    values (p_family, p_permission, p_role, private.hash_code(c), me.id, t, t + 7 * 86400000::bigint)
    returning i.id, c, i.expires_at;
end $$;

create function public.revoke_invite(p_invite uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.invites set revoked_at = private.now_ms()
  where id = p_invite and accepted_by is null and family_id in (select private.my_full_family_ids());
  if not found then raise exception 'not_allowed'; end if;
end $$;

create function private.usable_invite(p_code text) returns public.invites language plpgsql security definer set search_path = '' as $$
declare inv public.invites;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select * into inv from public.invites where code_hash = private.hash_code(p_code) for update;
  if not found or inv.revoked_at is not null or inv.accepted_by is not null or inv.expires_at < private.now_ms() then
    raise exception 'invalid_invite';
  end if;
  if (private.me_in(inv.family_id)).id is not null then raise exception 'already_member'; end if;
  return inv;
end $$;

create function public.preview_invite(p_code text)
returns table (inviter text, baby text, permission text, role text) language plpgsql security definer set search_path = '' as $$
declare inv public.invites := private.usable_invite(p_code);
begin
  return query select
    (select c.display_name from public.caregivers c where c.id = inv.created_by),
    (select b.name from public.babies b where b.family_id = inv.family_id and b.deleted_at is null order by b.created_at limit 1),
    inv.permission, inv.role;
end $$;

create function public.accept_invite(p_code text, p_caregiver uuid, p_display_name text, p_role text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare inv public.invites; t bigint := private.now_ms(); fam uuid;
begin
  -- Safe to retry after a dropped connection.
  select c.family_id into fam from public.caregivers c join public.invites i on i.accepted_by = c.id
    where c.id = p_caregiver and c.account_id = auth.uid() and c.deleted_at is null and i.code_hash = private.hash_code(p_code);
  if found then return fam; end if;
  inv := private.usable_invite(p_code);
  insert into public.caregivers (id, family_id, account_id, display_name, role, permission, created_at, updated_at)
  values (p_caregiver, inv.family_id, auth.uid(), p_display_name, coalesce(p_role, inv.role), inv.permission, t, t);
  update public.invites set accepted_by = p_caregiver where id = inv.id;
  perform private.ping(inv.family_id);
  return inv.family_id;
end $$;

-- ---------- sync ----------

create function private.timer_start(p_segments jsonb) returns bigint language sql immutable set search_path = '' as
$$ select coalesce(min((s ->> 'start')::bigint), 9223372036854775807) from jsonb_array_elements(p_segments) s $$;

-- Applies one change. Returns 'ok', or 'stale' when the server's copy wins.
create function private.apply_change(me public.caregivers, p_table text, r jsonb)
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

-- p_changes: [{ "table": "entries", "row": { ... } }]. One bad row never blocks the others.
-- For anything not 'ok', "row" is the server's copy so the phone can adopt it.
create function public.sync_push(p_family uuid, p_changes jsonb)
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
    if st <> 'ok' and ch ->> 'table' in ('babies', 'entries', 'active_timers', 'caregivers') then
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

-- ---------- who may call what ----------

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.my_family_ids(), private.my_full_family_ids() to authenticated;  -- used by the policies

revoke execute on function
  public.create_family(uuid, uuid, text, text), public.set_caregiver_permission(uuid, text), public.remove_caregiver(uuid),
  public.create_invite(uuid, text, text), public.revoke_invite(uuid), public.preview_invite(text),
  public.accept_invite(text, uuid, text, text), public.sync_push(uuid, jsonb)
from public, anon;
grant execute on function
  public.create_family(uuid, uuid, text, text), public.set_caregiver_permission(uuid, text), public.remove_caregiver(uuid),
  public.create_invite(uuid, text, text), public.revoke_invite(uuid), public.preview_invite(text),
  public.accept_invite(text, uuid, text, text), public.sync_push(uuid, jsonb)
to authenticated;
