// Client-side image pipeline for marketplace ads: validate → decode (EXIF orientation
// applied) → downscale → re-encode to WebP (JPEG fallback) → loop quality until small.
// Re-encoding through <canvas> removes all EXIF/GPS metadata.
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_INPUT_BYTES = 15 * 1024 * 1024;
export const TARGET_BYTES = 140 * 1024;
export const HARD_LIMIT_BYTES = 340 * 1024;

const toBlob = (canvas, type, q) => new Promise((res) => canvas.toBlob((b) => res(b), type, q));
const blobToDataUrl = (b) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(b); });

// Some browsers (iOS Safari) re-embed EXIF in canvas JPEG output — strip
// APPn/comment segments client-side too so the upload is clean first time.
export async function stripJpegMetadata(blob) {
  if (!blob || blob.type !== 'image/jpeg') return blob;
  try {
    const buf = new Uint8Array(await blob.arrayBuffer());
    if (buf[0] !== 0xff || buf[1] !== 0xd8) return blob;
    const parts = [buf.slice(0, 2)];
    let i = 2;
    while (i + 4 <= buf.length) {
      if (buf[i] !== 0xff) return blob;
      const m = buf[i + 1];
      if (m === 0xda || m === 0xd9) { parts.push(buf.slice(i)); break; }
      const len = (buf[i + 2] << 8) | buf[i + 3];
      if (len < 2 || i + 2 + len > buf.length) return blob;
      const isApp = m >= 0xe0 && m <= 0xef;
      if (!((isApp && m !== 0xe0 && m !== 0xee) || m === 0xfe)) parts.push(buf.slice(i, i + 2 + len));
      i += 2 + len;
    }
    return new Blob(parts, { type: 'image/jpeg' });
  } catch (e) { return blob; }
}

async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { /* fallback below */ }
  }
  return await new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); res(img); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('decode')); };
    img.src = url;
  });
}

export async function compressImageFile(file, { maxSide = 1280 } = {}) {
  if (!file) throw new Error('اختر صورة أولًا');
  if (!ALLOWED.includes(file.type)) throw new Error('نوع الملف غير مدعوم — الصيغ المسموحة: JPG / PNG / WebP');
  if (file.size > MAX_INPUT_BYTES) throw new Error('الصورة كبيرة جدًا (الحد 15 ميجا قبل الضغط)');
  let bmp;
  try { bmp = await decode(file); } catch (e) { throw new Error('تعذر قراءة الصورة — جرّب صورة أخرى'); }
  const w0 = bmp.width; const h0 = bmp.height;
  if (Math.min(w0, h0) < 200) throw new Error('الصورة صغيرة جدًا — اختر صورة أوضح للجهاز');
  let scale = Math.min(1, maxSide / Math.max(w0, h0));
  let best = null;
  for (let pass = 0; pass < 4 && !best; pass++) {
    const w = Math.round(w0 * scale); const h = Math.round(h0 * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, w, h);
    for (const q of [0.82, 0.74, 0.66, 0.58, 0.5]) {
      let blob = await toBlob(canvas, 'image/webp', q);
      if (!blob || blob.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', q); // browsers without WebP encoder
      if (blob && blob.size <= TARGET_BYTES) { best = { blob, w, h }; break; }
      if (blob && q === 0.5 && blob.size <= HARD_LIMIT_BYTES) { best = { blob, w, h }; break; }
    }
    scale *= 0.82; // still too big → shrink dimensions a little and retry (keeps device details readable)
  }
  if (bmp.close) bmp.close();
  if (!best) throw new Error('تعذر ضغط الصورة للحجم المطلوب — جرّب صورة أبسط');
  const clean = await stripJpegMetadata(best.blob);
  return { dataUrl: await blobToDataUrl(clean), bytes: clean.size, width: best.w, height: best.h, type: clean.type, originalBytes: file.size };
}
