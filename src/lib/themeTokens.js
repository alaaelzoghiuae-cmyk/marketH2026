// Theme tokens + CMS page defaults + home-section CSS — the only parts of
// the admin control center the storefront needs at boot. Split out of
// adminControlCenter.js so the rest (RBAC, registries, search index) stays
// in the lazy admin chunks. adminControlCenter re-exports these names.
export const DEFAULT_THEME_TOKENS = {
  light: {
    primary: '#0071E3',
    secondary: '#1D1D1F',
    accent: '#0066CC',
    bg: '#FFFFFF',
    surface: '#F5F5F7',
    surface2: '#E8E8ED',
    text: '#1D1D1F',
    muted: '#6E6E73',
    border: '#D9D9DE',
    buttonBg: '#0071E3',
    buttonText: '#FFFFFF',
    link: '#0066CC',
    cardBg: '#F5F5F7',
    headerBg: 'rgba(255, 255, 255, 0.82)',
    footerBg: '#F5F5F7',
    alertBg: '#FFF4E5',
    badgeBg: '#FF3B30'
  },
  dark: {
    primary: '#0071E3',
    secondary: '#F5F5F7',
    accent: '#2997FF',
    bg: '#000000',
    surface: '#1D1D1F',
    surface2: '#2C2C2E',
    text: '#F5F5F7',
    muted: '#A1A1A6',
    border: '#38383A',
    buttonBg: '#0071E3',
    buttonText: '#FFFFFF',
    link: '#2997FF',
    cardBg: '#1D1D1F',
    headerBg: 'rgba(22, 22, 23, 0.82)',
    footerBg: '#161617',
    alertBg: '#2C2112',
    badgeBg: '#FF453A'
  },
  typography: {
    fontAr: "'IBM Plex Sans Arabic', 'Cairo', 'SF Arabic', system-ui, sans-serif",
    fontEn: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Inter', system-ui, sans-serif",
    headingScale: 1.0,
    bodySize: 15,
    mobileBodySize: 14,
    fontWeightHeading: 700,
    lineHeight: 1.55
  },
  components: {
    cardRadius: 20,
    buttonRadius: 980,
    inputRadius: 12,
    cardShadow: 'subtle', // 'none' | 'subtle' | 'elevated'
    productCardDensity: 'comfortable', // 'compact' | 'comfortable' | 'spacious'
    badgeStyle: 'pill', // 'pill' | 'rounded' | 'square'
    navStyle: 'glass' // 'glass' | 'solid' | 'bordered'
  }
};

export const ARABIC_FONT_PRESETS = [
  { id: 'ibm', label: 'IBM Plex Sans Arabic (افتراضي احترافي)', value: "'IBM Plex Sans Arabic', 'Cairo', system-ui, sans-serif" },
  { id: 'cairo', label: 'Cairo (عصري وواضح)', value: "'Cairo', 'IBM Plex Sans Arabic', system-ui, sans-serif" },
  { id: 'tajawal', label: 'Tajawal (ناعم ومقروء)', value: "'Tajawal', 'Cairo', system-ui, sans-serif" },
  { id: 'system', label: 'خط النظام الأصلي (SF Arabic / Segoe)', value: "-apple-system, BlinkMacSystemFont, 'SF Arabic', system-ui, sans-serif" }
];

export const ENGLISH_FONT_PRESETS = [
  { id: 'sf', label: 'SF Pro / Inter (Apple Style)', value: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Inter', system-ui, sans-serif" },
  { id: 'inter', label: 'Inter (Clean UI)', value: "'Inter', system-ui, sans-serif" },
  { id: 'jakarta', label: 'Plus Jakarta Sans', value: "'Plus Jakarta Sans', 'Inter', system-ui, sans-serif" },
  { id: 'mono', label: 'SF Mono / Technical', value: "ui-monospace, 'SF Mono', Menlo, monospace" }
];

// Convert #RRGGBB to "R G B" triplet for Tailwind rgb(var(--...)) tokens
export function hexToRgbTriplet(hex) {
  if (!hex || typeof hex !== 'string') return null;
  const clean = hex.trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `${r} ${g} ${b}`;
}

export function normalizeThemeTokens(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    light: { ...DEFAULT_THEME_TOKENS.light, ...(src.light || {}) },
    dark: { ...DEFAULT_THEME_TOKENS.dark, ...(src.dark || {}) },
    typography: { ...DEFAULT_THEME_TOKENS.typography, ...(src.typography || {}) },
    components: { ...DEFAULT_THEME_TOKENS.components, ...(src.components || {}) }
  };
}

