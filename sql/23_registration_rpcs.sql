-- =====================================================================
-- sql/23_registration_rpcs.sql  (v2 — re-run safe, CREATE OR REPLACE)
-- Fix: customer self-registration is broken since the sql/14 lock.
--   * Individual sign-up upserts into `clients` as anon -> RLS has NO
--     anon insert policy on clients (fully admin-only) -> 42501.
--   * Shop/distributor sign-up upserts into `account_requests` as anon
--     -> sbUpsert uses ON CONFLICT (merge-duplicates), which requires
--     SELECT privilege anon no longer has -> 42501.
-- Solution (same pattern as track_visit / Lost Phones): two
-- SECURITY DEFINER RPCs that validate and insert server-side.
-- `clients` and `account_requests` stay fully locked for anon:
-- NO new table grants, NO new RLS policies.
--
-- v2 note: v1 used jsonb_populate_record, which fills every column
-- the payload does NOT mention with NULL — killing column defaults
-- and violating NOT NULL on columns the app never sends (e.g.
-- clients.loyalty_tier). v2 inserts ONLY the keys present in the
-- payload (exactly like a PostgREST insert), so DB defaults apply.
-- Idempotent: safe to re-run over v1.
-- =====================================================================

-- Helper: insert one row into a whitelisted table using only the keys
-- present in p_json, with per-column type coercion. Anything absent
-- keeps its column default, exactly like PostgREST.
create or replace function public._jsonb_insert(p_table text, p_json jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cols  text;
  v_exprs text;
begin
  if p_table not in ('clients', 'account_requests') then
    raise exception 'table not allowed: %', p_table;
  end if;

  select string_agg(quote_ident(c.column_name), ', '),
         string_agg(
           case
             when c.data_type in ('json', 'jsonb')
               then format('($1 -> %L)', c.column_name)
             when c.data_type = 'ARRAY'
               then format('($1 -> %L)::%s[]', c.column_name, substr(c.udt_name, 2))
             else format('($1 ->> %L)::%s', c.column_name, c.data_type)
           end, ', ')
  into v_cols, v_exprs
  from information_schema.columns c
  where c.table_schema = 'public'
    and c.table_name = p_table
    and (p_json ? c.column_name);

  if v_cols is null then
    raise exception 'no matching columns for %', p_table;
  end if;

  execute format('insert into public.%I (%s) select %s', p_table, v_cols, v_exprs)
  using p_json;
end;
$$;

revoke all on function public._jsonb_insert(text, jsonb) from public;

-- 1) Individual registration: inserts the client row + its approved
--    account_requests row atomically. Phone uniqueness enforced here.
create or replace function public.register_client_account(p_client jsonb, p_request jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text := nullif(btrim(coalesce(p_client->>'phone', '')), '');
  v_name  text := nullif(btrim(coalesce(p_client->>'name', '')), '');
begin
  if v_phone is null or v_name is null then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;

  if exists (select 1 from public.clients where phone = v_phone) then
    return jsonb_build_object('ok', false, 'reason', 'phone_exists');
  end if;

  -- Server-forced fields: a self-registered individual is always a
  -- fresh active personal account, whatever the payload claims.
  p_client := coalesce(p_client, '{}'::jsonb) || jsonb_build_object(
    'phone', v_phone,
    'name', v_name,
    'status', 'active',
    'account_type', 'individual'
  );
  perform public._jsonb_insert('clients', p_client);

  if p_request is not null then
    p_request := p_request || jsonb_build_object(
      'phone', v_phone,
      'status', 'approved'
    );
    perform public._jsonb_insert('account_requests', p_request);
  end if;

  return jsonb_build_object('ok', true, 'client_id', p_client->>'id');
end;
$$;

-- 2) Shop / distributor application: inserts a PENDING account request.
create or replace function public.submit_account_request(p_request jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text := nullif(btrim(coalesce(p_request->>'phone', '')), '');
begin
  if v_phone is null then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;

  if exists (
    select 1 from public.account_requests
    where phone = v_phone and status = 'pending'
  ) then
    return jsonb_build_object('ok', false, 'reason', 'request_exists');
  end if;

  -- A public application is always pending, whatever the payload says.
  p_request := coalesce(p_request, '{}'::jsonb) || jsonb_build_object(
    'phone', v_phone,
    'status', 'pending'
  );
  perform public._jsonb_insert('account_requests', p_request);

  return jsonb_build_object('ok', true, 'request_id', p_request->>'id');
end;
$$;

-- 3) Execute rights: anon + authenticated may CALL the functions
--    (they still cannot touch the tables directly).
revoke all on function public.register_client_account(jsonb, jsonb) from public;
revoke all on function public.submit_account_request(jsonb) from public;
grant execute on function public.register_client_account(jsonb, jsonb) to anon, authenticated;
grant execute on function public.submit_account_request(jsonb) to anon, authenticated;

-- 4) Proof (expect both functions listed):
select proname
from pg_proc
where pronamespace = 'public'::regnamespace
  and proname in ('register_client_account', 'submit_account_request', '_jsonb_insert')
order by proname;
