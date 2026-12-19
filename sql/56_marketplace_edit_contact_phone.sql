-- =============================================================================
-- SQL 56 — Marketplace: admin/seller can edit contact phone (2026-12-19)
-- Run AFTER sql/55_marketplace_no_service_key.sql, once, in Supabase SQL Editor.
-- Ala's rule: ad submission is never blocked on WhatsApp format; admin verifies
-- and fixes the number in the dashboard before approving. Email-JWT dashboard
-- edits already persist via RLS without this file; this updates the legacy
-- username/password RPC path and the seller edit RPC to persist contact_phone
-- (plus brand/model for admin). Idempotent: CREATE OR REPLACE only.
-- =============================================================================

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
    v_sensitive := p_patch ?| array['title','brand','model','price','condition','contact_phone'] OR coalesce(p_image_data_url,'') <> '';
    UPDATE public.marketplace_listings SET
      title=COALESCE(NULLIF(left(btrim(coalesce(p_patch->>'title','')),90),''),title),
      brand=COALESCE(NULLIF(left(btrim(coalesce(p_patch->>'brand','')),40),''),brand),
      model=COALESCE(NULLIF(left(btrim(coalesce(p_patch->>'model','')),60),''),model),
      price=CASE WHEN p_patch ? 'price' THEN (p_patch->>'price')::numeric ELSE price END,
      contact_phone=CASE WHEN p_patch ? 'contact_phone' AND btrim(coalesce(p_patch->>'contact_phone',''))<>'' THEN left(btrim(p_patch->>'contact_phone'),32) ELSE contact_phone END,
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
      brand=COALESCE(NULLIF(left(btrim(coalesce(p_patch->>'brand','')),60),''),brand),
      model=COALESCE(NULLIF(left(btrim(coalesce(p_patch->>'model','')),80),''),model),
      contact_phone=CASE WHEN p_patch ? 'contact_phone' AND btrim(coalesce(p_patch->>'contact_phone',''))<>'' THEN left(btrim(p_patch->>'contact_phone'),32) ELSE contact_phone END,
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

REVOKE ALL ON FUNCTION public.mp_seller_update_v2(text,text,text,jsonb,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mp_admin_review_v2(text,text,text,text,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mp_seller_update_v2(text,text,text,jsonb,text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mp_admin_review_v2(text,text,text,text,text,jsonb) TO anon, authenticated;

SELECT proname FROM pg_proc WHERE proname IN ('mp_seller_update_v2','mp_admin_review_v2') ORDER BY proname;
