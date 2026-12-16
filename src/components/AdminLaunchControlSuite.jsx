import React, { useMemo, useState } from 'react';
import {
  Activity, ArrowDown, ArrowUp, Bell, Check, Clock, CreditCard, DollarSign,
  ExternalLink, Eye, Flame, Globe, Image, Lock, MessageCircle, Moon, Package,
  Percent, Plus, RefreshCw, Save, Search, Shield, ShoppingCart, Sparkles, Sun, Trash2
} from 'lucide-react';
import {
  buildCustomerWhatsappUrl,
  computeBulkRepricePreview,
  computeMarginInfo,
  computePartnerInstallments,
  evaluateFlashOffer,
  getStoreWhatsappNumber
} from '../lib/storeConfig.js';

/**
 * Section 8.1: Admin Installment Partners Table (default empty; hidden on storefront until >=1 active partner).
 */
export function AdminInstallmentPartnersPanel({ siteSettings = {}, saveSiteSettingsImmediate, showToast }) {
  const partners = Array.isArray(siteSettings.installmentPartners) ? siteSettings.installmentPartners : [];
  const [form, setForm] = useState({ name: '', months: 12, ratePct: 0, downPaymentPct: 0, minAmount: 500, active: true });
  const [samplePrice, setSamplePrice] = useState(10000);

  const saveList = (nextList) => {
    saveSiteSettingsImmediate && saveSiteSettingsImmediate((prev) => ({ ...prev, installmentPartners: nextList }));
  };

  const addPartner = (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      showToast && showToast('اكتب اسم شركة التقسيط أو البنك أولاً.', 'warning');
      return;
    }
    const next = [
      ...partners,
      {
        id: `inst_${Date.now()}`,
        name: form.name.trim(),
        months: Math.max(1, Number(form.months) || 6),
        ratePct: Math.max(0, Number(form.ratePct) || 0),
        downPaymentPct: Math.min(90, Math.max(0, Number(form.downPaymentPct) || 0)),
        minAmount: Math.max(0, Number(form.minAmount) || 0),
        active: Boolean(form.active)
      }
    ];
    saveList(next);
    setForm({ name: '', months: 12, ratePct: 0, downPaymentPct: 0, minAmount: 500, active: true });
    showToast && showToast('✓ تم إضافة شريك التقسيط وحفظه على السيرفر.', 'success');
  };

  const toggleActive = (id) => {
    saveList(partners.map((p) => (p.id === id ? { ...p, active: !p.active } : p)));
  };

  const removePartner = (id) => {
    saveList(partners.filter((p) => p.id !== id));
    showToast && showToast('تم حذف شريك التقسيط.', 'info');
  };

  const previewPlans = useMemo(() => computePartnerInstallments(samplePrice, partners), [samplePrice, partners]);

  return (
    <div dir="rtl" className="bg-surface border border-line rounded-2xl p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-black text-fg flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-accent-text" />
            <span>شركاء التقسيط وحاسبة الأقساط (القسم 8.1)</span>
          </h3>
          <p className="text-[11px] text-muted">
            تختفي حاسبة التقسيط تلقائياً من صفحات المنتجات والسلة حتى تضيف شريكاً واحداً مفعّلاً على الأقل.
          </p>
        </div>
        <span className={`px-2.5 py-1 rounded-full text-[11px] font-black ${partners.some((p) => p.active) ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300' : 'bg-surface2 text-muted'}`}>
          {partners.some((p) => p.active) ? `مفعّل (${partners.filter((p) => p.active).length} شريك)` : 'مخفي حتى إضافة شريك'}
        </span>
      </div>

      <form onSubmit={addPartner} className="grid grid-cols-2 md:grid-cols-6 gap-2 bg-surface2/60 p-3 rounded-xl border border-line text-xs">
        <input
          type="text"
          value={form.name}
          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          placeholder="اسم الشريك / البنك"
          className="col-span-2 px-2.5 py-1.5 rounded-lg bg-surface border border-line text-fg"
        />
        <input
          type="number"
          min="1"
          max="60"
          value={form.months}
          onChange={(e) => setForm((f) => ({ ...f, months: e.target.value }))}
          placeholder="الشهور"
          className="px-2.5 py-1.5 rounded-lg bg-surface border border-line text-fg"
        />
        <input
          type="number"
          min="0"
          step="0.5"
          value={form.ratePct}
          onChange={(e) => setForm((f) => ({ ...f, ratePct: e.target.value }))}
          placeholder="النسبة %"
          className="px-2.5 py-1.5 rounded-lg bg-surface border border-line text-fg"
        />
        <input
          type="number"
          min="0"
          max="90"
          step="1"
          value={form.downPaymentPct}
          onChange={(e) => setForm((f) => ({ ...f, downPaymentPct: e.target.value }))}
          placeholder="المقدم %"
          className="px-2.5 py-1.5 rounded-lg bg-surface border border-line text-fg"
        />
        <button type="submit" className="px-3 py-1.5 rounded-lg bg-accent text-accent-ink font-extrabold flex items-center justify-center gap-1">
          <Plus className="w-3.5 h-3.5" /> إضافة
        </button>
      </form>

      {partners.length > 0 && (
        <div className="overflow-x-auto border border-line rounded-xl">
          <table className="w-full text-xs text-right">
            <thead className="bg-surface2 text-muted">
              <tr>
                <th className="p-2">الشريك</th>
                <th className="p-2">المدة</th>
                <th className="p-2">الفائدة %</th>
                <th className="p-2">المقدم %</th>
                <th className="p-2">الحالة</th>
                <th className="p-2">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {partners.map((p) => (
                <tr key={p.id}>
                  <td className="p-2 font-extrabold text-fg">{p.name}</td>
                  <td className="p-2">{p.months} شهر</td>
                  <td className="p-2">{p.ratePct}%</td>
                  <td className="p-2">{p.downPaymentPct}%</td>
                  <td className="p-2">
                    <button
                      type="button"
                      onClick={() => toggleActive(p.id)}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black ${p.active ? 'bg-emerald-500/15 text-emerald-600' : 'bg-surface2 text-muted'}`}
                    >
                      {p.active ? 'مفعّل' : 'متوقف'}
                    </button>
                  </td>
                  <td className="p-2">
                    <button type="button" onClick={() => removePartner(p.id)} className="text-rose-500 hover:underline font-bold">
                      حذف
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {previewPlans.length > 0 && (
        <div className="bg-surface2/50 border border-line rounded-xl p-3 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-extrabold text-fg">معاينة حساب التقسيط لسعر تجريبي:</span>
            <input
              type="number"
              value={samplePrice}
              onChange={(e) => setSamplePrice(Number(e.target.value) || 0)}
              className="w-28 px-2 py-1 rounded-lg bg-surface border border-line text-fg font-mono"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {previewPlans.map((pl) => (
              <div key={pl.id} className="bg-surface border border-line rounded-xl p-2.5 flex items-center justify-between">
                <div>
                  <div className="font-extrabold text-fg">{pl.name} ({pl.months} شهر)</div>
                  <div className="text-[10px] text-muted">
                    مقدم: {pl.downPayment.toLocaleString()} ج.م · إجمالي التكلفة: {pl.totalCost.toLocaleString()} ج.م
                  </div>
                </div>
                <div className="font-black text-accent-text">{pl.monthly.toLocaleString()} ج.م/شهر</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Section 8.6: Homepage Showcase Picker (search, drag/reorder, dark/light preview, server-first).
 */
export function AdminShowcasePickerPanel({ parts = [], siteSettings = {}, saveSiteSettingsImmediate, formatMoney, showToast }) {
  const initialIds = Array.isArray(siteSettings.featuredShowcaseIds) ? siteSettings.featuredShowcaseIds : [];
  const [pickedIds, setPickedIds] = useState(initialIds);
  const [search, setSearch] = useState('');
  const [previewMode, setPreviewMode] = useState('light');
  const [dragIdx, setDragIdx] = useState(null);

  const partMap = useMemo(() => new Map((parts || []).map((p) => [String(p.id), p])), [parts]);
  const pickedParts = useMemo(() => pickedIds.map((id) => partMap.get(String(id))).filter(Boolean), [pickedIds, partMap]);

  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (parts || [])
      .filter((p) => p && !pickedIds.includes(p.id))
      .filter((p) => !q || String(p.name || '').toLowerCase().includes(q) || String(p.sku || '').toLowerCase().includes(q))
      .slice(0, 18);
  }, [parts, pickedIds, search]);

  const moveItem = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= pickedIds.length) return;
    const copy = [...pickedIds];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setPickedIds(copy);
  };

  const handleDrop = (targetIdx) => {
    if (dragIdx === null || dragIdx === targetIdx) return;
    const copy = [...pickedIds];
    const [moved] = copy.splice(dragIdx, 1);
    copy.splice(targetIdx, 0, moved);
    setPickedIds(copy);
    setDragIdx(null);
  };

  const handleSave = () => {
    saveSiteSettingsImmediate && saveSiteSettingsImmediate((prev) => ({ ...prev, featuredShowcaseIds: pickedIds }));
    showToast && showToast(`✓ تم حفظ ${pickedIds.length} منتج في واجهة العرض الرئيسية على السيرفر.`, 'success');
  };

  return (
    <div dir="rtl" className="bg-surface border border-line rounded-2xl p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-black text-fg flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-accent-text" />
            <span>اختيار وترتيب منتجات الواجهة الرئيسية (القسم 8.6)</span>
          </h3>
          <p className="text-[11px] text-muted">ابحث، اسحب لترتيب الأولوية، عاين في الوضع الفاتح والداكن، واحفظ مباشرة على السيرفر.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPreviewMode((m) => (m === 'light' ? 'dark' : 'light'))}
            className="px-3 py-1.5 rounded-xl bg-surface2 border border-line text-xs font-bold text-fg flex items-center gap-1"
          >
            {previewMode === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            <span>معاينة {previewMode === 'light' ? 'داكن' : 'فاتح'}</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-3.5 py-1.5 rounded-xl bg-go text-go-ink text-xs font-extrabold flex items-center gap-1"
          >
            <Save className="w-3.5 h-3.5" /> حفظ الترتيب ({pickedIds.length})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-muted absolute right-2.5 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث بالاسم أو SKU لإضافة منتج..."
              className="w-full pr-8 pl-2.5 py-1.5 rounded-xl bg-surface2 border border-line text-xs text-fg"
            />
          </div>
          <div className="max-h-64 overflow-y-auto space-y-1.5">
            {searchResults.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-2 p-2 rounded-xl bg-surface2/50 border border-line text-xs">
                <div className="min-w-0">
                  <div className="font-bold text-fg truncate">{p.name}</div>
                  <div className="text-[10px] text-muted">{formatMoney ? formatMoney(p.basePrice) : `${p.basePrice} ج.م`}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setPickedIds((prev) => [...prev, p.id])}
                  className="px-2.5 py-1 rounded-lg bg-accent text-accent-ink font-extrabold shrink-0"
                >
                  + أضف
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className={`rounded-2xl p-3 border border-line space-y-2 ${previewMode === 'dark' ? 'bg-[#111318] text-white' : 'bg-[#F5F5F7] text-[#1D1D1F]'}`}>
          <div className="text-xs font-black opacity-80">معاينة العرض ({previewMode === 'dark' ? 'الوضع الداكن' : 'الوضع الفاتح'}) — اسحب لإعادة الترتيب:</div>
          <div className="space-y-1.5 max-h-64 overflow-y-auto">
            {pickedParts.map((p, idx) => (
              <div
                key={p.id}
                draggable
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDrop(idx)}
                className={`p-2 rounded-xl border flex items-center justify-between gap-2 text-xs cursor-move ${previewMode === 'dark' ? 'bg-[#1D1D1F] border-white/15' : 'bg-white border-black/10'}`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-5 h-5 rounded-full bg-accent/20 text-accent-text font-black text-[10px] flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <span className="font-bold truncate">{p.name}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button type="button" onClick={() => moveItem(idx, -1)} className="p-1 rounded hover:bg-black/10"><ArrowUp className="w-3.5 h-3.5" /></button>
                  <button type="button" onClick={() => moveItem(idx, 1)} className="p-1 rounded hover:bg-black/10"><ArrowDown className="w-3.5 h-3.5" /></button>
                  <button type="button" onClick={() => setPickedIds((prev) => prev.filter((x) => x !== p.id))} className="p-1 text-rose-500"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              </div>
            ))}
            {pickedParts.length === 0 && (
              <div className="text-center py-8 text-xs opacity-60">لم يتم اختيار منتجات مميزة بعد.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Section 8.8: Demo/Maintenance Banner Toggles + Bulk Repricing Tool (with Preview Diff & Audit Log).
 */
export function AdminLaunchBannersAndRepricingPanel({
  parts = [],
  models = [],
  brands = [],
  siteSettings = {},
  saveSiteSettingsImmediate,
  setParts,
  sbUpsert,
  markLocalUpsert,
  auditAdminAction,
  showToast
}) {
  const [rule, setRule] = useState({ brand: 'ALL', category: 'ALL', mode: 'percent', value: 0, roundTo: 5 });
  const [applying, setApplying] = useState(false);

  const brandNames = useMemo(() => [...new Set((brands || []).map((b) => (typeof b === 'string' ? b : b?.name)).filter(Boolean))], [brands]);
  const categories = useMemo(() => [...new Set((parts || []).map((p) => p?.category).filter(Boolean))], [parts]);
  const preview = useMemo(() => computeBulkRepricePreview(parts, models, rule), [parts, models, rule]);

  const handleApplyRepricing = async () => {
    if (!preview.matchedCount) return;
    if (rule.mode === 'percent' && (Number(rule.value) < -50 || Number(rule.value) > 200)) { showToast && showToast('نسبة التعديل لازم تكون بين -50% و +200%.', 'error'); return; }
    if (!window.confirm(`تأكيد إعادة تسعير ${preview.matchedCount} منتج؟ راجع المعاينة قبل التنفيذ.`)) return;
    setApplying(true);
    try {
      const changeMap = new Map(preview.changes.map((c) => [String(c.id), c.newPrice]));
      const updatedParts = parts
        .filter((p) => changeMap.has(String(p.id)))
        .map((p) => ({ ...p, basePrice: changeMap.get(String(p.id)) }));

      const ok = sbUpsert ? await sbUpsert('spare_parts', updatedParts) : false;
      if (!ok) {
        showToast && showToast('فشل حفظ التسعير الجماعي على السيرفر.', 'error');
        return;
      }
      if (setParts) {
        setParts((prev) => prev.map((p) => (changeMap.has(String(p.id)) ? { ...p, basePrice: changeMap.get(String(p.id)) } : p)));
      }
      if (markLocalUpsert) updatedParts.forEach((p) => markLocalUpsert('parts', p));
      if (auditAdminAction) {
        auditAdminAction({
          action: 'bulk_repricing_applied',
          entityType: 'spare_parts',
          details: { rule, matchedCount: preview.matchedCount, totalDelta: preview.totalDelta }
        });
      }
      showToast && showToast(`✓ تم تحديث أسعار ${preview.matchedCount} منتج على السيرفر وتسجيل العملية في سجل التدقيق.`, 'success');
      setRule((r) => ({ ...r, value: 0 }));
    } finally {
      setApplying(false);
    }
  };

  return (
    <div dir="rtl" className="space-y-4">
      {/* Demo & Maintenance Banners */}
      <div className="bg-surface border border-line rounded-2xl p-4 space-y-3">
        <h3 className="text-sm font-black text-fg">بنرات الإطلاق التجريبي والصيانة (القسم 8.8)</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="flex items-center justify-between p-3 rounded-xl bg-surface2 border border-line cursor-pointer">
            <div>
              <div className="font-extrabold text-fg">إظهار بانر النسخة التجريبية (Demo)</div>
              <div className="text-[10px] text-muted">أغلقه عند الإطلاق الرسمي لإخفاء أي تنبيه تجريبي.</div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(siteSettings.showDemoBanner)}
              onChange={(e) => saveSiteSettingsImmediate && saveSiteSettingsImmediate((prev) => ({ ...prev, showDemoBanner: e.target.checked }))}
            />
          </label>
          <label className="flex items-center justify-between p-3 rounded-xl bg-surface2 border border-line cursor-pointer">
            <div>
              <div className="font-extrabold text-fg">إظهار بانر الصيانة المؤقتة</div>
              <div className="text-[10px] text-muted">يُغلق بضغطة واحدة لبدء البيع المباشر.</div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(siteSettings.showMaintenanceBanner)}
              onChange={(e) => saveSiteSettingsImmediate && saveSiteSettingsImmediate((prev) => ({ ...prev, showMaintenanceBanner: e.target.checked }))}
            />
          </label>
        </div>
      </div>

      {/* Bulk Repricing Tool */}
      <div className="bg-surface border border-line rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-fg flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-accent-text" />
              <span>أداة إعادة التسعير الجماعي للإطلاق (مع معاينة وسجل تدقيق)</span>
            </h3>
            <p className="text-[11px] text-muted">تعديل الأسعار حسب البراند أو القسم بنسبة % أو مبلغ ثابت مع معاينة الفروقات قبل التأكيد.</p>
          </div>
          <button
            type="button"
            disabled={!preview.matchedCount || applying}
            onClick={handleApplyRepricing}
            className="px-4 py-2 rounded-xl bg-go text-go-ink text-xs font-black disabled:opacity-40"
          >
            {applying ? 'جاري التطبيق...' : `تأكيد وتطبيق على ${preview.matchedCount} منتج`}
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-xs">
          <select value={rule.brand} onChange={(e) => setRule((r) => ({ ...r, brand: e.target.value }))} className="px-2.5 py-1.5 rounded-lg bg-surface2 border border-line text-fg">
            <option value="ALL">كل البراندات</option>
            {brandNames.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
          <select value={rule.category} onChange={(e) => setRule((r) => ({ ...r, category: e.target.value }))} className="px-2.5 py-1.5 rounded-lg bg-surface2 border border-line text-fg">
            <option value="ALL">كل الأقسام</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={rule.mode} onChange={(e) => setRule((r) => ({ ...r, mode: e.target.value }))} className="px-2.5 py-1.5 rounded-lg bg-surface2 border border-line text-fg">
            <option value="percent">نسبة مئوية (%)</option>
            <option value="fixed">مبلغ ثابت (ج.م)</option>
          </select>
          <input
            type="number"
            value={rule.value}
            onChange={(e) => setRule((r) => ({ ...r, value: Number(e.target.value) }))}
            placeholder="القيمة (+ أو -)"
            className="px-2.5 py-1.5 rounded-lg bg-surface2 border border-line text-fg"
          />
          <select value={rule.roundTo} onChange={(e) => setRule((r) => ({ ...r, roundTo: Number(e.target.value) }))} className="px-2.5 py-1.5 rounded-lg bg-surface2 border border-line text-fg">
            <option value={1}>بدون تقريب</option>
            <option value={5}>تقريب لأقرب 5 ج.م</option>
            <option value={10}>تقريب لأقرب 10 ج.م</option>
            <option value={50}>تقريب لأقرب 50 ج.م</option>
          </select>
        </div>

        {preview.matchedCount > 0 && (
          <div className="max-h-56 overflow-y-auto border border-line rounded-xl">
            <table className="w-full text-xs text-right">
              <thead className="bg-surface2 text-muted sticky top-0">
                <tr>
                  <th className="p-2">المنتج</th>
                  <th className="p-2">السعر الحالي</th>
                  <th className="p-2">السعر الجديد</th>
                  <th className="p-2">الفرق</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {preview.changes.slice(0, 60).map((c) => (
                  <tr key={c.id}>
                    <td className="p-2 font-bold text-fg">{c.name}</td>
                    <td className="p-2 text-muted">{c.oldPrice} ج.م</td>
                    <td className="p-2 font-black text-accent-text">{c.newPrice} ج.م</td>
                    <td className={`p-2 font-bold ${c.delta >= 0 ? 'text-emerald-600' : 'text-rose-500'}`}>
                      {c.delta >= 0 ? `+${c.delta}` : c.delta} ({c.deltaPct}%)
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Section 8.13: Flash Offers Scheduler (auto-expires server-side & restores price even if dashboard closed).
 */
export function AdminFlashOffersPanel({ parts = [], siteSettings = {}, saveSiteSettingsImmediate, showToast }) {
  const offers = Array.isArray(siteSettings.flashOffers) ? siteSettings.flashOffers : [];
  const [form, setForm] = useState({ partId: '', flashPrice: '', discountPct: 10, stockCap: 10, startsAt: '', endsAt: '' });

  const partMap = useMemo(() => new Map((parts || []).map((p) => [String(p.id), p])), [parts]);

  const addOffer = (e) => {
    e.preventDefault();
    if (!form.partId || !form.endsAt) {
      showToast && showToast('اختر المنتج وتاريخ انتهاء العرض أولاً.', 'warning');
      return;
    }
    const next = [
      {
        id: `flash_${Date.now()}`,
        partId: form.partId,
        flashPrice: Number(form.flashPrice) || 0,
        discountPct: Number(form.discountPct) || 0,
        stockCap: Math.max(1, Number(form.stockCap) || 10),
        claimedCount: 0,
        startsAt: form.startsAt || new Date().toISOString(),
        endsAt: new Date(form.endsAt).toISOString(),
        active: true
      },
      ...offers
    ];
    saveSiteSettingsImmediate && saveSiteSettingsImmediate((prev) => ({ ...prev, flashOffers: next }));
    setForm({ partId: '', flashPrice: '', discountPct: 10, stockCap: 10, startsAt: '', endsAt: '' });
    showToast && showToast('✓ تم جدولة عرض الفلاش على السيرفر — يرجع السعر الأصلي تلقائياً عند الانتهاء.', 'success');
  };

  const removeOffer = (id) => {
    saveSiteSettingsImmediate && saveSiteSettingsImmediate((prev) => ({ ...prev, flashOffers: offers.filter((o) => o.id !== id) }));
  };

  return (
    <div dir="rtl" className="bg-surface border border-line rounded-2xl p-4 space-y-4">
      <div>
        <h3 className="text-sm font-black text-fg flex items-center gap-2">
          <Flame className="w-4 h-4 text-rose-500" />
          <span>عروض الفلاش المجدولة (القسم 8.13)</span>
        </h3>
        <p className="text-[11px] text-muted">ينتهي العرض تلقائياً بانتهاء الوقت أو نفاد السقف، ويعود السعر الأصلي تلقائياً حتى لو كانت لوحة التحكم مغلقة.</p>
      </div>

      <form onSubmit={addOffer} className="grid grid-cols-2 md:grid-cols-6 gap-2 bg-surface2/60 p-3 rounded-xl border border-line text-xs">
        <select value={form.partId} onChange={(e) => setForm((f) => ({ ...f, partId: e.target.value }))} className="col-span-2 px-2 py-1.5 rounded-lg bg-surface border border-line text-fg">
          <option value="">اختر المنتج...</option>
          {parts.slice(0, 150).map((p) => (
            <option key={p.id} value={p.id}>{p.name} ({p.basePrice} ج.م)</option>
          ))}
        </select>
        <input type="number" value={form.discountPct} onChange={(e) => setForm((f) => ({ ...f, discountPct: e.target.value }))} placeholder="خصم %" className="px-2 py-1.5 rounded-lg bg-surface border border-line text-fg" />
        <input type="number" value={form.stockCap} onChange={(e) => setForm((f) => ({ ...f, stockCap: e.target.value }))} placeholder="سقف الكمية" className="px-2 py-1.5 rounded-lg bg-surface border border-line text-fg" />
        <input type="datetime-local" value={form.endsAt} onChange={(e) => setForm((f) => ({ ...f, endsAt: e.target.value }))} className="px-2 py-1.5 rounded-lg bg-surface border border-line text-fg" />
        <button type="submit" className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-extrabold">جدولة العرض</button>
      </form>

      <div className="space-y-2">
        {offers.map((o) => {
          const p = partMap.get(String(o.partId));
          const st = evaluateFlashOffer(o);
          return (
            <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-surface2/50 border border-line text-xs">
              <div>
                <div className="font-extrabold text-fg">{p?.name || o.partId}</div>
                <div className="text-[10px] text-muted">
                  خصم {o.discountPct}% · سقف {o.stockCap} · ينتهي: {new Date(o.endsAt).toLocaleString('ar-EG')}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${st.isActive ? 'bg-emerald-500/15 text-emerald-600' : 'bg-surface text-muted'}`}>
                  {st.status === 'active' ? 'نشط الآن' : st.status === 'expired' ? 'منتهي (السعر عاد للأصلي)' : st.status}
                </span>
                <button type="button" onClick={() => removeOffer(o.id)} className="text-rose-500 font-bold">حذف</button>
              </div>
            </div>
          );
        })}
        {offers.length === 0 && <div className="text-center text-xs text-muted py-4">لا توجد عروض فلاش مجدولة حالياً.</div>}
      </div>
    </div>
  );
}

