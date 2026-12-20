// Ambient modal triggers/toasts that must exist on the home page before any
// modal opens (spin trigger, live social-proof toast, confetti). Everything
// else in Modals.jsx is lazy-loaded on first open (chunk-modals).
import React from 'react';
import { X } from 'lucide-react';
import { PART_IMAGES } from '../data/constants.jsx';

export function renderFloatingSpinTrigger(ctx) {
  const { appPortal, setSpinModalOpen, setSpinTriggerDismissed, siteSettings, spinTriggerDismissed, spinWheelState } = ctx;
    if (appPortal === 'admin' || siteSettings.enableSpinToWin === false || spinTriggerDismissed) return null;
    return (
      <div className="fixed bottom-20 md:bottom-6 right-4 sm:right-5 z-40">
        <button
          type="button"
          onClick={() => setSpinModalOpen(true)}
          className="px-4 sm:px-5 py-2.5 sm:py-3 rounded-full bg-gradient-to-r from-[#1D1D1F] via-[#0077ED] to-[#0071E3] text-white font-semibold text-xs shadow-xl border border-[#2997FF]/50 flex items-center gap-2 hover:scale-105 transition"
          title="عجلة الحظ وهدايا الزوار الجدد"
        >
          <span>🎁</span>
          <span>{spinWheelState?.spun ? `هديتك: ${spinWheelState.prize?.shortLabel || spinWheelState.prize?.label || ''}` : 'لف العجلة واكسب!'}</span>
        </button>
        <button
          type="button"
          aria-label="إخفاء زر العجلة"
          onClick={(e) => { e.stopPropagation(); setSpinTriggerDismissed(true); }}
          className="absolute -top-2 -left-2 w-5 h-5 rounded-full bg-surface border border-line text-muted text-[10px] font-black flex items-center justify-center shadow"
        >
          ✕
        </button>
      </div>
    );
  
}

export function renderLiveSocialProofToast(ctx) {
  const { appPortal, liveSocialToast, parts, setDetailImageIdx, setLiveSocialToast, setSelectedDetailItem, siteSettings } = ctx;
    if (!liveSocialToast || siteSettings.enableLiveSocialProof === false) return null;
    if (appPortal === 'admin' && !liveSocialToast.forceShowInAdmin) return null;

    return (
      <div className="fixed bottom-20 right-4 z-[220] max-w-xs sm:max-w-sm w-full px-2 animate-bounce">
        <div
          onClick={() => {
            if (liveSocialToast.partId && appPortal !== 'admin') {
              const targetP = parts.find(p => String(p.id) === String(liveSocialToast.partId));
              if (targetP) {
                setDetailImageIdx(0);
                setSelectedDetailItem({ type: 'part', part: targetP });
              }
            }
            setLiveSocialToast(null);
          }}
          className="p-3.5 rounded-2xl bg-nav text-nav-fg border-2 border-nav-cyan shadow-2xl flex items-center gap-3 cursor-pointer"
        >
          <img
            src={liveSocialToast.productImage || PART_IMAGES.screen}
            alt={liveSocialToast.productName}
            loading="lazy"
            onError={e => { e.currentTarget.src = PART_IMAGES.screen; }}
            className="w-12 h-12 rounded-xl object-contain bg-nav2 border border-navline p-1 shrink-0"
          />
          <div className="min-w-0 flex-1 text-right">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-black text-nav-cyan flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                <span>اشترى الآن من {siteSettings.storeName || 'ELZOGHBI'}</span>
              </span>
              <span className="text-[9px] text-nav-fg/70 font-bold">{liveSocialToast.timeLabel}</span>
            </div>
            <div className="text-xs font-extrabold text-white truncate mt-0.5">
              عميل ({liveSocialToast.customerInitial || 'أ.'}) من <span className="text-amber-300">{liveSocialToast.city}</span> طلب:
            </div>
            <div className="text-xs font-black text-nav-cyan truncate">
              {liveSocialToast.productName}
            </div>
          </div>
          <button
            type="button"
            onClick={e => {
              e.stopPropagation();
              setLiveSocialToast(null);
            }}
            className="p-1 text-nav-fg/60 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  
}

export function renderConfettiOverlay(ctx) {
  const { confettiActive } = ctx;
    if (!confettiActive) return null;
    const pieces = Array.from({ length: 36 }, (_, i) => i);
    const colors = ['#10b981', '#22d3ee', '#fbbf24', '#f43f5e', '#a855f7', '#2f6bb3'];
    return (
      <div className="fixed inset-0 pointer-events-none z-[250] overflow-hidden">
        {pieces.map(i => {
          const left = (i * 2.8) % 100;
          const delay = (i % 7) * 0.12;
          const bg = colors[i % colors.length];
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                top: '-16px',
                left: `${left}%`,
                width: i % 2 === 0 ? '10px' : '8px',
                height: i % 3 === 0 ? '18px' : '10px',
                backgroundColor: bg,
                borderRadius: '3px',
                animation: `hm-confetti-fall 2.6s ease-in ${delay}s forwards`
              }}
            />
          );
        })}
      </div>
    );
  
}
