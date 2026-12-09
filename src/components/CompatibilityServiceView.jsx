import React, { useEffect, useMemo, useState } from 'react';
import {
  Smartphone, BatteryCharging, PlugZap, Sliders, Cable, Cpu, CircuitBoard,
  Shield, Camera, Fingerprint, Frame, Volume2, Search, X, Share2, Check,
  Layers, ArrowRight, Info, Sparkles, Tag, RefreshCw, ChevronLeft
} from 'lucide-react';
import {
  DEFAULT_COMPAT_PART_TYPES,
  normalizeCompatQuery,
  normalizeModelList,
  entryHasCrossBrand,
  filterCompatEntries,
  computeBrandCounts,
  buildCompatDeepLink,
  fetchCompatData,
} from '../lib/compatibilityEngine.js';

const TYPE_ICONS = {
  Smartphone,
  BatteryCharging,
  PlugZap,
  Sliders,
  Cable,
  Cpu,
  CircuitBoard,
  Shield,
  Camera,
  Fingerprint,
  Frame,
  Volume2,
  Layers,
};

export default function CompatibilityServiceView({
  sbUrl,
  sbKey,
  initialQuery = '',
  initialPartType = '',
  initialBrand = '',
  initialItemId = '',
  onBack = null,
  showToast = null,
}) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [partTypes, setPartTypes] = useState(DEFAULT_COMPAT_PART_TYPES);
  const [serverEntries, setServerEntries] = useState([]);
  const [usingDemoPreview, setUsingDemoPreview] = useState(false);

  // 3-step selection state
  const [selectedTypeId, setSelectedTypeId] = useState(initialPartType || '');
  const [selectedBrand, setSelectedBrand] = useState(initialBrand || '');
  const [searchQuery, setSearchQuery] = useState(initialQuery || '');
  const [globalSearchMode, setGlobalSearchMode] = useState(true);
  const [activeEntry, setActiveEntry] = useState(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Sync external initial props (e.g., when opened from a product card or deep link)
  useEffect(() => {
    if (initialQuery) setSearchQuery(initialQuery);
    if (initialPartType) setSelectedTypeId(initialPartType);
    if (initialBrand) setSelectedBrand(initialBrand);
  }, [initialQuery, initialPartType, initialBrand]);

  const loadData = async (force = false) => {
    setLoading(true);
    setLoadError('');
    const res = await fetchCompatData({ sbUrl, sbKey, forceNetwork: force });
    setPartTypes(
      (res.partTypes || DEFAULT_COMPAT_PART_TYPES)
        .filter((t) => t.active !== false)
        .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
    );
    const activeServerEntries = (res.entries || []).filter((e) => e.active !== false);
    if (res.source === 'error') {
      setLoadError('تعذّر تحميل بيانات التوافقات من السيرفر حالياً.');
      setServerEntries([]);
      setUsingDemoPreview(false);
    } else if (activeServerEntries.length === 0) {
      // No real entries in DB yet — visitors see an honest empty state, never
      // invented compatibility examples. Demo seeding is admin-only (panel).
      setServerEntries([]);
      setUsingDemoPreview(true);
    } else {
      setServerEntries(activeServerEntries);
      setUsingDemoPreview(false);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadData(false);
  }, [sbUrl, sbKey]);

  // Open specific item if deep-linked via ?item=
  useEffect(() => {
    if (!initialItemId || !serverEntries.length) return;
    const found = serverEntries.find((e) => String(e.id) === String(initialItemId));
    if (found) setActiveEntry(found);
  }, [initialItemId, serverEntries]);

  // Keep shareable deep link URL in sync while browsing inside the service
  useEffect(() => {
    try {
      const h = window.location.hash || '';
      if (h.toLowerCase().startsWith('#/compatibility')) {
        const nextUrl = buildCompatDeepLink({
          partTypeId: selectedTypeId,
          brand: selectedBrand,
          query: searchQuery,
          itemId: activeEntry?.id || '',
        });
        const nextHash = nextUrl.slice(nextUrl.indexOf('#'));
        if (nextHash !== h) {
          window.history.replaceState(window.history.state, '', nextHash);
        }
      }
    } catch {}
  }, [selectedTypeId, selectedBrand, searchQuery, activeEntry]);

  const partTypeMap = useMemo(
    () => new Map(partTypes.map((t) => [t.id, t])),
    [partTypes]
  );

  // Step 1 counts per part type
  const typeCounts = useMemo(() => {
    const map = {};
    for (const e of serverEntries) {
      if (e.active === false) continue;
      map[e.part_type_id] = (map[e.part_type_id] || 0) + 1;
    }
    return map;
  }, [serverEntries]);

  // Step 2 brand cards & counts (scoped to selectedTypeId if chosen)
  const brandCards = useMemo(
    () => computeBrandCounts(serverEntries, selectedTypeId),
    [serverEntries, selectedTypeId]
  );

  const hasSearchQuery = Boolean(normalizeCompatQuery(searchQuery));

  // Step 3 filtered results
  const results = useMemo(
    () =>
      filterCompatEntries(serverEntries, {
        query: searchQuery,
        partTypeId: selectedTypeId,
        brand: selectedBrand,
        globalSearch: globalSearchMode,
      }),
    [serverEntries, searchQuery, selectedTypeId, selectedBrand, globalSearchMode]
  );

  // Determine active step for stepper indicator
  const currentStep = hasSearchQuery
    ? 3
    : selectedTypeId && selectedBrand
      ? 3
      : selectedTypeId
        ? 2
        : 1;

  const copyShareLink = (entryId = '') => {
    const url = buildCompatDeepLink({
      partTypeId: selectedTypeId,
      brand: selectedBrand,
      query: searchQuery,
      itemId: entryId || activeEntry?.id || '',
    });
    try {
      navigator.clipboard?.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
      if (showToast) showToast('تم نسخ رابط خدمة التوافقات المباشر ✓', 'success');
    } catch {
      if (showToast) showToast(url, 'info');
    }
  };

  const resetFilters = () => {
    setSelectedTypeId('');
    setSelectedBrand('');
    setSearchQuery('');
  };

  return (
    <div className="elz-page-enter max-w-6xl mx-auto px-3 sm:px-6 py-5 sm:py-8 space-y-6" dir="rtl">
      {/* Hero Banner — Distinct ELZOGHBI MARKET Identity (Info-Only) */}
      <section className="relative overflow-hidden rounded-[28px] border border-line bg-gradient-to-br from-[#0B1628] via-[#102542] to-[#004A99] text-white p-5 sm:p-8 shadow-xl">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -left-20 w-72 h-72 rounded-full bg-[#2997FF]/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -right-16 w-64 h-64 rounded-full bg-emerald-400/15 blur-3xl"
        />

        <div className="relative z-10 flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {onBack && (
                <button
                  type="button"
                  onClick={onBack}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/20 transition"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>رجوع</span>
                </button>
              )}
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#2997FF]/25 border border-[#2997FF]/40 text-[#9FD0FF] text-[11px] font-bold">
                <Info className="w-3.5 h-3.5" />
                <span>خدمة معلوماتية فقط — بدون أسعار أو شراء</span>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => loadData(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/20 transition"
                title="تحديث البيانات من السيرفر"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">تحديث</span>
              </button>
              <button
                type="button"
                onClick={() => copyShareLink('')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white text-[#0B1628] hover:bg-slate-100 text-xs font-extrabold shadow-sm transition"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Share2 className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'تم نسخ الرابط' : 'نسخ رابط مباشر'}</span>
              </button>
            </div>
          </div>

          <div className="max-w-3xl">
            <div className="flex items-center gap-3 mb-3">
              <svg width="52" height="52" viewBox="0 0 64 64" role="img" aria-label="شعار خدمة التوافقات" className="shrink-0 drop-shadow-lg">
                <defs>
                  <linearGradient id="compatLogoGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#2997FF" />
                    <stop offset="100%" stopColor="#7C3AED" />
                  </linearGradient>
                </defs>
                <rect x="2" y="2" width="60" height="60" rx="16" fill="url(#compatLogoGrad)" />
                <rect x="14" y="10" width="16" height="30" rx="4" fill="none" stroke="#fff" strokeWidth="3.5" />
                <rect x="34" y="24" width="16" height="30" rx="4" fill="none" stroke="#fff" strokeWidth="3.5" opacity="0.85" />
                <path d="M30 25h4M30 39h4" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" />
                <circle cx="22" cy="35" r="2.2" fill="#fff" />
                <circle cx="42" cy="29" r="2.2" fill="#fff" />
              </svg>
              <div>
                <div className="text-lg sm:text-xl font-black tracking-tight leading-none">التوافقات</div>
                <div className="text-[11px] font-bold tracking-widest text-[#7CC4FF] mt-1">ELZOGHBI COMPATIBILITY GUIDE</div>
              </div>
            </div>
            <div className="text-xs font-bold tracking-wide text-[#7CC4FF] mb-1">
              ELZOGHBI MARKET • دليل التوافقات الهندسي
            </div>
            <h1 className="text-2xl sm:text-4xl font-black tracking-tight leading-tight">
              التوافقات — إيه اللي يركّب على جهازك؟
            </h1>
            <p className="mt-2 text-sm sm:text-base text-slate-200/90 leading-relaxed">
              اعرف قطع الغيار المتوافقة مع موديل موبايلك، والموديلات الأخرى التي تشارك نفس القطعة فعلياً — بما في ذلك التوافق المشترك بين شركات مختلفة.
            </p>
          </div>

          {/* Instant Model Search Bar (Global or Scoped) */}
          <div className="space-y-2.5">
            <div className="relative flex items-center">
              <Search className="w-5 h-5 text-slate-400 absolute right-4 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث بالموديل أو كود القطعة فوراً (مثال: Spark 10 أو SPARK10 أو A30 أو BL-49FT)..."
                aria-label="بحث فوري بالموديل أو كود القطعة"
                className="w-full h-12 sm:h-14 pr-12 pl-12 rounded-2xl bg-white dark:bg-slate-900/95 text-slate-900 dark:text-white placeholder:text-slate-400 text-sm sm:text-base font-bold border-2 border-transparent focus:border-[#2997FF] shadow-lg outline-none transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="مسح البحث"
                  className="absolute left-3 w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none text-slate-200 font-semibold">
                <input
                  type="checkbox"
                  checked={globalSearchMode}
                  onChange={(e) => setGlobalSearchMode(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#2997FF]"
                />
                <span>بحث عام عبر كل الأنواع والشركات (حتى لو اخترت قسماً محدداً)</span>
              </label>

              {(selectedTypeId || selectedBrand || searchQuery) && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-[#9FD0FF] hover:text-white font-bold underline underline-offset-4"
                >
                  إعادة ضبط الاختيارات
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Demo Data Notice (Honest Transparency) */}
      {usingDemoPreview && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-start gap-3 text-xs sm:text-sm">
          <Sparkles className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-extrabold text-fg">
              خدمة التوافقات قيد تجهيز البيانات
            </div>
            <p className="text-muted leading-relaxed">
              لم يتم إضافة سجلات توافق حقيقية بعد. نعمل على إدخال بيانات التوافق الفعلية قريباً — تابعنا، أو اسألنا مباشرة عن قطعة جهازك وسنساعدك.
            </p>
          </div>
        </div>
      )}

      {loadError && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs sm:text-sm font-bold text-rose-600 dark:text-rose-400">
          {loadError}
        </div>
      )}

      {/* 3-Step Visual Indicator */}
      <nav aria-label="خطوات البحث في التوافقات" className="grid grid-cols-3 gap-2 sm:gap-4">
        {[
          { num: 1, title: 'نوع القطعة', sub: selectedTypeId ? (partTypeMap.get(selectedTypeId)?.name_ar || selectedTypeId) : 'اختر القسم' },
          { num: 2, title: 'الشركة', sub: selectedBrand || 'اختر العلامة' },
          { num: 3, title: 'التوافقات', sub: `${results.length} نتيجة` },
        ].map((st) => {
          const isActive = currentStep === st.num;
          const isDone = currentStep > st.num;
          return (
            <button
              key={st.num}
              type="button"
              onClick={() => {
                if (st.num === 1) { setSelectedTypeId(''); setSelectedBrand(''); }
                if (st.num === 2) { setSelectedBrand(''); }
              }}
              className={`rounded-2xl border p-3 sm:p-4 text-start transition ${
                isActive
                  ? 'border-[#0071E3] bg-[#0071E3]/10 shadow-sm'
                  : isDone
                    ? 'border-emerald-500/40 bg-emerald-500/5'
                    : 'border-line bg-surface hover:bg-surface2'
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`w-6 h-6 rounded-full text-xs font-black flex items-center justify-center shrink-0 ${
                    isActive
                      ? 'bg-[#0071E3] text-white'
                      : isDone
                        ? 'bg-emerald-600 text-white'
                        : 'bg-surface2 text-muted border border-line'
                  }`}
                >
                  {isDone ? <Check className="w-3.5 h-3.5" /> : st.num}
                </span>
                <span className="text-xs sm:text-sm font-extrabold text-fg truncate">{st.title}</span>
              </div>
              <div className="mt-1 text-[11px] sm:text-xs font-semibold text-muted truncate pr-8">
                {st.sub}
              </div>
            </button>
          );
        })}
      </nav>

      {/* STEP 1: Choose Part Type */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-black text-fg flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-[#0071E3]/15 text-[#0071E3] dark:text-[#2997FF] text-xs font-black flex items-center justify-center">1</span>
            <span>اختر نوع القطعة</span>
          </h2>
          {selectedTypeId && (
            <button
              type="button"
              onClick={() => { setSelectedTypeId(''); setSelectedBrand(''); }}
              className="text-xs font-bold text-[#0071E3] dark:text-[#2997FF] hover:underline"
            >
              عرض كل الأنواع
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5 sm:gap-3">
          {partTypes.map((pt) => {
            const Icon = TYPE_ICONS[pt.icon_key] || Cpu;
            const count = typeCounts[pt.id] || 0;
            const isSelected = selectedTypeId === pt.id;
            return (
              <button
                key={pt.id}
                type="button"
                onClick={() => {
                  setSelectedTypeId(isSelected ? '' : pt.id);
                  setSelectedBrand('');
                }}
                className={`elz-card-lift rounded-2xl border p-3.5 text-start flex flex-col gap-2.5 transition ${
                  isSelected
                    ? 'border-[#0071E3] bg-[#0071E3]/10 ring-2 ring-[#0071E3]/25'
                    : 'border-line bg-surface hover:border-[#0071E3]/40 hover:bg-surface2'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                      isSelected
                        ? 'bg-[#0071E3] text-white'
                        : 'bg-surface2 text-[#0071E3] dark:text-[#2997FF] border border-line'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-black bg-surface2 text-muted border border-line">
                    {count}
                  </span>
                </div>
                <div className="text-xs sm:text-sm font-extrabold text-fg leading-snug">
                  {pt.name_ar}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* STEP 2: Choose Brand */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-black text-fg flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-[#0071E3]/15 text-[#0071E3] dark:text-[#2997FF] text-xs font-black flex items-center justify-center">2</span>
            <span>اختر الشركة (العلامة التجارية)</span>
            {selectedTypeId && (
              <span className="text-xs font-bold text-muted">
                — داخل {partTypeMap.get(selectedTypeId)?.name_ar}
              </span>
            )}
          </h2>
          {selectedBrand && (
            <button
              type="button"
              onClick={() => setSelectedBrand('')}
              className="text-xs font-bold text-[#0071E3] dark:text-[#2997FF] hover:underline"
            >
              كل الشركات
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {brandCards.map((b) => {
            const active = normalizeCompatQuery(selectedBrand) === normalizeCompatQuery(b.brand);
            return (
              <button
                key={b.brand}
                type="button"
                onClick={() => setSelectedBrand(active ? '' : b.brand)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-extrabold transition ${
                  active
                    ? 'bg-[#0071E3] text-white border-[#0071E3] shadow-sm'
                    : b.count > 0
                      ? 'bg-surface hover:bg-surface2 text-fg border-line hover:border-[#0071E3]/50'
                      : 'bg-surface/60 text-muted border-line/60 hover:bg-surface2'
                }`}
              >
                <span>{b.brand}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${
                    active ? 'bg-white/20 text-white' : 'bg-surface2 text-muted'
                  }`}
                >
                  {b.count}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* STEP 3: Results List */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-black text-fg flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-[#0071E3]/15 text-[#0071E3] dark:text-[#2997FF] text-xs font-black flex items-center justify-center">3</span>
            <span>
              {hasSearchQuery
                ? `نتائج البحث عن "${searchQuery}"`
                : 'نتائج التوافقات'}
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-[#0071E3]/15 text-[#0071E3] dark:text-[#2997FF]">
              {results.length}
            </span>
          </h2>
          {hasSearchQuery && globalSearchMode && (
            <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
              يشمل البحث العام كل الأنواع والشركات
            </span>
          )}
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-44 rounded-2xl border border-line bg-surface animate-pulse p-5" />
            ))}
          </div>
        ) : results.length === 0 ? (
          <div className="rounded-3xl border border-line bg-surface p-8 sm:p-12 text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-surface2 border border-line mx-auto flex items-center justify-center text-muted">
              <Search className="w-6 h-6" />
            </div>
            <h3 className="text-base sm:text-lg font-black text-fg">
              لا توجد نتائج توافق مطابقة حالياً
            </h3>
            <p className="text-xs sm:text-sm text-muted max-w-md mx-auto leading-relaxed">
              جرّب كتابة رقم الموديل بشكل مختصر (مثل <span className="font-bold text-fg">A30</span> أو <span className="font-bold text-fg">Spark 10</span>) أو إلغاء الفلترة بنوع القطعة أو الشركة.
            </p>
            {(selectedTypeId || selectedBrand || searchQuery) && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0071E3] text-white text-xs font-extrabold hover:bg-[#0062C4] transition"
              >
                عرض كل التوافقات المتاحة
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {results.map((entry) => {
              const pt = partTypeMap.get(entry.part_type_id);
              const models = normalizeModelList(entry.compatible_models);
              const crossBrand = entryHasCrossBrand(entry);
              const codes = Array.isArray(entry.part_codes) ? entry.part_codes.filter(Boolean) : [];
              return (
                <article
                  key={entry.id}
                  onClick={() => setActiveEntry(entry)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setActiveEntry(entry);
                    }
                  }}
                  className="elz-card-lift group cursor-pointer rounded-2xl border border-line bg-surface hover:border-[#0071E3]/60 p-4 sm:p-5 flex flex-col gap-3.5 transition text-start"
                >
                  {/* Top Badges */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2.5 py-1 rounded-lg bg-[#0071E3]/10 text-[#0071E3] dark:text-[#2997FF] text-[11px] font-extrabold">
                        {pt?.name_ar || entry.part_type_id}
                      </span>
                      {crossBrand && (
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-extrabold">
                          توافق مشترك بين شركات
                        </span>
                      )}
                      {entry.is_demo && (
                        <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-extrabold">
                          بيانات تجريبية
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-bold text-muted group-hover:text-[#0071E3] inline-flex items-center gap-0.5 transition">
                      <span>التفاصيل</span>
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </span>
                  </div>

                  {/* Title */}
                  <h3 className="text-sm sm:text-base font-black text-fg leading-snug">
                    {entry.title}
                  </h3>

                  {/* Compatible Model Chips */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-muted">تركّب على ({models.length} موديل):</div>
                    <div className="flex flex-wrap gap-1.5">
                      {models.map((m, idx) => (
                        <span
                          key={`${m.brand}-${m.model}-${idx}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface2 border border-line text-xs font-bold text-fg"
                        >
                          <span className="text-[#0071E3] dark:text-[#2997FF] font-black">{m.brand}</span>
                          <span>{m.model}</span>
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Part Codes & Quality Notes */}
                  {(codes.length > 0 || entry.quality_notes) && (
                    <div className="mt-auto pt-3 border-t border-line/70 flex flex-wrap items-center gap-2 text-[11px]">
                      {codes.map((c) => (
                        <span
                          key={c}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900/5 dark:bg-white/10 text-fg font-mono font-bold"
                        >
                          <Tag className="w-3 h-3 text-muted" />
                          {c}
                        </span>
                      ))}
                      {entry.quality_notes && (
                        <span className="px-2.5 py-0.5 rounded-md bg-violet-500/10 text-violet-700 dark:text-violet-300 font-bold">
                          الجودة: {entry.quality_notes}
                        </span>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Details Modal — Purely Informational (NO Buy / NO Cart / NO Price) */}
      {activeEntry && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setActiveEntry(null)}
        >
          <div
            className="elz-modal-enter bg-surface border border-line rounded-3xl max-w-xl w-full max-h-[88vh] overflow-y-auto p-5 sm:p-6 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-line pb-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2.5 py-0.5 rounded-lg bg-[#0071E3]/15 text-[#0071E3] dark:text-[#2997FF] text-xs font-extrabold">
                    {partTypeMap.get(activeEntry.part_type_id)?.name_ar || activeEntry.part_type_id}
                  </span>
                  {entryHasCrossBrand(activeEntry) && (
                    <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold">
                      توافق مشترك عبر العلامات
                    </span>
                  )}
                  {activeEntry.is_demo && (
                    <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-extrabold">
                      بيانات تجريبية
                    </span>
                  )}
                </div>
                <h3 className="text-lg sm:text-xl font-black text-fg leading-snug">
                  {activeEntry.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveEntry(null)}
                aria-label="إغلاق"
                className="w-9 h-9 rounded-xl bg-surface2 hover:bg-line text-fg flex items-center justify-center shrink-0 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Full «تركّب على:» List */}
            <div className="space-y-2.5">
              <div className="text-sm font-black text-fg">
                تركّب على ({normalizeModelList(activeEntry.compatible_models).length} موديل):
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {normalizeModelList(activeEntry.compatible_models).map((m, idx) => (
                  <div
                    key={`${m.brand}-${m.model}-${idx}`}
                    className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-surface2 border border-line"
                  >
                    <span className="text-xs font-black text-[#0071E3] dark:text-[#2997FF]">{m.brand}</span>
                    <span className="text-xs sm:text-sm font-extrabold text-fg">{m.model}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Codes & Quality Notes */}
            {Array.isArray(activeEntry.part_codes) && activeEntry.part_codes.filter(Boolean).length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-extrabold text-muted">أكواد القطعة:</div>
                <div className="flex flex-wrap gap-2">
                  {activeEntry.part_codes.filter(Boolean).map((code) => (
                    <span
                      key={code}
                      className="px-3 py-1 rounded-xl bg-surface2 border border-line font-mono text-xs font-black text-fg"
                    >
                      {code}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {activeEntry.quality_notes && (
              <div className="rounded-2xl bg-violet-500/10 border border-violet-500/25 p-3.5 text-xs sm:text-sm">
                <span className="font-black text-violet-700 dark:text-violet-300">ملاحظات الجودة: </span>
                <span className="font-bold text-fg">{activeEntry.quality_notes}</span>
              </div>
            )}

            {activeEntry.notes && (
              <div className="rounded-2xl bg-surface2 border border-line p-3.5 text-xs sm:text-sm text-muted leading-relaxed">
                {activeEntry.notes}
              </div>
            )}

            {/* Footer: Info Notice + Direct Share Link ONLY */}
            <div className="pt-3 border-t border-line flex flex-wrap items-center justify-between gap-3">
              <span className="text-[11px] font-bold text-muted inline-flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-[#0071E3]" />
                <span>عرض معلوماتي فقط — هذه القطعة غير معروضة للبيع هنا</span>
              </span>
              <button
                type="button"
                onClick={() => copyShareLink(activeEntry.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0071E3] hover:bg-[#0062C4] text-white text-xs font-extrabold transition"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>مشاركة رابط التوافق</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
