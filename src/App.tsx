import { useCallback, useEffect, useState } from 'react';
import { BellRing, CalendarClock, MoonStar, Palette, User, X } from 'lucide-react';
import { NowFocusCard } from './components/NowFocusCard';
import { OnboardingFlow } from './components/OnboardingFlow';
import { ProfilePanel } from './components/ProfilePanel';
import { SleepPanel } from './components/SleepPanel';
import { TaskEditModal } from './components/TaskEditModal';
import { ThemeSheet } from './components/ThemeSheet';
import { TimelineView } from './components/TimelineView';
import { WeatherSheet } from './components/WeatherSheet';
import { generateScheduleWithAI, rescheduleWithAI } from './lib/aiService';
import { generateCircadianPlan, rescheduleRemainingCircadian } from './lib/circadian';
import {
  fetchWidgetStatus,
  syncNativeWidgetAndLockscreen,
} from './lib/nativeBridge';
import {
  checkWebNotifications,
  scheduleNativeReminders,
  type InAppAlert,
} from './lib/notifications';
import {
  buildHabitsFromSurvey,
  loadAIConfig,
  loadDayPlans,
  loadHabits,
  loadNotifPrefs,
  loadSleepRecords,
  loadSurveyPrefs,
  ROLE_PRESETS,
  saveAIConfig,
  saveDayPlans,
  saveHabits,
  saveNotifPrefs,
  saveSleepRecords,
  saveSurveyPrefs,
} from './lib/storage';
import {
  applyThemeToDocument,
  loadThemePreference,
  resolveActiveTheme,
  saveThemePreference,
  THEMES,
  type ThemePreference,
} from './lib/themes';
import {
  applyWallpaperToDocument,
  clearWallpaperConfig,
  loadWallpaperConfig,
  saveWallpaperConfig,
  type WallpaperConfig,
} from './lib/wallpaper';
import {
  formatChineseDate,
  getCurrentTimeStr,
  getTodayDateStr,
  minutesToTime,
  timeToMinutes,
} from './lib/time';
import {
  fetchLocalWeather,
  loadCachedWeather,
  loadWeatherPrefs,
  resolveDisplayedScene,
  saveWeatherPrefs,
  weatherForCity,
  WEATHER_REFRESH_INTERVAL_MS,
  WEATHER_SCENE_EMOJI,
  type WeatherCity,
} from './lib/weather';
import type {
  AIConfig,
  DayPlan,
  HabitTemplate,
  NotificationPrefs,
  ScheduleItem,
  SleepRecord,
  SurveyPreferences,
} from './types/schedule';

