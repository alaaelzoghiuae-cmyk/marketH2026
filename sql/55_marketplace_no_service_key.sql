-- =============================================================================
-- SQL 55 — Marketplace («بيع عندنا») without SUPABASE_SERVICE_ROLE_KEY
-- Run ONCE in Supabase → SQL Editor (whole file → Run). Idempotent.
--
-- Why: /api/marketplace hard-required the service-role key in Vercel env;
-- it is not set, so every ad submission failed with an internal error.
-- This file moves the trust boundary into SECURITY DEFINER RPCs:
--   * seller identity verified server-side (phone + account password),
--     short-lived session token stored only as a hash;
--   * new listings are FORCED to status='pending_review' here — the client
--     cannot choose a status, and anon has no direct insert;
--   * pending cap (3), duplicate guard, 12-clause terms enforced here;
--   * admin list/review verified server-side (owner / RBAC staff);
--   * public view exposes published listings only.
-- Image: the compressed data-URL (validated in the API: type/size/EXIF)
-- is stored in image_url (ads images stay in our storage per owner rule;
-- the marketplace storage bucket does not exist, so no bucket dependency).
-- =============================================================================

-- ---- defaults so inserts never depend on legacy column defaults ----
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema='public' AND table_name='marketplace_listings'
               AND column_name='id' AND data_type='uuid') THEN
    EXECUTE 'ALTER TABLE public.marketplace_listings ALTER COLUMN id SET DEFAULT gen_random_uuid()';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema='public' AND table_name='marketplace_reports'
               AND column_name='id' AND data_type='uuid') THEN
    EXECUTE 'ALTER TABLE public.marketplace_reports ALTER COLUMN id SET DEFAULT gen_random_uuid()';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema='public' AND table_name='marketplace_listing_status_history'
               AND column_name='id' AND data_type='uuid') THEN
    EXECUTE 'ALTER TABLE public.marketplace_listing_status_history ALTER COLUMN id SET DEFAULT gen_random_uuid()';
  END IF;
END $$;

CREATE SEQUENCE IF NOT EXISTS public.marketplace_public_id_seq;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema='public' AND table_name='marketplace_listings'
                   AND column_name='public_id' AND column_default IS NOT NULL) THEN
    PERFORM setval('public.marketplace_public_id_seq',
      COALESCE((SELECT max(public_id) FROM public.marketplace_listings), 1000));
    EXECUTE 'ALTER TABLE public.marketplace_listings ALTER COLUMN public_id SET DEFAULT nextval(''public.marketplace_public_id_seq'')';
  END IF;
END $$;

ALTER TABLE public.marketplace_listings ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.marketplace_listings ALTER COLUMN updated_at SET DEFAULT now();
ALTER TABLE public.marketplace_reports ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.marketplace_listing_status_history ALTER COLUMN created_at SET DEFAULT now();

