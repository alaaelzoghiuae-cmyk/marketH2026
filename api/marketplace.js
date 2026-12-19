// =============================================================================
// /api/marketplace — بيع عندنا (server side)
// No service-role key required (SQL 55): trust boundary is SECURITY DEFINER
// RPCs (mp_*_v2) that verify seller/admin identity server-side and force
// new listings to pending_review. This function only validates input,
// rate-limits, and maps errors to friendly Arabic (never internal names).
// =============================================================================
import crypto from 'node:crypto';
import { applyCors } from './_lib/cors.js';
import {
  validateListingPayload, inspectImage, decodeDataUrl, buildWhatsAppUrl, normalizePhone, REPORT_REASONS
} from './_lib/marketplaceValidate.js';

const SB_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || 'https://pomuumsgsujcgvamaxmr.supabase.co').replace(/\/$/, '');
const ANON = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_Y4XbNsaCNXR9_VUctCpimg_P2C7Cu_Q';
const TERMS_VERSION = 'mp-2026-11-draft-1';
const NOT_READY = 'خدمة إعلانات البيع بتتجهز دلوقتي — جرّب تاني بعد شوية، ولو استمرت كلّمنا واتساب';

const hits = new Map();
function allow(key, max, windowMs) {
  const now = Date.now();
  const b = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (b.length >= max) return false;
  b.push(now); hits.set(key, b);
  if (hits.size > 8000) {
    let removed = 0;
    for (const k of hits.keys()) { if (removed >= hits.size - 8000) break; hits.delete(k); removed++; }
  }
  return true;
}
const ipOf = (req) => String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim() || 'unknown';
const ipHash = (req) => crypto.createHash('sha256').update(ipOf(req) + '|mp').digest('hex').slice(0, 32);

function sameOrigin(req) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
  const src = String(req.headers.origin || req.headers.referer || '');
  if (!src) return true;
  try { return new URL(src).host.toLowerCase() === host; } catch { return false; }
}

