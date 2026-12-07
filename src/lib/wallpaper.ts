export interface WallpaperConfig {
  dataUrl: string;
  blurPx: number;
  scrimOpacity: number;
  isDarkWallpaper: boolean;
  autoTint: boolean;
  extractedAccent?: string;
}

const WALLPAPER_KEY = 'rhythmai_wallpaper_v1';

export const DEFAULT_WALLPAPER: WallpaperConfig = {
  dataUrl: '',
  blurPx: 4,
  scrimOpacity: 0.28,
  isDarkWallpaper: false,
  autoTint: true,
};

export function loadWallpaperConfig(): WallpaperConfig {
  try {
    const raw = localStorage.getItem(WALLPAPER_KEY);
    if (!raw) return DEFAULT_WALLPAPER;
    return { ...DEFAULT_WALLPAPER, ...(JSON.parse(raw) as Partial<WallpaperConfig>) };
  } catch {
    return DEFAULT_WALLPAPER;
  }
}

export function saveWallpaperConfig(config: WallpaperConfig): boolean {
  try {
    localStorage.setItem(WALLPAPER_KEY, JSON.stringify(config));
    return true;
  } catch {
    return false;
  }
}

export function clearWallpaperConfig(): WallpaperConfig {
  try {
    localStorage.removeItem(WALLPAPER_KEY);
  } catch {
    // ignore
  }
  return DEFAULT_WALLPAPER;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('')
  );
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

/**
 * Compresses an uploaded gallery image into a mobile-friendly wallpaper JPEG
 * and extracts its average luminance + a harmonious accent color.
 */
export function processWallpaperFile(file: File, maxDim = 1440): Promise<{
  dataUrl: string;
  isDarkWallpaper: boolean;
  extractedAccent: string;
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取相册图片失败'));
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => reject(new Error('图片格式不支持或已损坏'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ dataUrl: rawUrl, isDarkWallpaper: false, extractedAccent: '#2D6A4F' });
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);

        // Compress iteratively to stay comfortably within localStorage budget (~350KB)
        let quality = 0.82;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 520_000 && quality > 0.45) {
          quality -= 0.1;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }

        // Sample downscaled 32x32 image for luminance + vibrant harmonious color
        const sampleCanvas = document.createElement('canvas');
        sampleCanvas.width = 32;
        sampleCanvas.height = 32;
        const sctx = sampleCanvas.getContext('2d');
        let lumSum = 0;
        let count = 0;
        let bestSatScore = -1;
        let bestRgb: [number, number, number] = [45, 106, 79];

        if (sctx) {
          sctx.drawImage(img, 0, 0, 32, 32);
          const pixels = sctx.getImageData(0, 0, 32, 32).data;
          for (let i = 0; i < pixels.length; i += 4) {
            const r = pixels[i];
            const g = pixels[i + 1];
            const b = pixels[i + 2];
            const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
            lumSum += lum;
            count++;

            const [, sat, light] = rgbToHsl(r, g, b);
            // Prefer colorful mid-tone pixels for refined accent extraction
            if (sat > 0.18 && light > 0.18 && light < 0.82) {
              const score = sat * (1 - Math.abs(light - 0.48));
              if (score > bestSatScore) {
                bestSatScore = score;
                bestRgb = [r, g, b];
              }
            }
          }
        }

        const avgLum = count > 0 ? lumSum / count : 0.5;
        const isDarkWallpaper = avgLum < 0.46;

        // Normalize extracted accent to ensure crisp readability
        const [bh, bs] = rgbToHsl(bestRgb[0], bestRgb[1], bestRgb[2]);
        const targetSat = Math.min(0.68, Math.max(0.32, bs));
        const targetLight = isDarkWallpaper ? 0.64 : 0.38;
        const [ar, ag, ab] = hslToRgb(bh, targetSat, targetLight);
        const extractedAccent = rgbToHex(ar, ag, ab);

        resolve({ dataUrl, isDarkWallpaper, extractedAccent });
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function applyWallpaperToDocument(config: WallpaperConfig, activeThemeIsDark: boolean): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const hasWallpaper = Boolean(config.dataUrl);
  root.setAttribute('data-wallpaper', hasWallpaper ? 'on' : 'off');

  const customProps = [
    '--accent',
    '--accent-fg',
    '--accent-text',
    '--hero-primary-bg',
    '--hero-primary-fg',
    '--hero-bar',
  ];

  if (hasWallpaper && config.autoTint && config.extractedAccent) {
    root.style.setProperty('--accent', config.extractedAccent);
    root.style.setProperty('--hero-primary-bg', config.extractedAccent);
    root.style.setProperty('--hero-bar', config.extractedAccent);
    root.style.setProperty('--accent-text', config.extractedAccent);
    const fg = activeThemeIsDark ? '#0B1018' : '#FFFFFF';
    root.style.setProperty('--accent-fg', fg);
    root.style.setProperty('--hero-primary-fg', fg);
  } else {
    for (const p of customProps) {
      root.style.removeProperty(p);
    }
  }
}
