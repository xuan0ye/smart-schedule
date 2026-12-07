import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Check, Loader2, MapPin, RefreshCw, Search, X } from 'lucide-react';
import { searchLocalCnCities } from '../lib/cnCities';
import {
  searchCityByName,
  WEATHER_SCENE_EMOJI,
  type WeatherCity,
  type LocalWeatherData,
  type WeatherPrefs,
  type WeatherSceneOverride,
} from '../lib/weather';

interface WeatherSheetProps {
  weather: LocalWeatherData | null;
  weatherLabel: string;
  prefs: WeatherPrefs;
  loading: boolean;
  unavailable: boolean;
  onSelectOverride: (override: WeatherSceneOverride) => void;
  onSelectCity: (city: WeatherCity | undefined) => void;
  onRefresh: () => void;
  onClose: () => void;
}

const SCENE_OPTIONS: Array<{ id: WeatherSceneOverride; emoji: string; label: string; desc: string }> = [
  { id: 'auto', emoji: '✨', label: '自动当地天气', desc: '随实况与时间段自动变化' },
  { id: 'night_clear', emoji: WEATHER_SCENE_EMOJI.night_clear, label: '静谧月夜', desc: '深黑夜空 + 弯月星光' },
  { id: 'sunset', emoji: WEATHER_SCENE_EMOJI.sunset, label: '傍晚晚霞', desc: '暮色紫粉金橘晚霞' },
  { id: 'rain', emoji: WEATHER_SCENE_EMOJI.rain, label: '雨滴特效', desc: '深灰雨幕 + 动态雨滴' },
  { id: 'sunny', emoji: WEATHER_SCENE_EMOJI.sunny, label: '晴朗大太阳', desc: '澄澈晴空 + 旋转日光' },
  { id: 'cloudy', emoji: WEATHER_SCENE_EMOJI.cloudy, label: '多云微风', desc: '柔缓飘动云层' },
  { id: 'snow', emoji: WEATHER_SCENE_EMOJI.snow, label: '冬日飘雪', desc: '轻盈落雪特效' },
];

export function WeatherSheet({
  weather,
  weatherLabel,
  prefs,
  loading,
  unavailable,
  onSelectOverride,
  onSelectCity,
  onRefresh,
  onClose,
}: WeatherSheetProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const searchRequest = useRef<AbortController | null>(null);
  const titleId = useId();
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<WeatherCity[]>([]);
  const [searchMessage, setSearchMessage] = useState('');

  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element?.showModal();
    closeButton.current?.focus();
    return () => {
      searchRequest.current?.abort();
      element?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  const updateQuery = (value: string) => {
    searchRequest.current?.abort();
    searchRequest.current = null;
    setSearching(false);
    setQuery(value);
    setResults(searchLocalCnCities(value));
    setSearchMessage('');
  };

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim() || searching) return;
    const controller = new AbortController();
    searchRequest.current = controller;
    setSearching(true);
    setSearchMessage('');
    try {
      const list = await searchCityByName(query, controller.signal);
      if (controller.signal.aborted) return;
      setResults(list);
      if (!list.length) setSearchMessage('没有找到城市，请换一个关键词。');
    } catch {
      if (!controller.signal.aborted) setSearchMessage('城市搜索暂时不可用，请稍后重试。');
    } finally {
      if (searchRequest.current === controller) {
        searchRequest.current = null;
        setSearching(false);
      }
    }
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none items-end justify-center overflow-hidden bg-transparent p-3 pb-safe open:flex backdrop:bg-black/45 backdrop:backdrop-blur-[4px] sm:items-center"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="liquid-card max-h-[85dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-[30px] p-4 sm:p-5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 id={titleId} className="text-base font-bold text-[var(--text)]">天气卡片与动态特效</h3>
            <p className="mt-0.5 break-words text-xs text-[var(--text-muted)]" aria-live="polite">
              {weather
                ? `${weather.city} · ${weatherLabel} ${Math.round(weather.temperatureC)}°C`
                : (prefs.customCity?.name ?? '自动获取当地天气')}
              {loading ? ' · 更新中' : unavailable ? (weather ? ' · 显示上次记录' : ' · 暂时无法获取天气') : ''}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              disabled={loading}
              onClick={onRefresh}
              className="liquid-btn flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)]"
              aria-label="刷新实时天气"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              ref={closeButton}
              onClick={onClose}
              className="liquid-btn flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)]"
              aria-label="关闭"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* City Selection */}
        <form onSubmit={handleSearch} className="mt-4 flex flex-wrap gap-2">
          <div className="flex min-w-0 flex-1 basis-32 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => updateQuery(e.target.value)}
              aria-label="城市名称"
              placeholder="搜城市名，如北京、杭州"
              className="min-w-0 w-full bg-transparent text-base text-[var(--text)] outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searching || !query.trim()}
            className="liquid-btn-primary inline-flex shrink-0 items-center gap-1 rounded-full px-3.5 py-2 text-xs font-semibold"
          >
            {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
            搜索
          </button>
        </form>

        <p role="status" className={searchMessage ? 'mt-2 text-xs text-[var(--text-secondary)]' : 'sr-only'}>
          {searchMessage}
        </p>

        {prefs.customCity && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--surface-2)] px-3 py-1.5 text-[11px]">
            <span className="min-w-0 break-words text-[var(--text-secondary)]">已固定城市：{[prefs.customCity.name, prefs.customCity.admin1].filter(Boolean).join(' · ')}</span>
            <button
              type="button"
              onClick={() => onSelectCity(undefined)}
              className="font-semibold text-[var(--accent-text)]"
            >
              恢复自动定位
            </button>
          </div>
        )}

        {results.length > 0 && (
          <div className="mt-2 space-y-1">
            {results.map((c, idx) => (
              <button
                key={`${c.name}_${idx}`}
                type="button"
                onClick={() => {
                  onSelectCity({ name: c.name, admin1: c.admin1, country: c.country, lat: c.lat, lon: c.lon });
                  updateQuery('');
                }}
                className="liquid-btn flex w-full flex-wrap items-center justify-between gap-x-2 rounded-xl px-3 py-2 text-left text-xs"
              >
                <span className="font-semibold text-[var(--text)]">{c.name}</span>
                <span className="min-w-0 break-words text-[11px] text-[var(--text-muted)]">
                  {[c.admin1, c.country].filter(Boolean).join(' · ')}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Scene Switcher (Auto or Manual Preview) */}
        <div className="mt-4">
          <p className="text-xs font-bold text-[var(--text)]">天空特效模式（可随手预览）</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {SCENE_OPTIONS.map((opt) => {
              const active = prefs.override === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onSelectOverride(opt.id)}
                  aria-pressed={active}
                  className={`flex items-center justify-between rounded-2xl p-3 text-left ${
                    active ? 'liquid-btn-soft' : 'liquid-btn'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[var(--text)]">
                      <span className="mr-1">{opt.emoji}</span>
                      {opt.label}
                    </p>
                    <p className="mt-0.5 text-[10px] text-[var(--text-muted)]">{opt.desc}</p>
                  </div>
                  {active && (
                    <span className="ml-1 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-fg)]">
                      <Check className="h-2.5 w-2.5 stroke-[3]" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </dialog>
  );
}