async function rest(path, { method = 'GET', body, authToken = null, headers = {} } = {}) {
  const r = await fetch(`${SB_URL}${path}`, {
    method,
    headers: { apikey: ANON, Authorization: `Bearer ${authToken || ANON}`, 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const txt = await r.text();
  let json = null; try { json = txt ? JSON.parse(txt) : null; } catch { /* keep text */ }
  return { ok: r.ok, status: r.status, json, text: txt };
}
const rpc = (name, args, authToken = null) =>
  rest(`/rest/v1/rpc/${name}`, { method: 'POST', body: args, authToken });

const REASON_MAP = {
  rate_limited: [429, 'وصلت للحد الأقصى المسموح حاليًا — حاول لاحقًا'],
  too_many_pending: [429, 'عندك 3 إعلانات قيد المراجعة بالفعل — انتظر مراجعتها'],
  duplicate_listing: [409, 'الإعلان ده متكرر — عندك إعلان مطابق بالفعل'],
  terms_required: [400, 'لازم توافق على كل البنود الـ 12 قبل النشر'],
  image_required: [400, 'الصورة مطلوبة أو غير صالحة'],
  unauthorized: [401, 'بيانات الحساب غير صحيحة'],
  not_found: [404, 'الإعلان غير موجود'],
  invalid_transition: [409, 'الإجراء ده غير متاح لحالة الإعلان الحالية'],
  invalid: [400, 'بيانات الإعلان غير صالحة — راجع الحقول'],
  unknown_action: [400, 'إجراء غير معروف']
};
// Map an RPC envelope / HTTP failure to [status, friendlyArabic].
// Internal details (env vars, function names, SQL) are logged server-side only.
function mapResult(resp, action) {
  if (!resp.ok) {
    const code = String(resp.json?.code || resp.status);
    console.error('[marketplace]', action, 'rpc_http', code, String(resp.json?.message || '').slice(0, 200));
    if (code === 'PGRST202' || resp.status === 404) return [503, NOT_READY];
    if (['23502', '23514', '22P02', '22001'].includes(code)) return [400, 'بيانات الإعلان ناقصة أو غير صالحة — راجع الحقول وحاول تاني'];
    return [500, 'تعذر تنفيذ العملية الآن — جرّب تاني بعد شوية'];
  }
  const reason = resp.json && resp.json.ok === false ? String(resp.json.reason || '') : '';
  if (reason) return REASON_MAP[reason] || [400, 'تعذر تنفيذ العملية الآن'];
  return null;
}

async function verifyAdminJwt(req) {
  const authHeader = String(req.headers.authorization || '');
  if (!authHeader.startsWith('Bearer ')) return null;
  const jwt = authHeader.slice(7).trim();
  if (!jwt) return null;
  const prof = await rest('/rest/v1/rpc/my_admin_profile', { method: 'POST', authToken: jwt, body: {} });
  if (prof.ok && prof.json && prof.json.role) {
    return { jwt, actor: prof.json.display_name || prof.json.role };
  }
  return null;
}

function validateImageDataUrl(dataUrl) {
  const buf = decodeDataUrl(dataUrl);
  if (!buf) return { error: 'صيغة الصورة غير صالحة' };
  const info = inspectImage(buf); // strips EXIF/metadata server-side, never blocks on it
  if (!info.ok) return { error: info.error };
  return { ok: true, dataUrl: `data:${info.type};base64,${info.buffer.toString('base64')}` };
}

const MINE_COLS = 'id,public_id,title,brand,model,storage,condition,battery_health,screen_condition,body_condition,has_repairs,defects,description,price,city,area,contact_phone,show_contact,image_url,status,hidden_by,is_featured,reject_reason,published_at,expires_at,sold_at,created_at,updated_at';
const ADMIN_COLS = 'id,public_id,seller_client_id,title,brand,model,storage,condition,screen_condition,body_condition,battery_health,has_repairs,defects,description,price,city,area,image_url,contact_phone,show_contact,status,is_featured,reject_reason,admin_note,terms_version,reviewed_at,published_at,created_at';

export default async function handler(req, res) {
  applyCors(req, res, 'GET, POST, OPTIONS', 'Content-Type, Authorization, X-Seller-Token');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method === 'OPTIONS') return res.status(200).end();
  const send = (code, obj) => res.status(code).json(obj);
  try {
    const action = String((req.query && req.query.action) || (req.body && req.body.action) || '');
    const ip = ipOf(req);

    if (req.method === 'GET' && action === 'contact') {
      if (!allow('c:' + ip, 30, 60_000)) return send(429, { ok: false, error: 'محاولات كثيرة' });
      const id = Number(req.query.id);
      if (!Number.isInteger(id) || id <= 0) return send(400, { ok: false, error: 'رقم إعلان غير صالح' });
      const r = await rpc('mp_contact_v2', { p_public_id: id });
      const err = mapResult(r, action);
      if (err) return send(err[0] === 404 ? 404 : err[0], { ok: false, error: err[0] === 404 ? 'التواصل غير متاح لهذا الإعلان' : err[1] });
      const url = buildWhatsAppUrl({ phone: r.json.phone, title: r.json.title, publicId: r.json.public_id, price: r.json.price });
      if (!url) return send(422, { ok: false, error: 'رقم التواصل غير صالح' });
      return send(200, { ok: true, url });
    }

    if (req.method !== 'POST') return send(405, { ok: false, error: 'Method not allowed' });
    if (!sameOrigin(req)) return send(403, { ok: false, error: 'Forbidden origin' });
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const creds = body.adminAuth && typeof body.adminAuth === 'object' ? body.adminAuth : {};
    const adminUser = String(creds.username || '').trim();
    const adminPass = String(creds.password || '');

    // ---------------- ADMIN ----------------
    if (action.startsWith('admin_')) {
      if (!allow('adm:' + ip, 120, 60_000)) return send(429, { ok: false, error: 'طلبات كثيرة — انتظر لحظة' });
      const jwtAdmin = await verifyAdminJwt(req);

      if (action === 'admin_list') {
        if (jwtAdmin) {
          const [a, b] = await Promise.all([
            rest(`/rest/v1/marketplace_listings?select=${ADMIN_COLS}&deleted_at=is.null&order=created_at.desc&limit=150`, { authToken: jwtAdmin.jwt }),
            rest('/rest/v1/marketplace_reports?select=id,listing_id,kind,reason,details,status,created_at,marketplace_listings(title,public_id,status)&order=created_at.desc&limit=100', { authToken: jwtAdmin.jwt })
          ]);
          if (!a.ok) { console.error('[marketplace] admin_list jwt', a.status); return send(500, { ok: false, error: 'تعذر جلب الإعلانات' }); }
          return send(200, { ok: true, listings: a.json || [], reports: b.ok ? (b.json || []) : [], actor: jwtAdmin.actor });
        }
        const r = await rpc('mp_admin_list_v2', { p_username: adminUser, p_password: adminPass });
        const err = mapResult(r, action);
        if (err) return send(err[0], { ok: false, error: err[0] === 401 ? 'غير مصرح — تحقق من تسجيل دخول الإدارة' : err[1], needAdminAuth: err[0] === 401 });
        return send(200, { ok: true, listings: r.json.listings || [], reports: r.json.reports || [], actor: r.json.actor });
      }

      if (action === 'admin_history') {
        const lid = String(body.listingId || '').trim();
        if (!lid) return send(400, { ok: false, error: 'معرّف الإعلان مطلوب' });
        if (jwtAdmin) {
          const h = await rest(`/rest/v1/marketplace_listing_status_history?select=id,listing_id,action,actor_type,reason,created_at&listing_id=eq.${encodeURIComponent(lid)}&order=created_at.desc&limit=80`, { authToken: jwtAdmin.jwt });
          return send(200, { ok: true, history: h.ok ? (h.json || []) : [] });
        }
        const r = await rpc('mp_admin_history_v2', { p_username: adminUser, p_password: adminPass, p_listing_id: lid });
        const err = mapResult(r, action);
        if (err) return send(err[0], { ok: false, error: err[1], needAdminAuth: err[0] === 401 });
        return send(200, { ok: true, history: r.json.history || [] });
      }

      if (action === 'admin_review') {
        const lid = String(body.listingId || '').trim();
        const op = String(body.op || '').trim();
        if (!lid || !op) return send(400, { ok: false, error: 'بيانات الإجراء ناقصة' });
        const args = {
          p_username: adminUser, p_password: adminPass, p_listing_id: lid, p_op: op,
          p_reason: body.reason ? String(body.reason).slice(0, 500) : null,
          p_patch: body.patch && typeof body.patch === 'object' ? { ...body.patch } : null
        };
        if (args.p_patch && args.p_patch.contact_phone !== undefined) {
          const rawPhone = String(args.p_patch.contact_phone).trim().slice(0, 32);
          args.p_patch.contact_phone = normalizePhone(rawPhone) || rawPhone;
        }
        // JWT admins: same RPC, identity from verified profile is not enough
        // for the RPC (it checks credentials), so JWT path patches via RLS.
        if (jwtAdmin && !adminUser) {
          const nowIso = new Date().toISOString();
          const expIso = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
          const updates = { reviewed_at: nowIso, updated_at: nowIso };
          let hist = op;
          if (op === 'approve' || op === 'publish') Object.assign(updates, { status: 'published', published_at: nowIso, expires_at: expIso, reject_reason: null, hidden_by: null });
          else if (op === 'approve_hold') { Object.assign(updates, { status: 'approved', reject_reason: null }); hist = 'approve'; }
          else if (op === 'reject') { if (!args.p_reason) return send(400, { ok: false, error: 'سبب الرفض مطلوب' }); Object.assign(updates, { status: 'rejected', reject_reason: args.p_reason }); }
          else if (op === 'hide') { Object.assign(updates, { status: 'hidden', hidden_by: 'admin' }); hist = 'admin_hide'; }
          else if (op === 'unhide') { Object.assign(updates, { status: 'published', hidden_by: null }); hist = 'admin_unhide'; }
          else if (op === 'feature') updates.is_featured = true;
          else if (op === 'unfeature') updates.is_featured = false;
          else if (op === 'mark_sold') { Object.assign(updates, { status: 'sold', sold_at: nowIso }); hist = 'admin_mark_sold'; }
          else if (op === 'delete') { if (!args.p_reason) return send(400, { ok: false, error: 'سبب الحذف مطلوب' }); Object.assign(updates, { deleted_at: nowIso, status: 'hidden', reject_reason: args.p_reason }); hist = 'admin_delete'; }
          else if (op === 'edit' && args.p_patch) {
            const p = args.p_patch;
            if (p.title !== undefined) updates.title = String(p.title).trim().slice(0, 140);
            if (p.brand !== undefined) updates.brand = String(p.brand).trim().slice(0, 60);
            if (p.model !== undefined) updates.model = String(p.model).trim().slice(0, 80);
            if (p.contact_phone !== undefined) {
              const rawPhone = String(p.contact_phone).trim().slice(0, 32);
              if (rawPhone) updates.contact_phone = normalizePhone(rawPhone) || rawPhone;
            }
            if (p.price !== undefined && Number(p.price) > 0) updates.price = Number(p.price);
            if (p.city !== undefined) updates.city = String(p.city).trim().slice(0, 80);
            if (p.area !== undefined) updates.area = String(p.area).trim().slice(0, 120);
            if (p.description !== undefined) updates.description = String(p.description).slice(0, 2000);
            if (p.defects !== undefined) updates.defects = String(p.defects).slice(0, 1000);
            if (p.admin_note !== undefined) updates.admin_note = String(p.admin_note).slice(0, 1000);
            hist = 'admin_edit';
          } else return send(400, { ok: false, error: 'إجراء غير معروف' });
          const u = await rest(`/rest/v1/marketplace_listings?id=eq.${encodeURIComponent(lid)}`, {
            method: 'PATCH', authToken: jwtAdmin.jwt, headers: { Prefer: 'return=representation' }, body: updates
          });
          if (!u.ok || !Array.isArray(u.json) || !u.json.length) {
            console.error('[marketplace] admin_review jwt', u.status);
            return send(500, { ok: false, error: 'تعذر تنفيذ الإجراء — جرّب تسجيل الدخول بالإيميل مرة أخرى' });
          }
          await rest('/rest/v1/marketplace_listing_status_history', {
            method: 'POST', authToken: jwtAdmin.jwt,
            body: { listing_id: lid, action: hist, actor_type: 'admin', reason: args.p_reason || `بواسطة ${jwtAdmin.actor}` }
          }).catch(() => {});
          return send(200, { ok: true });
        }
        const r = await rpc('mp_admin_review_v2', args);
        const err = mapResult(r, action);
        if (err) return send(err[0], { ok: false, error: err[1], needAdminAuth: err[0] === 401 });
        return send(200, { ok: true });
      }

      if (action === 'admin_handle_report') {
        const rid = String(body.reportId || '').trim();
        if (!rid) return send(400, { ok: false, error: 'معرّف البلاغ مطلوب' });
        if (jwtAdmin && !adminUser) {
          const rep = await rest(`/rest/v1/marketplace_reports?id=eq.${encodeURIComponent(rid)}`, {
            method: 'PATCH', authToken: jwtAdmin.jwt, headers: { Prefer: 'return=representation' },
            body: { status: body.status === 'dismissed' ? 'dismissed' : 'resolved', resolved_at: new Date().toISOString() }
          });
          if (!rep.ok) return send(500, { ok: false, error: 'تعذر تحديث البلاغ' });
          const row = Array.isArray(rep.json) ? rep.json[0] : rep.json;
          if (body.hideListing && row && row.listing_id) {
            await rest(`/rest/v1/marketplace_listings?id=eq.${encodeURIComponent(row.listing_id)}`, {
              method: 'PATCH', authToken: jwtAdmin.jwt,
              body: { status: 'hidden', hidden_by: 'admin', updated_at: new Date().toISOString() }
            });
          }
          return send(200, { ok: true });
        }
        const r = await rpc('mp_admin_handle_report_v2', {
          p_username: adminUser, p_password: adminPass, p_report_id: rid,
          p_status: body.status === 'dismissed' ? 'dismissed' : 'resolved',
          p_hide_listing: !!body.hideListing
        });
        const err = mapResult(r, action);
        if (err) return send(err[0], { ok: false, error: err[1], needAdminAuth: err[0] === 401 });
        return send(200, { ok: true });
      }

      return send(400, { ok: false, error: 'إجراء إداري غير معروف' });
    }

    // ---------------- seller auth → DB session token ----------------
    if (action === 'auth') {
      if (!allow('a:' + ip, 10, 10 * 60_000)) return send(429, { ok: false, error: 'محاولات دخول كثيرة — حاول بعد قليل' });
      const r = await rpc('mp_seller_login_v2', { p_phone: String(body.phone || ''), p_password: String(body.password || '') });
      const err = mapResult(r, action);
      if (err) return send(err[0], { ok: false, error: err[0] === 401 ? 'رقم الموبايل أو كلمة المرور غير صحيحة' : err[1] });
      return send(200, { ok: true, token: r.json.token, name: r.json.name });
    }

    if (action === 'report') {
      if (!allow('r:' + ip, 6, 60 * 60_000)) return send(429, { ok: false, error: 'عدد البلاغات كبير — حاول لاحقًا' });
      const reason = REPORT_REASONS.includes(body.reason) ? body.reason : null;
      const id = Number(body.id);
      if (!reason || !Number.isInteger(id) || id <= 0) return send(400, { ok: false, error: 'بيانات البلاغ غير مكتملة' });
      const r = await rpc('mp_report_v2', {
        p_public_id: id, p_kind: body.kind === 'seller' ? 'seller' : 'listing', p_reason: reason,
        p_details: String(body.details || '').replace(/[\u0000-\u001f<>]/g, ' ').slice(0, 600),
        p_token: String(body.token || ''), p_ip_hash: ipHash(req)
      });
      const err = mapResult(r, action);
      if (err) return send(err[0], { ok: false, error: err[1] });
      return send(200, { ok: true });
    }

    const token = String(body.token || '');
    if (!token) return send(401, { ok: false, error: 'سجّل دخولك لتأكيد هويتك أولًا', needAuth: true });

    if (action === 'mine') {
      const r = await rpc('mp_my_listings_v2', { p_token: token });
      const err = mapResult(r, action);
      if (err) return send(err[0], { ok: false, error: err[1], needAuth: err[0] === 401 });
      return send(200, { ok: true, listings: (r.json.listings || []).map((l) => Object.fromEntries(MINE_COLS.split(',').map((c) => [c, l[c] ?? null]))) });
    }

    if (action === 'submit') {
      if (!allow('s:' + ip, 6, 60 * 60_000)) return send(429, { ok: false, error: 'محاولات نشر كثيرة — حاول لاحقًا' });
      const v = validateListingPayload(body.payload || {});
      if (!v.ok) return send(400, { ok: false, error: v.errors[0], errors: v.errors });
      if (!body.image) return send(400, { ok: false, error: 'صورة الجهاز مطلوبة' });
      const img = validateImageDataUrl(body.image);
      if (img.error) return send(400, { ok: false, error: img.error });
      // marketplace_listings.defects/description/area are NOT NULL in the
      // live DB and the RPC NULLIFs empty strings, so an ad with those
      // optional fields left blank crashed with 23502 (generic toast).
      // Fill sensible defaults here so submission works even before
      // SQL 57 relaxes the columns; admin can edit before approving.
      v.value.defects = v.value.defects || 'لا يوجد عيوب مذكورة';
      v.value.description = v.value.description || v.value.title;
      v.value.area = v.value.area || v.value.city;
      const r = await rpc('mp_submit_listing_v2', {
        p_token: token, p_payload: v.value, p_image_data_url: img.dataUrl,
        p_terms: { version: TERMS_VERSION, clauses: Array.isArray(body.clauses) ? body.clauses.map((x) => x === true) : [] },
        p_ip_hash: ipHash(req)
      });
      const err = mapResult(r, action);
      if (err) return send(err[0], { ok: false, error: err[1], needAuth: err[0] === 401 });
      return send(200, { ok: true, listing: r.json.listing });
    }

    if (action === 'update') {
      const op = String(body.op || '');
      if (!['edit', 'mark_sold', 'request_hide', 'reactivate'].includes(op)) return send(400, { ok: false, error: 'إجراء غير معروف' });
      if (!allow('u:' + ip, 30, 60 * 60_000)) return send(429, { ok: false, error: 'محاولات كثيرة' });
      let patch = {};
      let cleanImage = null;
      if (op === 'edit') {
        const v = validateListingPayload(body.patch || {}, { partial: true });
        if (!v.ok) return send(400, { ok: false, error: v.errors[0], errors: v.errors });
        patch = v.value;
        if (body.image) {
          const img = validateImageDataUrl(body.image);
          if (img.error) return send(400, { ok: false, error: img.error });
          cleanImage = img.dataUrl;
        }
      }
      const r = await rpc('mp_seller_update_v2', {
        p_token: token, p_listing_id: String(body.listingId || ''), p_action: op,
        p_patch: patch, p_image_data_url: cleanImage
      });
      const err = mapResult(r, action);
      if (err) return send(err[0], { ok: false, error: err[1], needAuth: err[0] === 401 });
      return send(200, { ok: true, result: r.json.result });
    }

    return send(400, { ok: false, error: 'إجراء غير معروف' });
  } catch (e) {
    console.error('[marketplace] internal', e && e.message);
    return res.status(500).json({ ok: false, error: 'تعذر تنفيذ العملية الآن — جرّب تاني بعد شوية' });
  }
}
