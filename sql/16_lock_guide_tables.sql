-- ============================================================================
-- 16_lock_guide_tables.sql — RUN AFTER sql/05_karambo_guide.sql.
--
-- sql/05 creates guide_phones + price_alerts with wide-open grants to anon
-- and NO row-level security (the pre-lock pattern). This file applies the
-- same policy reset as sql/14 to just these two tables:
--   guide_phones : public read (the storefront guide), admin-only writes.
--   price_alerts : anon INSERT only (customers subscribe with their phone
--                  number — that data must NOT be readable back by anon),
--                  everything else admin-only.
-- Ends with the policy listing for the two tables as visible proof.
-- ============================================================================

do $$
declare
  t text;
  p record;
begin
  foreach t in array array['guide_phones','price_alerts']
  loop
    if to_regclass('public.' || t) is null then continue; end if;
    for p in select policyname from pg_policies
              where schemaname = 'public' and tablename = t
    loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- guide_phones: public read + admin write (same shape as the catalog tables).
create policy guide_phones_public_read on public.guide_phones
  for select to anon, authenticated using (true);
create policy guide_phones_admin_write on public.guide_phones
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- price_alerts: anon insert only + admin all (same shape as orders).
create policy price_alerts_anon_insert on public.price_alerts
  for insert to anon, authenticated with check (true);
create policy price_alerts_admin_all on public.price_alerts
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Proof: exactly the four policies above.
select tablename, policyname, roles, cmd
from pg_policies
where schemaname = 'public' and tablename in ('guide_phones','price_alerts')
order by tablename, policyname;