/**
 * Section 8.10: WhatsApp Cart Recovery Panel (manual wa.me send only, mark contacted/recovered).
 */
export function AdminCartRecoveryPanel({ siteSettings = {}, saveSiteSettingsImmediate, formatMoney, showToast }) {
  const abandonedCarts = Array.isArray(siteSettings.abandonedCarts) ? siteSettings.abandonedCarts : [];

  const updateStatus = (id, status) => {
    const next = abandonedCarts.map((c) => (c.id === id ? { ...c, status, updatedAt: new Date().toISOString() } : c));
    saveSiteSettingsImmediate && saveSiteSettingsImmediate((prev) => ({ ...prev, abandonedCarts: next }));
    showToast && showToast(`✓ تم تحديث حالة السلة إلى: ${status === 'recovered' ? 'تم الاسترداد' : 'تم التواصل'}`, 'success');
  };

  return (
    <div dir="rtl" className="bg-surface border border-line rounded-2xl p-4 space-y-3">
      <div>
        <h3 className="text-sm font-black text-fg flex items-center gap-2">
          <ShoppingCart className="w-4 h-4 text-accent-text" />
          <span>استرداد السلات المتروكة عبر واتساب (القسم 8.10)</span>
        </h3>
        <p className="text-[11px] text-muted">إرسال يدوي عبر wa.me فقط بضغطة واحدة مع ملخص السلة — بدون أي إرسال تلقائي غير رسمي.</p>
      </div>

      <div className="space-y-2">
        {abandonedCarts.map((c) => {
          const itemsSummary = (c.items || []).map((i) => `- ${i.name} × ${i.qty}`).join('\n');
          const msg = `أهلاً ${c.customerName || 'بحضرتك'} من الزغبي ماركت 👋\nلاحظنا إنك سيبت منتجات في السلة:\n${itemsSummary}\nالإجمالي: ${c.total || 0} ج.م\nتحب نأكدلك الطلب أو نساعدك في أي استفسار؟`;
          const waHref = buildCustomerWhatsappUrl(c.phone, msg);
          return (
            <div key={c.id} className="p-3 rounded-xl bg-surface2/60 border border-line flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <div className="font-extrabold text-fg">{c.customerName || 'عميل'} · <span className="font-mono">{c.phone}</span></div>
                <div className="text-[11px] text-muted">
                  {(c.items || []).length} منتج · الإجمالي: {formatMoney ? formatMoney(c.total) : `${c.total} ج.م`} · {c.updatedAt ? new Date(c.updatedAt).toLocaleString('ar-EG') : ''}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {waHref && (
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => updateStatus(c.id, 'contacted')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-extrabold flex items-center gap-1"
                  >
                    <MessageCircle className="w-3.5 h-3.5" /> واتساب يدوي
                  </a>
                )}
                <button type="button" onClick={() => updateStatus(c.id, 'contacted')} className="px-2.5 py-1.5 rounded-lg bg-surface border border-line font-bold text-fg">
                  تم التواصل
                </button>
                <button type="button" onClick={() => updateStatus(c.id, 'recovered')} className="px-2.5 py-1.5 rounded-lg bg-go text-go-ink font-extrabold">
                  تم الاسترداد ✓
                </button>
              </div>
            </div>
          );
        })}
        {abandonedCarts.length === 0 && (
          <div className="text-center py-6 text-xs text-muted">لا توجد سلات متروكة مسجلة حالياً.</div>
        )}
      </div>
    </div>
  );
}

