-- =============================================================================
-- ELZOGHBI MARKET — SQL 37: Gemini-audit server hardening (2026-12-04)
-- Run in Supabase SQL Editor, all at once. Safe to run any time.
--
-- What this does:
--   1) validate_promo_code(text, numeric)  — NEW. Lets the storefront check a
--      typed coupon against the server WITHOUT reading the promo_codes table
--      (the table itself gets locked in SQL 38, run AFTER this file).
--   2) get_admin_part_costs()              — NEW. Admin-only cost feed for the
--      dashboard (the old spare_parts_private view never existed, so admin
--      costs silently showed 0 and reports were fiction).
--   3) client_append_complaint_reply(...)  — RECREATED. The sql/26_safe version
--      calls public.is_active_admin(), which does not exist, so every client
--      complaint reply failed. Same signature/body, fixed to is_admin().
--   4) place_customer_order(jsonb, text, text) — HARDENED, SAME signature and
--      SAME return contract as the live grafted version:
--        * unit prices are verified against the SERVER catalog: base_price,
--          every numeric group/VIP/tier price stored on the part, and the
--          buyer's own pricing-group modifier. A forged price below the
--          store's lowest legit price is charged at that lowest legit price.
--        * sold_out / missing parts are rejected; stock is checked under
--          FOR UPDATE lock (incl. duplicate lines of the same part) and
--          decremented exactly — no more greatest(0, ...) draining.
--        * the discount is recomputed: the promo in p_promo_code is validated
--          (active / expiry / usage limit / minimum order) and its discount
--          calculated server-side; any extra client-sent discount is clipped
--          to a 25%-of-subtotal allowance (quantity + loyalty + cross-sell
--          discounts are computed client-side today and stay possible).
--        * the client's credit_limit — fetched but NEVER compared by the old
--          code — is now enforced for deferred (آجل) orders WHEN a limit is
--          configured (> 0). Limit 0 keeps the legacy behaviour.
--        * promo used_count is incremented ONLY for a validated promo.
--      Client password verification still uses _verify_client_credentials
--      exactly as today (no crypt(), no auth-model change).
--   5) get_visit_stats: EXECUTE revoked from anon/PUBLIC (pentest F2).
--      The dashboard calls it with the admin JWT, which keeps working.
-- =============================================================================

begin;

-- ---------------------------------------------------------------- 1) promo --
create or replace function public.validate_promo_code(
  p_code text,
  p_subtotal numeric default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p public.promo_codes%rowtype;
begin
  select * into v_p
  from public.promo_codes
  where upper(code) = upper(btrim(coalesce(p_code, '')))
    and coalesce(active, true) = true;

  if not found then
    return jsonb_build_object('valid', false, 'reason', 'NOT_FOUND');
  end if;
  if v_p.expiry_date is not null and v_p.expiry_date::text < to_char(now(), 'YYYY-MM-DD') then
    return jsonb_build_object('valid', false, 'reason', 'EXPIRED');
  end if;
  if coalesce(v_p.usage_limit, 0) > 0 and coalesce(v_p.used_count, 0) >= v_p.usage_limit then
    return jsonb_build_object('valid', false, 'reason', 'MAX_USES');
  end if;
  if coalesce(p_subtotal, 0) < coalesce(v_p.min_order_amount, 0) then
    return jsonb_build_object('valid', false, 'reason', 'MIN_ORDER', 'min_order_amount', v_p.min_order_amount);
  end if;

  return jsonb_build_object(
    'valid', true,
    'code', v_p.code,
    'type', v_p.type,
    'value', v_p.value,
    'max_discount_cap', v_p.max_discount_cap,
    'min_order_amount', v_p.min_order_amount,
    'description', v_p.description
  );
end;
$$;

grant execute on function public.validate_promo_code(text, numeric) to anon, authenticated;

-- ------------------------------------------------------- 2) admin cost feed --
create or replace function public.get_admin_part_costs()
returns table (id text, cost_price numeric)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    return;
  end if;
  return query
    select p.id, coalesce(p.cost_price, 0)
    from public.spare_parts p;
end;
$$;

