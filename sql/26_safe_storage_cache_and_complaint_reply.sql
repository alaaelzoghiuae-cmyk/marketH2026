-- =============================================================================
-- 26 (SAFE SUBSET) — Storage cache backfill + complaint-reply RPC
-- Extracted from the second audit package's sql/26 after Muse's review
-- (2026-12-02). ONLY sections 1 and 3 are included here.
--
-- INTENTIONALLY EXCLUDED from the original sql/26 — DO NOT RUN THEM:
--  * Section 2 (place_customer_order replacement): REGRESSION. It trusts the
--    client-sent total and drops the live function's server-side total
--    computation, _verify_client_credentials check, wallet balance check and
--    ledger entry from sql/24. Running it would reopen the balance-injection
--    hole and let wallets go negative.
--  * Section 4 (get_cache_versions replacement): BREAKS on the live schema —
--    store_ads and showcase_bars have NO created_at column (verified live,
--    PostgREST 42703), and the function has no error handling, so every
--    get_cache_versions() call would fail. It also drops 6 of the 13 version
--    keys the live function returns.
--
-- Run ONCE in Supabase SQL Editor. Idempotent / safe to re-run.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Fix Supabase Storage Cache-Control metadata on existing uploaded objects.
--    Uploads previously sent the full string 'public, max-age=31536000,
--    immutable' as the cacheControl value, so existing product/marketplace
--    images are served with 'Cache-Control: private, no-cache' (verified live)
--    and re-downloaded on every view — a major egress driver.
-- -----------------------------------------------------------------------------
update storage.objects
set metadata = jsonb_set(coalesce(metadata, '{}'::jsonb), '{cacheControl}', '"31536000"')
where bucket_id in ('product-images', 'marketplace')
  and coalesce(metadata->>'cacheControl', '') <> '31536000';

-- -----------------------------------------------------------------------------
-- 3. Customer follow-up reply RPC on existing complaints under strict RLS.
--    New additive function; password-checked; the complaint must belong to
--    the client. The frontend (Account.jsx) tries this RPC first and falls
--    back to the previous path if it is unavailable.
-- -----------------------------------------------------------------------------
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

  if coalesce(v_client.password, '') <> '' and v_client.password <> coalesce(p_client_password, '') and not public.is_active_admin() then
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

commit;