// Live DOM injection of Design Tokens (respects Light & Dark independently without breaking Admin UI)
export function applyThemeTokensToDocument(rawTokens, mode = 'light') {
  if (typeof document === 'undefined') return;
  const tokens = normalizeThemeTokens(rawTokens);
  const styleId = 'elz-live-theme-tokens-style';
  let el = document.getElementById(styleId);
  if (!el) {
    el = document.createElement('style');
    el.id = styleId;
    document.head.appendChild(el);
  }

  const buildModeVars = (m) => {
    const pairs = [
      ['--bg', hexToRgbTriplet(m.bg)],
      ['--surface', hexToRgbTriplet(m.surface)],
      ['--surface2', hexToRgbTriplet(m.surface2)],
      ['--fg', hexToRgbTriplet(m.text)],
      ['--muted', hexToRgbTriplet(m.muted)],
      ['--line', hexToRgbTriplet(m.border)],
      ['--accent', hexToRgbTriplet(m.primary)],
      ['--accent-text', hexToRgbTriplet(m.accent)],
      ['--go', hexToRgbTriplet(m.buttonBg)],
      ['--go-ink', hexToRgbTriplet(m.buttonText)],
      ['--sale', hexToRgbTriplet(m.badgeBg)]
    ].filter(([, v]) => Boolean(v));
    const direct = [
      m.headerBg ? `--nav-glass: ${m.headerBg};` : '',
      m.footerBg ? `--elz-footer-bg: ${m.footerBg};` : '',
      m.cardBg ? `--elz-card-bg: ${m.cardBg};` : '',
      m.link ? `--elz-link-color: ${m.link};` : ''
    ].filter(Boolean);
    return [...pairs.map(([k, v]) => `${k}: ${v};`), ...direct].join('\n  ');
  };

  const t = tokens.typography;
  const c = tokens.components;
  const shadowVal = c.cardShadow === 'elevated'
    ? '0 10px 30px rgba(0,0,0,0.12)'
    : c.cardShadow === 'subtle'
      ? '0 2px 10px rgba(0,0,0,0.05)'
      : 'none';

  el.textContent = `
:root {
  ${buildModeVars(tokens.light)}
  --radius-card: ${Number(c.cardRadius) || 20}px;
  --radius-ctrl: ${Number(c.inputRadius) || 12}px;
  --r-pill: ${Number(c.buttonRadius) || 980}px;
  --shadow-card: ${shadowVal};
  --font-sans: ${t.fontEn}, ${t.fontAr};
  --elz-font-ar: ${t.fontAr};
  --elz-font-en: ${t.fontEn};
  --elz-body-size: ${Number(t.bodySize) || 15}px;
  --elz-mobile-body-size: ${Number(t.mobileBodySize) || 14}px;
  --elz-heading-scale: ${Number(t.headingScale) || 1};
  --elz-line-height: ${Number(t.lineHeight) || 1.55};
}
.dark {
  ${buildModeVars(tokens.dark)}
}
[dir="rtl"] body, html[lang="ar"] body {
  font-family: var(--elz-font-ar);
  line-height: var(--elz-line-height);
}
[dir="ltr"] body, html[lang="en"] body {
  font-family: var(--elz-font-en);
  line-height: var(--elz-line-height);
}
.elz-home { font-size: var(--elz-body-size); }
@media (max-width: 639px) { .elz-home { font-size: var(--elz-mobile-body-size); } }
`.trim();
  return mode;
}

// =============================================================================
// HOMEPAGE SECTION BUILDER REGISTRY (Connected directly to Storefront.jsx!)

