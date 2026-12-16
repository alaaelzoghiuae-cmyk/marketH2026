import React, { useMemo, useState } from 'react';
import { Check, Layers, Eye, Save, Search, AlertTriangle } from 'lucide-react';
import { detectCategoryNamedModels } from '../lib/storeConfig.js';

/**
 * Section 5.2: Admin Model Mapping Tool for category-named models.
 * Detects models named after categories/accessories (e.g. 75 unmapped models),
 * lets the owner assign Brand, Model Name, and Device Type individually or in bulk,
 * previews every change, and saves server-first. Never auto-maps by guessing.
 */
export default function AdminModelMapper({
  models = [],
  brands = [],
  parts = [],
  setModels,
  sbUpsert,
  markLocalUpsert,
  auditAdminAction,
  showToast
}) {
  const [search, setSearch] = useState('');
  const [onlyFlagged, setOnlyFlagged] = useState(true);
  const [selectedIds, setSelectedIds] = useState([]);
  const [drafts, setDrafts] = useState({}); // { [modelId]: { brand, name, modelType } }
  const [bulkBrand, setBulkBrand] = useState('');
  const [bulkType, setBulkType] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const flaggedModels = useMemo(() => detectCategoryNamedModels(models), [models]);
  const flaggedSet = useMemo(() => new Set(flaggedModels.map((m) => String(m.id))), [flaggedModels]);

  const partCountByModel = useMemo(() => {
    const map = new Map();
    for (const p of parts || []) {
      const k = String(p.modelId || p.model_id || '');
      map.set(k, (map.get(k) || 0) + 1);
    }
    return map;
  }, [parts]);

  const visibleModels = useMemo(() => {
    const base = onlyFlagged ? flaggedModels : models;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (m) =>
        String(m.name || '').toLowerCase().includes(q) ||
        String(m.brand || '').toLowerCase().includes(q)
    );
  }, [onlyFlagged, flaggedModels, models, search]);

  const brandNames = useMemo(() => {
    const list = (brands || []).map((b) => (typeof b === 'string' ? b : b?.name)).filter(Boolean);
    return [...new Set(list)].sort();
  }, [brands]);

  const pendingChanges = useMemo(() => {
    const out = [];
    for (const [id, d] of Object.entries(drafts)) {
      const orig = models.find((m) => String(m.id) === String(id));
      if (!orig) continue;
      const nextBrand = (d.brand ?? orig.brand ?? '').trim();
      const nextName = (d.name ?? orig.name ?? '').trim();
      const nextType = (d.modelType ?? orig.modelType ?? '').trim();
      if (nextBrand !== (orig.brand || '') || nextName !== (orig.name || '') || nextType !== (orig.modelType || '')) {
        out.push({
          id: orig.id,
          orig,
          next: {
            ...orig,
            brand: nextBrand || orig.brand,
            name: nextName || orig.name,
            modelType: nextType,
            aliases: orig.aliases ? `${orig.aliases}, ${orig.name}` : orig.name
          }
        });
      }
    }
    return out;
  }, [drafts, models]);

  const toggleSelect = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAllVisible = () => {
    const visIds = visibleModels.map((m) => m.id);
    const allSelected = visIds.length > 0 && visIds.every((id) => selectedIds.includes(id));
    setSelectedIds(allSelected ? selectedIds.filter((id) => !visIds.includes(id)) : [...new Set([...selectedIds, ...visIds])]);
  };

  const applyBulkDraft = () => {
    if (!selectedIds.length) {
      showToast && showToast('اختر موديل واحد على الأقل للتعديل الجماعي.', 'warning');
      return;
    }
    if (!bulkBrand && !bulkType) {
      showToast && showToast('اختر البراند أو النوع المطلوب تطبيقه أولاً.', 'warning');
      return;
    }
    setDrafts((prev) => {
      const next = { ...prev };
      for (const id of selectedIds) {
        const orig = models.find((m) => m.id === id);
        if (!orig) continue;
        next[id] = {
          brand: bulkBrand || prev[id]?.brand || orig.brand || '',
          name: prev[id]?.name ?? orig.name ?? '',
          modelType: bulkType || prev[id]?.modelType || orig.modelType || ''
        };
      }
      return next;
    });
    showToast && showToast(`تم تجهيز مسودة التعديل لـ ${selectedIds.length} موديل — راجع المعاينة ثم احفظ.`, 'info');
  };

  const handleSaveAll = async () => {
    if (!pendingChanges.length) return;
    setSaving(true);
    try {
      const updatedRows = pendingChanges.map((c) => c.next);
      const ok = sbUpsert ? await sbUpsert('mobile_models', updatedRows) : false;
      if (!ok) {
        showToast && showToast('فشل حفظ تعيين الموديلات على السيرفر — تأكد من صلاحية الأدمن.', 'error');
        return;
      }
      const updatedMap = new Map(updatedRows.map((r) => [String(r.id), r]));
      if (setModels) {
        setModels((prev) => prev.map((m) => updatedMap.get(String(m.id)) || m));
      }
      if (markLocalUpsert) {
        updatedRows.forEach((r) => markLocalUpsert('models', r));
      }
      if (auditAdminAction) {
        auditAdminAction({
          action: 'model_mapper_bulk_save',
          entityType: 'mobile_models',
          details: { count: updatedRows.length }
        });
      }
      setDrafts({});
      setSelectedIds([]);
      setPreviewOpen(false);
      showToast && showToast(`✓ تم حفظ تعيين ${updatedRows.length} موديل على السيرفر بنجاح!`, 'success');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div dir="rtl" className="bg-surface border border-line rounded-2xl p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-black text-fg flex items-center gap-2">
            <Layers className="w-4 h-4 text-accent-text" />
            <span>أداة تصنيف وتعيين الموديلات ({flaggedModels.length} موديل يحتاج مراجعة)</span>
          </h3>
          <p className="text-[11px] text-muted mt-0.5">
            تكتشف الموديلات المسماة بأسماء أقسام/إكسسوارات لتعيين البراند والموديل والنوع بدقة بدون تخمين تلقائي.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPreviewOpen((v) => !v)}
            disabled={!pendingChanges.length}
            className="px-3 py-1.5 rounded-xl bg-surface2 border border-line text-xs font-extrabold text-fg disabled:opacity-40 flex items-center gap-1"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>معاينة التعديلات ({pendingChanges.length})</span>
          </button>
          <button
            type="button"
            onClick={handleSaveAll}
            disabled={!pendingChanges.length || saving}
            className="px-3.5 py-1.5 rounded-xl bg-go text-go-ink text-xs font-extrabold disabled:opacity-40 flex items-center gap-1"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'جاري الحفظ...' : `حفظ (${pendingChanges.length})`}</span>
          </button>
        </div>
      </div>

      {/* Filters + Bulk Action Bar */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2 bg-surface2/60 p-3 rounded-xl border border-line">
        <div className="md:col-span-4 relative">
          <Search className="w-3.5 h-3.5 text-muted absolute right-2.5 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث في الموديلات..."
            className="w-full pr-8 pl-2.5 py-1.5 rounded-lg bg-surface border border-line text-xs text-fg"
          />
        </div>
        <label className="md:col-span-2 flex items-center gap-1.5 text-xs font-bold text-fg cursor-pointer">
          <input type="checkbox" checked={onlyFlagged} onChange={(e) => setOnlyFlagged(e.target.checked)} />
          <span>المحتاجة تعيين فقط</span>
        </label>
        <select
          value={bulkBrand}
          onChange={(e) => setBulkBrand(e.target.value)}
          className="md:col-span-2 px-2 py-1.5 rounded-lg bg-surface border border-line text-xs text-fg"
        >
          <option value="">تعيين براند جماعي...</option>
          {brandNames.map((b) => (
            <option key={b} value={b}>{b}</option>
          ))}
        </select>
        <select
          value={bulkType}
          onChange={(e) => setBulkType(e.target.value)}
          className="md:col-span-2 px-2 py-1.5 rounded-lg bg-surface border border-line text-xs text-fg"
        >
          <option value="">تعيين نوع جماعي...</option>
          <option value="هاتف">هاتف</option>
          <option value="إكسسوار">إكسسوار</option>
          <option value="قطع غيار">قطع غيار</option>
          <option value="ساعات وسماعات">ساعات وسماعات</option>
        </select>
        <button
          type="button"
          onClick={applyBulkDraft}
          className="md:col-span-2 px-3 py-1.5 rounded-lg bg-accent text-accent-ink text-xs font-extrabold"
        >
          تطبيق على المحدد ({selectedIds.length})
        </button>
      </div>

      {/* Preview Diff Drawer */}
      {previewOpen && pendingChanges.length > 0 && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 space-y-2">
          <div className="text-xs font-black text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" />
            <span>معاينة قبل الحفظ على السيرفر ({pendingChanges.length} تعديل)</span>
          </div>
          <div className="max-h-44 overflow-y-auto space-y-1 text-[11px]">
            {pendingChanges.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 bg-surface px-2.5 py-1.5 rounded-lg border border-line">
                <span className="text-muted line-through">{c.orig.brand} / {c.orig.name}</span>
                <span className="font-extrabold text-go">← {c.next.brand} / {c.next.name} {c.next.modelType ? `(${c.next.modelType})` : ''}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Models Table */}
      <div className="overflow-x-auto max-h-96 overflow-y-auto border border-line rounded-xl">
        <table className="w-full text-xs text-right">
          <thead className="bg-surface2 text-muted sticky top-0">
            <tr>
              <th className="p-2 w-8">
                <input
                  type="checkbox"
                  checked={visibleModels.length > 0 && visibleModels.every((m) => selectedIds.includes(m.id))}
                  onChange={toggleSelectAllVisible}
                />
              </th>
              <th className="p-2">الموديل الحالي</th>
              <th className="p-2">المنتجات</th>
              <th className="p-2">البراند الجديد</th>
              <th className="p-2">الاسم المنظف</th>
              <th className="p-2">النوع</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {visibleModels.slice(0, 120).map((m) => {
              const d = drafts[m.id] || {};
              const isFlagged = flaggedSet.has(String(m.id));
              return (
                <tr key={m.id} className="hover:bg-surface2/40">
                  <td className="p-2">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(m.id)}
                      onChange={() => toggleSelect(m.id)}
                    />
                  </td>
                  <td className="p-2">
                    <div className="font-extrabold text-fg">{m.name}</div>
                    <div className="text-[10px] text-muted flex items-center gap-1">
                      <span>{m.brand || 'بدون براند'}</span>
                      {isFlagged && <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 font-bold">اسم قسم</span>}
                    </div>
                  </td>
                  <td className="p-2 font-mono font-bold text-muted">{partCountByModel.get(String(m.id)) || 0}</td>
                  <td className="p-2">
                    <select
                      value={d.brand ?? m.brand ?? ''}
                      onChange={(e) => setDrafts((prev) => ({ ...prev, [m.id]: { ...(prev[m.id] || {}), brand: e.target.value } }))}
                      className="w-full px-2 py-1 rounded-lg bg-surface border border-line text-xs text-fg"
                    >
                      <option value={m.brand || ''}>{m.brand || 'اختر براند'}</option>
                      {brandNames.map((b) => (
                        <option key={b} value={b}>{b}</option>
                      ))}
                    </select>
                  </td>
                  <td className="p-2">
                    <input
                      type="text"
                      value={d.name ?? m.name ?? ''}
                      onChange={(e) => setDrafts((prev) => ({ ...prev, [m.id]: { ...(prev[m.id] || {}), name: e.target.value } }))}
                      className="w-full px-2 py-1 rounded-lg bg-surface border border-line text-xs text-fg"
                    />
                  </td>
                  <td className="p-2">
                    <select
                      value={d.modelType ?? m.modelType ?? ''}
                      onChange={(e) => setDrafts((prev) => ({ ...prev, [m.id]: { ...(prev[m.id] || {}), modelType: e.target.value } }))}
                      className="w-full px-2 py-1 rounded-lg bg-surface border border-line text-xs text-fg"
                    >
                      <option value="">—</option>
                      <option value="هاتف">هاتف</option>
                      <option value="إكسسوار">إكسسوار</option>
                      <option value="قطع غيار">قطع غيار</option>
                      <option value="ساعات وسماعات">ساعات وسماعات</option>
                    </select>
                  </td>
                </tr>
              );
            })}
            {visibleModels.length === 0 && (
              <tr>
                <td colSpan={6} className="p-6 text-center text-muted font-bold">
                  <Check className="w-5 h-5 mx-auto mb-1 text-go" />
                  لا توجد موديلات غير مصنفة مطابقة للبحث.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
