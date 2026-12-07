import { useRef, useState } from 'react';
import { Check, ImagePlus, Loader2, Monitor, Trash2, X } from 'lucide-react';
import { THEMES, type ThemePreference } from '../lib/themes';
import { processWallpaperFile, type WallpaperConfig } from '../lib/wallpaper';

interface ThemeSheetProps {
  open: boolean;
  preference: ThemePreference;
  wallpaper: WallpaperConfig;
  onSelectTheme: (pref: ThemePreference) => void;
  onChangeWallpaper: (next: WallpaperConfig, suggestDark?: boolean) => boolean;
  onClearWallpaper: () => void;
  onClose: () => void;
}

export function ThemeSheet({
  open,
  preference,
  wallpaper,
  onSelectTheme,
  onChangeWallpaper,
  onClearWallpaper,
  onClose,
}: ThemeSheetProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setErrMsg(null);
    try {
      const processed = await processWallpaperFile(file);
      const saved = onChangeWallpaper(
        {
          ...wallpaper,
          dataUrl: processed.dataUrl,
          isDarkWallpaper: processed.isDarkWallpaper,
          extractedAccent: processed.extractedAccent,
        },
        processed.isDarkWallpaper
      );
      if (!saved) setErrMsg('无法保存壁纸，请检查设备存储空间后重试');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : '图片处理失败');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 backdrop-blur-[4px] sm:items-center"
      onClick={onClose}
    >
      <div
        className="liquid-card max-h-[86vh] w-full max-w-md overflow-y-auto rounded-[30px] p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-[var(--text)]">主题与液态玻璃壁纸</h3>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">上传相册背景图，所有卡片与按钮自动呈现液态玻璃质感</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="liquid-btn flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)]"
            aria-label="关闭"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Custom Wallpaper Section */}
        <div className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[var(--text)]">自定义相册背景</span>
            {wallpaper.dataUrl && (
              <button
                type="button"
                onClick={onClearWallpaper}
                className="liquid-chip inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-rose-500"
              >
                <Trash2 className="h-3 w-3" />
                恢复纯色
              </button>
            )}
          </div>

          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />

          <div className="mt-2.5 flex items-center gap-3">
            {wallpaper.dataUrl && (
              <img
                src={wallpaper.dataUrl}
                alt="背景预览"
                className="h-14 w-11 shrink-0 rounded-xl border border-white/40 object-cover shadow-sm"
              />
            )}
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="liquid-btn-primary inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-semibold disabled:opacity-60"
            >
              {uploading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  正在处理壁纸与取色...
                </>
              ) : (
                <>
                  <ImagePlus className="h-4 w-4" />
                  {wallpaper.dataUrl ? '更换相册图片' : '从相册选择背景图'}
                </>
              )}
            </button>
          </div>

          {errMsg && <p className="mt-2 text-xs text-rose-500">{errMsg}</p>}

          {wallpaper.dataUrl && (
            <div className="mt-3 space-y-2.5 border-t border-[var(--border)] pt-3">
              <label className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--text-secondary)]">跟随壁纸自动取色</span>
                <input
                  type="checkbox"
                  checked={wallpaper.autoTint}
                  onChange={(e) =>
                    onChangeWallpaper({ ...wallpaper, autoTint: e.target.checked })
                  }
                  className="h-4 w-4 accent-[var(--accent)]"
                />
              </label>

              <div>
                <div className="flex justify-between text-[11px] text-[var(--text-muted)]">
                  <span>背景柔焦模糊</span>
                  <span className="font-mono">{wallpaper.blurPx}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={18}
                  value={wallpaper.blurPx}
                  onChange={(e) =>
                    onChangeWallpaper({ ...wallpaper, blurPx: Number(e.target.value) })
                  }
                  className="mt-1 w-full accent-[var(--accent)]"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] text-[var(--text-muted)]">
                  <span>护眼可读遮罩</span>
                  <span className="font-mono">{Math.round(wallpaper.scrimOpacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={65}
                  value={Math.round(wallpaper.scrimOpacity * 100)}
                  onChange={(e) =>
                    onChangeWallpaper({
                      ...wallpaper,
                      scrimOpacity: Number(e.target.value) / 100,
                    })
                  }
                  className="mt-1 w-full accent-[var(--accent)]"
                />
              </div>
            </div>
          )}
        </div>

        {/* System Auto Mode */}
        <button
          type="button"
          onClick={() => onSelectTheme('system')}
          className={`mt-3 flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-left ${
            preference === 'system' ? 'liquid-btn-soft' : 'liquid-btn'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <Monitor className="h-4 w-4 text-[var(--accent-text)]" />
            <div>
              <p className="text-xs font-bold text-[var(--text)]">跟随系统明暗</p>
              <p className="text-[11px] text-[var(--text-muted)]">浅色玻璃 · 深色自动切夜航玻璃</p>
            </div>
          </div>
          {preference === 'system' && (
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)]">
              <Check className="h-3 w-3 stroke-[3]" />
            </span>
          )}
        </button>

        {/* 6 Curated Themes Grid */}
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          {THEMES.map((t) => {
            const active = preference === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectTheme(t.id)}
                className={`flex flex-col rounded-2xl border p-3 text-left ${
                  active ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]' : 'border-[var(--border)]'
                }`}
                style={{ backgroundColor: t.swatches[0] }}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1">
                    {t.swatches.map((color, i) => (
                      <span
                        key={i}
                        className="h-4 w-4 rounded-full border border-black/10"
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </div>
                  {active && (
                    <span
                      className="flex h-4.5 w-4.5 items-center justify-center rounded-full"
                      style={{
                        backgroundColor: t.swatches[2],
                        color: t.isDark ? '#0B0F17' : '#FFFFFF',
                      }}
                    >
                      <Check className="h-2.5 w-2.5 stroke-[3]" />
                    </span>
                  )}
                </div>

                <p
                  className="mt-2.5 text-xs font-bold"
                  style={{ color: t.isDark ? '#F3F5FA' : '#1D1B18' }}
                >
                  {t.name}
                </p>
                <p
                  className="mt-0.5 text-[10px]"
                  style={{ color: t.isDark ? '#9BA6BC' : '#736D63' }}
                >
                  {t.tagline}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
