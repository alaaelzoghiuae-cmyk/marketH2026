import React, { useEffect, useMemo, useState } from 'react';
import {
  Smartphone, MapPin, Plus, Trash2, Check, Share2, Star, MessageCircle,
  Scale, X, ShoppingCart, Package, Truck, Layers, Clock, Heart, Copy, RefreshCw
} from 'lucide-react';
import { recordNetworkEgress, recordCacheHit, estimateJsonBytes } from '../lib/egressTelemetry.js';

// ============================================================================
// Helper: Public/Client Supabase RPC & REST caller (Column-Explicit)
// ============================================================================
async function callSbRpc(sbUrl, sbKey, fnName, payload) {
  const base = String(sbUrl || '').replace(/\/+$/, '');
  if (!base || !sbKey) return { ok: false, error: 'Supabase غير مهيأ' };
  const res = await fetch(`${base}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: {
      apikey: sbKey,
      Authorization: `Bearer ${sbKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload || {}),
  });
  const data = await res.json().catch(() => null);
  recordNetworkEgress(`rpc:${fnName}`, estimateJsonBytes(data));
  if (!res.ok) return { ok: false, error: data?.message || `HTTP ${res.status}` };
  return data || { ok: true };
}

// ============================================================================
// Feature #2: Client Saved Devices Garage (client_devices — SQL 47)
// ============================================================================
export function ClientDevicesGaragePanel({
  sbUrl,
  sbKey,
  currentClient,
  onOpenCompatForModel,
  onSearchStoreForModel,
  showToast,
}) {
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [brand, setBrand] = useState('Samsung');
  const [model, setModel] = useState('');
  const [nickname, setNickname] = useState('');

  const loadDevices = async () => {
    if (!currentClient?.id) return;
    setLoading(true);
    const res = await callSbRpc(sbUrl, sbKey, 'client_get_devices', {
      p_client_id: String(currentClient.id),
      p_client_phone: currentClient.phone || '',
      p_client_password: currentClient.password || '',
    });
    if (res?.ok && Array.isArray(res.devices)) setDevices(res.devices);
    setLoading(false);
  };

  useEffect(() => {
    loadDevices();
  }, [currentClient?.id]);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!brand.trim() || !model.trim()) return;
    setSaving(true);
    const res = await callSbRpc(sbUrl, sbKey, 'client_save_device', {
      p_client_id: String(currentClient.id),
      p_brand: brand.trim(),
      p_model: model.trim(),
      p_nickname: nickname.trim(),
      p_notes: '',
      p_client_phone: currentClient.phone || '',
      p_client_password: currentClient.password || '',
    });
    setSaving(false);
    if (!res?.ok) {
      showToast('تعذّر حفظ الجهاز على السيرفر — تأكد من تشغيل SQL 47.', 'error');
      return;
    }
    setModel('');
    setNickname('');
    await loadDevices();
    showToast('تم حفظ الجهاز في حسابك بنجاح ✓', 'success');
  };

  const handleDelete = async (id) => {
    const res = await callSbRpc(sbUrl, sbKey, 'client_delete_device', {
      p_client_id: String(currentClient.id),
      p_device_id: id,
      p_client_phone: currentClient.phone || '',
      p_client_password: currentClient.password || '',
    });
    if (!res?.ok) {
      showToast('فشل حذف الجهاز من السيرفر.', 'error');
      return;
    }
    setDevices((prev) => prev.filter((d) => d.id !== id));
    showToast('تم حذف الجهاز ✓', 'success');
  };

  return (
    <div className="bg-surface border border-line rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h4 className="text-sm sm:text-base font-black text-fg flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-[#0071E3]" />
            <span>أجهزتي المحفوظة</span>
          </h4>
          <p className="text-xs text-muted mt-0.5">
            احفظ موبايلاتك للوصول الفوري لتوافقاتها أو البحث عن إكسسواراتها بضغطة زر.
          </p>
        </div>
        <button type="button" onClick={loadDevices} className="p-2 rounded-xl bg-surface2 text-muted hover:text-fg">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
        <input
          value={brand}
          onChange={(e) => setBrand(e.target.value)}
          placeholder="الشركة (Samsung)"
          className="rounded-xl bg-surface2 border border-line px-3 py-2 text-xs font-bold text-fg"
          required
        />
        <input
          value={model}
          onChange={(e) => setModel(e.target.value)}
          placeholder="الموديل (مثال: A30)"
          className="rounded-xl bg-surface2 border border-line px-3 py-2 text-xs font-bold text-fg"
          required
        />
        <input
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          placeholder="اسم مميز (اختياري)"
          className="rounded-xl bg-surface2 border border-line px-3 py-2 text-xs font-bold text-fg"
        />
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0071E3] hover:bg-[#0062C4] text-white text-xs font-extrabold py-2 px-3"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{saving ? 'جاري الحفظ...' : 'حفظ الجهاز'}</span>
        </button>
      </form>

      {devices.length === 0 ? (
        <div className="text-xs text-muted bg-surface2/60 rounded-xl p-4 text-center">
          لا توجد أجهزة محفوظة حالياً. أضف جهازك الأول أعلاه.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {devices.map((d) => (
            <div key={d.id} className="rounded-xl bg-surface2 border border-line p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-black text-fg truncate">
                  {d.brand} {d.model} {d.nickname ? `(${d.nickname})` : ''}
                </div>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {onOpenCompatForModel && (
                    <button
                      type="button"
                      onClick={() => onOpenCompatForModel(`${d.brand} ${d.model}`)}
                      className="px-2.5 py-1 rounded-lg bg-[#0071E3]/15 text-[#0071E3] dark:text-[#2997FF] text-[11px] font-extrabold"
                    >
                      عرض التوافقات
                    </button>
                  )}
                  {onSearchStoreForModel && (
                    <button
                      type="button"
                      onClick={() => onSearchStoreForModel(d.model)}
                      className="px-2.5 py-1 rounded-lg bg-surface border border-line text-fg text-[11px] font-bold"
                    >
                      بحث بالمتجر
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleDelete(d.id)}
                className="p-1.5 rounded-lg bg-rose-500/10 text-rose-600 shrink-0"
                title="حذف الجهاز"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Feature #3: Client Address Book UI (client_addresses — SQL 45)
// ============================================================================
export function ClientAddressBookPanel({
  sbUrl,
  sbKey,
  currentClient,
  onSelectAddress = null,
  compact = false,
  showToast,
}) {
  const [addresses, setAddresses] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [label, setLabel] = useState('المنزل');
  const [governorate, setGovernorate] = useState('');
  const [addressText, setAddressText] = useState('');
  const [phone, setPhone] = useState(currentClient?.phone || '');
  const [isDefault, setIsDefault] = useState(false);

  const loadAddresses = async () => {
    if (!currentClient?.id) return;
    setLoading(true);
    const res = await callSbRpc(sbUrl, sbKey, 'client_get_addresses', {
      p_client_id: String(currentClient.id),
      p_client_phone: currentClient.phone || '',
      p_client_password: currentClient.password || '',
    });
    if (res?.ok && Array.isArray(res.addresses)) setAddresses(res.addresses);
    setLoading(false);
  };

  useEffect(() => {
    loadAddresses();
  }, [currentClient?.id]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (addressText.trim().length < 5) {
      showToast('يرجى كتابة عنوان تفصيلي واضح (5 أحرف على الأقل).', 'error');
      return;
    }
    setSaving(true);
    const res = await callSbRpc(sbUrl, sbKey, 'client_save_address', {
      p_client_id: String(currentClient.id),
      p_label: label.trim() || 'عنوان محفوظ',
      p_governorate: governorate.trim(),
      p_address_text: addressText.trim(),
      p_phone: phone.trim(),
      p_is_default: isDefault,
      p_client_phone: currentClient.phone || '',
      p_client_password: currentClient.password || '',
    });
    setSaving(false);
    if (!res?.ok) {
      showToast('فشل حفظ العنوان على السيرفر.', 'error');
      return;
    }
    setAddressText('');
    setGovernorate('');
    await loadAddresses();
    showToast('تم حفظ العنوان في دفترك بنجاح ✓', 'success');
  };

  const handleDelete = async (id) => {
    const res = await callSbRpc(sbUrl, sbKey, 'client_delete_address', {
      p_client_id: String(currentClient.id),
      p_address_id: id,
      p_client_phone: currentClient.phone || '',
      p_client_password: currentClient.password || '',
    });
    if (!res?.ok) {
      showToast('فشل حذف العنوان.', 'error');
      return;
    }
    setAddresses((prev) => prev.filter((a) => a.id !== id));
    showToast('تم حذف العنوان ✓', 'success');
  };

  if (compact) {
    if (!addresses.length) return null;
    return (
      <div className="space-y-2">
        <div className="text-[11px] font-extrabold text-muted flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-[#0071E3]" />
          <span>اختر من دفتر عناوينك المحفوظة:</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {addresses.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => onSelectAddress && onSelectAddress(`${a.governorate ? a.governorate + ' - ' : ''}${a.addressText}`)}
              className="px-3 py-1.5 rounded-xl bg-surface2 hover:border-[#0071E3] border border-line text-xs font-bold text-fg transition"
            >
              {a.label}{a.governorate ? ` (${a.governorate})` : ''}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-surface border border-line rounded-2xl p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h4 className="text-sm sm:text-base font-black text-fg flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#0071E3]" />
            <span>دفتر العناوين المحفوظة</span>
          </h4>
          <p className="text-xs text-muted mt-0.5">احفظ عناوين المحل أو المنزل للاختيار السريع عند إتمام الطلب.</p>
        </div>
        <button type="button" onClick={loadAddresses} className="p-2 rounded-xl bg-surface2 text-muted">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <form onSubmit={handleSave} className="space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="التسمية (المحل / المنزل)" className="rounded-xl bg-surface2 border border-line px-3 py-2 text-xs font-bold text-fg" />
          <input value={governorate} onChange={(e) => setGovernorate(e.target.value)} placeholder="المحافظة (مثال: الدقهلية)" className="rounded-xl bg-surface2 border border-line px-3 py-2 text-xs font-bold text-fg" />
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="رقم تواصل بديل" className="rounded-xl bg-surface2 border border-line px-3 py-2 text-xs font-bold text-fg" />
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={addressText}
            onChange={(e) => setAddressText(e.target.value)}
            placeholder="العنوان التفصيلي (الشارع، رقم المبنى، علامة مميزة)..."
            className="flex-1 rounded-xl bg-surface2 border border-line px-3 py-2 text-xs font-bold text-fg"
            required
          />
          <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-[#0071E3] hover:bg-[#0062C4] text-white text-xs font-extrabold">
            {saving ? 'جاري الحفظ...' : '+ إضافة عنوان'}
          </button>
        </div>
        <label className="inline-flex items-center gap-2 text-xs font-bold text-muted cursor-pointer">
          <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} className="w-3.5 h-3.5 accent-[#0071E3]" />
          <span>تعيين كعنوان افتراضي</span>
        </label>
      </form>

      {addresses.length > 0 && (
        <div className="space-y-2">
          {addresses.map((a) => (
            <div key={a.id} className="rounded-xl bg-surface2 border border-line p-3 flex items-start justify-between gap-2">
              <div className="text-xs space-y-0.5">
                <div className="font-black text-fg flex items-center gap-2">
                  <span>{a.label}</span>
                  {a.governorate && <span className="text-[#0071E3]">({a.governorate})</span>}
                  {a.isDefault && <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 text-[10px]">افتراضي</span>}
                </div>
                <div className="text-muted">{a.addressText}</div>
                {a.phone && <div className="text-[11px] font-mono text-muted">{a.phone}</div>}
              </div>
              <button type="button" onClick={() => handleDelete(a.id)} className="p-1.5 rounded-lg bg-rose-500/10 text-rose-600">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Feature #5: Storefront Product Compare Drawer (Up to 3 Store Products)
// ============================================================================
export function ProductCompareModal({ items = [], onClose, onRemove, onAddToCart, getPrice, formatMoney }) {
  const [diffOnly, setDiffOnly] = useState(false);
  if (!items.length) return null;

  const rows = [
    { label: 'السعر', render: (p) => formatMoney(getPrice(p)) },
    { label: 'القسم', render: (p) => p.category || '—' },
    { label: 'الجودة', render: (p) => p.qualityGrade || p.quality_grade || 'قياسي' },
    { label: 'التوفر', render: (p) => (Number(p.stock) > 0 && !p.soldOut ? `متوفر (${p.stock})` : 'نافد حالياً') },
    { label: 'الألوان', render: (p) => (Array.isArray(p.colors) && p.colors.length ? p.colors.join('، ') : '—') },
    { label: 'الضمان', render: (p) => p.warrantyText || p.warranty_text || 'حسب سياسة المتجر' },
  ];

  const visibleRows = diffOnly
    ? rows.filter((r) => new Set(items.map((p) => String(r.render(p)))).size > 1)
    : rows;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5" onClick={onClose}>
      <div className="elz-modal-enter bg-surface border border-line rounded-3xl max-w-4xl w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()} dir="rtl">
        <div className="flex items-center justify-between border-b border-line pb-3">
          <h3 className="text-base sm:text-lg font-black text-fg flex items-center gap-2">
            <Scale className="w-5 h-5 text-[#0071E3]" />
            <span>مقارنة منتجات المتجر ({items.length})</span>
          </h3>
          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-xs font-bold text-muted cursor-pointer">
              <input type="checkbox" checked={diffOnly} onChange={(e) => setDiffOnly(e.target.checked)} className="w-3.5 h-3.5 accent-[#0071E3]" />
              <span>إظهار الفروقات فقط</span>
            </label>
            <button type="button" onClick={onClose} className="w-8 h-8 rounded-xl bg-surface2 text-fg flex items-center justify-center">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-start border-collapse">
            <thead>
              <tr>
                <th className="p-2.5 text-muted font-extrabold border-b border-line w-28">المعيار</th>
                {items.map((p) => (
                  <th key={p.id} className="p-2.5 border-b border-line align-top min-w-[160px]">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-black text-fg text-xs leading-snug">{p.name}</span>
                      <button type="button" onClick={() => onRemove(p.id)} className="text-rose-500 shrink-0"><X className="w-3.5 h-3.5" /></button>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visibleRows.map((r) => (
                <tr key={r.label}>
                  <td className="p-2.5 font-extrabold text-muted bg-surface2/40">{r.label}</td>
                  {items.map((p) => (
                    <td key={p.id} className="p-2.5 font-bold text-fg">{r.render(p)}</td>
                  ))}
                </tr>
              ))}
              <tr>
                <td className="p-2.5 font-extrabold text-muted bg-surface2/40">الإجراء</td>
                {items.map((p) => (
                  <td key={p.id} className="p-2.5">
                    <button
                      type="button"
                      disabled={!(Number(p.stock) > 0 && !p.soldOut)}
                      onClick={() => onAddToCart && onAddToCart(p)}
                      className="w-full py-2 px-3 rounded-xl bg-[#0071E3] hover:bg-[#0062C4] disabled:opacity-40 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                    >
                      <ShoppingCart className="w-3.5 h-3.5" />
                      <span>أضف للسلة</span>
                    </button>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Feature #7: Shareable Cart & Quote Link Button (shared_carts — SQL 47)
// ============================================================================
export function ShareCartButton({ sbUrl, sbKey, cart = {}, currentClient = null, showToast }) {
  const [busy, setBusy] = useState(false);
  const [sharedUrl, setSharedUrl] = useState('');
  // Cart state is an object map { partId: { qty, color } } (array tolerated).
  const cartEntries = Array.isArray(cart)
    ? cart.map((c) => [c.partId || c.id, c])
    : Object.entries(cart || {});

  const handleShare = async () => {
    if (!cartEntries.length) return;
    setBusy(true);
    const items = cartEntries.map(([partId, c]) => ({
      partId,
      qty: Number(c?.qty) || 1,
      color: c?.color || '',
    }));
    const res = await callSbRpc(sbUrl, sbKey, 'create_shared_cart', {
      p_items: items,
      p_note: 'سلة مشتركة من ELZOGHBI MARKET',
      p_label: currentClient?.name || 'زائر',
    });
    setBusy(false);
    if (!res?.ok || !res.code) {
      showToast('تعذّر إنشاء رابط السلة على السيرفر — تأكد من تشغيل SQL 47.', 'error');
      return;
    }
    const url = `${window.location.origin}${window.location.pathname}?share_cart=${encodeURIComponent(res.code)}`;
    setSharedUrl(url);
    try {
      await navigator.clipboard?.writeText(url);
      showToast(`تم إنشاء ونسخ رابط السلة (${res.code}) ✓`, 'success');
    } catch {
      showToast(`تم إنشاء رابط السلة: ${res.code}`, 'success');
    }
  };

  return (
    <div className="space-y-1.5">
      <button
        type="button"
        onClick={handleShare}
        disabled={busy || !cartEntries.length}
        className="w-full py-2 px-3 rounded-xl bg-surface2 hover:border-[#0071E3] border border-line text-xs font-extrabold text-fg inline-flex items-center justify-center gap-1.5 transition"
      >
        <Share2 className="w-3.5 h-3.5 text-[#0071E3]" />
        <span>{busy ? 'جاري إنشاء الرابط...' : 'مشاركة السلة كرابط / عرض سعر'}</span>
      </button>
      {sharedUrl && (
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[11px]">
          <input readOnly value={sharedUrl} className="bg-transparent text-fg font-mono flex-1 outline-none truncate" />
          <button
            type="button"
            onClick={() => { navigator.clipboard?.writeText(sharedUrl); showToast('تم النسخ ✓', 'success'); }}
            className="text-emerald-600 font-black inline-flex items-center gap-1 shrink-0"
          >
            <Copy className="w-3 h-3" /> نسخ
          </button>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Feature #8: Interactive Governorate Shipping Estimator
// ============================================================================
export function GovernorateShippingEstimator({ siteSettings, subtotalBase = 0, formatMoney }) {
  const govRates = useMemo(() => {
    const raw = siteSettings?.governorateShipping || siteSettings?.shippingRates;
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      return Object.entries(raw)
        .filter(([, v]) => Number(v) >= 0)
        .map(([name, fee]) => ({ name, fee: Number(fee) }));
    }
    return [];
  }, [siteSettings]);

  const [selectedGov, setSelectedGov] = useState(govRates[0]?.name || '');
  const freeThreshold = Number(siteSettings?.freeShippingThreshold || 0);
  if (!govRates.length && freeThreshold <= 0) return null;

  const activeRate = govRates.find((g) => g.name === selectedGov);
  const remaining = freeThreshold > 0 ? Math.max(0, freeThreshold - subtotalBase) : 0;
  const pct = freeThreshold > 0 ? Math.min(100, Math.round((subtotalBase / freeThreshold) * 100)) : 0;

  return (
    <div className="rounded-2xl bg-surface2/70 border border-line p-3.5 space-y-2.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="font-extrabold text-fg inline-flex items-center gap-1.5">
          <Truck className="w-4 h-4 text-[#0071E3]" />
          <span>حاسبة التوصيل للمحافظات</span>
        </span>
        {activeRate && (
          <span className="font-black text-[#0071E3]">
            {remaining === 0 && freeThreshold > 0 ? 'شحن مجاني ✓' : formatMoney(activeRate.fee)}
          </span>
        )}
      </div>

      {govRates.length > 0 && (
        <select
          value={selectedGov}
          onChange={(e) => setSelectedGov(e.target.value)}
          className="w-full rounded-xl bg-surface border border-line px-3 py-2 text-xs font-bold text-fg"
        >
          {govRates.map((g) => (
            <option key={g.name} value={g.name}>{g.name} — {formatMoney(g.fee)}</option>
          ))}
        </select>
      )}

      {freeThreshold > 0 && (
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] font-bold">
            <span className="text-muted">
              {remaining > 0 ? `باقي ${formatMoney(remaining)} للحصول على الشحن المجاني` : 'مبروك! طلبك مؤهل للشحن المجاني ✓'}
            </span>
            <span className="text-[#0071E3]">{pct}%</span>
          </div>
          <div className="h-2 rounded-full bg-surface overflow-hidden border border-line">
            <div className="h-full bg-[#0071E3] transition-all duration-300" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Features #9 & #10: Product Reviews + Product Q&A (product_reviews & product_questions)
// ============================================================================
export function ProductReviewsAndQaPanel({ sbUrl, sbKey, partId, currentClient, showToast }) {
  const [tab, setTab] = useState('reviews'); // reviews | qa
  const [reviews, setReviews] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(false);

  // Review form
  const [rName, setRName] = useState(currentClient?.name || '');
  const [rRating, setRRating] = useState(5);
  const [rComment, setRComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Q&A form
  const [qName, setQName] = useState(currentClient?.name || '');
  const [qText, setQText] = useState('');

  useEffect(() => {
    if (!partId || !sbUrl || !sbKey) return;
    let cancelled = false;
    const base = String(sbUrl).replace(/\/+$/, '');
    const headers = { apikey: sbKey, Authorization: `Bearer ${sbKey}` };
    setLoading(true);
    Promise.all([
      fetch(`${base}/rest/v1/product_reviews?part_id=eq.${encodeURIComponent(partId)}&approved=eq.true&select=id,reviewer_name,rating,comment,admin_reply,created_at&order=created_at.desc&limit=20`, { headers }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
      fetch(`${base}/rest/v1/product_questions?part_id=eq.${encodeURIComponent(partId)}&published=eq.true&select=id,asker_name,question,answer,created_at&order=created_at.desc&limit=20`, { headers }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
    ]).then(([revs, qs]) => {
      if (cancelled) return;
      setReviews(Array.isArray(revs) ? revs : []);
      setQuestions(Array.isArray(qs) ? qs : []);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [partId, sbUrl, sbKey]);

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (rName.trim().length < 2) return;
    setSubmitting(true);
    const res = await callSbRpc(sbUrl, sbKey, 'submit_product_review', {
      p_part_id: String(partId),
      p_reviewer_name: rName.trim(),
      p_rating: Number(rRating),
      p_comment: rComment.trim(),
      p_phone: currentClient?.phone || '',
    });
    setSubmitting(false);
    if (!res?.ok) {
      showToast(res?.error === 'rate_limited' ? 'تم إرسال عدة تقييمات مؤخراً — حاول بعد قليل.' : 'تعذّر إرسال التقييم حالياً.', 'error');
      return;
    }
    setRComment('');
    showToast('تم استلام تقييمك على السيرفر وسيظهر فور مراجعة الإدارة ✓', 'success');
  };

  const handleSubmitQuestion = async (e) => {
    e.preventDefault();
    if (qText.trim().length < 4) return;
    setSubmitting(true);
    const res = await callSbRpc(sbUrl, sbKey, 'submit_product_question', {
      p_part_id: String(partId),
      p_asker_name: qName.trim() || 'عميل',
      p_question: qText.trim(),
    });
    setSubmitting(false);
    if (!res?.ok) {
      showToast('تعذّر إرسال السؤال حالياً.', 'error');
      return;
    }
    setQText('');
    showToast('تم إرسال سؤالك للإدارة وسيظهر مع الرد قريباً ✓', 'success');
  };

  return (
    <div className="rounded-2xl border border-line bg-surface2/50 p-4 space-y-3" dir="rtl">
      <div className="flex gap-2 border-b border-line pb-2.5">
        <button
          type="button"
          onClick={() => setTab('reviews')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold transition ${tab === 'reviews' ? 'bg-[#0071E3] text-white' : 'bg-surface text-fg'}`}
        >
          <Star className="w-3.5 h-3.5" />
          <span>التقييمات ({reviews.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('qa')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold transition ${tab === 'qa' ? 'bg-[#0071E3] text-white' : 'bg-surface text-fg'}`}
        >
          <MessageCircle className="w-3.5 h-3.5" />
          <span>الأسئلة والأجوبة ({questions.length})</span>
        </button>
      </div>

      {tab === 'reviews' && (
        <div className="space-y-3">
          {loading ? (
            <div className="text-xs text-muted">جاري تحميل التقييمات...</div>
          ) : reviews.length === 0 ? (
            <div className="text-xs text-muted">لا توجد تقييمات معتمدة لهذا المنتج بعد. كن أول من يقيّمه!</div>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {reviews.map((rv) => (
                <div key={rv.id} className="rounded-xl bg-surface border border-line p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-black text-fg">{rv.reviewer_name}</span>
                    <span className="text-amber-500 font-black">{'★'.repeat(rv.rating)}{'☆'.repeat(5 - rv.rating)}</span>
                  </div>
                  {rv.comment && <p className="text-muted leading-relaxed">{rv.comment}</p>}
                  {rv.admin_reply && (
                    <div className="mt-1.5 p-2 rounded-lg bg-[#0071E3]/10 text-[#0071E3] dark:text-[#2997FF] text-[11px] font-bold">
                      رد ELZOGHBI MARKET: {rv.admin_reply}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleSubmitReview} className="space-y-2 pt-2 border-t border-line">
            <div className="text-[11px] font-extrabold text-fg">أضف تقييمك:</div>
            <div className="flex flex-wrap gap-2">
              <input value={rName} onChange={(e) => setRName(e.target.value)} placeholder="اسمك" required className="flex-1 min-w-[120px] rounded-xl bg-surface border border-line px-3 py-1.5 text-xs font-bold text-fg" />
              <select value={rRating} onChange={(e) => setRRating(Number(e.target.value))} className="rounded-xl bg-surface border border-line px-2.5 py-1.5 text-xs font-bold text-fg">
                {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} نجوم</option>)}
              </select>
            </div>
            <div className="flex gap-2">
              <input value={rComment} onChange={(e) => setRComment(e.target.value)} placeholder="اكتب رأيك في المنتج..." className="flex-1 rounded-xl bg-surface border border-line px-3 py-1.5 text-xs font-bold text-fg" />
              <button type="submit" disabled={submitting} className="px-3.5 py-1.5 rounded-xl bg-[#0071E3] text-white text-xs font-extrabold">إرسال</button>
            </div>
          </form>
        </div>
      )}

      {tab === 'qa' && (
        <div className="space-y-3">
          {questions.length === 0 ? (
            <div className="text-xs text-muted">لا توجد أسئلة منشورة بعد. اسألنا عن هذا المنتج وسنرد عليك!</div>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {questions.map((q) => (
                <div key={q.id} className="rounded-xl bg-surface border border-line p-3 text-xs space-y-1.5">
                  <div className="font-black text-fg">س ({q.asker_name}): {q.question}</div>
                  {q.answer && (
                    <div className="text-emerald-700 dark:text-emerald-300 font-bold bg-emerald-500/10 rounded-lg p-2">
                      ج: {q.answer}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          <form onSubmit={handleSubmitQuestion} className="space-y-2 pt-2 border-t border-line">
            <div className="flex gap-2">
              <input value={qName} onChange={(e) => setQName(e.target.value)} placeholder="اسمك" className="w-32 rounded-xl bg-surface border border-line px-2.5 py-1.5 text-xs font-bold text-fg" />
              <input value={qText} onChange={(e) => setQText(e.target.value)} placeholder="اسأل عن التوافق أو الخامة أو الضمان..." required className="flex-1 rounded-xl bg-surface border border-line px-3 py-1.5 text-xs font-bold text-fg" />
              <button type="submit" disabled={submitting} className="px-3.5 py-1.5 rounded-xl bg-[#0071E3] text-white text-xs font-extrabold">اسأل</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Feature #11: Visual Warranty & Return Ticket Timeline Tracker
// ============================================================================
export function WarrantyTimelineTracker({ returnsList = [] }) {
  if (!returnsList.length) return null;
  const steps = ['تم استلام الطلب', 'قيد الفحص الفني', 'قرار الضمان', 'مكتمل'];
  const getStepIdx = (st) => {
    const s = String(st || '');
    if (s.includes('مكتمل') || s.includes('تم الاستبدال') || s.includes('تم الرد') || s.includes('مغلق')) return 3;
    if (s.includes('موافق') || s.includes('مرفوض') || s.includes('قرار')) return 2;
    if (s.includes('فحص') || s.includes('مراجعة')) return 1;
    return 0;
  };
  return (
    <div className="space-y-2.5">
      {returnsList.slice(0, 5).map((r) => {
        const idx = getStepIdx(r.status);
        return (
          <div key={r.id} className="rounded-2xl bg-surface border border-line p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-black text-fg">{r.partName || r.part_name || 'طلب ضمان'}</span>
              <span className="px-2 py-0.5 rounded-full bg-[#0071E3]/10 text-[#0071E3] font-extrabold text-[11px]">{r.status || 'جديد'}</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {steps.map((label, i) => (
                <div key={label} className="space-y-1">
                  <div className={`h-1.5 rounded-full ${i <= idx ? 'bg-[#0071E3]' : 'bg-surface2'}`} />
                  <div className={`text-[10px] font-bold truncate ${i <= idx ? 'text-fg' : 'text-muted'}`}>{label}</div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ============================================================================
// Feature #12: Recently Viewed Products Rail (Live Stock & Price Hydrated)
// ============================================================================
export function RecentlyViewedRail({ partIds = [], parts = [], onOpenPart, getPrice, formatMoney }) {
  const items = useMemo(() => {
    const byId = new Map(parts.map((p) => [String(p.id), p]));
    return partIds.map((id) => byId.get(String(id))).filter(Boolean).slice(0, 8);
  }, [partIds, parts]);

  if (!items.length) return null;

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-base sm:text-lg font-black text-fg flex items-center gap-2">
          <Clock className="w-4 h-4 text-[#0071E3]" />
          <span>شاهدته مؤخراً</span>
        </h3>
      </div>
      <div className="flex gap-3 overflow-x-auto no-scrollbar pb-2">
        {items.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => onOpenPart && onOpenPart(p)}
            className="elz-card-lift shrink-0 w-44 rounded-2xl bg-surface border border-line p-3 text-start flex flex-col gap-2"
          >
            {p.image && (
              <img
                src={p.image}
                alt={p.name}
                loading="lazy"
                decoding="async"
                className="w-full h-24 object-contain rounded-xl bg-surface2 p-1"
              />
            )}
            <div className="text-xs font-extrabold text-fg line-clamp-2">{p.name}</div>
            <div className="mt-auto text-xs font-black text-[#0071E3]">{formatMoney(getPrice(p))}</div>
          </button>
        ))}
      </div>
    </section>
  );
}

// ============================================================================
// Feature #19: Server-Backed Smart Bundles Shelf (product_bundles — SQL 47)
// ============================================================================
let _bundlesMemCache = { ts: 0, rows: null };
export function StorefrontBundlesShelf({ sbUrl, sbKey, parts = [], getPrice, formatMoney, onAddBundleToCart }) {
  const [bundles, setBundles] = useState(() => _bundlesMemCache.rows || []);

  useEffect(() => {
    if (!sbUrl || !sbKey) return;
    if (_bundlesMemCache.rows && Date.now() - _bundlesMemCache.ts < 5 * 60 * 1000) {
      recordCacheHit('product_bundles', 'cache');
      setBundles(_bundlesMemCache.rows);
      return;
    }
    let cancelled = false;
    const base = String(sbUrl).replace(/\/+$/, '');
    fetch(`${base}/rest/v1/product_bundles?active=eq.true&select=id,title,subtitle,part_ids,discount_pct&order=sort_order.asc&limit=10`, {
      headers: { apikey: sbKey, Authorization: `Bearer ${sbKey}` },
    })
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => {
        if (!cancelled && Array.isArray(rows)) {
          recordNetworkEgress('product_bundles', estimateJsonBytes(rows));
          _bundlesMemCache = { ts: Date.now(), rows };
          setBundles(rows);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [sbUrl, sbKey]);

  const hydrated = useMemo(() => {
    const byId = new Map(parts.map((p) => [String(p.id), p]));
    return bundles
      .map((b) => {
        const bParts = (b.part_ids || []).map((id) => byId.get(String(id))).filter(Boolean);
        if (bParts.length < 2) return null;
        const origTotal = bParts.reduce((s, p) => s + Number(getPrice(p) || 0), 0);
        const disc = Math.max(0, Math.min(70, Number(b.discount_pct) || 0));
        const finalTotal = Math.round(origTotal * (1 - disc / 100));
        const allInStock = bParts.every((p) => Number(p.stock) > 0 && !p.soldOut);
        return { ...b, bParts, origTotal, finalTotal, disc, allInStock };
      })
      .filter(Boolean);
  }, [bundles, parts, getPrice]);

  if (!hydrated.length) return null;

  return (
    <section className="space-y-3">
      <h3 className="text-base sm:text-lg font-black text-fg flex items-center gap-2">
        <Package className="w-5 h-5 text-[#0071E3]" />
        <span>باكدجات التوفير</span>
      </h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {hydrated.map((b) => (
          <div key={b.id} className="elz-card-lift rounded-2xl bg-surface border border-line p-4 flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-sm font-black text-fg">{b.title}</div>
                {b.subtitle && <div className="text-xs text-muted mt-0.5">{b.subtitle}</div>}
              </div>
              {b.disc > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-black shrink-0">
                  وفر {b.disc}%
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {b.bParts.map((p) => (
                <span key={p.id} className="px-2.5 py-1 rounded-lg bg-surface2 border border-line text-[11px] font-bold text-fg">
                  {p.name}
                </span>
              ))}
            </div>
            <div className="mt-auto pt-2 border-t border-line flex items-center justify-between gap-3">
              <div>
                {b.disc > 0 && <div className="text-[11px] text-muted line-through">{formatMoney(b.origTotal)}</div>}
                <div className="text-sm font-black text-[#0071E3]">{formatMoney(b.finalTotal)}</div>
              </div>
              <button
                type="button"
                disabled={!b.allInStock}
                onClick={() => onAddBundleToCart && onAddBundleToCart(b.bParts, b.disc)}
                className="px-4 py-2 rounded-xl bg-[#0071E3] hover:bg-[#0062C4] disabled:opacity-40 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                <span>{b.allInStock ? 'أضف الباكدج للسلة' : 'أحد العناصر نافد'}</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

// Cloud Wishlist Sync helper (Feature #6)
export async function syncClientWishlistToServer(sbUrl, sbKey, client, partIds) {
  if (!client?.id) return { ok: false };
  return callSbRpc(sbUrl, sbKey, 'client_sync_wishlist', {
    p_client_id: String(client.id),
    p_part_ids: Array.isArray(partIds) ? partIds.map(String) : [],
    p_client_phone: client.phone || '',
    p_client_password: client.password || '',
  });
}

export async function fetchClientWishlistFromServer(sbUrl, sbKey, client) {
  if (!client?.id) return { ok: false, part_ids: [] };
  return callSbRpc(sbUrl, sbKey, 'client_get_wishlist', {
    p_client_id: String(client.id),
    p_client_phone: client.phone || '',
    p_client_password: client.password || '',
  });
}

export async function fetchSharedCartByCode(sbUrl, sbKey, code) {
  return callSbRpc(sbUrl, sbKey, 'get_shared_cart', { p_code: String(code || '').trim() });
}
