-- =====================================================================
-- sql/25_password_repair_from_requests.sql  (one-time repair, re-run safe)
-- Renamed from 24 to 25 on 2026-12-01: the number 24 is taken by
-- sql/24_security_persistence_egress_audit_2026.sql — a different file.
--
-- Problem (proven live 2026-12-01 via diagnostic SELECT): customers who
-- registered through the website have clients.password = NULL, so
-- client_login can never match and they can never log in again.
-- Root cause is app-side (toSnakeCaseRow's clients whitelist drops the
-- password from the RPC payload; fixed in the app in the same round) —
-- this file only repairs the rows that already exist.
--
-- The password the customer typed DOES survive server-side: every
-- registration also writes an account_requests row whose
-- requested_password column carries it (that is where the dashboard's
-- show-password eye reads it from). Copy it across for any client
-- whose password column is still empty.
-- =====================================================================

update public.clients c
   set password = r.requested_password
  from public.account_requests r
 where r.phone = c.phone
   and (c.password is null or c.password = '')
   and coalesce(r.requested_password, '') <> '';

-- Proof: the repaired rows (expect the affected TEST/real phones with
-- pw_len > 0). Safe to re-run: already-repaired rows no longer match
-- the WHERE clause.
select phone, status, account_type, length(password) as pw_len
from public.clients
where password is not null and password <> ''
order by phone;
