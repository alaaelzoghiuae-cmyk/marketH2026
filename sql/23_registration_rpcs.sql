-- =====================================================================
-- sql/23_registration_rpcs.sql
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
-- Idempotent: safe to re-run. Run AFTER the matching frontend build
-- is published (the new code calls these RPCs; the old code ignores
-- them, so running this first is also harmless).
-- =====================================================================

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
  v_client public.clients;
  v_req    public.account_requests;
begin
  if v_phone is null or v_name is null then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;

  if exists (select 1 from public.clients where phone = v_phone) then
    return jsonb_build_object('ok', false, 'reason', 'phone_exists');
  end if;

  begin
    v_client := jsonb_populate_record(null::public.clients, coalesce(p_client, '{}'::jsonb));
  exception when others then
    return jsonb_build_object('ok', false, 'reason', 'server_error');
  end;
  -- Server-forced fields: a self-registered individual is always a
  -- fresh active personal account, whatever the payload claims.
  v_client.phone := v_phone;
  v_client.name := v_name;
  v_client.status := 'active';
  v_client.account_type := 'individual';
  insert into public.clients values (v_client.*);

  if p_request is not null then
    begin
      v_req := jsonb_populate_record(null::public.account_requests, p_request);
    exception when others then
      return jsonb_build_object('ok', false, 'reason', 'server_error');
    end;
    v_req.phone := v_phone;
    v_req.status := 'approved';
    insert into public.account_requests values (v_req.*);
  end if;

  return jsonb_build_object('ok', true, 'client_id', v_client.id);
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
  v_req   public.account_requests;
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

  begin
    v_req := jsonb_populate_record(null::public.account_requests, coalesce(p_request, '{}'::jsonb));
  exception when others then
    return jsonb_build_object('ok', false, 'reason', 'server_error');
  end;
  -- A public application is always pending, whatever the payload says.
  v_req.phone := v_phone;
  v_req.status := 'pending';
  insert into public.account_requests values (v_req.*);

  return jsonb_build_object('ok', true, 'request_id', v_req.id);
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
  and proname in ('register_client_account', 'submit_account_request')
order by proname;
