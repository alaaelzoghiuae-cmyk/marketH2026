// Pure validation helpers for the marketplace API (no I/O → unit-testable).

export const CONDITIONS = ['like_new', 'excellent', 'good', 'fair', 'poor'];
export const SCREEN = ['perfect', 'minor_scratches', 'scratched', 'cracked'];
export const BODY = ['perfect', 'minor_wear', 'worn', 'dented'];
export const REPORT_REASONS = ['scam', 'fake_device', 'stolen', 'wrong_info', 'spam', 'abusive', 'other'];
export const MAX_IMAGE_BYTES = 350 * 1024;
export const MAX_IMAGE_SIDE = 1600;
export const MIN_IMAGE_SIDE = 200;

const URL_RE = /(https?:\/\/|www\.|\.com\b|\.net\b|t\.me\/|wa\.me\/|bit\.ly|@[a-z0-9_]{4,})/i;
const LONG_DIGITS_RE = /\d[\d\s\-]{8,}\d/;

// Normalize a WhatsApp number to digits-only E.164 (wa.me-ready).
// Accepts Egyptian local/international, UAE local (05…)/international, and
// generic international numbers, with spaces/dashes/parentheses and
// Arabic-Indic (٠-٩) or Eastern Arabic (۰-۹) digits.
export function normalizePhone(raw) {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim()
    .replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)))
    .replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)));
  if (!/^\+?[\d\s().-]+$/.test(s)) return null;
  let d = s.replace(/\D/g, '');
  if (!d || /^(\d)\1+$/.test(d)) return null;
  if (d.startsWith('00')) d = d.slice(2);
  // Local formats (no country code)
  if (/^01[0125][0-9]{8}$/.test(d)) d = '20' + d.slice(1);        // Egypt 010…
  else if (/^1[0125][0-9]{8}$/.test(d)) d = '20' + d;             // Egypt 10… (no trunk 0)
  else if (/^05[0-9]{8}$/.test(d)) d = '971' + d.slice(1);        // UAE 050…
  // Trunk 0 written after the country code, e.g. +971 050… / +20 010…
  for (const code of ['971', '966', '965', '974', '973', '968', '962', '961', '20', '44', '33', '49', '34', '90', '61', '81', '86', '91']) {
    if (d.startsWith(code + '0')) { d = code + d.slice(code.length + 1); break; }
  }
  if (!/^[1-9][0-9]{9,14}$/.test(d)) return null;
  if (d.startsWith('20') && !/^20(10|11|12|15)[0-9]{8}$/.test(d)) return null;
  if (d.startsWith('971') && !/^971[0-9]{8,9}$/.test(d)) return null;
  return d;
}

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export function validateListingPayload(p, { partial = false } = {}) {
  const errors = [];
  const out = {};
  const need = (k, cond, msg) => { if (!partial || p[k] !== undefined) { if (!cond) errors.push(msg); } };
  const has = (k) => p[k] !== undefined && p[k] !== null;

  if (!partial || has('title')) { out.title = clean(p.title, 90); need('title', out.title.length >= 3, 'اسم الموبايل قصير جدًا'); }
  if (!partial || has('brand')) { out.brand = clean(p.brand, 40); need('brand', out.brand.length >= 2, 'اختر الماركة'); }
  if (!partial || has('model')) { out.model = clean(p.model, 60); need('model', out.model.length >= 1, 'اكتب الموديل'); }
  if (!partial || has('storage')) { out.storage = clean(p.storage, 12); need('storage', /^\d{1,4}\s?(GB|TB|MB)$/i.test(out.storage), 'اختر سعة التخزين'); }
  if (!partial || has('condition')) { out.condition = p.condition; need('condition', CONDITIONS.includes(p.condition), 'اختر حالة الجهاز'); }
  if (!partial || has('screen_condition')) { out.screen_condition = p.screen_condition; need('screen_condition', SCREEN.includes(p.screen_condition), 'اختر حالة الشاشة'); }
  if (!partial || has('body_condition')) { out.body_condition = p.body_condition; need('body_condition', BODY.includes(p.body_condition), 'اختر حالة الهيكل'); }
  if (has('battery_health') && p.battery_health !== '') {
    const b = Number(p.battery_health);
    if (!Number.isFinite(b) || b < 1 || b > 100) errors.push('صحة البطارية من 1 إلى 100');
    else out.battery_health = Math.round(b);
  } else if (has('battery_health')) out.battery_health = null;
  if (has('has_repairs')) out.has_repairs = p.has_repairs === true || p.has_repairs === 'true';
  if (has('defects')) out.defects = clean(p.defects, 600) || null;
  if (has('description')) out.description = clean(p.description, 1200) || null;
  if (!partial || has('price')) {
    const price = Number(p.price);
    out.price = price;
    need('price', Number.isFinite(price) && price >= 100 && price <= 2000000, 'السعر لازم يكون بين 100 و 2,000,000 جنيه');
  }
  if (!partial || has('city')) { out.city = clean(p.city, 40); need('city', out.city.length >= 2, 'اختر المدينة'); }
  if (has('area')) out.area = clean(p.area, 60) || null;
  if (!partial || has('contact_phone')) {
    // Ala's rule (2026-12-19): never block submission on number format.
    // Normalize when possible; otherwise keep as entered so admin can
    // verify/fix it in the dashboard before approving. Only non-empty required.
    const rawPhone = clean(p.contact_phone, 32);
    out.contact_phone = normalizePhone(rawPhone) || rawPhone;
    need('contact_phone', rawPhone.length > 0, 'اكتب رقم واتساب للتواصل');
  }
  if (has('show_contact')) out.show_contact = p.show_contact !== false && p.show_contact !== 'false';

  for (const k of ['title', 'description', 'defects', 'area']) {
    const v = out[k];
    if (v && (URL_RE.test(v) || LONG_DIGITS_RE.test(v))) errors.push('ممنوع وضع روابط أو أرقام تواصل داخل النص — التواصل بيتم عبر زر واتساب');
  }
  return { ok: errors.length === 0, errors: [...new Set(errors)], value: out };
}