export const DEFAULT_CMS_PAGES = [
  {
    id: 'page_about',
    slug: 'about-elzoghbi',
    titleAr: 'عن الزغبي ماركت',
    titleEn: 'About Elzoghbi Market',
    template: 'about',
    status: 'published',
    showInHeader: false,
    showInFooter: true,
    seoTitle: 'عن الزغبي ماركت | Elzoghbi Market',
    seoDescription: 'تعرف على قصة الزغبي ماركت وخدمات قطع غيار وإكسسوارات الموبايل الأصلية.',
    sections: [
      {
        id: 'sec_about_hero',
        type: 'custom_banner',
        visible: true,
        devices: { desktop: true, tablet: true, mobile: true },
        style: { bgMode: 'accent', paddingY: 'normal', accentColor: '#0071E3' },
        content: {
          eyebrow: 'من نحن',
          title: 'الزغبي ماركت — شريكك الموثوق في عالم الموبايل',
          subtitle: 'نوفر قطع غيار أصلية وإكسسوارات معتمدة للتجار والأفراد بأفضل الأسعار وضمان حقيقي.',
          ctaText: 'تصفح المنتجات',
          ctaAction: 'search'
        }
      }
    ]
  },
  {
    id: 'page_warranty',
    slug: 'warranty-policy',
    titleAr: 'سياسة الضمان والاستبدال',
    titleEn: 'Warranty & Returns',
    template: 'legal',
    status: 'published',
    showInHeader: false,
    showInFooter: true,
    seoTitle: 'سياسة الضمان والاستبدال | Elzoghbi Market',
    seoDescription: 'تفاصيل ضمان الفحص والاستبدال في الزغبي ماركت.',
    sections: [
      {
        id: 'sec_warr_faq',
        type: 'custom_faq',
        visible: true,
        devices: { desktop: true, tablet: true, mobile: true },
        style: { bgMode: 'default', paddingY: 'normal', accentColor: '#0071E3' },
        content: {
          title: 'شروط الضمان والاستبدال',
          items: [
            { q: 'مدة الضمان على قطع الغيار', a: 'تخضع جميع الشاشات والبطاريات الأصلية لضمان فحص واستبدال فوري ضد عيوب الصناعة.' },
            { q: 'خطوات تقديم طلب مرتجع', a: 'من حسابك الشخصي اختر «المرتجعات والضمان» أو تواصل معنا مباشرة برقم الفاتورة.' }
          ]
        }
      }
    ]
  }
];


// ---- Home section runtime styles: makes the Visual Editor settings actually affect the storefront ----
const _okColor = (v) => typeof v === 'string' && /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\))$/i.test(v.trim());
const _num = (v, min, max) => { const n = Number(v); return Number.isFinite(n) && v !== '' && v !== null && v !== undefined ? Math.min(max, Math.max(min, n)) : null; };
export function buildHomeSectionCss(config) {
  if (!Array.isArray(config)) return '';
  const out = [];
  config.forEach((sec, idx) => {
    if (!sec || !/^[a-z0-9_]+$/i.test(String(sec.id || ''))) return;
    const sel = `.elz-home > [data-home-sec="${sec.id}"]`;
    const r = [`order:${(idx + 1) * 10} !important`];
    const st = sec.style || {};
    const pad = { compact: 8, normal: null, spacious: 40 };
    const pt = _num(st.paddingTop, 0, 200) ?? (pad[st.paddingY] ?? null);
    const pb = _num(st.paddingBottom, 0, 200) ?? (pad[st.paddingY] ?? null);
    if (pt !== null) r.push(`padding-top:${pt}px`);
    if (pb !== null) r.push(`padding-bottom:${pb}px`);
    const mt = _num(st.marginTop, -40, 200); if (mt !== null) r.push(`margin-top:${mt}px !important`);
    if (st.bgMode === 'dark') r.push('background:#1D1D1F;color:#fff');
    else if (st.bgMode === 'accent' && _okColor(st.accentColor)) r.push(`background:${st.accentColor};color:#fff`);
    else if (st.bgMode === 'surface') r.push('background:var(--surface,#F5F5F7)');
    if (_okColor(st.bgColor)) r.push(`background:${st.bgColor}`);
    if (_okColor(st.textColor)) r.push(`color:${st.textColor}`);
    const rad = _num(st.radius, 0, 80); if (rad !== null) r.push(`border-radius:${rad}px;overflow:hidden`);
    const mh = _num(st.minHeight, 0, 1200); if (mh !== null && mh > 0) r.push(`min-height:${mh}px`);
    const w = _num(st.widthPct, 30, 100); if (w !== null && w < 100) r.push(`width:${w}%;margin-left:auto;margin-right:auto`);
    out.push(`${sel}{${r.join(';')}}`);
    if (sec.visible === false) out.push(`${sel}{display:none !important}`);
    const d = sec.devices || {};
    if (d.mobile === false) out.push(`@media (max-width:639px){${sel}{display:none !important}}`);
    if (d.tablet === false) out.push(`@media (min-width:640px) and (max-width:1023px){${sel}{display:none !important}}`);
    if (d.desktop === false) out.push(`@media (min-width:1024px){${sel}{display:none !important}}`);
  });
  return out.join('\n');
}
