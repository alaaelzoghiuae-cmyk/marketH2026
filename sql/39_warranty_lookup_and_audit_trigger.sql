-- ============================================================================
-- ELZOGHBI — SQL 39: guest warranty lookup RPC + DB-level audit trigger
-- Run AFTER sql/37 and sql/38. Single transaction; safe to re-run.
--
-- 1) lookup_warranty_orders(p_query): the footer warranty checker searched
--    the in-memory orders array, which is EMPTY for guests — every real
--    customer got "not found". This RPC answers an EXACT full-phone match
--    (digits compared after stripping non-digits) or an EXACT invoice-id
--    match, returning only the fields the warranty modal renders. No
--    substring search, no listing: knowing the full phone number or the
--    invoice id (printed on the customer's own invoice) is the access key,
--    exactly the rule the modal already enforced client-side.
-- 2) trg_audit_row_changes: app-level audit calls miss several deletes
--    (brands, coupons, orders…). This trigger writes deletes (and
--    inserts/updates on money tables) into admin_audit_events — the same
--    table the dashboard audit log reads. The insert is exception-wrapped:
--    auditing can NEVER block a business write.
-- 3) Tidy: get_admin_part_costs stays authenticated-only (anon already gets
--    [] from its is_admin() gate; this removes the default-privileges grant).
-- ============================================================================
begin;

-- ---------- 1) guest warranty lookup ----------
create or replace function public.lookup_warranty_orders(p_query text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_digits text := regexp_replace(coalesce(p_query, ''), '[^0-9]', '', 'g');
  v_raw    text := lower(trim(coalesce(p_query, '')));
  v_out    jsonb;
begin
  if length(v_raw) < 4 then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(row_obj order by created_at desc), '[]'::jsonb)
    into v_out
    from (
      select o.created_at,
             jsonb_build_object(
               'id', o.id,
               'clientId', o.client_id,
               'clientName', o.client_name,
               'clientPhone', c.phone,
               'createdAt', o.created_at,
               'status', o.status,
               'items', coalesce(o.items, '[]'::jsonb),
               'total', o.total
             ) as row_obj
        from public.orders o
        left join public.clients c on c.id = o.client_id
       where (length(v_digits) >= 7
              and regexp_replace(coalesce(c.phone, ''), '[^0-9]', '', 'g') = v_digits)
          or lower(o.id) = v_raw
       order by o.created_at desc
       limit 20
    ) s;
  return v_out;
end;
$$;

revoke all on function public.lookup_warranty_orders(text) from public;
grant execute on function public.lookup_warranty_orders(text) to anon, authenticated;

-- ---------- 2) DB-level audit trigger ----------
create or replace function public._audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row jsonb := to_jsonb(case when TG_OP = 'DELETE' then OLD else NEW end);
begin
  begin
    insert into public.admin_audit_events (actor, action, entity_type, entity_id, severity, details)
    values (
      coalesce(nullif(auth.jwt() ->> 'email', ''), 'server/db'),
      'db_' || lower(TG_OP),
      TG_TABLE_NAME,
      coalesce(v_row ->> 'id', v_row ->> 'name', v_row ->> 'code', ''),
      case when TG_OP = 'DELETE' then 'warn' else 'info' end,
      jsonb_build_object('op', TG_OP, 'table', TG_TABLE_NAME)
    );
  exception when others then
    null; -- auditing must never block a business write
  end;
  return case when TG_OP = 'DELETE' then OLD else NEW end;
end;
$$;

-- Deletes on every business table (the gap the app-level audit missed)…
drop trigger if exists trg_audit_row_changes on public.brands;
create trigger trg_audit_row_changes after delete on public.brands
  for each row execute function public._audit_row_change();
drop trigger if exists trg_audit_row_changes on public.mobile_models;
create trigger trg_audit_row_changes after delete on public.mobile_models
  for each row execute function public._audit_row_change();
drop trigger if exists trg_audit_row_changes on public.spare_parts;
create trigger trg_audit_row_changes after delete on public.spare_parts
  for each row execute function public._audit_row_change();
drop trigger if exists trg_audit_row_changes on public.account_requests;
create trigger trg_audit_row_changes after delete on public.account_requests
  for each row execute function public._audit_row_change();
drop trigger if exists trg_audit_row_changes on public.returns_list;
create trigger trg_audit_row_changes after delete on public.returns_list
  for each row execute function public._audit_row_change();

-- …plus full insert/update/delete history on the money tables.
drop trigger if exists trg_audit_row_changes on public.orders;
create trigger trg_audit_row_changes after insert or update or delete on public.orders
  for each row execute function public._audit_row_change();
drop trigger if exists trg_audit_row_changes on public.clients;
create trigger trg_audit_row_changes after insert or update or delete on public.clients
  for each row execute function public._audit_row_change();
drop trigger if exists trg_audit_row_changes on public.promo_codes;
create trigger trg_audit_row_changes after insert or update or delete on public.promo_codes
  for each row execute function public._audit_row_change();

-- ---------- 3) tidy the costs RPC grant ----------
revoke execute on function public.get_admin_part_costs() from anon;

commit;