// ---------------------------- image inspection -----------------------------
// Strip privacy metadata (EXIF/GPS/XMP/text chunks) server-side instead of
// rejecting the user: some browsers (iOS Safari canvas JPEG) re-embed EXIF
// even after client compression. Returns a cleaned copy; image data untouched.
export function stripImageMetadata(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 32) return buf;
  // JPEG: drop APPn segments (except JFIF APP0 / Adobe APP14) and comments
  // before SOS; compressed scan data after SOS is copied verbatim.
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    const parts = [buf.slice(0, 2)];
    let i = 2;
    while (i + 4 <= buf.length) {
      if (buf[i] !== 0xff) return buf; // malformed — leave for inspect to reject
      const m = buf[i + 1];
      if (m === 0xda) { parts.push(buf.slice(i)); return Buffer.concat(parts); } // SOS + scan + EOI
      if (m === 0xd9) { parts.push(buf.slice(i, i + 2)); return Buffer.concat(parts); }
      if (m >= 0xd0 && m <= 0xd7 || m === 0x01) { parts.push(buf.slice(i, i + 2)); i += 2; continue; }
      const len = buf.readUInt16BE(i + 2);
      if (len < 2 || i + 2 + len > buf.length) return buf;
      const isApp = m >= 0xe0 && m <= 0xef;
      if (!((isApp && m !== 0xe0 && m !== 0xee) || m === 0xfe)) parts.push(buf.slice(i, i + 2 + len));
      i += 2 + len;
    }
    return Buffer.concat(parts);
  }
  // PNG: drop eXIf and text/time ancillary chunks.
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    const drop = new Set(['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME']);
    const parts = [buf.slice(0, 8)];
    let i = 8;
    while (i + 12 <= buf.length) {
      const len = buf.readUInt32BE(i);
      const type = buf.slice(i + 4, i + 8).toString('latin1');
      if (i + 12 + len > buf.length) return buf;
      if (!drop.has(type)) parts.push(buf.slice(i, i + 12 + len));
      i += 12 + len;
      if (type === 'IEND') break;
    }
    return Buffer.concat(parts);
  }
  // WebP: drop EXIF/XMP chunks, fix RIFF size and VP8X feature flags.
  if (buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') {
    const parts = [Buffer.from(buf.slice(0, 12))];
    let i = 12;
    while (i + 8 <= buf.length) {
      const type = buf.slice(i, i + 4).toString('latin1');
      const len = buf.readUInt32LE(i + 4);
      const total = 8 + len + (len % 2);
      if (i + total > buf.length) return buf;
      if (type !== 'EXIF' && type !== 'XMP ') {
        const chunk = Buffer.from(buf.slice(i, i + total));
        if (type === 'VP8X' && chunk.length > 8) chunk[8] &= ~0x0c; // clear EXIF/XMP flags
        parts.push(chunk);
      }
      i += total;
    }
    const out = Buffer.concat(parts);
    out.writeUInt32LE(out.length - 8, 4);
    return out;
  }
  return buf;
}

