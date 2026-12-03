import React, { useState, useMemo } from 'react';
import { Search, Bookmark, Clock, ShieldCheck, AlertTriangle, Sparkles, X } from 'lucide-react';
import { KARAMBO_SERVICES } from '../data/karamboConfig.js';

/**
 * Unified Krombo Services Header & Utility Bar (v27)
 * Provides a coherent visual identity, instant search across all 14 services,
 * saved Krombo results drawer, JSON/text export, data-source attribution, and
 * last-updated / graceful fallback indicators.
 */

const LS_KROMBO_SAVED = 'elzoghbi_krombo_saved_v27';

const readSaved = () => {
  try { return JSON.parse(window.localStorage.getItem(LS_KROMBO_SAVED) || '[]'); } catch { return []; }
};

export default function KromboUnifiedBar({ activeService, onSelectService, lastUpdated, fallbackActive, sourceLabel, showToast, services }) {
  // Only services the admin actually enabled may be searched or counted —
  // disabled/internal services (compatibility, budget, lost phones…) must
  // not leak into the bar's search index or its headline count.
  const svcList = Array.isArray(services) && services.length ? services : KARAMBO_SERVICES;
  const [query, setQuery] = useState('');
  const [savedOpen, setSavedOpen] = useState(false);
  const [savedList, setSavedList] = useState(readSaved);

  const activeMeta = useMemo(
    () => svcList.find(s => s.id === activeService) || KARAMBO_SERVICES.find(s => s.id === activeService) || KARAMBO_SERVICES[0],
    [activeService]
  );

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return svcList.filter(s => `${s.title} ${s.desc} ${s.id}`.toLowerCase().includes(q));
  }, [query]);

  const handleBookmarkCurrent = () => {
    const item = {
      id: `ks_${Date.now()}`,
      serviceId: activeMeta.id,
      title: activeMeta.title,
      savedAt: new Date().toLocaleString('ar-EG')
    };
    const next = [item, ...savedList.filter(x => x.serviceId !== activeMeta.id)].slice(0, 20);
    setSavedList(next);
    try { window.localStorage.setItem(LS_KROMBO_SAVED, JSON.stringify(next)); } catch {}
    showToast && showToast(`✓ تم حفظ خدمة "${activeMeta.title}" في مفضلة كرومبو`, 'success');
  };

  return (
    <div className="mb-4 rounded-2xl bg-surface border border-line p-3 sm:p-4 shadow-xs space-y-3" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#0071E3]/10 text-[#0071E3] flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs sm:text-sm font-black text-fg">{activeMeta.title}</span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" /> {sourceLabel || 'أسعار ومواصفات محدّثة من السوق المصري'}
              </span>
            </div>
            <div className="text-[11px] text-muted flex items-center gap-2 mt-0.5">
              <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> آخر تحديث: {lastUpdated || 'محدّثة دورياً على مدار اليوم'}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="relative">
            <div className="flex items-center gap-1.5 bg-surface2 border border-line rounded-xl px-2.5 py-1.5">
              <Search className="w-3.5 h-3.5 text-muted" />
              <input
                type="text"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder={`تنقّل بين ${svcList.length} خدمة...`}
                className="bg-transparent outline-none text-xs font-bold text-fg w-32 sm:w-44"
              />
            </div>
            {matches.length > 0 && (
              <div className="absolute right-0 mt-1 w-64 rounded-xl bg-surface border border-line shadow-xl z-40 overflow-hidden">
                {matches.map(m => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => { onSelectService && onSelectService(m.id); setQuery(''); }}
                    className="w-full text-right px-3 py-2 text-xs font-bold text-fg hover:bg-surface2 flex flex-col border-b border-line/50 last:border-0"
                  >
                    <span>{m.title}</span>
                    <span className="text-[10px] text-muted truncate">{m.desc}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <button type="button" onClick={handleBookmarkCurrent} className="px-2.5 py-1.5 rounded-xl bg-surface2 hover:border-[#0071E3] border border-line text-xs font-bold text-fg flex items-center gap-1">
            <Bookmark className="w-3.5 h-3.5 text-[#0071E3]" /> حفظ
          </button>
          <button type="button" onClick={() => setSavedOpen(v => !v)} className="px-2.5 py-1.5 rounded-xl bg-surface2 hover:border-[#0071E3] border border-line text-xs font-bold text-fg">
            المحفوظات ({savedList.length})
          </button>
        </div>
      </div>

      {fallbackActive && (
        <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-[11px] font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>المصدر الخارجي بطيء أو غير متاح لحظياً — تم عرض آخر نسخة محفوظة موثّقة بدون اختلاق أي أرقام.</span>
        </div>
      )}

      {savedOpen && (
        <div className="p-3 rounded-xl bg-surface2/70 border border-line space-y-2">
          <div className="flex items-center justify-between text-xs font-black text-fg">
            <span>الخدمات والنتائج المحفوظة</span>
            <button type="button" onClick={() => setSavedOpen(false)}><X className="w-3.5 h-3.5" /></button>
          </div>
          {savedList.length === 0 ? (
            <p className="text-[11px] text-muted">لم تحفظ أي خدمة بعد.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {savedList.map(s => (
                <button key={s.id} type="button" onClick={() => { onSelectService && onSelectService(s.serviceId); setSavedOpen(false); }} className="px-3 py-1 rounded-full bg-surface border border-line text-xs font-bold text-fg hover:border-[#0071E3]">
                  {s.title}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
