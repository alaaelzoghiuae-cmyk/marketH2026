-- =============================================================================
-- ELZOGHBI MARKET — SQL 38: lock the promo_codes table (pentest F1, 2026-12-04)
--
-- ⚠️ RUN ONLY AFTER SQL 37, AND ONLY AFTER the new storefront version is live
-- (the version whose checkout validates typed coupons via validate_promo_code
-- instead of reading this table). Running it earlier breaks coupon entry.
--
-- What this does:
--   * Makes sure Row Level Security is ON for promo_codes.
--   * Makes sure an admin full-access policy exists (dashboard keeps working
--     with the email/Auth login exactly as today).
--   * Drops EVERY public/anon read policy on the table — until now any
--     visitor could download all coupon codes, values and limits with the
--     public key (verified live 2026-12-04: DIP, SPIN-FREESHIP, SPIN-5OFF…).
-- Visitors keep ZERO direct access; coupon validation happens through the
-- validate_promo_code RPC from SQL 37, and order placement re-validates the
-- promo inside place_customer_order.
-- =============================================================================

begin;

alter table public.promo_codes enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'promo_codes'
      and policyname = 'promo_codes_admin_all'
  ) then
    create policy promo_codes_admin_all on public.promo_codes
      for all to authenticated
      using (public.is_admin())
      with check (public.is_admin());
  end if;
end $$;

do $$
declare
  pol record;
begin
  for pol in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'promo_codes'
      and cmd in ('SELECT', 'ALL')
      and policyname <> 'promo_codes_admin_all'
      and (roles @> array['public']::name[] or roles @> array['anon']::name[])
  loop
    execute format('drop policy if exists %I on public.promo_codes', pol.policyname);
  end loop;
end $$;

commit;
