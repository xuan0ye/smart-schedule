import { Check, Monitor, X } from 'lucide-react';
import { THEMES, type ThemePreference } from '../lib/themes';

interface ThemeSheetProps {
  open: boolean;
  preference: ThemePreference;
  onSelect: (pref: ThemePreference) => void;
  onClose: () => void;
}

export function ThemeSheet({ open, preference, onSelect, onClose }: ThemeSheetProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 backdrop-blur-[2px] sm:items-center"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-[var(--text)]">外观主题</h3>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">点选即时切换，自动适配明暗界面</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-2)]"
            aria-label="关闭"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* System Auto Mode */}
        <button
          type="button"
          onClick={() => onSelect('system')}
          className={`mt-4 flex w-full items-center justify-between rounded-2xl border px-3.5 py-2.5 text-left transition ${
            preference === 'system'
              ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
              : 'border-[var(--border)] bg-[var(--surface-2)]'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <Monitor className="h-4 w-4 text-[var(--accent-text)]" />
            <div>
              <p className="text-xs font-bold text-[var(--text)]">跟随系统明暗</p>
              <p className="text-[11px] text-[var(--text-muted)]">浅色用素纸极简 · 深色自动切深海夜航</p>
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
                onClick={() => onSelect(t.id)}
                className={`flex flex-col rounded-2xl border p-3 text-left transition active:scale-[0.98] ${
                  active
                    ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                    : 'border-[var(--border)] hover:border-[var(--border-strong)]'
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