type ActiveTab = 'today' | 'sleep' | 'profile';

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('today');
  const [today, setToday] = useState(() => getTodayDateStr());
  const [nowTimeStr, setNowTimeStr] = useState(() => getCurrentTimeStr());
  const [nowMinutes, setNowMinutes] = useState(() => timeToMinutes(getCurrentTimeStr()));

  const [surveyPrefs, setSurveyPrefs] = useState<SurveyPreferences | null>(() => loadSurveyPrefs());
  const [showOnboarding, setShowOnboarding] = useState<boolean>(() => !loadSurveyPrefs()?.completed);
  const [themePref, setThemePref] = useState<ThemePreference>(() => loadThemePreference());
  const [wallpaper, setWallpaper] = useState<WallpaperConfig>(() => loadWallpaperConfig());
  const [themeSheetOpen, setThemeSheetOpen] = useState(false);
  const [widgetCount, setWidgetCount] = useState(0);
  const [weatherPrefs, setWeatherPrefs] = useState(loadWeatherPrefs);
  const [weather, setWeather] = useState(loadCachedWeather);
  const [weatherSheetOpen, setWeatherSheetOpen] = useState(false);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherUnavailable, setWeatherUnavailable] = useState(false);
  const [weatherRefreshCount, setWeatherRefreshCount] = useState(0);
  const { customCity } = weatherPrefs;

  const [sleepRecords, setSleepRecords] = useState<SleepRecord[]>(() => loadSleepRecords());
  const [habits, setHabits] = useState<HabitTemplate[]>(() => loadHabits());
  const [aiConfig, setAIConfig] = useState<AIConfig>(() => loadAIConfig());
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>(() => loadNotifPrefs());
  const [dayPlans, setDayPlans] = useState<Record<string, DayPlan>>(() => {
    const stored = loadDayPlans();
    const todayKey = getTodayDateStr();
    if (!stored[todayKey]) {
      const initialRecords = loadSleepRecords();
      const initialHabits = loadHabits();
      const initialConfig = loadAIConfig();
      const initialPlan = generateCircadianPlan({
        date: todayKey,
        sleepRecord: initialRecords[0],
        recentRecords: initialRecords,
        habits: initialHabits,
        aiConfig: initialConfig,
      });
      const seeded = { ...stored, [todayKey]: initialPlan };
      saveDayPlans(seeded);
      return seeded;
    }
    return stored;
  });

  const [isGenerating, setIsGenerating] = useState(false);
  const [isRescheduling, setIsRescheduling] = useState(false);
  const [toast, setToast] = useState<{ kind: 'info' | 'warn'; text: string } | null>(null);
  const [inAppAlert, setInAppAlert] = useState<InAppAlert | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ScheduleItem | null>(null);

  const todayPlan = dayPlans[today];
  const hasAIKey = Boolean(aiConfig.apiKey.trim());
  const localWeather = weatherForCity(weather, customCity);
  const weatherDisplay = resolveDisplayedScene(localWeather, weatherPrefs.override);
  const weatherBadgeText = [
    WEATHER_SCENE_EMOJI[weatherDisplay.scene],
    weatherDisplay.label,
    weatherDisplay.tempText,
    localWeather?.city ?? customCity?.name,
  ].filter(Boolean).join(' ');

  const showToast = useCallback((text: string, kind: 'info' | 'warn' = 'info') => {
    setToast({ kind, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4800);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const active = applyThemeToDocument(themePref);
    const meta = THEMES.find((t) => t.id === active);
    applyWallpaperToDocument(wallpaper, Boolean(meta?.isDark));

    if (themePref !== 'system' || typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      const nextActive = applyThemeToDocument('system');
      const nextMeta = THEMES.find((t) => t.id === nextActive);
      applyWallpaperToDocument(wallpaper, Boolean(nextMeta?.isDark));
    };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [themePref, wallpaper]);

  const handleSelectTheme = (next: ThemePreference) => {
    setThemePref(next);
    saveThemePreference(next);
    const active = applyThemeToDocument(next);
    const meta = THEMES.find((t) => t.id === active);
    applyWallpaperToDocument(wallpaper, Boolean(meta?.isDark));
  };

  const handleChangeWallpaper = (next: WallpaperConfig, suggestDark?: boolean) => {
    const saved = saveWallpaperConfig(next);
    if (!saved) {
      showToast('图片太大未能保存，请换一张小一点的图片', 'warn');
      return;
    }
    setWallpaper(next);
    if (suggestDark !== undefined) {
      const currentActive = resolveActiveTheme(themePref);
      const currentMeta = THEMES.find((t) => t.id === currentActive);
      if (suggestDark && !currentMeta?.isDark) {
        handleSelectTheme('ocean');
        showToast('已应用暗色壁纸并自动切到深色液态玻璃，文字更清晰！');
        return;
      }
      if (!suggestDark && currentMeta?.isDark) {
        handleSelectTheme('paper');
        showToast('已应用浅色壁纸并自动切到浅色液态玻璃！');
        return;
      }
    }
    const active = resolveActiveTheme(themePref);
    const meta = THEMES.find((t) => t.id === active);
    applyWallpaperToDocument(next, Boolean(meta?.isDark));
  };

  const handleClearWallpaper = () => {
    const cleared = clearWallpaperConfig();
    setWallpaper(cleared);
    const active = resolveActiveTheme(themePref);
    const meta = THEMES.find((t) => t.id === active);
    applyWallpaperToDocument(cleared, Boolean(meta?.isDark));
    showToast('已恢复纯色主题背景');
  };

  useEffect(() => {
    saveWeatherPrefs(weatherPrefs);
  }, [weatherPrefs]);

  useEffect(() => {
    if (showOnboarding) return;

    const controller = new AbortController();
    let pending = false;
    let nextRefreshAt = 0;
    const refresh = async (forceRefresh = false) => {
      if (pending) return;
      pending = true;
      const startedAt = Date.now();
      nextRefreshAt = startedAt + WEATHER_REFRESH_INTERVAL_MS;
      setWeatherLoading(true);
      try {
        const data = await fetchLocalWeather({ customCity, override: 'auto' }, forceRefresh, controller.signal);
        if (!controller.signal.aborted) {
          setWeather(data);
          const updatedAt = data ? Date.parse(data.updatedAt) : 0;
          const available = Date.now() - updatedAt < WEATHER_REFRESH_INTERVAL_MS &&
            (!forceRefresh || updatedAt >= startedAt);
          setWeatherUnavailable(!available);
          if (available) nextRefreshAt = updatedAt + WEATHER_REFRESH_INTERVAL_MS;
        }
      } catch {
        if (!controller.signal.aborted) setWeatherUnavailable(true);
      } finally {
        pending = false;
        if (!controller.signal.aborted) setWeatherLoading(false);
      }
    };

    const refreshIfDue = () => {
      if (document.visibilityState === 'visible' && Date.now() >= nextRefreshAt) {
        void refresh();
      }
    };

    void refresh(weatherRefreshCount > 0);
    const timer = window.setInterval(refreshIfDue, 60_000);
    document.addEventListener('visibilitychange', refreshIfDue);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshIfDue);
    };
  }, [customCity, showOnboarding, weatherRefreshCount]);

  const selectWeatherCity = (city: WeatherCity | undefined) => {
    setWeatherUnavailable(false);
    setWeatherRefreshCount(0);
    setWeatherPrefs((prefs) => ({ ...prefs, customCity: city }));
  };

  // Live clock every 15s
  useEffect(() => {
    const tick = () => {
      const nextDate = getTodayDateStr();
      const nextTime = getCurrentTimeStr();
      const nextMin = timeToMinutes(nextTime);
      setToday(nextDate);
      setNowTimeStr(nextTime);
      setNowMinutes(nextMin);
    };
    tick();
    const timer = window.setInterval(tick, 15000);
    return () => window.clearInterval(timer);
  }, []);

  const pullWidgetCompletions = useCallback(async () => {
    const status = await fetchWidgetStatus(true);
    setWidgetCount(status.widgetCount);
    if (status.completedIds.length > 0) {
      const doneSet = new Set(status.completedIds);
      setDayPlans((prev) => {
        const current = prev[today];
        if (!current) return prev;
        let changed = false;
        const nextItems = current.items.map((item) => {
          if (doneSet.has(item.id) && item.status !== 'done') {
            changed = true;
            return { ...item, status: 'done' as const, completedAt: new Date().toISOString() };
          }
          return item;
        });
        if (!changed) return prev;
        const nextMap = {
          ...prev,
          [today]: { ...current, updatedAt: new Date().toISOString(), items: nextItems },
        };
        saveDayPlans(nextMap);
        return nextMap;
      });
    }
  }, [today]);

  useEffect(() => {
    void pullWidgetCompletions();
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void pullWidgetCompletions();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [pullWidgetCompletions]);

  // Sync reminders & Android widget/lockscreen card
  useEffect(() => {
    const activeTheme = resolveActiveTheme(themePref);
    void syncNativeWidgetAndLockscreen(
      todayPlan,
      nowMinutes,
      notifPrefs.ongoingLockScreenCard,
      activeTheme
    );
    const alert = checkWebNotifications(todayPlan, nowMinutes, notifPrefs);
    if (alert) {
      setInAppAlert(alert);
    }
  }, [todayPlan, nowMinutes, notifPrefs, themePref]);

  useEffect(() => {
    void scheduleNativeReminders(todayPlan, notifPrefs);
  }, [todayPlan, notifPrefs]);

  const updateTodayPlan = useCallback(
    (updater: (prev: DayPlan) => DayPlan) => {
      setDayPlans((prev) => {
        const current = prev[today];
        if (!current) return prev;
        const nextPlan = updater(current);
        const nextMap = { ...prev, [today]: nextPlan };
        saveDayPlans(nextMap);
        return nextMap;
      });
    },
    [today]
  );

  const handleCompleteOnboarding = (prefs: SurveyPreferences) => {
    saveSurveyPrefs(prefs);
    setSurveyPrefs(prefs);

    const nextHabits = buildHabitsFromSurvey(prefs);
    setHabits(nextHabits);
    saveHabits(nextHabits);

    const rolePreset = ROLE_PRESETS[prefs.role];
    const nextConfig: AIConfig = {
      ...aiConfig,
      targetBedTime: prefs.targetBedTime,
      userPersona: rolePreset.persona,
    };
    setAIConfig(nextConfig);
    saveAIConfig(nextConfig);

    const generated = generateCircadianPlan({
      date: today,
      sleepRecord: sleepRecords[0],
      recentRecords: sleepRecords,
      habits: nextHabits,
      aiConfig: nextConfig,
    });
    const nextMap = { ...dayPlans, [today]: generated };
    setDayPlans(nextMap);
    saveDayPlans(nextMap);

    setShowOnboarding(false);
    setActiveTab('today');
    showToast('已按你的偏好生成今日计划，随时可微调！');
  };

  const handleSkipOnboarding = () => {
    const fallback: SurveyPreferences = surveyPrefs || {
      completed: true,
      role: 'researcher',
      selectedHabitIds: ROLE_PRESETS.researcher.defaultPicks,
      targetBedTime: aiConfig.targetBedTime || '23:30',
      usesWatch: true,
    };
    saveSurveyPrefs({ ...fallback, completed: true });
    setSurveyPrefs({ ...fallback, completed: true });
    setShowOnboarding(false);
  };

  const handleSaveSleepAndGenerate = async (
    record: SleepRecord,
    extraNote: string,
    useAI: boolean
  ) => {
    const nextRecords = [record, ...sleepRecords.filter((r) => r.date !== record.date)];
    setSleepRecords(nextRecords);
    saveSleepRecords(nextRecords);

    const fixedItems = todayPlan?.items.filter((i) => i.isFixed) || [];
    setIsGenerating(true);

    try {
      let generated: DayPlan;
      if (useAI && aiConfig.apiKey.trim()) {
        generated = await generateScheduleWithAI({
          date: today,
          sleepRecord: record,
          recentRecords: nextRecords,
          habits,
          aiConfig,
          fixedItems,
          extraNote,
        });
        showToast('已根据睡眠记录由 AI 更新今日日程！');
      } else {
        generated = generateCircadianPlan({
          date: today,
          sleepRecord: record,
          recentRecords: nextRecords,
          habits,
          aiConfig,
          fixedItems,
          extraNote,
        });
        showToast('已按昼夜节律更新今日日程！');
      }

      const nextMap = { ...dayPlans, [today]: generated };
      setDayPlans(nextMap);
      saveDayPlans(nextMap);
      setActiveTab('today');
    } catch (err) {
      const fallback = generateCircadianPlan({
        date: today,
        sleepRecord: record,
        recentRecords: nextRecords,
        habits,
        aiConfig,
        fixedItems,
        extraNote,
      });
      const nextMap = { ...dayPlans, [today]: fallback };
      setDayPlans(nextMap);
      saveDayPlans(nextMap);
      setActiveTab('today');
      showToast(
        `AI 接口暂不可用（${err instanceof Error ? err.message : '网络错误'}），已自动切换内置节律排程。`,
        'warn'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRegenerateToday = async () => {
    const latestSleep = sleepRecords.find((r) => r.date === today) || sleepRecords[0];
    await handleSaveSleepAndGenerate(
      latestSleep || {
        id: 'quick_today',
        date: today,
        bedTime: '23:30',
        wakeTime: '07:25',
        durationMinutes: 475,
        qualityScore: 82,
        feeling: 4,
        source: 'manual',
        createdAt: new Date().toISOString(),
      },
      '',
      hasAIKey
    );
  };

  const handleRescheduleRemaining = async () => {
    if (!todayPlan) return;
    setIsRescheduling(true);
    try {
      if (hasAIKey) {
        try {
          const nextPlan = await rescheduleWithAI({
            plan: todayPlan,
            nowTime: nowTimeStr,
            aiConfig,
          });
          const nextMap = { ...dayPlans, [today]: nextPlan };
          setDayPlans(nextMap);
          saveDayPlans(nextMap);
          setInAppAlert(null);
          showToast('AI 已重新平衡今天剩余安排！');
          return;
        } catch (err) {
          showToast(
            `AI 重排失败（${err instanceof Error ? err.message : '接口异常'}），已自动用内置节律重排。`,
            'warn'
          );
        }
      }

      const { plan: nextPlan, movedCount, droppedCaffeineTitles } = rescheduleRemainingCircadian(
        todayPlan,
        nowMinutes
      );
      const nextMap = { ...dayPlans, [today]: nextPlan };
      setDayPlans(nextMap);
      saveDayPlans(nextMap);
      setInAppAlert(null);

      if (droppedCaffeineTitles.length > 0) {
        showToast(
          `已顺延 ${movedCount} 项；为防影响今晚睡眠已自动跳过 ${droppedCaffeineTitles.join('、')}。`
        );
      } else {
        showToast(movedCount > 0 ? `已顺延重排 ${movedCount} 项剩余任务！` : '当前剩余时间安排已很合理。');
      }
    } finally {
      setIsRescheduling(false);
    }
  };

  const handleToggleDone = (id: string) => {
    updateTodayPlan((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      items: prev.items.map((item) => {
        if (item.id !== id) return item;
        const nextStatus = item.status === 'done' || item.status === 'skipped' ? 'pending' : 'done';
        return {
          ...item,
          status: nextStatus,
          completedAt: nextStatus === 'done' ? new Date().toISOString() : undefined,
        };
      }),
    }));
    if (inAppAlert?.taskId === id) setInAppAlert(null);
  };

  const handleStartTask = (id: string) => {
    updateTodayPlan((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      items: prev.items.map((item) => {
        if (item.id === id) return { ...item, status: 'in_progress' };
        if (item.status === 'in_progress') return { ...item, status: 'pending' };
        return item;
      }),
    }));
    showToast('已开始专注计时');
  };

  const handleSkipTask = (id: string) => {
    updateTodayPlan((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      items: prev.items.map((item) => (item.id === id ? { ...item, status: 'skipped' } : item)),
    }));
    if (inAppAlert?.taskId === id) setInAppAlert(null);
  };

  const handleSnoozeTask = (id: string, deltaMinutes: number) => {
    updateTodayPlan((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      items: prev.items
        .map((item) => {
          if (item.id !== id) return item;
          const baseStart = Math.max(timeToMinutes(item.startTime), nowMinutes);
          const nextStart = Math.min(23 * 60 + 30, baseStart + deltaMinutes);
          const nextEnd = Math.min(23 * 60 + 55, nextStart + item.durationMinutes);
          return {
            ...item,
            startTime: minutesToTime(nextStart),
            endTime: minutesToTime(nextEnd),
            status: 'pending' as const,
            snoozeCount: item.snoozeCount + 1,
            reason: `已手动顺延 ${deltaMinutes} 分钟至 ${minutesToTime(nextStart)}。`,
          };
        })
        .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime)),
    }));
    if (inAppAlert?.taskId === id) setInAppAlert(null);
    showToast(`已顺延 ${deltaMinutes} 分钟`);
  };

  const handleDeleteTask = (id: string) => {
    updateTodayPlan((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      items: prev.items.filter((item) => item.id !== id),
    }));
  };

  const handleSaveTaskModal = (saved: ScheduleItem) => {
    updateTodayPlan((prev) => {
      const exists = prev.items.some((i) => i.id === saved.id);
      const nextItems = exists
        ? prev.items.map((i) => (i.id === saved.id ? saved : i))
        : [...prev.items, saved];
      nextItems.sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
      return {
        ...prev,
        updatedAt: new Date().toISOString(),
        items: nextItems,
      };
    });
    showToast(editingItem ? '已更新事项' : '已加入今日时间表');
  };

  const handleHabitsChange = (next: HabitTemplate[]) => {
    setHabits(next);
    saveHabits(next);
  };

  const handleAIConfigChange = (next: AIConfig) => {
    setAIConfig(next);
    saveAIConfig(next);
  };

  const handleNotifPrefsChange = (next: NotificationPrefs) => {
    setNotifPrefs(next);
    saveNotifPrefs(next);
  };

  const handleReloadAll = () => {
    setSleepRecords(loadSleepRecords());
    setHabits(loadHabits());
    setDayPlans(loadDayPlans());
    setAIConfig(loadAIConfig());
    setNotifPrefs(loadNotifPrefs());
    const nextSurvey = loadSurveyPrefs();
    setSurveyPrefs(nextSurvey);
    if (nextSurvey?.completed) setShowOnboarding(false);
    const nextTheme = loadThemePreference();
    setThemePref(nextTheme);
    applyThemeToDocument(nextTheme);
    showToast('已同步恢复所有数据、AI 配置与主题');
  };

  if (showOnboarding) {
    return (
      <OnboardingFlow
        initial={surveyPrefs}
        onComplete={handleCompleteOnboarding}
        onSkip={handleSkipOnboarding}
      />
    );
  }

  const overdueBadge =
    todayPlan?.items.filter(
      (i) => (i.status === 'pending' || i.status === 'in_progress') && timeToMinutes(i.endTime) <= nowMinutes
    ).length || 0;

  const activeThemeId = resolveActiveTheme(themePref);
  const activeThemeIsDark = Boolean(THEMES.find((t) => t.id === activeThemeId)?.isDark);

  return (
    <div className="app-ambient-shell relative min-h-screen overflow-x-hidden">
      {/* Custom Uploaded Wallpaper Layer + Adaptive Readability Veil */}
      {wallpaper.dataUrl && (
        <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
          <img
            src={wallpaper.dataUrl}
            alt=""
            className="h-full w-full object-cover"
            style={{
              filter: wallpaper.blurPx > 0 ? `blur(${wallpaper.blurPx}px)` : undefined,
              transform: wallpaper.blurPx > 0 ? 'scale(1.06)' : undefined,
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              backgroundColor: activeThemeIsDark
                ? `rgba(8, 12, 20, ${wallpaper.scrimOpacity})`
                : `rgba(255, 255, 255, ${wallpaper.scrimOpacity})`,
            }}
          />
        </div>
      )}

      <div className="mx-auto flex min-h-screen max-w-md flex-col">
        {/* Liquid Glass Top Header */}
        <header
          className="pt-safe sticky top-0 z-30 border-b border-[var(--border)] px-4 py-3 backdrop-blur-2xl"
          style={{
            backgroundColor: 'var(--surface-glass)',
            boxShadow: 'inset 0 -1px 0 var(--border)',
          }}
        >
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-base font-bold tracking-tight text-[var(--text)]">朝夕智排</h1>
              <p className="text-[11px] font-medium text-[var(--text-muted)]">{formatChineseDate(today)}</p>
            </div>
            <div className="flex items-center gap-2">
              {activeTab === 'today' && (
                <button
                  onClick={() => setActiveTab('sleep')}
                  className="liquid-btn inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold"
                >
                  <MoonStar className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  {sleepRecords.some((r) => r.date === today) ? '更新睡眠' : '记睡眠'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setThemeSheetOpen(true)}
                className="liquid-btn inline-flex h-8.5 w-8.5 items-center justify-center rounded-full text-[var(--text)]"
                title="主题与壁纸"
                aria-label="主题与壁纸"
              >
                <Palette className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>

        {/* In-App Alert Banner */}
        {inAppAlert && (
          <div className="liquid-btn-primary mx-4 mt-3 rounded-[24px] p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <BellRing className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="text-xs font-bold">{inAppAlert.title}</p>
                  <p className="mt-0.5 text-[11px] opacity-90">{inAppAlert.body}</p>
                </div>
              </div>
              <button onClick={() => setInAppAlert(null)} className="opacity-75 hover:opacity-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2.5 flex gap-2">
              <button
                onClick={() => handleToggleDone(inAppAlert.taskId)}
                className="liquid-btn rounded-full px-3.5 py-1.5 text-xs font-bold"
              >
                打卡完成
              </button>
              <button
                onClick={handleRescheduleRemaining}
                className="rounded-full border border-current/35 px-3.5 py-1.5 text-xs font-semibold"
              >
                重排剩余
              </button>
            </div>
          </div>
        )}

        {/* Toast */}
        {toast && (
          <div className="fixed left-1/2 top-16 z-40 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2">
            <div
              className="rounded-full border px-4 py-2.5 text-center text-xs font-semibold shadow-lg backdrop-blur-2xl"
              style={
                toast.kind === 'warn'
                  ? {
                      backgroundColor: 'var(--warn-bg)',
                      borderColor: 'var(--warn-border)',
                      color: 'var(--warn-text)',
                    }
                  : {
                      backgroundColor: 'var(--accent)',
                      borderColor: 'rgba(255,255,255,0.28)',
                      color: 'var(--accent-fg)',
                    }
              }
            >
              {toast.text}
            </div>
          </div>
        )}

        {/* Main Content */}
        <main className="flex-1 space-y-4 px-4 pb-32 pt-4">
          {activeTab === 'today' && (
            <>
              <NowFocusCard
                plan={todayPlan}
                nowMinutes={nowMinutes}
                nowTimeStr={nowTimeStr}
                weatherScene={weatherDisplay.scene}
                weatherBadgeText={weatherBadgeText}
                onOpenWeatherSheet={() => setWeatherSheetOpen(true)}
                isRescheduling={isRescheduling}
                onComplete={handleToggleDone}
                onStart={handleStartTask}
                onSnooze={handleSnoozeTask}
                onReschedule={handleRescheduleRemaining}
                onGoSleepTab={() => setActiveTab('sleep')}
              />
              <TimelineView
                plan={todayPlan}
                nowMinutes={nowMinutes}
                hasAIKey={hasAIKey}
                isGenerating={isGenerating}
                isRescheduling={isRescheduling}
                onToggleDone={handleToggleDone}
                onStart={handleStartTask}
                onSkip={handleSkipTask}
                onSnooze={handleSnoozeTask}
                onEdit={(item) => {
                  setEditingItem(item);
                  setModalOpen(true);
                }}
                onDelete={handleDeleteTask}
                onAddNew={() => {
                  setEditingItem(null);
                  setModalOpen(true);
                }}
                onReschedule={handleRescheduleRemaining}
                onRegenerate={handleRegenerateToday}
              />
            </>
          )}

          {activeTab === 'sleep' && (
            <SleepPanel
              records={sleepRecords}
              aiConfig={aiConfig}
              isGenerating={isGenerating}
              onSaveSleepAndGenerate={handleSaveSleepAndGenerate}
              onGoSettings={() => setActiveTab('profile')}
            />
          )}

          {activeTab === 'profile' && (
            <ProfilePanel
              habits={habits}
              aiConfig={aiConfig}
              notifPrefs={notifPrefs}
              themePref={themePref}
              wallpaper={wallpaper}
              widgetCount={widgetCount}
              onChangeTheme={handleSelectTheme}
              onOpenWallpaperSheet={() => setThemeSheetOpen(true)}
              onChangeHabits={handleHabitsChange}
              onChangeAIConfig={handleAIConfigChange}
              onChangeNotifPrefs={handleNotifPrefsChange}
              onDataImported={handleReloadAll}
              onRestartSurvey={() => setShowOnboarding(true)}
              onWidgetPinned={() => {
                window.setTimeout(() => void pullWidgetCompletions(), 1500);
              }}
            />
          )}
        </main>

        {/* iOS 26 / HyperOS 3 Floating Liquid Glass Capsule Bottom Navigation */}
        <div className="pb-safe pointer-events-none fixed bottom-2.5 left-0 right-0 z-30 flex justify-center px-5">
          <nav className="liquid-bar pointer-events-auto grid w-full max-w-[340px] grid-cols-3 gap-1 rounded-[28px] p-1.5">
            {(
              [
                { id: 'today', label: '今日', icon: CalendarClock, badge: overdueBadge },
                { id: 'sleep', label: '睡眠', icon: MoonStar, badge: 0 },
                { id: 'profile', label: '我的', icon: User, badge: 0 },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative flex flex-col items-center justify-center gap-0.5 rounded-[22px] py-2 ${
                    active ? 'liquid-btn-soft' : 'text-[var(--text-muted)]'
                  }`}
                >
                  <div className="relative">
                    <Icon className={`h-4.5 w-4.5 ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
                    {tab.badge > 0 && (
                      <span
                        className="absolute -right-2.5 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold text-white"
                        style={{ backgroundColor: 'var(--warn-accent)' }}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </div>
                  <span className={`text-[10px] ${active ? 'font-bold' : 'font-medium'}`}>
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        <TaskEditModal
          open={modalOpen}
          editingItem={editingItem}
          defaultStartTime={minutesToTime(Math.min(22 * 60, Math.round((nowMinutes + 15) / 5) * 5))}
          onClose={() => setModalOpen(false)}
          onSave={handleSaveTaskModal}
        />

        <ThemeSheet
          open={themeSheetOpen}
          preference={themePref}
          wallpaper={wallpaper}
          onSelectTheme={handleSelectTheme}
          onChangeWallpaper={handleChangeWallpaper}
          onClearWallpaper={handleClearWallpaper}
          onClose={() => setThemeSheetOpen(false)}
        />

        {weatherSheetOpen && (
          <WeatherSheet
            weather={localWeather}
            weatherLabel={resolveDisplayedScene(localWeather, 'auto').label}
            prefs={weatherPrefs}
            loading={weatherLoading}
            unavailable={weatherUnavailable}
            onSelectOverride={(override) => {
              setWeatherPrefs((prefs) => ({ ...prefs, override }));
              setWeatherSheetOpen(false);
            }}
            onSelectCity={selectWeatherCity}
            onRefresh={() => setWeatherRefreshCount((count) => count + 1)}
            onClose={() => setWeatherSheetOpen(false)}
          />
        )}
      </div>
    </div>
  );
}

export default App;
