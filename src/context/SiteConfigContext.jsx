
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ensureFreshAdminJwt, getAdminJwt } from '../lib/sbAuth.js';
import { ensureCacheVersions, invalidateCacheVersions } from '../lib/cacheVersions.js';

const STORAGE_KEY = 'elzoghbi_site_control_v1';
const DRAFT_KEY = 'elzoghbi_site_control_draft_v1';
const VERSIONS_KEY = 'elzoghbi_site_control_versions_v1';
const DEFAULT_SB_URL = 'https://pomuumsgsujcgvamaxmr.supabase.co';
const DEFAULT_SB_KEY = 'sb_publishable_Y4XbNsaCNXR9_VUctCpimg_P2C7Cu_Q';

// Strict whitelist of allowed fonts & validators (never allow raw CSS or JS injection)
export const ALLOWED_ARABIC_FONTS = [
  'IBM Plex Sans Arabic',
  'Cairo',
  'Noto Sans Arabic',
  'SF Arabic',
];

export const ALLOWED_LATIN_FONTS = [
  'Inter',
  '-apple-system',
  'SF Pro Text',
  'Segoe UI',
  'Roboto',
];

export const DEFAULT_SITE_CONFIG = {
  version: 1,
  theme: {
    tokens_light: {
      bg: '#fafafc',
      surface: '#ffffff',
      surface2: '#f5f5f7',
      fg: '#1d1d1f',
      muted: '#6e6e73',
      line: '#d2d2d7',
      accent: '#0071e3',
      accentText: '#0066cc',
    },
    tokens_dark: {
      bg: '#161617',
      surface: '#1d1d1f',
      surface2: '#2c2c2e',
      fg: '#f5f5f7',
      muted: '#a1a1a6',
      line: '#38383a',
      accent: '#0071e3',
      accentText: '#2997ff',
    },
    typography: {
      arabicFont: 'IBM Plex Sans Arabic',
      latinFont: 'Inter',
      baseSizePx: 16,
      arabicLineHeight: 1.65,
      latinLineHeight: 1.5,
    },
    layout: {
      maxWidthPx: 1200,
      cardRadiusPx: 18,
      controlRadiusPx: 12,
      pillRadiusPx: 980,
      productsPerPage: 24,
    },
  },
  blocks: {
    'home.hero.badge': { ar: 'جودة مضمونة وأسعار تنافسية ⚡', en: 'Guaranteed quality, competitive prices ⚡' },
    'home.hero.title': { ar: 'تسوق بذكاء .. عيش تجربة أفضل', en: 'Shop smart. Live better.' },
    'home.hero.subtitle': {
      ar: 'تشكيلة متكاملة من أحدث المنتجات والأجهزة ومستلزماتها بضمان حقيقي وشحن سريع لكل المحافظات',
      en: 'A complete range of the latest products and accessories with real warranty and fast shipping nationwide',
    },
    'home.hero.cta': { ar: 'تصفح كل المنتجات', en: 'Browse all products' },
    'home.showcase.headline': { ar: 'اكتشف ما تحب. بأفضل طريقة للشراء.', en: 'Discover what you love. The best way to buy.' },
    'home.showcase.sub': {
      ar: 'تصفّح التصنيفات والعروض والمنتجات المختارة بضمان حقيقي وشحن لكل المحافظات.',
      en: 'Browse categories, offers and curated products with genuine warranty and nationwide delivery.',
    },
  },
  sections: [],
  navigation: [],
  banners: [],
  seo: null,
};

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function isValidHex(val) {
  return typeof val === 'string' && HEX_RE.test(val.trim());
}

export function sanitizePlainText(input, maxLen = 600) {
  return String(input ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/javascript:/gi, '')
    .trim()
    .slice(0, maxLen);
}

