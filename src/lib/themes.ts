export type ThemeId =
  | 'paper'
  | 'porcelain'
  | 'matcha'
  | 'ocean'
  | 'amber_dark'
  | 'lavender';

export type ThemePreference = ThemeId | 'system';

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  tagline: string;
  isDark: boolean;
  metaThemeColor: string;
  swatches: [string, string, string]; // [bg, surface, accent]
}

export const THEMES: ThemeMeta[] = [
  {
    id: 'paper',
    name: '素纸极简',
    tagline: '暖纸白 · 墨炭黑 · 安静耐看',
    isDark: false,
    metaThemeColor: '#F6F4EF',
    swatches: ['#F6F4EF', '#FFFFFF', '#1F1D1A'],
  },
  {
    id: 'porcelain',
    name: '白瓷花房',
    tagline: '瓷白微粉 · 山茶玫瑰 · 柔光氛围',
    isDark: false,
    metaThemeColor: '#FAF5F6',
    swatches: ['#FAF5F6', '#FFFFFF', '#B85A74'],
  },
  {
    id: 'matcha',
    name: '森屿青葱',
    tagline: '清透青绿 · 柔白卡面 · 清醒护眼',
    isDark: false,
    metaThemeColor: '#F1F7F5',
    swatches: ['#F1F7F5', '#FFFFFF', '#1F7A68'],
  },
  {
    id: 'lavender',
    name: '暖雾紫樱',
    tagline: '低饱和雾紫 · 烟熏丁香 · 轻盈感',
    isDark: false,
    metaThemeColor: '#F5F3FA',
    swatches: ['#F5F3FA', '#FFFFFF', '#6B55B8'],
  },
  {
    id: 'ocean',
    name: '深海夜航',
    tagline: '曜石海蓝 · 月光青点缀 · 暗夜专注',
    isDark: true,
    metaThemeColor: '#0C111B',
    swatches: ['#0C111B', '#151D2C', '#5CA4FA'],
  },
  {
    id: 'amber_dark',
    name: '暗夜琥珀',
    tagline: '暖炭黑 · 书房台灯琥珀 · 深夜护眼',
    isDark: true,
    metaThemeColor: '#131210',
    swatches: ['#131210', '#1E1C19', '#D69049'],
  },
];

const THEME_STORAGE_KEY = 'rhythmai_theme_pref_v1';

export function loadThemePreference(): ThemePreference {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (
      raw === 'system' ||
      raw === 'paper' ||
      raw === 'porcelain' ||
      raw === 'matcha' ||
      raw === 'lavender' ||
      raw === 'ocean' ||
      raw === 'amber_dark'
    ) {
      return raw;
    }
  } catch {
    // ignore
  }
  return 'paper';
}

export function saveThemePreference(pref: ThemePreference): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, pref);
  } catch {
    // ignore
  }
}

export function resolveActiveTheme(pref: ThemePreference): ThemeId {
  if (pref !== 'system') return pref;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'ocean';
  }
  return 'paper';
}

export function applyThemeToDocument(pref: ThemePreference): ThemeId {
  const active = resolveActiveTheme(pref);
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', active);
    const meta = THEMES.find((t) => t.id === active);
    if (meta) {
      document.documentElement.style.colorScheme = meta.isDark ? 'dark' : 'light';
      const themeColorEl = document.querySelector('meta[name="theme-color"]');
      if (themeColorEl) {
        themeColorEl.setAttribute('content', meta.metaThemeColor);
      }
    }
  }
  return active;
}