revoke all on function public.get_admin_part_costs() from public;
grant execute on function public.get_admin_part_costs() to authenticated;

-- ------------------------------------------- 3) complaint reply (is_admin) --
create or replace function public.client_append_complaint_reply(
  p_ticket_id text,
  p_client_id text,
  p_client_password text,
  p_reply jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_client public.clients%rowtype;
  v_comp public.complaints%rowtype;
  v_new_replies jsonb;
begin
  if trim(coalesce(p_ticket_id, '')) = '' or trim(coalesce(p_client_id, '')) = '' then
    return jsonb_build_object('ok', false, 'reason', 'invalid_args');
  end if;

  select * into v_client from public.clients where id = trim(p_client_id);
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  if coalesce(v_client.password, '') <> '' and v_client.password <> coalesce(p_client_password, '') and not public.is_admin() then
    return jsonb_build_object('ok', false, 'reason', 'unauthorized');
  end if;

  select * into v_comp from public.complaints where id = trim(p_ticket_id) and client_id = v_client.id;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'complaint_not_found');
  end if;

  v_new_replies := coalesce(v_comp.replies, '[]'::jsonb) || jsonb_build_array(p_reply);

  update public.complaints
  set replies = v_new_replies,
      status = 'جديد',
      data = jsonb_set(jsonb_set(coalesce(data, '{}'::jsonb), '{replies}', v_new_replies), '{status}', '"جديد"')
  where id = v_comp.id;

  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.client_append_complaint_reply(text, text, text, jsonb) to anon, authenticated;