/**
 * Sections 8.4, 8.5, 8.12, 8.14, 8.15, 8.16, 8.17 + 6.2 + 6.3:
 * Unified Launch Switches, Single-Source WhatsApp, External Photo Host, Web Push, OTP, Google Places, and Health Panel.
 */
export function AdminIntegrationsAndLaunchPanel({ siteSettings = {}, saveSiteSettingsImmediate, showToast }) {
  const [waInput, setWaInput] = useState(() => getStoreWhatsappNumber(siteSettings));
  const [healthRes, setHealthRes] = useState(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

  const saveWhatsappSingleSource = () => {
    const clean = waInput.trim();
    if (!clean) return;
    const digits = clean.replace(/[^0-9]/g, '');
    const waUrl = digits ? `https://wa.me/${digits}` : '';
    saveSiteSettingsImmediate &&
      saveSiteSettingsImmediate((prev) => ({
        ...prev,
        whatsappNumber: clean,
        contactWhatsapp: clean,
        storeWhatsapp: clean,
        footerConfig: { ...(prev.footerConfig || {}), whatsappUrl: waUrl }
      }));
    showToast && showToast('✓ تم تحديث رقم واتساب الموحد في الفوتر والزر العائم والفواتير والاسترداد على السيرفر.', 'success');
  };

  const runHealthCheck = async () => {
    setCheckingHealth(true);
    try {
      const [h, push, otp, places] = await Promise.all([
        fetch('/api/cron-health?manual=1').then((r) => r.json()).catch(() => ({ ok: false })),
        fetch('/api/push-subscribe').then((r) => r.json()).catch(() => ({ configured: false })),
        fetch('/api/otp-auth').then((r) => r.json()).catch(() => ({ configured: false })),
        fetch('/api/store-reviews-live?action=status').then((r) => r.json()).catch(() => ({ googlePlacesConnected: false }))
      ]);
      setHealthRes({ h, push, otp, places, at: new Date().toLocaleTimeString('ar-EG') });
      showToast && showToast('✓ تم فحص صحة الخدمات والربط السحابي.', 'success');
    } finally {
      setCheckingHealth(false);
    }
  };

  const photoHost = siteSettings.externalPhotoHost || {};
  const webPush = siteSettings.webPushConfig || {};
  const otpCfg = siteSettings.otpLoginConfig || {};

  return (
    <div dir="rtl" className="space-y-4 text-xs">
      {/* 8.4 Single-Source WhatsApp */}
      <div className="bg-surface border border-line rounded-2xl p-4 space-y-2.5">
        <h3 className="text-sm font-black text-fg flex items-center gap-2">
          <MessageCircle className="w-4 h-4 text-emerald-500" />
          <span>رقم واتساب الموحد للمتجر (القسم 8.4 — مصدر الحقيقة الوحيد)</span>
        </h3>
        <p className="text-[11px] text-muted">تغييره هنا يحدّث الفوتر، الزر العائم، الفواتير، استرداد السلة، وقائمة انخفاض الأسعار فوراً على السيرفر.</p>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            dir="ltr"
            value={waInput}
            onChange={(e) => setWaInput(e.target.value)}
            placeholder="+20 10..."
            className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-surface2 border border-line text-fg font-mono"
          />
          <button type="button" onClick={saveWhatsappSingleSource} className="px-4 py-2 rounded-xl bg-go text-go-ink font-black flex items-center gap-1">
            <Save className="w-3.5 h-3.5" /> حفظ وتعميم الرقم
          </button>
        </div>
      </div>

      {/* 8.5, 6.2, 8.16 Feature & Rollout Switches */}
      <div className="bg-surface border border-line rounded-2xl p-4 space-y-3">
        <h3 className="text-sm font-black text-fg flex items-center gap-2">
          <Shield className="w-4 h-4 text-accent-text" />
          <span>مفاتيح إطلاق الخدمات (افتراضي مغلق حتى قرار المالك)</span>
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <label className="p-3 rounded-xl bg-surface2 border border-line flex items-center justify-between gap-2 cursor-pointer">
            <div>
              <div className="font-extrabold text-fg">سوق الموبايلات المستعملة (8.5)</div>
              <div className="text-[10px] text-muted">مخفي افتراضياً — اقلب المفتاح للإطلاق.</div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(siteSettings.enableMarketplace)}
              onChange={(e) => saveSiteSettingsImmediate && saveSiteSettingsImmediate((prev) => ({ ...prev, enableMarketplace: e.target.checked }))}
            />
          </label>
          <label className="p-3 rounded-xl bg-surface2 border border-line flex items-center justify-between gap-2 cursor-pointer">
            <div>
              <div className="font-extrabold text-fg">خدمة «على قد ميزانيتك» (6.2)</div>
              <div className="text-[10px] text-muted">مغلقة افتراضياً خلف مفتاح التحكم.</div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(siteSettings.enableBudgetService)}
              onChange={(e) => saveSiteSettingsImmediate && saveSiteSettingsImmediate((prev) => ({ ...prev, enableBudgetService: e.target.checked }))}
            />
          </label>
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col justify-between">
            <div className="font-extrabold text-amber-700 dark:text-amber-300">الموبايلات المفقودة #14 (8.16)</div>
            <div className="text-[10px] text-muted">مقيّدة داخلياً (INTERNAL) لحين استكمال المراجعة القانونية المصرية (docs/LOST_PHONES_LEGAL_REVIEW_EGYPT.md).</div>
          </div>
        </div>
      </div>

      {/* 8.12 External Photo Host + 8.14 Web Push + 8.15 OTP + 8.17 Google Places */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 8.12 External Photo Host */}
        <div className="bg-surface border border-line rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="font-black text-fg flex items-center gap-1.5"><Image className="w-4 h-4 text-accent-text" /> استضافة صور المراجعات الخارجية (8.12)</h4>
            <input
              type="checkbox"
              checked={Boolean(photoHost.enabled)}
              onChange={(e) => saveSiteSettingsImmediate && saveSiteSettingsImmediate((prev) => ({ ...prev, externalPhotoHost: { ...(prev.externalPhotoHost || {}), enabled: e.target.checked } }))}
            />
          </div>
          <p className="text-[10px] text-muted">بدون Supabase Storage نهائياً — أدخل رابط رفع خارجي موقّع (Cloudinary / ImgBB / Custom).</p>
          <input
            type="url"
            dir="ltr"
            value={photoHost.uploadUrl || ''}
            onChange={(e) => saveSiteSettingsImmediate && saveSiteSettingsImmediate((prev) => ({ ...prev, externalPhotoHost: { ...(prev.externalPhotoHost || {}), uploadUrl: e.target.value } }))}
            placeholder="https://api.cloudinary.com/v1_1/.../image/upload"
            className="w-full px-2.5 py-1.5 rounded-lg bg-surface2 border border-line text-fg font-mono"
          />
          <input
            type="text"
            dir="ltr"
            value={photoHost.uploadPreset || ''}
            onChange={(e) => saveSiteSettingsImmediate && saveSiteSettingsImmediate((prev) => ({ ...prev, externalPhotoHost: { ...(prev.externalPhotoHost || {}), uploadPreset: e.target.value } }))}
            placeholder="Upload Preset (optional)"
            className="w-full px-2.5 py-1.5 rounded-lg bg-surface2 border border-line text-fg font-mono"
          />
        </div>

        {/* 8.14 Web Push */}
        <div className="bg-surface border border-line rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="font-black text-fg flex items-center gap-1.5"><Bell className="w-4 h-4 text-accent-text" /> إشعارات الويب Web Push (8.14)</h4>
            <input
              type="checkbox"
              checked={Boolean(webPush.enabled)}
              onChange={(e) => saveSiteSettingsImmediate && saveSiteSettingsImmediate((prev) => ({ ...prev, webPushConfig: { ...(prev.webPushConfig || {}), enabled: e.target.checked } }))}
            />
          </div>
          <p className="text-[10px] text-muted">أضف VAPID Public Key هنا (و VAPID_PRIVATE_KEY في Vercel Env). معطّلة تلقائياً حتى التهيئة.</p>
          <input
            type="text"
            dir="ltr"
            value={webPush.vapidPublicKey || ''}
            onChange={(e) => saveSiteSettingsImmediate && saveSiteSettingsImmediate((prev) => ({ ...prev, webPushConfig: { ...(prev.webPushConfig || {}), vapidPublicKey: e.target.value } }))}
            placeholder="VAPID Public Key (Base64URL)"
            className="w-full px-2.5 py-1.5 rounded-lg bg-surface2 border border-line text-fg font-mono"
          />
        </div>

        {/* 8.15 OTP Login */}
        <div className="bg-surface border border-line rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="font-black text-fg flex items-center gap-1.5"><Lock className="w-4 h-4 text-accent-text" /> تسجيل الدخول بكود OTP (8.15)</h4>
            <input
              type="checkbox"
              checked={Boolean(otpCfg.enabled)}
              onChange={(e) => saveSiteSettingsImmediate && saveSiteSettingsImmediate((prev) => ({ ...prev, otpLoginConfig: { ...(prev.otpLoginConfig || {}), enabled: e.target.checked } }))}
            />
          </div>
          <p className="text-[10px] text-muted">مستقل عن المزود (Twilio / Vonage / Unifonic / Webhook) عبر Vercel Env — تسجيل الدخول بكلمة المرور يعمل كما هو.</p>
          <select
            value={otpCfg.provider || ''}
            onChange={(e) => saveSiteSettingsImmediate && saveSiteSettingsImmediate((prev) => ({ ...prev, otpLoginConfig: { ...(prev.otpLoginConfig || {}), provider: e.target.value } }))}
            className="w-full px-2.5 py-1.5 rounded-lg bg-surface2 border border-line text-fg"
          >
            <option value="">غير مفعّل (كلمة المرور فقط)</option>
            <option value="twilio">Twilio Verify</option>
            <option value="vonage">Vonage SMS</option>
            <option value="unifonic">Unifonic (مصر والخليج)</option>
            <option value="webhook">Custom HTTPS Webhook</option>
          </select>
        </div>

        {/* 8.17 Google Places Proxy & 6.3 Health Check */}
        <div className="bg-surface border border-line rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="font-black text-fg flex items-center gap-1.5"><Globe className="w-4 h-4 text-accent-text" /> Google Places وفحص الصحة (8.17 & 6.3)</h4>
            <button
              type="button"
              onClick={runHealthCheck}
              disabled={checkingHealth}
              className="px-3 py-1 rounded-lg bg-accent text-accent-ink font-extrabold flex items-center gap-1"
            >
              <RefreshCw className={`w-3 h-3 ${checkingHealth ? 'animate-spin' : ''}`} /> فحص الآن
            </button>
          </div>
          <p className="text-[10px] text-muted">
            وضع zeroKeyMode يعمل افتراضياً عبر OSM/Photon/YellowPages/Trustpilot/Reddit. عند إضافة <code>GOOGLE_PLACES_API_KEY</code> في Vercel Env يعمل البروكسي السيرفري تلقائياً بدون كشف المفتاح في المتصفح.
          </p>
          {healthRes && (
            <div className="p-2 rounded-lg bg-surface2 border border-line space-y-1 text-[11px]">
              <div>آخر فحص: <b>{healthRes.at}</b></div>
              <div>Google Places: <b>{healthRes.places?.googlePlacesConnected ? 'متصل ✓' : 'وضع zeroKeyMode (بدائل مجانية)'}</b></div>
              <div>Web Push Server: <b>{healthRes.push?.configured ? 'جاهز ✓' : 'غير مهيأ بعد'}</b></div>
              <div>OTP Server: <b>{healthRes.otp?.configured ? 'جاهز ✓' : 'غير مهيأ بعد'}</b></div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