export function hexToRgb(hex) {
  if (!isValidHex(hex)) return null;
  let c = hex.trim().slice(1);
  if (c.length === 3) c = c.split('').map((ch) => ch + ch).join('');
  const n = parseInt(c, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function relativeLuminance([r, g, b]) {
  const toLin = (v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

export function computeContrastRatio(hexA, hexB) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  if (!a || !b) return 0;
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export function validateThemeContrast(themeTokens) {
  const warnings = [];
  const check = (label, fg, bg) => {
    const ratio = computeContrastRatio(fg, bg);
    if (ratio > 0 && ratio < 4.5) {
      warnings.push({ label, fg, bg, ratio, message: `تباين ${label} ضعيف (${ratio}:1) — يُنصح بـ 4.5:1 على الأقل` });
    }
  };
  const lt = themeTokens?.tokens_light || {};
  const dk = themeTokens?.tokens_dark || {};
  check('النص الأساسي (فاتح)', lt.fg || '#1d1d1f', lt.bg || '#fafafc');
  check('النص الثانوي (فاتح)', lt.muted || '#6e6e73', lt.bg || '#fafafc');
  check('الروابط (فاتح)', lt.accentText || '#0066cc', lt.surface || '#ffffff');
  check('النص الأساسي (داكن)', dk.fg || '#f5f5f7', dk.bg || '#161617');
  check('الروابط (داكن)', dk.accentText || '#2997ff', dk.surface || '#1d1d1f');
  return warnings;
}

/**
 * Injects Site Control theme variables via a stylesheet (never inline root.style),
 * so dark/light switching and AdminThemeEditor / AdminThemeGuard never fight each other.
 */
export function applyWhitelistedThemeVars(theme) {
  if (typeof document === 'undefined' || !theme) return;
  const root = document.documentElement;

  // Clean up any legacy inline properties that previously overrode CSS rules
  ['--bg', '--surface', '--surface2', '--fg', '--muted', '--line', '--accent', '--accent-text', '--r-lg', '--r-md', '--container'].forEach((prop) => {
    root.style.removeProperty(prop);
  });

  const buildPaletteDecls = (palette) => {
    if (!palette || typeof palette !== 'object') return '';
    const map = {
      bg: '--bg',
      surface: '--surface',
      surface2: '--surface2',
      fg: '--fg',
      muted: '--muted',
      line: '--line',
      accent: '--accent',
      accentText: '--accent-text',
    };
    return Object.entries(map)
      .map(([k, cssVar]) => {
        const rgb = hexToRgb(palette[k]);
        return rgb ? `  ${cssVar}: ${rgb[0]} ${rgb[1]} ${rgb[2]};` : '';
      })
      .filter(Boolean)
      .join('\n');
  };

  const lay = theme.layout || {};
  const clamp = (v, min, max, fb) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fb;
  };
  const layoutDecls = [
    `  --r-lg: ${clamp(lay.cardRadiusPx, 8, 28, 18)}px;`,
    `  --r-md: ${clamp(lay.controlRadiusPx, 4, 20, 12)}px;`,
    `  --container: ${clamp(lay.maxWidthPx, 960, 1440, 1200)}px;`,
  ].join('\n');

  const styleId = 'elz-site-control-vars-style';
  let el = document.getElementById(styleId);
  if (!el) {
    el = document.createElement('style');
    el.id = styleId;
    // Insert BEFORE AdminThemeEditor's style tag so live Theme Editor tokens take precedence when set
    const themeEditorStyle = document.getElementById('elz-live-theme-tokens-style');
    if (themeEditorStyle && themeEditorStyle.parentNode) {
      themeEditorStyle.parentNode.insertBefore(el, themeEditorStyle);
    } else {
      document.head.appendChild(el);
    }
  }

  const lightDecls = buildPaletteDecls(theme.tokens_light);
  const darkDecls = buildPaletteDecls(theme.tokens_dark);
  el.textContent = `
:root:not([data-portal="admin"]) {
${lightDecls}
${layoutDecls}
}
.dark:not([data-portal="admin"]) {
${darkDecls}
}
`.trim();
}

function readLocalJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function resolveSupabaseCreds(overrideUrl = '', overrideKey = '') {
  const rawSettings = readLocalJson('elzoghbi_v2_siteSettings', null);
  let lsUrl = '';
  let lsKey = '';
  try {
    lsUrl = window.localStorage.getItem('elzoghbi_sb_url') || '';
    lsKey = window.localStorage.getItem('elzoghbi_sb_key') || '';
  } catch {
    // ignore
  }
  const sbUrl = String(
    overrideUrl ||
    import.meta.env?.VITE_SUPABASE_URL ||
    window.__ELZOGHBI_SUPABASE_URL__ ||
    rawSettings?.supabaseUrl ||
    lsUrl ||
    DEFAULT_SB_URL
  ).trim().replace(/\/+$/, '');
  const sbKey = String(
    overrideKey ||
    import.meta.env?.VITE_SUPABASE_ANON_KEY ||
    window.__ELZOGHBI_SUPABASE_KEY__ ||
    rawSettings?.supabaseAnonKey ||
    rawSettings?.supabaseKey ||
    lsKey ||
    DEFAULT_SB_KEY
  ).trim();
  return { sbUrl, sbKey, isValid: Boolean(sbUrl && sbKey && sbUrl.startsWith('http')) };
}

function normalizeRemoteConfig(remote) {
  const remoteVersion = Number(remote?.theme?.version || 1);
  return {
    ...DEFAULT_SITE_CONFIG,
    ...(remote?.theme
      ? {
          theme: {
            ...DEFAULT_SITE_CONFIG.theme,
            ...remote.theme,
            tokens_light: { ...DEFAULT_SITE_CONFIG.theme.tokens_light, ...(remote.theme.tokens_light || {}) },
            tokens_dark: { ...DEFAULT_SITE_CONFIG.theme.tokens_dark, ...(remote.theme.tokens_dark || {}) },
            typography: { ...DEFAULT_SITE_CONFIG.theme.typography, ...(remote.theme.typography || {}) },
            layout: { ...DEFAULT_SITE_CONFIG.theme.layout, ...(remote.theme.layout || {}) },
          },
        }
      : {}),
    blocks: { ...DEFAULT_SITE_CONFIG.blocks, ...(remote?.blocks || {}) },
    sections: Array.isArray(remote?.sections) ? remote.sections : [],
    navigation: Array.isArray(remote?.navigation) ? remote.navigation : [],
    banners: Array.isArray(remote?.banners) ? remote.banners : [],
    seo: remote?.seo || null,
    version: remoteVersion,
    _serverSyncedVersion: remoteVersion,
  };
}

const SiteConfigContext = createContext({
  config: DEFAULT_SITE_CONFIG,
  draft: null,
  versions: [],
  isDraftPreview: false,
  loading: false,
  saving: false,
  syncError: '',
  setDraftPreview: () => {},
  saveDraft: () => {},
  publishDraft: async () => ({ ok: false }),
  publishConfigToServer: async () => ({ ok: false }),
  rollbackVersion: async () => ({ ok: false }),
  resetToDefaults: async () => ({ ok: false }),
  refreshFromServer: async () => false,
  exportConfigJson: () => '{}',
  importConfigJson: () => ({ ok: false }),
  tBlock: (key, fb) => fb || '',
});

export function SiteConfigProvider({ children }) {
  const [config, setConfig] = useState(() => {
    const cached = readLocalJson(STORAGE_KEY, null);
    if (!cached) return DEFAULT_SITE_CONFIG;
    const cleaned = { ...cached };
    // Strip legacy local-only blocking flag so server always wins
    delete cleaned._localUnpublishedToServer;
    return { ...DEFAULT_SITE_CONFIG, ...cleaned };
  });
  const [draft, setDraft] = useState(() => readLocalJson(DRAFT_KEY, null));
  const [versions, setVersions] = useState(() => readLocalJson(VERSIONS_KEY, []));
  const [isDraftPreview, setDraftPreview] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncError, setSyncError] = useState('');
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const activeConfig = isDraftPreview && draft ? draft : config;

  // Apply whitelisted CSS variables cleanly in both light & dark mode
  useEffect(() => {
    applyWhitelistedThemeVars(activeConfig.theme);
  }, [activeConfig]);

  // Server-first fetch of published config (server ALWAYS overwrites stale local cache)
  const refreshFromServer = useCallback(async (force = false) => {
    const { sbUrl, sbKey, isValid } = resolveSupabaseCreds();
    if (!isValid) return false;

    try {
      await ensureCacheVersions(sbUrl, sbKey, force);
      const cachedCfg = readLocalJson(STORAGE_KEY, null);
      const cachedVerTag = window.localStorage.getItem('elzoghbi_site_control_srv_ver') || '';
      const liveThemeVer = window.__elzCacheVers?.theme_tokens
        ? `${window.__elzCacheVers.theme_tokens}:${window.__elzCacheVers.content_blocks || ''}:${window.__elzCacheVers.page_sections || ''}`
        : '';

      if (!force && cachedCfg && liveThemeVer && cachedVerTag === liveThemeVer) {
        return true;
      }

      if (mountedRef.current) setLoading(true);
      const res = await fetch(`${sbUrl}/rest/v1/rpc/get_published_site_config`, {
        method: 'POST',
        headers: {
          apikey: sbKey,
          Authorization: `Bearer ${sbKey}`,
          'Content-Type': 'application/json',
          'Cache-Control': 'no-cache',
        },
        body: JSON.stringify({ p_page_slug: 'home' }),
      });

      if (!res.ok) {
        if (mountedRef.current) setSyncError(`تعذّر قراءة إعدادات الموقع من السيرفر (HTTP ${res.status})`);
        return false;
      }

      const remote = await res.json();
      if (!remote || typeof remote !== 'object') return false;

      const merged = normalizeRemoteConfig(remote);
      if (mountedRef.current) {
        setConfig(merged);
        setSyncError('');
      }
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
        if (liveThemeVer) {
          window.localStorage.setItem('elzoghbi_site_control_srv_ver', liveThemeVer);
        }
      } catch {
        // ignore quota error
      }
      return true;
    } catch {
      if (mountedRef.current) setSyncError('تعذّر الاتصال بالسيرفر لقراءة إعدادات الواجهة.');
      return false;
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  // Initial boot fetch + refetch when tab regains focus or another tab publishes
  useEffect(() => {
    refreshFromServer(false);
    const onStorage = (e) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          const next = JSON.parse(e.newValue);
          if (next && typeof next === 'object') {
            setConfig({ ...DEFAULT_SITE_CONFIG, ...next });
          }
        } catch {
          // ignore
        }
      } else if (e.key === 'elzoghbi_cache_vers_bust_v1') {
        refreshFromServer(true);
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        refreshFromServer(false);
      }
    };
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [refreshFromServer]);

  const saveDraft = useCallback((nextPartial) => {
    setDraft((prev) => {
      const merged = { ...(prev || config), ...nextPartial };
      try {
        window.localStorage.setItem(DRAFT_KEY, JSON.stringify(merged));
      } catch {
        // ignore
      }
      return merged;
    });
  }, [config]);

  /**
   * Server-first publish: writes to Supabase RPC `admin_publish_site_config` FIRST.
   * Only updates published state and localStorage AFTER server confirms `{ ok: true }`.
   */
  const publishConfigToServer = useCallback(async (cfgPayload, note = 'نشر تحديث من لوحة التحكم', authOpts = {}) => {
    const { sbUrl, sbKey, isValid } = resolveSupabaseCreds(authOpts.sbUrl, authOpts.sbKey);
    const warnings = validateThemeContrast(cfgPayload?.theme);
    if (!isValid) {
      const err = 'بيانات اتصال Supabase غير مهيأة.';
      setSyncError(err);
      return { ok: false, error: err, warnings };
    }

    setSaving(true);
    setSyncError('');
    try {
      await ensureFreshAdminJwt(sbUrl, sbKey).catch(() => null);
      const jwt = getAdminJwt();
      const username = String(authOpts.username || '').trim();
      const password = String(authOpts.password || '');
      if (!jwt && !(username && password)) {
        const err = 'يلزم تسجيل الدخول بحساب الإدارة (Supabase Auth) لنشر التعديلات على السيرفر.';
        setSyncError(err);
        return { ok: false, error: err, warnings };
      }

      const res = await fetch(`${sbUrl}/rest/v1/rpc/admin_publish_site_config`, {
        method: 'POST',
        headers: {
          apikey: sbKey,
          Authorization: `Bearer ${jwt || sbKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          p_username: username,
          p_password: password,
          p_config: cfgPayload,
          p_note: sanitizePlainText(note, 140),
        }),
      });

      if (res.status === 404) {
        const err = 'دالة admin_publish_site_config غير موجودة — يرجى تشغيل ملف SQL 07b و SQL 24 أولاً.';
        setSyncError(err);
        return { ok: false, error: err, warnings };
      }

      const json = await res.json().catch(() => null);
      if (!res.ok || !json || json.ok !== true) {
        const err = (json && json.error) || `رفض السيرفر الحفظ (HTTP ${res.status})`;
        setSyncError(err);
        return { ok: false, error: err, warnings };
      }

      const serverVersion = Number(json.version || Date.now());
      const confirmedConfig = {
        ...DEFAULT_SITE_CONFIG,
        ...cfgPayload,
        version: serverVersion,
        _serverSyncedVersion: serverVersion,
      };
      delete confirmedConfig._localUnpublishedToServer;

      const prevVersionEntry = {
        id: `v_${Date.now()}`,
        note: sanitizePlainText(note, 140),
        createdAt: new Date().toISOString(),
        snapshot: config,
      };
      const nextVersions = [prevVersionEntry, ...versions].slice(0, 25);

      setVersions(nextVersions);
      setConfig(confirmedConfig);
      setDraft(null);
      setDraftPreview(false);
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(confirmedConfig));
        window.localStorage.setItem(VERSIONS_KEY, JSON.stringify(nextVersions));
        window.localStorage.removeItem(DRAFT_KEY);
      } catch {
        // ignore
      }
      invalidateCacheVersions(['theme_tokens', 'content_blocks', 'page_sections'], true);
      return { ok: true, version: serverVersion, warnings };
    } catch {
      const err = 'تعذّر الاتصال بالسيرفر أثناء النشر — لم تُحفظ التعديلات، حاول مجدداً.';
      setSyncError(err);
      return { ok: false, error: err, warnings };
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  }, [config, versions]);

  const publishDraft = useCallback(async (note = 'نشر تحديث من لوحة التحكم', authOpts = {}) => {
    const toPublish = draft || config;
    return publishConfigToServer(toPublish, note, authOpts);
  }, [draft, config, publishConfigToServer]);

  const rollbackVersion = useCallback(async (versionId, authOpts = {}) => {
    const target = versions.find((v) => v.id === versionId);
    if (!target?.snapshot) return { ok: false, error: 'النسخة غير موجودة' };
    return publishConfigToServer(target.snapshot, `استرجاع نسخة: ${target.note || target.id}`, authOpts);
  }, [versions, publishConfigToServer]);

  const resetToDefaults = useCallback(async (authOpts = {}) => {
    return publishConfigToServer(DEFAULT_SITE_CONFIG, 'إعادة تعيين للإعدادات الافتراضية', authOpts);
  }, [publishConfigToServer]);

  const exportConfigJson = useCallback(() => JSON.stringify(activeConfig, null, 2), [activeConfig]);

  const importConfigJson = useCallback((rawJson) => {
    try {
      const parsed = JSON.parse(rawJson);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { ok: false, error: 'ملف JSON غير صالح' };
      }
      saveDraft(parsed);
      return { ok: true, warnings: validateThemeContrast(parsed.theme) };
    } catch {
      return { ok: false, error: 'تعذّر قراءة ملف JSON' };
    }
  }, [saveDraft]);

  const tBlock = useCallback((key, fallbackAr = '', fallbackEn = '') => {
    const isEn = typeof document !== 'undefined' && document.documentElement.dir === 'ltr';
    const entry = activeConfig?.blocks?.[key];
    if (entry) {
      return sanitizePlainText(isEn ? (entry.en || entry.ar || fallbackEn || fallbackAr) : (entry.ar || fallbackAr));
    }
    return isEn ? (fallbackEn || fallbackAr) : fallbackAr;
  }, [activeConfig]);

  const value = useMemo(() => ({
    config: activeConfig,
    draft,
    versions,
    isDraftPreview,
    loading,
    saving,
    syncError,
    setDraftPreview,
    saveDraft,
    publishDraft,
    publishConfigToServer,
    rollbackVersion,
    resetToDefaults,
    refreshFromServer,
    exportConfigJson,
    importConfigJson,
    tBlock,
  }), [
    activeConfig,
    draft,
    versions,
    isDraftPreview,
    loading,
    saving,
    syncError,
    saveDraft,
    publishDraft,
    publishConfigToServer,
    rollbackVersion,
    resetToDefaults,
    refreshFromServer,
    exportConfigJson,
    importConfigJson,
    tBlock,
  ]);

  return <SiteConfigContext.Provider value={value}>{children}</SiteConfigContext.Provider>;
}

export function useSiteConfig() {
  return useContext(SiteConfigContext);
}

/**
 * Drop-in component to replace hardcoded copy with live Site Control blocks safely.
 */
export function Editable({ id, fallback = '', fallbackEn = '', as: Tag = 'span', className = '' }) {
  const { tBlock } = useSiteConfig();
  return <Tag className={className} data-editable-key={id}>{tBlock(id, fallback, fallbackEn)}</Tag>;
}