-- ---- seller sessions (hash only) ----
CREATE TABLE IF NOT EXISTS public.mp_seller_sessions (
  token_hash text PRIMARY KEY,
  client_id  text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.mp_seller_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mp_seller_sessions FROM PUBLIC, anon, authenticated;

-- ---- helpers (not callable by anon) ----
CREATE OR REPLACE FUNCTION public._mp_client_by_credentials(p_phone text, p_password text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp AS $$
DECLARE v_id text; v_digits text := regexp_replace(coalesce(p_phone,''),'[^0-9]','','g');
BEGIN
  IF length(v_digits) < 10 OR coalesce(p_password,'') = '' THEN RETURN NULL; END IF;
  SELECT id::text INTO v_id FROM public.clients
  WHERE right(regexp_replace(coalesce(phone,''),'[^0-9]','','g'),10) = right(v_digits,10)
    AND coalesce(password,'') = p_password
    AND lower(coalesce(status,'active')) NOT IN ('suspended','blocked','disabled')
  LIMIT 1;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public._mp_client_by_credentials(text,text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._mp_client_by_token(p_token text)
RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path = public, extensions, pg_temp AS $$
  SELECT client_id FROM public.mp_seller_sessions
  WHERE token_hash = encode(sha256(convert_to(coalesce(p_token,''),'UTF8')),'hex')
    AND expires_at > now() LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public._mp_client_by_token(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._mp_admin_actor(p_username text, p_password text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp AS $$
DECLARE v jsonb; v_perms jsonb;
BEGIN
  BEGIN
    IF public.verify_admin_login(lower(btrim(coalesce(p_username,''))), coalesce(p_password,'')) THEN
      RETURN lower(btrim(p_username));
    END IF;
  EXCEPTION WHEN undefined_function THEN NULL; END;
  BEGIN
    v := public.admin_user_login(lower(btrim(coalesce(p_username,''))), coalesce(p_password,''));
    IF v IS NOT NULL AND coalesce((v->>'ok')::boolean,false) THEN
      v_perms := coalesce(v->'permissions','[]'::jsonb);
      IF v_perms ? '*' OR v_perms ? 'marketplace' THEN
        RETURN coalesce(v->>'display_name', v->>'username', p_username);
      END IF;
    END IF;
  EXCEPTION WHEN undefined_function THEN NULL; END;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public._mp_admin_actor(text,text) FROM PUBLIC, anon, authenticated;

-- ---- seller login → session token ----
CREATE OR REPLACE FUNCTION public.mp_seller_login_v2(p_phone text, p_password text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp AS $$
DECLARE v_id text; v_name text; v_token text;
BEGIN
  v_id := public._mp_client_by_credentials(p_phone, p_password);
  IF v_id IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','unauthorized'); END IF;
  SELECT name INTO v_name FROM public.clients WHERE id::text = v_id;
  DELETE FROM public.mp_seller_sessions WHERE client_id = v_id AND expires_at <= now();
  v_token := encode(gen_random_bytes(32),'hex');
  INSERT INTO public.mp_seller_sessions(token_hash, client_id, expires_at)
  VALUES (encode(sha256(convert_to(v_token,'UTF8')),'hex'), v_id, now() + interval '12 hours');
  RETURN jsonb_build_object('ok',true,'token',v_token,'name',coalesce(v_name,''));
END $$;

-- ---- submit: status forced pending_review ----
CREATE OR REPLACE FUNCTION public.mp_submit_listing_v2(
  p_token text, p_payload jsonb, p_image_data_url text, p_terms jsonb, p_ip_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp AS $$
DECLARE v_id text; v_row public.marketplace_listings%ROWTYPE; v_clauses jsonb;
BEGIN
  v_id := public._mp_client_by_token(p_token);
  IF v_id IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','unauthorized'); END IF;
  v_clauses := coalesce(p_terms->'clauses','[]'::jsonb);
  IF jsonb_typeof(v_clauses) <> 'array' OR jsonb_array_length(v_clauses) < 12
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_clauses) e WHERE e <> 'true'::jsonb) THEN
    RETURN jsonb_build_object('ok',false,'reason','terms_required');
  END IF;
  IF coalesce(p_image_data_url,'') !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$'
     OR length(p_image_data_url) > 520000 THEN
    RETURN jsonb_build_object('ok',false,'reason','image_required');
  END IF;
  IF coalesce((p_payload->>'price')::numeric,0) < 100 OR coalesce((p_payload->>'price')::numeric,0) > 2000000
     OR length(btrim(coalesce(p_payload->>'title',''))) < 3 THEN
    RETURN jsonb_build_object('ok',false,'reason','invalid');
  END IF;
  IF (SELECT count(*) FROM public.marketplace_listings
      WHERE seller_client_id::text = v_id AND status='pending_review' AND deleted_at IS NULL) >= 3 THEN
    RETURN jsonb_build_object('ok',false,'reason','too_many_pending');
  END IF;
  IF EXISTS (SELECT 1 FROM public.marketplace_listings
             WHERE seller_client_id::text = v_id AND deleted_at IS NULL
               AND status IN ('pending_review','approved','published')
               AND lower(title) = lower(btrim(p_payload->>'title'))
               AND price = (p_payload->>'price')::numeric) THEN
    RETURN jsonb_build_object('ok',false,'reason','duplicate_listing');
  END IF;
  INSERT INTO public.marketplace_listings(
    seller_client_id,title,brand,model,storage,condition,screen_condition,body_condition,
    battery_health,has_repairs,defects,description,price,city,area,contact_phone,show_contact,
    image_url,image_path,status,terms_version)
  VALUES (
    v_id, left(btrim(p_payload->>'title'),90), left(btrim(p_payload->>'brand'),40),
    left(btrim(p_payload->>'model'),60), left(btrim(p_payload->>'storage'),12),
    p_payload->>'condition', p_payload->>'screen_condition', p_payload->>'body_condition',
    NULLIF(p_payload->>'battery_health','')::int,
    coalesce((p_payload->>'has_repairs')::boolean,false),
    NULLIF(left(btrim(coalesce(p_payload->>'defects','')),600),''),
    NULLIF(left(btrim(coalesce(p_payload->>'description','')),1200),''),
    (p_payload->>'price')::numeric, left(btrim(p_payload->>'city'),40),
    NULLIF(left(btrim(coalesce(p_payload->>'area','')),60),''),
    p_payload->>'contact_phone', coalesce((p_payload->>'show_contact')::boolean,true),
    p_image_data_url, NULL, 'pending_review', coalesce(p_terms->>'version','mp-2026-11-draft-1'))
  RETURNING * INTO v_row;
  INSERT INTO public.marketplace_listing_status_history(listing_id,action,actor_type,reason)
  VALUES (v_row.id,'submitted','seller',NULL);
  RETURN jsonb_build_object('ok',true,'listing',jsonb_build_object(
    'id',v_row.id,'public_id',v_row.public_id,'status',v_row.status));
END $$;

CREATE OR REPLACE FUNCTION public.mp_my_listings_v2(p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp AS $$
DECLARE v_id text; v_rows jsonb;
BEGIN
  v_id := public._mp_client_by_token(p_token);
  IF v_id IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','unauthorized'); END IF;
  UPDATE public.marketplace_listings SET status='expired', updated_at=now()
   WHERE status='published' AND expires_at IS NOT NULL AND expires_at < now();
  SELECT coalesce(jsonb_agg(to_jsonb(l) - 'admin_note' ORDER BY l.created_at DESC),'[]'::jsonb)
    INTO v_rows FROM (SELECT * FROM public.marketplace_listings
      WHERE seller_client_id::text=v_id AND deleted_at IS NULL
      ORDER BY created_at DESC LIMIT 100) l;
  RETURN jsonb_build_object('ok',true,'listings',v_rows);
END $$;

CREATE OR REPLACE FUNCTION public.mp_seller_update_v2(
  p_token text, p_listing_id text, p_action text, p_patch jsonb, p_image_data_url text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp AS $$
DECLARE v_id text; v_row public.marketplace_listings%ROWTYPE; v_sensitive boolean := false;
BEGIN
  v_id := public._mp_client_by_token(p_token);
  IF v_id IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','unauthorized'); END IF;
  SELECT * INTO v_row FROM public.marketplace_listings
   WHERE id::text=p_listing_id AND seller_client_id::text=v_id AND deleted_at IS NULL;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
  IF p_action='mark_sold' THEN
    IF v_row.status NOT IN ('published','approved') THEN RETURN jsonb_build_object('ok',false,'reason','invalid_transition'); END IF;
    UPDATE public.marketplace_listings SET status='sold',sold_at=now(),updated_at=now() WHERE id=v_row.id;
  ELSIF p_action='request_hide' THEN
    UPDATE public.marketplace_listings SET status='hidden',hidden_by='seller',updated_at=now() WHERE id=v_row.id;
  ELSIF p_action='reactivate' THEN
    IF v_row.status <> 'hidden' OR coalesce(v_row.hidden_by,'') <> 'seller' THEN
      RETURN jsonb_build_object('ok',false,'reason','invalid_transition'); END IF;
    UPDATE public.marketplace_listings SET status='pending_review',hidden_by=NULL,updated_at=now() WHERE id=v_row.id;
  ELSIF p_action='edit' THEN
    v_sensitive := p_patch ?| array['title','brand','model','price','condition'] OR coalesce(p_image_data_url,'') <> '';
    UPDATE public.marketplace_listings SET
      title=COALESCE(NULLIF(left(btrim(coalesce(p_patch->>'title','')),90),''),title),
      brand=COALESCE(NULLIF(left(btrim(coalesce(p_patch->>'brand','')),40),''),brand),
      model=COALESCE(NULLIF(left(btrim(coalesce(p_patch->>'model','')),60),''),model),
      price=CASE WHEN p_patch ? 'price' THEN (p_patch->>'price')::numeric ELSE price END,
      city=COALESCE(NULLIF(left(btrim(coalesce(p_patch->>'city','')),40),''),city),
      area=CASE WHEN p_patch ? 'area' THEN NULLIF(left(btrim(coalesce(p_patch->>'area','')),60),'') ELSE area END,
      description=CASE WHEN p_patch ? 'description' THEN NULLIF(left(btrim(coalesce(p_patch->>'description','')),1200),'') ELSE description END,
      defects=CASE WHEN p_patch ? 'defects' THEN NULLIF(left(btrim(coalesce(p_patch->>'defects','')),600),'') ELSE defects END,
      image_url=CASE WHEN coalesce(p_image_data_url,'') ~ '^data:image/(jpeg|png|webp);base64,'
                      AND length(p_image_data_url) <= 520000 THEN p_image_data_url ELSE image_url END,
      status=CASE WHEN v_sensitive AND status IN ('published','approved') THEN 'pending_review' ELSE status END,
      updated_at=now()
    WHERE id=v_row.id;
  ELSE RETURN jsonb_build_object('ok',false,'reason','unknown_action'); END IF;
  INSERT INTO public.marketplace_listing_status_history(listing_id,action,actor_type,reason)
  VALUES (v_row.id, CASE WHEN p_action='edit' AND v_sensitive THEN 'edit_sensitive'
                         WHEN p_action='edit' THEN 'edit_minor' ELSE p_action END,'seller',NULL);
  RETURN jsonb_build_object('ok',true,'result',jsonb_build_object('resubmitted',v_sensitive));
END $$;

CREATE OR REPLACE FUNCTION public.mp_report_v2(
  p_public_id bigint, p_kind text, p_reason text, p_details text, p_token text, p_ip_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp AS $$
DECLARE v_lid uuid; v_cid text;
BEGIN
  SELECT id INTO v_lid FROM public.marketplace_listings
   WHERE public_id=p_public_id AND deleted_at IS NULL LIMIT 1;
  IF v_lid IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
  v_cid := public._mp_client_by_token(p_token);
  INSERT INTO public.marketplace_reports(listing_id,kind,reason,details,status,reporter_client_id,ip_hash)
  VALUES (v_lid, CASE WHEN p_kind='seller' THEN 'seller' ELSE 'listing' END,
          left(p_reason,40), left(coalesce(p_details,''),600),'open',v_cid,left(coalesce(p_ip_hash,''),64));
  RETURN jsonb_build_object('ok',true);
END $$;

CREATE OR REPLACE FUNCTION public.mp_contact_v2(p_public_id bigint)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = public, extensions, pg_temp AS $$
  SELECT CASE WHEN count(*)=0 THEN jsonb_build_object('ok',false,'reason','not_found')
    ELSE jsonb_build_object('ok',true,'phone',max(contact_phone),'title',max(title),
                            'public_id',max(public_id),'price',max(price)) END
  FROM public.marketplace_listings
  WHERE public_id=p_public_id AND status='published' AND show_contact=true AND deleted_at IS NULL
    AND (expires_at IS NULL OR expires_at > now());
$$;

-- ---- admin (owner / RBAC staff, verified server-side) ----
CREATE OR REPLACE FUNCTION public.mp_admin_list_v2(p_username text, p_password text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp AS $$
DECLARE v_actor text; v_list jsonb; v_reports jsonb;
BEGIN
  v_actor := public._mp_admin_actor(p_username,p_password);
  IF v_actor IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','unauthorized'); END IF;
  UPDATE public.marketplace_listings SET status='expired',updated_at=now()
   WHERE status='published' AND expires_at IS NOT NULL AND expires_at < now();
  SELECT coalesce(jsonb_agg(to_jsonb(l) ORDER BY l.created_at DESC),'[]'::jsonb) INTO v_list
    FROM (SELECT * FROM public.marketplace_listings WHERE deleted_at IS NULL
          ORDER BY created_at DESC LIMIT 150) l;
  SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC),'[]'::jsonb) INTO v_reports
    FROM (SELECT r.*, jsonb_build_object('title',l.title,'public_id',l.public_id,'status',l.status)
            AS marketplace_listings
          FROM public.marketplace_reports r
          LEFT JOIN public.marketplace_listings l ON l.id=r.listing_id
          ORDER BY r.created_at DESC LIMIT 100) r;
  RETURN jsonb_build_object('ok',true,'listings',v_list,'reports',v_reports,'actor',v_actor);
END $$;

CREATE OR REPLACE FUNCTION public.mp_admin_history_v2(p_username text,p_password text,p_listing_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp AS $$
DECLARE v_rows jsonb;
BEGIN
  IF public._mp_admin_actor(p_username,p_password) IS NULL THEN
    RETURN jsonb_build_object('ok',false,'reason','unauthorized'); END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(h) ORDER BY h.created_at DESC),'[]'::jsonb) INTO v_rows
    FROM (SELECT * FROM public.marketplace_listing_status_history
          WHERE listing_id::text=p_listing_id ORDER BY created_at DESC LIMIT 80) h;
  RETURN jsonb_build_object('ok',true,'history',v_rows);
END $$;

CREATE OR REPLACE FUNCTION public.mp_admin_review_v2(
  p_username text,p_password text,p_listing_id text,p_op text,p_reason text,p_patch jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp AS $$
DECLARE v_actor text; v_row public.marketplace_listings%ROWTYPE; v_hist text := p_op;
BEGIN
  v_actor := public._mp_admin_actor(p_username,p_password);
  IF v_actor IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','unauthorized'); END IF;
  SELECT * INTO v_row FROM public.marketplace_listings WHERE id::text=p_listing_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
  IF p_op='approve' THEN
    UPDATE public.marketplace_listings SET status='published',published_at=now(),
      expires_at=now()+interval '30 days',reject_reason=NULL,hidden_by=NULL,reviewed_at=now(),updated_at=now() WHERE id=v_row.id;
  ELSIF p_op='approve_hold' THEN
    UPDATE public.marketplace_listings SET status='approved',reject_reason=NULL,reviewed_at=now(),updated_at=now() WHERE id=v_row.id; v_hist:='approve';
  ELSIF p_op='publish' THEN
    UPDATE public.marketplace_listings SET status='published',published_at=now(),
      expires_at=now()+interval '30 days',hidden_by=NULL,reviewed_at=now(),updated_at=now() WHERE id=v_row.id;
  ELSIF p_op='reject' THEN
    IF coalesce(btrim(p_reason),'')='' THEN RETURN jsonb_build_object('ok',false,'reason','invalid'); END IF;
    UPDATE public.marketplace_listings SET status='rejected',reject_reason=left(p_reason,500),reviewed_at=now(),updated_at=now() WHERE id=v_row.id;
  ELSIF p_op='hide' THEN
    UPDATE public.marketplace_listings SET status='hidden',hidden_by='admin',updated_at=now() WHERE id=v_row.id; v_hist:='admin_hide';
  ELSIF p_op='unhide' THEN
    UPDATE public.marketplace_listings SET status='published',hidden_by=NULL,updated_at=now() WHERE id=v_row.id; v_hist:='admin_unhide';
  ELSIF p_op='feature' THEN
    UPDATE public.marketplace_listings SET is_featured=true,updated_at=now() WHERE id=v_row.id;
  ELSIF p_op='unfeature' THEN
    UPDATE public.marketplace_listings SET is_featured=false,updated_at=now() WHERE id=v_row.id;
  ELSIF p_op='mark_sold' THEN
    UPDATE public.marketplace_listings SET status='sold',sold_at=now(),updated_at=now() WHERE id=v_row.id; v_hist:='admin_mark_sold';
  ELSIF p_op='delete' THEN
    IF coalesce(btrim(p_reason),'')='' THEN RETURN jsonb_build_object('ok',false,'reason','invalid'); END IF;
    UPDATE public.marketplace_listings SET deleted_at=now(),status='hidden',reject_reason=left(p_reason,500),updated_at=now() WHERE id=v_row.id; v_hist:='admin_delete';
  ELSIF p_op='edit' THEN
    UPDATE public.marketplace_listings SET
      title=COALESCE(NULLIF(left(btrim(coalesce(p_patch->>'title','')),140),''),title),
      price=CASE WHEN p_patch ? 'price' AND (p_patch->>'price')::numeric>0 THEN (p_patch->>'price')::numeric ELSE price END,
      city=COALESCE(NULLIF(left(btrim(coalesce(p_patch->>'city','')),80),''),city),
      area=CASE WHEN p_patch ? 'area' THEN NULLIF(left(btrim(coalesce(p_patch->>'area','')),120),'') ELSE area END,
      description=CASE WHEN p_patch ? 'description' THEN NULLIF(left(coalesce(p_patch->>'description',''),2000),'') ELSE description END,
      defects=CASE WHEN p_patch ? 'defects' THEN NULLIF(left(coalesce(p_patch->>'defects',''),1000),'') ELSE defects END,
      admin_note=CASE WHEN p_patch ? 'admin_note' THEN NULLIF(left(coalesce(p_patch->>'admin_note',''),1000),'') ELSE admin_note END,
      updated_at=now() WHERE id=v_row.id; v_hist:='admin_edit';
  ELSE RETURN jsonb_build_object('ok',false,'reason','unknown_action'); END IF;
  INSERT INTO public.marketplace_listing_status_history(listing_id,action,actor_type,reason)
  VALUES (v_row.id,v_hist,'admin',COALESCE(NULLIF(left(coalesce(p_reason,''),500),''),'بواسطة '||v_actor));
  RETURN jsonb_build_object('ok',true);
END $$;

CREATE OR REPLACE FUNCTION public.mp_admin_handle_report_v2(
  p_username text,p_password text,p_report_id text,p_status text,p_hide_listing boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp AS $$
DECLARE v_actor text; v_lid uuid;
BEGIN
  v_actor := public._mp_admin_actor(p_username,p_password);
  IF v_actor IS NULL THEN RETURN jsonb_build_object('ok',false,'reason','unauthorized'); END IF;
  UPDATE public.marketplace_reports
     SET status=CASE WHEN p_status='dismissed' THEN 'dismissed' ELSE 'resolved' END, resolved_at=now()
   WHERE id::text=p_report_id RETURNING listing_id INTO v_lid;
  IF v_lid IS NULL AND NOT FOUND THEN RETURN jsonb_build_object('ok',false,'reason','not_found'); END IF;
  IF p_hide_listing AND v_lid IS NOT NULL THEN
    UPDATE public.marketplace_listings SET status='hidden',hidden_by='admin',updated_at=now() WHERE id=v_lid;
    INSERT INTO public.marketplace_listing_status_history(listing_id,action,actor_type,reason)
    VALUES (v_lid,'admin_hide','admin','إخفاء بسبب بلاغ ('||v_actor||')');
  END IF;
  RETURN jsonb_build_object('ok',true);
END $$;

-- ---- public view: published only, no contact phone ----
CREATE OR REPLACE VIEW public.marketplace_public_listings AS
SELECT id,public_id,title,brand,model,storage,condition,screen_condition,body_condition,
       battery_health,has_repairs,defects,description,price,city,area,image_url,is_featured,
       show_contact,published_at,created_at
FROM public.marketplace_listings
WHERE status='published' AND deleted_at IS NULL
  AND (expires_at IS NULL OR expires_at > now());
GRANT SELECT ON public.marketplace_public_listings TO anon, authenticated;

-- ---- grants: RPCs only; no direct table writes for anon ----
REVOKE ALL ON FUNCTION public.mp_seller_login_v2(text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mp_submit_listing_v2(text,jsonb,text,jsonb,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mp_my_listings_v2(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mp_seller_update_v2(text,text,text,jsonb,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mp_report_v2(bigint,text,text,text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mp_contact_v2(bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mp_admin_list_v2(text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mp_admin_history_v2(text,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mp_admin_review_v2(text,text,text,text,text,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mp_admin_handle_report_v2(text,text,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mp_seller_login_v2(text,text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mp_submit_listing_v2(text,jsonb,text,jsonb,text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mp_my_listings_v2(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mp_seller_update_v2(text,text,text,jsonb,text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mp_report_v2(bigint,text,text,text,text,text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mp_contact_v2(bigint) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mp_admin_list_v2(text,text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mp_admin_history_v2(text,text,text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mp_admin_review_v2(text,text,text,text,text,jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mp_admin_handle_report_v2(text,text,text,text,boolean) TO anon, authenticated;

-- verification (expect 10 rows)
SELECT proname FROM pg_proc
WHERE pronamespace='public'::regnamespace AND proname LIKE 'mp\_%\_v2' ORDER BY proname;
