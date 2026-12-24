-- Push notifications: "Alex logged a bottle" on other caregivers' phones, even when Joey is closed.
-- Each phone registers its Expo push token with its own alert choices and quiet hours. After a phone
-- uploads new entries it calls the notify-entries Edge Function, which uses claim_push (service role
-- only) to find who should hear about them. Push messages carry no baby data beyond the alert text.

create table public.push_tokens (
  token text primary key check (length(token) between 10 and 200),
  account_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  alerts_on boolean not null default false,
  alert_types text[] not null default '{}' check (cardinality(alert_types) <= 20),
  quiet_on boolean not null default false,
  quiet_start int check (quiet_start between 0 and 1439),
  quiet_end int check (quiet_end between 0 and 1439),
  time_zone text not null default 'UTC' check (length(time_zone) <= 64),
  updated_at timestamptz not null default now()
);
create index push_tokens_account on public.push_tokens (account_id);
alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from anon, authenticated;

-- Entries already announced, so a retried upload never notifies twice. Kept for two days.
create table private.push_sent (
  entry_id uuid primary key,
  sent_at timestamptz not null default now()
);
alter table private.push_sent enable row level security;

/** This phone's token and alert choices. A token moves to whoever signs in on that phone. */
create function public.register_push_token(
  p_token text, p_platform text, p_alerts_on boolean, p_alert_types text[],
  p_quiet_on boolean, p_quiet_start int, p_quiet_end int, p_time_zone text
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  insert into public.push_tokens (token, account_id, platform, alerts_on, alert_types, quiet_on, quiet_start, quiet_end, time_zone, updated_at)
  values (p_token, auth.uid(), p_platform, p_alerts_on, coalesce(p_alert_types, '{}'), p_quiet_on, p_quiet_start, p_quiet_end, coalesce(p_time_zone, 'UTC'), now())
  on conflict (token) do update set account_id = excluded.account_id, platform = excluded.platform, alerts_on = excluded.alerts_on,
    alert_types = excluded.alert_types, quiet_on = excluded.quiet_on, quiet_start = excluded.quiet_start,
    quiet_end = excluded.quiet_end, time_zone = excluded.time_zone, updated_at = now();
end $$;

/** Signing out: this phone stops getting the account's pushes. */
create function public.unregister_push_token(p_token text) returns void language sql security definer set search_path = '' as
$$ delete from public.push_tokens where token = p_token and account_id = auth.uid() $$;

/**
 * For the notify-entries function only. Takes entries the account logged in the last 6 hours that
 * haven't been announced, marks them announced, and returns each other caregiver's phone with
 * those entries (type, baby name, who logged it). Removed caregivers and this account get nothing.
 */
create function public.claim_push(p_account uuid, p_entries uuid[])
returns table (token text, alerts_on boolean, alert_types text[], quiet_on boolean, quiet_start int, quiet_end int, time_zone text, entries jsonb)
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.push_sent where sent_at < now() - interval '2 days';
  return query
  with fresh as (
    select e.id, e.family_id, e.type, b.name as baby, c.display_name as by_name
    from public.entries e
    join public.caregivers c on c.id = e.created_by and c.account_id = p_account and c.deleted_at is null
    join public.babies b on b.id = e.baby_id and b.deleted_at is null
    where e.id = any(p_entries) and e.deleted_at is null and e.created_at > private.now_ms() - 6 * 3600 * 1000
  ),
  claimed as (
    insert into private.push_sent (entry_id) select f.id from fresh f on conflict (entry_id) do nothing returning entry_id
  )
  select t.token, t.alerts_on, t.alert_types, t.quiet_on, t.quiet_start, t.quiet_end, t.time_zone,
    jsonb_agg(jsonb_build_object('type', f.type, 'baby', f.baby, 'by', f.by_name) order by f.id)
  from fresh f
  join claimed k on k.entry_id = f.id
  join public.caregivers r on r.family_id = f.family_id and r.deleted_at is null and r.account_id is not null and r.account_id <> p_account
  join public.push_tokens t on t.account_id = r.account_id
  group by t.token, t.alerts_on, t.alert_types, t.quiet_on, t.quiet_start, t.quiet_end, t.time_zone;
end $$;

/** A token Apple or Google says is gone (app deleted). */
create function public.forget_push_tokens(p_tokens text[]) returns void language sql security definer set search_path = '' as
$$ delete from public.push_tokens where token = any(p_tokens) $$;

revoke all on function public.register_push_token(text, text, boolean, text[], boolean, int, int, text) from public, anon;
revoke all on function public.unregister_push_token(text) from public, anon;
revoke all on function public.claim_push(uuid, uuid[]) from public, anon, authenticated;
revoke all on function public.forget_push_tokens(text[]) from public, anon, authenticated;
grant execute on function public.register_push_token(text, text, boolean, text[], boolean, int, int, text) to authenticated;
grant execute on function public.unregister_push_token(text) to authenticated;
grant execute on function public.claim_push(uuid, uuid[]) to service_role;
grant execute on function public.forget_push_tokens(text[]) to service_role;
