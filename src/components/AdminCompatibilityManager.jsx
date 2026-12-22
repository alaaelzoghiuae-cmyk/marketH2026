import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus, Trash2, Edit3, Upload, RefreshCw, Check, X, Layers, Search,
  AlertTriangle, Sparkles, Tag, Download
} from 'lucide-react';
import { ensureFreshAdminJwt } from '../lib/sbAuth.js';
import { useAdminSubTab } from '../lib/subViewUrl.js';
import {
  DEFAULT_COMPAT_PART_TYPES,
  DEFAULT_COMPAT_BRANDS,
  DEMO_COMPAT_ENTRIES,
  normalizeModelList,
  parseCompatCsv,
  parseCompatJson,
  fetchCompatData,
  invalidateCompatCache,
} from '../lib/compatibilityEngine.js';

const ICON_OPTIONS = [
  'Smartphone', 'BatteryCharging', 'PlugZap', 'Sliders', 'Cable', 'Cpu',
  'CircuitBoard', 'Shield', 'Camera', 'Fingerprint', 'Frame', 'Volume2', 'Layers'
];

export default function AdminCompatibilityManager({ sbUrl, sbKey, showToast }) {
  const [subTab, setSubTab] = useAdminSubTab('entries', { valid: ['entries','types','import'] });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [tableMissing, setTableMissing] = useState(false);
  const [partTypes, setPartTypes] = useState(DEFAULT_COMPAT_PART_TYPES);
  const [entries, setEntries] = useState([]);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('');

  // Entry form state
  const [editingEntry, setEditingEntry] = useState(null); // null or entry obj
  const [formType, setFormType] = useState('screens');
  const [formTitle, setFormTitle] = useState('');
  const [formCodes, setFormCodes] = useState('');
  const [formQuality, setFormQuality] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formModels, setFormModels] = useState([]);
  const [newModelBrand, setNewModelBrand] = useState('Samsung');
  const [newModelName, setNewModelName] = useState('');
  const [formIsDemo, setFormIsDemo] = useState(false);

  // Part type form state
  const [typeId, setTypeId] = useState('');
  const [typeNameAr, setTypeNameAr] = useState('');
  const [typeIcon, setTypeIcon] = useState('Cpu');
  const [typeOrder, setTypeOrder] = useState(13);

  // Bulk import state
  const [importMode, setImportMode] = useState('csv'); // csv | json
  const [importText, setImportText] = useState('');
  const [importPreview, setImportPreview] = useState({ rows: [], errors: [] });

  const base = String(sbUrl || '').replace(/\/+$/, '');
  const getHeaders = async (extra = {}) => {
    const jwt = base ? await ensureFreshAdminJwt(base, sbKey).catch(() => '') : '';
    return {
      apikey: sbKey,
      Authorization: `Bearer ${jwt || sbKey}`,
      'Content-Type': 'application/json',
      ...extra,
    };
  };

  const reload = async () => {
    setLoading(true);
    const headers = await getHeaders();
    const res = await fetchCompatData({
      sbUrl: base,
      sbKey,
      authHeader: headers.Authorization,
      forceNetwork: true,
    });
    setTableMissing(Boolean(res.tableMissing));
    setPartTypes(res.partTypes || DEFAULT_COMPAT_PART_TYPES);
    setEntries(res.entries || []);
    setLoading(false);
  };

  useEffect(() => {
    reload();
  }, [sbUrl, sbKey]);

  const demoCount = useMemo(() => entries.filter((e) => e.is_demo).length, [entries]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (filterType && e.part_type_id !== filterType) return false;
      if (!q) return true;
      const modelsTxt = normalizeModelList(e.compatible_models).map((m) => `${m.brand} ${m.model}`).join(' ').toLowerCase();
      const codesTxt = (e.part_codes || []).join(' ').toLowerCase();
      return (
        String(e.title || '').toLowerCase().includes(q) ||
        modelsTxt.includes(q) ||
        codesTxt.includes(q) ||
        String(e.quality_notes || '').toLowerCase().includes(q)
      );
    });
  }, [entries, search, filterType]);

  const openNewEntryForm = () => {
    setSubTab('entries');
    setEditingEntry({ isNew: true });
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        const el = document.getElementById('elz-compat-entry-form');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }
    setFormType(partTypes[0]?.id || 'screens');
    setFormTitle('');
    setFormCodes('');
    setFormQuality('');
    setFormNotes('');
    setFormModels([]);
    setNewModelBrand('Samsung');
    setNewModelName('');
    setFormIsDemo(false);
  };

  const openEditEntryForm = (entry) => {
    setEditingEntry(entry);
    setFormType(entry.part_type_id || 'screens');
    setFormTitle(entry.title || '');
    setFormCodes((entry.part_codes || []).join(', '));
    setFormQuality(entry.quality_notes || '');
    setFormNotes(entry.notes || '');
    setFormModels(normalizeModelList(entry.compatible_models));
    setFormIsDemo(Boolean(entry.is_demo));
  };

  const addModelChip = () => {
    const b = newModelBrand.trim();
    const m = newModelName.trim();
    if (!b || !m) return;
    setFormModels((prev) => normalizeModelList([...prev, { brand: b, model: m }]));
    setNewModelName('');
  };

  const handleSaveEntry = async (e) => {
    e.preventDefault();
    if (!formTitle.trim()) {
      showToast('يرجى إدخال عنوان القطعة.', 'error');
      return;
    }
    if (!formModels.length) {
      showToast('يرجى إضافة موديل متوافق واحد على الأقل.', 'error');
      return;
    }
    setSaving(true);
    try {
      const headers = await getHeaders({ Prefer: 'return=representation' });
      const payload = {
        part_type_id: formType,
        title: formTitle.trim(),
        part_codes: formCodes
          .split(/[,،;|]+/)
          .map((c) => c.trim())
          .filter(Boolean),
        compatible_models: formModels,
        quality_notes: formQuality.trim(),
        notes: formNotes.trim(),
        is_demo: formIsDemo,
        active: true,
        updated_at: new Date().toISOString(),
      };

      const isNew = !editingEntry?.id;
      const url = isNew
        ? `${base}/rest/v1/compatibility_entries`
        : `${base}/rest/v1/compatibility_entries?id=eq.${encodeURIComponent(editingEntry.id)}`;
      const res = await fetch(url, {
        method: isNew ? 'POST' : 'PATCH',
        headers,
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        throw new Error(txt || `HTTP ${res.status}`);
      }
      const saved = await res.json();
      if (!Array.isArray(saved) || !saved.length) {
        throw new Error('لم يؤكد السيرفر حفظ السجل — تحقق من صلاحيات الأدمن وتشغيل SQL 46.');
      }
      invalidateCompatCache();
      setEditingEntry(null);
      await reload();
      showToast(isNew ? 'تم إضافة عنصر التوافق وحفظه على السيرفر ✓' : 'تم تحديث عنصر التوافق على السيرفر ✓', 'success');
    } catch (err) {
      showToast(`فشل الحفظ على السيرفر: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEntry = async (id) => {
    if (!window.confirm('حذف عنصر التوافق هذا نهائياً من قاعدة البيانات؟')) return;
    setSaving(true);
    try {
      const headers = await getHeaders({ Prefer: 'return=representation' });
      const res = await fetch(`${base}/rest/v1/compatibility_entries?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        throw new Error(txt || `HTTP ${res.status}`);
      }
      const deletedRows = await res.json().catch(() => []);
      if (!Array.isArray(deletedRows) || deletedRows.length === 0) {
        throw new Error('لم يؤكد السيرفر حذف السجل — تحقق من صلاحيات الأدمن.');
      }
      invalidateCompatCache();
      await reload();
      showToast('تم حذف عنصر التوافق من السيرفر ✓', 'success');
    } catch (err) {
      showToast(`فشل الحذف من السيرفر: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAllDemo = async () => {
    if (!window.confirm(`حذف جميع البيانات التجريبية (${demoCount} عنصر) من قاعدة البيانات؟`)) return;
    setSaving(true);
    try {
      const headers = await getHeaders();
      const res = await fetch(`${base}/rest/v1/rpc/admin_delete_demo_compatibility`, {
        method: 'POST',
        headers,
        body: '{}',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const out = await res.json();
      if (!out?.ok) throw new Error(out?.error || 'فشل الحذف');
      invalidateCompatCache();
      await reload();
      showToast(`تم حذف ${out.deleted_count || 0} عنصر تجريبي من السيرفر ✓`, 'success');
    } catch (err) {
      showToast(`فشل حذف البيانات التجريبية: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleInsertDemoExamples = async () => {
    setSaving(true);
    try {
      const headers = await getHeaders({ Prefer: 'return=representation' });
      const rows = DEMO_COMPAT_ENTRIES.map(({ id: _ignore, ...rest }) => ({
        ...rest,
        is_demo: true,
        active: true,
      }));
      const res = await fetch(`${base}/rest/v1/compatibility_entries`, {
        method: 'POST',
        headers,
        body: JSON.stringify(rows),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        throw new Error(txt || `HTTP ${res.status}`);
      }
      invalidateCompatCache();
      await reload();
      showToast('تمت إضافة الأمثلة التجريبية الموسّمة بنجاح ✓', 'success');
    } catch (err) {
      showToast(`فشل إضافة الأمثلة: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePartType = async (e) => {
    e.preventDefault();
    const slug = typeId.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
    if (!slug || !typeNameAr.trim()) {
      showToast('يرجى إدخال المعرّف الإنجليزي والاسم العربي للنوع.', 'error');
      return;
    }
    setSaving(true);
    try {
      const headers = await getHeaders({ Prefer: 'resolution=merge-duplicates,return=representation' });
      const res = await fetch(`${base}/rest/v1/compatibility_part_types`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          id: slug,
          name_ar: typeNameAr.trim(),
          icon_key: typeIcon,
          sort_order: Number(typeOrder) || 0,
          active: true,
          updated_at: new Date().toISOString(),
        }),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        throw new Error(txt || `HTTP ${res.status}`);
      }
      invalidateCompatCache();
      setTypeId('');
      setTypeNameAr('');
      await reload();
      showToast('تم حفظ نوع القطعة على السيرفر ✓', 'success');
    } catch (err) {
      showToast(`فشل حفظ نوع القطعة: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePartType = async (id) => {
    if (!window.confirm(`حذف نوع القطعة "${id}"؟ (لن ينجح إذا كانت هناك توافقات مرتبطة به)`)) return;
    setSaving(true);
    try {
      const headers = await getHeaders({ Prefer: 'return=representation' });
      const res = await fetch(`${base}/rest/v1/compatibility_part_types?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        throw new Error(txt || `HTTP ${res.status}`);
      }
      const deletedRows = await res.json().catch(() => []);
      if (!Array.isArray(deletedRows) || deletedRows.length === 0) {
        throw new Error('لم يؤكد السيرفر حذف النوع — تحقق من صلاحيات الأدمن.');
      }
      invalidateCompatCache();
      await reload();
      showToast('تم حذف نوع القطعة من السيرفر ✓', 'success');
    } catch (err) {
      showToast(`فشل حذف النوع: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePreviewImport = () => {
    const validIds = new Set(partTypes.map((t) => t.id));
    const parsed = importMode === 'csv'
      ? parseCompatCsv(importText, validIds)
      : parseCompatJson(importText, validIds);
    setImportPreview(parsed);
  };

  const handleExecuteBulkImport = async () => {
    if (!importPreview.rows.length) {
      showToast('لا توجد صفوف صالحة للاستيراد.', 'error');
      return;
    }
    setSaving(true);
    try {
      const headers = await getHeaders({ Prefer: 'return=representation' });
      const res = await fetch(`${base}/rest/v1/compatibility_entries`, {
        method: 'POST',
        headers,
        body: JSON.stringify(importPreview.rows),
      });
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        throw new Error(txt || `HTTP ${res.status}`);
      }
      const inserted = await res.json();
      invalidateCompatCache();
      setImportText('');
      setImportPreview({ rows: [], errors: [] });
      await reload();
      showToast(`تم استيراد وحفظ ${inserted.length} عنصر توافق على السيرفر ✓`, 'success');
      setSubTab('entries');
    } catch (err) {
      showToast(`فشل الاستيراد الجماعي: ${err.message}`, 'error');
    } finally {
      setSaving(false);
    }
  };

  const downloadCsvTemplate = () => {
    const sample = [
      'part_type_id,title,compatible_models,part_codes,quality_notes,notes',
      'screens,"شاشة عرض كاملة LCD","Tecno:Spark 10 | Infinix:Hot 10 Play | Itel:A70","LCD-SP10","درجة أولى","مثال للتنسيق فقط"',
      'batteries,"بطارية داخلية أصلية","Infinix:Hot 11 Play | Tecno:Spark 7","BL-49FT","أصلي",""',
    ].join('\n');
    const blob = new Blob(['\uFEFF' + sample], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'elzoghbi-compatibility-template.csv';
    a.click();
  };

  return (
    <div className="space-y-5" dir="rtl">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-surface border border-line rounded-2xl p-4 sm:p-5">
        <div>
          <h3 className="text-lg font-black text-fg flex items-center gap-2">
            <Layers className="w-5 h-5 text-[#0071E3]" />
            <span>إدارة خدمة «التوافقات» (معلومات فقط)</span>
          </h3>
          <p className="text-xs text-muted mt-1">
            أضف وعدّل واستورد توافقات قطع الغيار بين الموديلات والشركات. كل تعديل يُحفظ مباشرة على السيرفر بدون أي أسعار أو أزرار بيع.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={reload}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surface2 border border-line text-xs font-extrabold text-fg"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>
          <button
            type="button"
            onClick={openNewEntryForm}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0071E3] hover:bg-[#0062C4] text-white text-xs font-extrabold"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة توافق جديد</span>
          </button>
        </div>
      </div>

      {tableMissing && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 flex items-start gap-3 text-xs">
          <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0" />
          <div>
            <div className="font-black text-rose-600 dark:text-rose-400">
              جداول التوافقات غير موجودة في قاعدة البيانات بعد
            </div>
            <p className="text-muted mt-1">
              شغّل ملف <code className="font-mono font-bold">sql/46_parts_compatibility_service.sql</code> في Supabase SQL Editor ثم اضغط «تحديث».
            </p>
          </div>
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'entries', label: `عناصر التوافق (${loading && entries.length === 0 ? '...' : entries.length})` },
            { id: 'types', label: `أنواع القطع (${loading && partTypes.length === 0 ? '...' : partTypes.length})` },
            { id: 'import', label: 'استيراد جماعي (CSV / JSON)' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition ${
                subTab === t.id
                  ? 'bg-[#0071E3] text-white shadow-sm'
                  : 'bg-surface border border-line text-fg hover:bg-surface2'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          {demoCount > 0 ? (
            <button
              type="button"
              onClick={handleDeleteAllDemo}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600/10 hover:bg-rose-600/20 text-rose-600 dark:text-rose-400 border border-rose-500/30 text-xs font-extrabold"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>حذف البيانات التجريبية ({demoCount})</span>
            </button>
          ) : entries.length === 0 && !tableMissing ? (
            <button
              type="button"
              onClick={handleInsertDemoExamples}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-xs font-extrabold"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>إضافة أمثلة تجريبية قابلة للحذف</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* TAB 1: Entries List */}
      {subTab === 'entries' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <div className="flex items-center gap-2 bg-surface border border-line rounded-xl px-3 py-2 flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-muted" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث بالعنوان أو الموديل أو كود القطعة..."
                className="bg-transparent outline-none text-xs font-bold text-fg w-full"
              />
            </div>
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="bg-surface border border-line rounded-xl px-3 py-2 text-xs font-bold text-fg"
            >
              <option value="">كل أنواع القطع</option>
              {partTypes.map((pt) => (
                <option key={pt.id} value={pt.id}>{pt.name_ar}</option>
              ))}
            </select>
          </div>

          {filteredEntries.length === 0 ? (
            <div className="rounded-2xl border border-line bg-surface p-8 text-center text-xs text-muted font-bold">
              لا توجد عناصر توافق مسجلة مطابقة للفلتر الحالي. اضغط «إضافة توافق جديد» أو استخدم «استيراد جماعي».
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {filteredEntries.map((entry) => {
                const pt = partTypes.find((t) => t.id === entry.part_type_id);
                const models = normalizeModelList(entry.compatible_models);
                return (
                  <div key={entry.id} className="bg-surface border border-line rounded-2xl p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <span className="px-2 py-0.5 rounded-md bg-[#0071E3]/10 text-[#0071E3] text-[10px] font-black">
                            {pt?.name_ar || entry.part_type_id}
                          </span>
                          {entry.is_demo && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-black">
                              تجريبي
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-black text-fg">{entry.title}</div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditEntryForm(entry)}
                          className="p-1.5 rounded-lg bg-surface2 hover:bg-[#0071E3]/15 text-fg"
                          title="تعديل"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteEntry(entry.id)}
                          disabled={saving}
                          className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-600"
                          title="حذف"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {models.map((m, idx) => (
                        <span key={idx} className="px-2 py-0.5 rounded-full bg-surface2 border border-line text-[11px] font-bold text-fg">
                          <span className="text-[#0071E3]">{m.brand}</span> {m.model}
                        </span>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
                      {(entry.part_codes || []).map((c) => (
                        <span key={c} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface2 font-mono font-bold text-fg">
                          <Tag className="w-3 h-3" />{c}
                        </span>
                      ))}
                      {entry.quality_notes && <span>• الجودة: <strong className="text-fg">{entry.quality_notes}</strong></span>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Part Types Manager */}
      {subTab === 'types' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <form onSubmit={handleSavePartType} className="bg-surface border border-line rounded-2xl p-4 space-y-3 h-fit">
            <h4 className="text-sm font-black text-fg">إضافة أو تعديل نوع قطعة</h4>
            <div>
              <label className="block text-[11px] font-bold text-muted mb-1">المعرّف (إنجليزي بدون مسافات)</label>
              <input
                value={typeId}
                onChange={(e) => setTypeId(e.target.value)}
                placeholder="مثال: charging_ic"
                className="w-full rounded-xl bg-surface2 border border-line px-3 py-2 text-xs font-mono font-bold text-fg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-muted mb-1">الاسم العربي</label>
              <input
                value={typeNameAr}
                onChange={(e) => setTypeNameAr(e.target.value)}
                placeholder="مثال: آي سي شحن"
                className="w-full rounded-xl bg-surface2 border border-line px-3 py-2 text-xs font-bold text-fg"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-muted mb-1">الأيقونة</label>
                <select
                  value={typeIcon}
                  onChange={(e) => setTypeIcon(e.target.value)}
                  className="w-full rounded-xl bg-surface2 border border-line px-2 py-2 text-xs font-bold text-fg"
                >
                  {ICON_OPTIONS.map((ic) => <option key={ic} value={ic}>{ic}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-muted mb-1">الترتيب</label>
                <input
                  type="number"
                  value={typeOrder}
                  onChange={(e) => setTypeOrder(e.target.value)}
                  className="w-full rounded-xl bg-surface2 border border-line px-3 py-2 text-xs font-bold text-fg"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-xl bg-[#0071E3] hover:bg-[#0062C4] text-white text-xs font-extrabold"
            >
              {saving ? 'جاري الحفظ...' : 'حفظ نوع القطعة على السيرفر'}
            </button>
          </form>

          <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {partTypes.map((pt) => (
              <div key={pt.id} className="bg-surface border border-line rounded-xl p-3 flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-black text-fg">{pt.name_ar}</div>
                  <div className="text-[11px] font-mono text-muted">{pt.id} • ترتيب {pt.sort_order}</div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setTypeId(pt.id);
                      setTypeNameAr(pt.name_ar);
                      setTypeIcon(pt.icon_key || 'Cpu');
                      setTypeOrder(pt.sort_order || 0);
                    }}
                    className="p-1.5 rounded-lg bg-surface2 text-fg"
                    title="تعديل"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeletePartType(pt.id)}
                    className="p-1.5 rounded-lg bg-rose-500/10 text-rose-600"
                    title="حذف"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: Bulk Import CSV / JSON */}
      {subTab === 'import' && (
        <div className="bg-surface border border-line rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => { setImportMode('csv'); setImportPreview({ rows: [], errors: [] }); }}
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold ${importMode === 'csv' ? 'bg-[#0071E3] text-white' : 'bg-surface2 text-fg'}`}
              >
                استيراد CSV
              </button>
              <button
                type="button"
                onClick={() => { setImportMode('json'); setImportPreview({ rows: [], errors: [] }); }}
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold ${importMode === 'json' ? 'bg-[#0071E3] text-white' : 'bg-surface2 text-fg'}`}
              >
                استيراد JSON
              </button>
            </div>
            <button
              type="button"
              onClick={downloadCsvTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface2 border border-line text-xs font-extrabold text-fg"
            >
              <Download className="w-3.5 h-3.5" />
              <span>تحميل نموذج CSV</span>
            </button>
          </div>

          <p className="text-xs text-muted leading-relaxed">
            {importMode === 'csv'
              ? 'الأعمدة: part_type_id, title, compatible_models (بصيغة Brand:Model مفصولة بـ |), part_codes (مفصولة بـ ;), quality_notes, notes'
              : 'مصفوفة JSON من كائنات تحتوي: part_type_id, title, compatible_models: [{brand, model}], part_codes: [], quality_notes, notes'}
          </p>

          <textarea
            rows={7}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder={importMode === 'csv'
              ? 'part_type_id,title,compatible_models,part_codes,quality_notes,notes\nscreens,"شاشة كاملة","Tecno:Spark 10 | Infinix:Hot 10 Play | Itel:A70","LCD-SP10","درجة أولى",""'
              : '[{"part_type_id":"batteries","title":"بطارية BN57","compatible_models":[{"brand":"Xiaomi","model":"Redmi Note 10"}],"part_codes":["BN57"],"quality_notes":"أصلي"}]'}
            className="w-full rounded-xl bg-surface2 border border-line p-3 font-mono text-xs text-fg outline-none focus:border-[#0071E3]"
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handlePreviewImport}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-surface2 border border-line text-xs font-extrabold text-fg"
            >
              <span>فحص ومعاينة البيانات</span>
            </button>
            {importPreview.rows.length > 0 && (
              <button
                type="button"
                onClick={handleExecuteBulkImport}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{saving ? 'جاري الاستيراد...' : `اعتماد وحفظ ${importPreview.rows.length} عنصر على السيرفر`}</span>
              </button>
            )}
          </div>

          {importPreview.errors.length > 0 && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-600 dark:text-rose-400 space-y-1">
              <div className="font-black">أخطاء تم اكتشافها ({importPreview.errors.length}):</div>
              {importPreview.errors.slice(0, 10).map((er, i) => <div key={i}>• {er}</div>)}
            </div>
          )}

          {importPreview.rows.length > 0 && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs space-y-1.5">
              <div className="font-black text-emerald-700 dark:text-emerald-300">
                جاهز للاستيراد: {importPreview.rows.length} عنصر صالح
              </div>
              <div className="max-h-40 overflow-y-auto space-y-1">
                {importPreview.rows.slice(0, 8).map((r, i) => (
                  <div key={i} className="text-fg font-semibold">
                    {i + 1}. [{r.part_type_id}] {r.title} — ({r.compatible_models.length} موديل)
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Entry Add/Edit Modal */}
      {editingEntry && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setEditingEntry(null)}
        >
          <form
            onSubmit={handleSaveEntry}
            onClick={(e) => e.stopPropagation()}
            className="bg-surface border border-line rounded-3xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-2xl"
            dir="rtl"
          >
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h4 className="text-base font-black text-fg">
                {editingEntry.id ? 'تعديل عنصر توافق' : 'إضافة عنصر توافق جديد'}
              </h4>
              <button type="button" onClick={() => setEditingEntry(null)} className="p-1.5 rounded-lg bg-surface2 text-fg">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-muted mb-1">نوع القطعة</label>
                <select
                  value={formType}
                  onChange={(e) => setFormType(e.target.value)}
                  className="w-full rounded-xl bg-surface2 border border-line px-3 py-2 text-xs font-bold text-fg"
                >
                  {partTypes.map((pt) => <option key={pt.id} value={pt.id}>{pt.name_ar}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-muted mb-1">ملاحظات الجودة (اختياري)</label>
                <input
                  value={formQuality}
                  onChange={(e) => setFormQuality(e.target.value)}
                  placeholder="أصلي / OLED / مع فريم / درجة أولى"
                  className="w-full rounded-xl bg-surface2 border border-line px-3 py-2 text-xs font-bold text-fg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-muted mb-1">عنوان القطعة *</label>
              <input
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder="مثال: شاشة عرض كاملة LCD (توافق مشترك)"
                className="w-full rounded-xl bg-surface2 border border-line px-3 py-2 text-xs font-bold text-fg"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-muted mb-1">أكواد القطعة (مفصولة بفاصلة — اختياري)</label>
              <input
                value={formCodes}
                onChange={(e) => setFormCodes(e.target.value)}
                placeholder="مثال: BL-49FT, BN57"
                className="w-full rounded-xl bg-surface2 border border-line px-3 py-2 font-mono text-xs font-bold text-fg"
              />
            </div>

            {/* Structured Compatible Models Editor */}
            <div className="space-y-2 rounded-2xl bg-surface2/60 border border-line p-3.5">
              <div className="text-xs font-black text-fg">الموديلات المتوافقة (الشركة + الموديل) *</div>
              <div className="flex flex-wrap gap-2">
                <input
                  list="compat-brands-datalist"
                  value={newModelBrand}
                  onChange={(e) => setNewModelBrand(e.target.value)}
                  placeholder="الشركة (مثال: Tecno)"
                  className="w-36 rounded-xl bg-surface border border-line px-2.5 py-2 text-xs font-bold text-fg"
                />
                <datalist id="compat-brands-datalist">
                  {DEFAULT_COMPAT_BRANDS.map((b) => <option key={b} value={b} />)}
                </datalist>
                <input
                  value={newModelName}
                  onChange={(e) => setNewModelName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addModelChip(); } }}
                  placeholder="الموديل (مثال: Spark 10)"
                  className="flex-1 min-w-[140px] rounded-xl bg-surface border border-line px-2.5 py-2 text-xs font-bold text-fg"
                />
                <button
                  type="button"
                  onClick={addModelChip}
                  className="px-3 py-2 rounded-xl bg-[#0071E3] text-white text-xs font-extrabold"
                >
                  + إضافة
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {formModels.map((m, idx) => (
                  <span key={idx} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface border border-line text-xs font-bold text-fg">
                    <span className="text-[#0071E3]">{m.brand}</span>
                    <span>{m.model}</span>
                    <button
                      type="button"
                      onClick={() => setFormModels((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-rose-500 hover:text-rose-700"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-muted mb-1">ملاحظات إضافية (اختياري)</label>
              <textarea
                rows={2}
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                className="w-full rounded-xl bg-surface2 border border-line px-3 py-2 text-xs font-bold text-fg"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-bold text-muted cursor-pointer">
              <input
                type="checkbox"
                checked={formIsDemo}
                onChange={(e) => setFormIsDemo(e.target.checked)}
                className="w-4 h-4 accent-amber-500"
              />
              <span>وسم هذا السجل كـ «بيانات تجريبية» (قابلة للحذف الجماعي)</span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                className="px-4 py-2 rounded-xl bg-surface2 text-xs font-bold text-fg"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#0071E3] hover:bg-[#0062C4] text-white text-xs font-extrabold"
              >
                <Check className="w-4 h-4" />
                <span>{saving ? 'جاري الحفظ...' : 'حفظ على السيرفر'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