-- --------------------------------------------- 4) hardened order placement --
create or replace function public.place_customer_order(
  p_order jsonb,
  p_client_password text default '',
  p_promo_code text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id     text := coalesce(nullif(btrim(p_order->>'id'), ''), 'INV-' || (100000 + floor(random() * 900000))::int::text);
  v_client_id    text := coalesce(p_order->>'client_id', p_order->>'clientId', '');
  v_wallet_use   numeric := greatest(0, coalesce((p_order->>'wallet_used_base')::numeric, (p_order->>'walletUsedBase')::numeric, 0));
  v_pay_method   text := coalesce(p_order->>'payment_method', p_order->>'paymentMethod', 'كاش عند الاستلام');
  v_item         jsonb;
  v_part         public.spare_parts%rowtype;
  v_qty          int;
  v_reserved     int;
  v_client_price numeric;
  v_band_min     numeric;
  v_band_max     numeric;
  v_mod_price    numeric;
  v_accepted     numeric;
  v_subtotal     numeric := 0;
  v_items_out    jsonb := '[]'::jsonb;
  v_promo        public.promo_codes%rowtype;
  v_promo_ok     boolean := false;
  v_promo_disc   numeric := 0;
  v_cur_bal      numeric;
  v_cred_lim     numeric;
  v_disc         numeric := greatest(0, coalesce((p_order->>'discount_base')::numeric, (p_order->>'discountBase')::numeric, 0));
  v_deliv        numeric := greatest(0, coalesce((p_order->>'delivery_fee_base')::numeric, (p_order->>'deliveryFeeBase')::numeric, 0));
  v_net_total    numeric := 0;
  v_order_row    jsonb;
begin
  if jsonb_typeof(p_order->'items') <> 'array' or jsonb_array_length(p_order->'items') = 0 then
    return jsonb_build_object('ok', false, 'reason', 'empty_items');
  end if;

  -- Pass 1: verify every line against the SERVER catalog, locking each row.
  for v_item in select * from jsonb_array_elements(p_order->'items') loop
    v_qty := greatest(1, coalesce((v_item->>'qty')::int, 1));

    select * into v_part
    from public.spare_parts
    where id = coalesce(v_item->>'partId', v_item->>'id', '')
    for update;

    if not found then
      return jsonb_build_object('ok', false, 'reason', 'part_not_found');
    end if;
    if coalesce(v_part.sold_out, false) then
      return jsonb_build_object('ok', false, 'reason', 'part_sold_out');
    end if;

    -- Same part twice in one order: count what earlier lines already took.
    v_reserved := (
      select coalesce(sum(greatest(1, coalesce((e->>'qty')::int, 1))), 0)
      from jsonb_array_elements(v_items_out) e
      where coalesce(e->>'partId', e->>'id', '') = v_part.id
    );
    if coalesce(v_part.stock, 0) - v_reserved < v_qty then
      return jsonb_build_object('ok', false, 'reason', 'insufficient_stock');
    end if;

    -- Legit price band for this buyer: base price + every numeric custom /
    -- group / VIP / tier price stored on the part + the buyer's group modifier.
    select coalesce(min(x), coalesce(v_part.base_price, 0)),
           coalesce(max(x), coalesce(v_part.base_price, 0))
      into v_band_min, v_band_max
    from (
      select coalesce(v_part.base_price, 0) as x
      union all
      select (e.value)::numeric
      from jsonb_each(coalesce(v_part.custom_group_prices, '{}'::jsonb)) as e
      where jsonb_typeof(e.value) = 'number'
        and (e.value)::numeric > 0
        and e.key not like '\_old%'
    ) s;

    v_mod_price := null;
    if v_client_id <> '' then
      begin
        select case
                 when g.modifier_type = 'percentage' then round(coalesce(v_part.base_price, 0) * (1 + coalesce(g.modifier_value, 0) / 100.0))
                 when g.modifier_type = 'flat'       then coalesce(v_part.base_price, 0) + coalesce(g.modifier_value, 0)
                 else null
               end
          into v_mod_price
        from public.clients c
        join public.pricing_groups g on g.id = c.group_id
        where c.id = v_client_id;
      exception when others then
        v_mod_price := null;
      end;
      if v_mod_price is not null and v_mod_price > 0 then
        v_band_min := least(v_band_min, v_mod_price);
        v_band_max := greatest(v_band_max, v_mod_price);
      end if;
    end if;

    v_client_price := greatest(0, coalesce((v_item->>'unitPriceBase')::numeric, 0));
    if v_client_price >= v_band_min - 1 and v_client_price <= v_band_max + 1 then
      v_accepted := v_client_price;
    elsif v_client_price < v_band_min - 1 then
      v_accepted := v_band_min;  -- forged low price -> store's own lowest legit price
    else
      v_accepted := coalesce(v_part.base_price, 0);
    end if;

    v_subtotal := v_subtotal + v_qty * v_accepted;
    v_items_out := v_items_out || jsonb_build_array(
      v_item || jsonb_build_object(
        'unitPriceBase', v_accepted,
        'costPriceBase', coalesce(v_part.cost_price, 0)
      )
    );
  end loop;

  -- Promo: validate + compute the discount on the server.
  if btrim(coalesce(p_promo_code, '')) <> '' then
    select * into v_promo
    from public.promo_codes
    where upper(code) = upper(btrim(p_promo_code))
      and coalesce(active, true) = true;

    if found
       and (v_promo.expiry_date is null or v_promo.expiry_date::text >= to_char(now(), 'YYYY-MM-DD'))
       and (coalesce(v_promo.usage_limit, 0) <= 0 or coalesce(v_promo.used_count, 0) < v_promo.usage_limit)
       and v_subtotal >= coalesce(v_promo.min_order_amount, 0) then
      v_promo_ok := true;
      if v_promo.type in ('percentage', 'percent') then
        v_promo_disc := v_subtotal * coalesce(v_promo.value, 0) / 100.0;
        if coalesce(v_promo.max_discount_cap, 0) > 0 then
          v_promo_disc := least(v_promo_disc, v_promo.max_discount_cap);
        end if;
      elsif v_promo.type = 'fixed' then
        v_promo_disc := least(coalesce(v_promo.value, 0), v_subtotal);
      elsif v_promo.type in ('free_delivery', 'free_shipping') then
        v_promo_disc := v_deliv;
      end if;
    end if;
  end if;

  -- Clip any extra client-sent discount to promo + 25% allowance.
  v_disc := least(v_disc, v_promo_disc + round(v_subtotal * 0.25));
  v_net_total := greatest(0, v_subtotal - v_disc) + v_deliv;

  -- Wallet / deferred credit: verify credentials, wallet funds, credit limit.
  if (v_wallet_use > 0 or v_pay_method like '%آجل%') and v_client_id <> '' then
    if not public._verify_client_credentials(v_client_id, '', p_client_password) then
      return jsonb_build_object('ok', false, 'reason', 'client_auth_failed');
    end if;

    select coalesce(wallet_balance, 0), coalesce(credit_limit, 0)
    into v_cur_bal, v_cred_lim
    from public.clients
    where id = v_client_id
    for update;

    if v_wallet_use > greatest(0, v_cur_bal) then
      return jsonb_build_object('ok', false, 'reason', 'insufficient_wallet');
    end if;

    if v_pay_method like '%آجل%' and coalesce(v_cred_lim, 0) > 0
       and (v_net_total - greatest(0, v_cur_bal)) > v_cred_lim then
      return jsonb_build_object('ok', false, 'reason', 'credit_limit_exceeded');
    end if;
  end if;

  -- Insert the order with the VERIFIED items / discount.
  v_order_row := jsonb_strip_nulls(jsonb_build_object(
    'id', v_order_id,
    'client_id', v_client_id,
    'client_name', left(coalesce(p_order->>'client_name', p_order->>'clientName', 'عميل'), 140),
    'client_phone', left(coalesce(p_order->>'client_phone', p_order->>'clientPhone', ''), 30),
    'created_at', coalesce(p_order->>'created_at', p_order->>'createdAt', to_char(now(), 'YYYY-MM-DD HH24:MI')),
    'status', 'تم الاستلام',
    'payment_method', v_pay_method,
    'delivery_fee_base', v_deliv,
    'discount_base', v_disc,
    'wallet_used_base', v_wallet_use,
    'expected_cashback_base', greatest(0, coalesce((p_order->>'expected_cashback_base')::numeric, (p_order->>'expectedCashbackBase')::numeric, 0)),
    'address', left(coalesce(p_order->>'address', ''), 350),
    'notes', left(coalesce(p_order->>'notes', ''), 500),
    'items', v_items_out
  ));

  perform public._jsonb_insert('orders', v_order_row);

  -- Decrement stock exactly (availability was verified under lock above).
  for v_item in select * from jsonb_array_elements(v_items_out) loop
    update public.spare_parts
    set stock = coalesce(stock, 0) - greatest(1, coalesce((v_item->>'qty')::int, 1))
    where id = coalesce(v_item->>'partId', v_item->>'id', '');
  end loop;

  -- Increment coupon usage ONLY for a validated promo.
  if v_promo_ok then
    update public.promo_codes
    set used_count = coalesce(used_count, 0) + 1
    where id = v_promo.id;
  end if;

  -- Wallet balance & ledger (unchanged from the live version).
  if v_client_id <> '' and v_cur_bal is not null then
    declare
      v_delta numeric := 0;
      v_new_bal numeric;
      v_entry jsonb;
    begin
      if v_pay_method like '%آجل%' then
        v_delta := -v_net_total;
      elsif v_wallet_use > 0 then
        v_delta := -v_wallet_use;
      end if;

      if v_delta <> 0 then
        v_new_bal := v_cur_bal + v_delta;
        v_entry := jsonb_build_object(
          'id', 'ldg_' || (extract(epoch from now()) * 1000)::bigint::text,
          'date', to_char(now(), 'YYYY-MM-DD HH24:MI'),
          'type', 'invoice',
          'ref', v_order_id,
          'desc', 'خصم مقابل فاتورة شراء #' || v_order_id,
          'amount', v_delta,
          'balanceAfter', v_new_bal
        );
        update public.clients
        set
          wallet_balance = v_new_bal,
          ledger = jsonb_build_array(v_entry) || coalesce(ledger, '[]'::jsonb)
        where id = v_client_id;
      end if;
    end;
  end if;

  return jsonb_build_object('ok', true, 'order_id', v_order_id);
end;
$$;

grant execute on function public.place_customer_order(jsonb, text, text) to anon, authenticated;

-- ------------------------------------------------------------ 5) pentest F2 --
revoke execute on function public.get_visit_stats() from public, anon;

commit;