export function inspectImage(rawBuf) {
  if (!Buffer.isBuffer(rawBuf) || rawBuf.length < 32) return { ok: false, error: 'ملف الصورة غير صالح' };
  const buf = stripImageMetadata(rawBuf);
  if (buf.length > MAX_IMAGE_BYTES) return { ok: false, error: 'حجم الصورة أكبر من الحد المسموح (350 ك.ب بعد الضغط)' };
  let type = null; let w = 0; let h = 0;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    type = 'image/jpeg';
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) { h = buf.readUInt16BE(i + 5); w = buf.readUInt16BE(i + 7); break; }
      i += 2 + buf.readUInt16BE(i + 2);
    }
  } else if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    type = 'image/png'; w = buf.readUInt32BE(16); h = buf.readUInt32BE(20);
  } else if (buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') {
    type = 'image/webp';
    const chunk = buf.slice(12, 16).toString('latin1');
    if (chunk === 'VP8 ') { w = buf.readUInt16LE(26) & 0x3fff; h = buf.readUInt16LE(28) & 0x3fff; }
    else if (chunk === 'VP8L') { const b = buf.readUInt32LE(21); w = (b & 0x3fff) + 1; h = ((b >> 14) & 0x3fff) + 1; }
    else if (chunk === 'VP8X') { w = 1 + buf.readUIntLE(24, 3); h = 1 + buf.readUIntLE(27, 3); }
  }
  if (!type) return { ok: false, error: 'نوع الملف غير مسموح — الصيغ المسموحة: WebP / JPEG / PNG' };
  if (!w || !h) return { ok: false, error: 'تعذر قراءة أبعاد الصورة' };
  if (Math.max(w, h) > MAX_IMAGE_SIDE) return { ok: false, error: 'أبعاد الصورة كبيرة جدًا' };
  if (Math.min(w, h) < MIN_IMAGE_SIDE) return { ok: false, error: 'الصورة صغيرة جدًا — اختر صورة أوضح للجهاز' };
  return { ok: true, type, width: w, height: h, ext: type === 'image/webp' ? 'webp' : type === 'image/png' ? 'png' : 'jpg', buffer: buf };
}

export function decodeDataUrl(s) {
  const m = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(String(s || ''));
  if (!m) return null;
  return Buffer.from(m[2], 'base64');
}

// ------------------------------ WhatsApp link ------------------------------
export function buildWhatsAppUrl({ phone, title, publicId, price }) {
  const p = normalizePhone(phone);
  if (!p) return null;
  const priceTxt = Number(price).toLocaleString('en-US', { maximumFractionDigits: 0 });
  const msg = [
    'مرحباً، رأيت إعلان موبايلك على Elzoghbi Market وأرغب في الاستفسار عنه.',
    `اسم الجهاز: ${clean(title, 90)}`,
    `رقم الإعلان: ${Number(publicId)}`,
    `السعر المعروض: ${priceTxt} جنيه`,
    'هل الجهاز ما زال متاحاً؟'
  ].join('\n');
  return `https://wa.me/${p}?text=${encodeURIComponent(msg)}`;
}
