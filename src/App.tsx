import { useCallback, useEffect, useRef, useState } from 'react';
import { BellRing, CalendarClock, MoonStar, Palette, Sparkles, User, X } from 'lucide-react';
import { AIChatSheet } from './components/AIChatSheet';
import { BedtimeSheet } from './components/BedtimeSheet';
import { NowFocusCard } from './components/NowFocusCard';
import { OnboardingFlow } from './components/OnboardingFlow';
import { ProfilePanel, type ProfileFocus } from './components/ProfilePanel';
import { SleepPanel } from './components/SleepPanel';
import { TaskEditModal } from './components/TaskEditModal';
import { ThemeSheet } from './components/ThemeSheet';
import { TimelineView } from './components/TimelineView';
import { WellnessCard } from './components/WellnessCard';
import type { AssistantAction } from './lib/aiChat';
import { applyAssistantActions, restoreWindDownPlans, undoAssistantBedtimeConfig, undoAssistantPlan } from './lib/assistantActions';
import { WeatherSheet } from './components/WeatherSheet';
import { WindDownSheet } from './components/WindDownSheet';
import { rescheduleWithAI } from './lib/aiService';
import {
  canRescheduleItem, carryUnfinishedToTomorrow, generateCircadianPlan, isUnfinishedItem,
  rescheduleRemainingCircadian, snoozeScheduleItem,
} from './lib/circadian';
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
  getOrCreateDailyWellness,
  loadWellnessPrefs,
  loadWellnessLogs,
  saveWellnessPrefs,
  saveWellnessLogs,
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
  computeCaffeineCutoff,
  dateDaysFrom,
  formatChineseDate,
  formatCircadianClock,
  getCircadianDayCutoffMinutes,
  getCurrentTimeStr,
  getNowPlanMinutes,
  getTodayDateStr,
  minutesToTime,
  resolveActivePlanDate,
  sortScheduleItems,
  timeToMinutes,
  toPlanRange,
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
  DailyWellnessLog,
  WellnessPrefs,
  DayPlan,
  HabitTemplate,
  NotificationPrefs,
  ScheduleItem,
  SleepRecord,
  SurveyPreferences,
} from './types/schedule';

type ActiveTab = 'today' | 'sleep' | 'profile';
type Toast = { kind: 'info' | 'warn'; text: string; undo?: () => void };

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('today');
  const [now, setNow] = useState(() => new Date());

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
  const aiConfigRef = useRef(aiConfig);
  const persistAIConfig = (next: AIConfig) => {
    aiConfigRef.current = next;
    saveAIConfig(next);
    setAIConfig(next);
  };
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>(() => loadNotifPrefs());
  const [dayPlans, setDayPlans] = useState<Record<string, DayPlan>>(() => {
    const stored = loadDayPlans();
    const todayKey = resolveActivePlanDate(now, stored, sleepRecords, aiConfig.targetBedTime);
    if (!stored[todayKey]) {
      const recentRecords = sleepRecords.filter((record) => record.date <= todayKey);
      const initialPlan = generateCircadianPlan({
        date: todayKey,
        sleepRecord: recentRecords[0],
        recentRecords,
        habits,
        aiConfig,
      });
      const seeded = { ...stored, [todayKey]: initialPlan };
      saveDayPlans(seeded);
      return seeded;
    }
    return stored;
  });

  const plansRef = useRef(dayPlans);
  const rescheduleInFlight = useRef(false);
  const commitPlans = useCallback((update: (plans: Record<string, DayPlan>) => Record<string, DayPlan>) => {
    const previous = plansRef.current;
    const next = update(previous);
    if (next === previous) return;
    plansRef.current = next;
    saveDayPlans(next);
    setDayPlans(next);
  }, []);
  const [wellnessPrefs, setWellnessPrefs] = useState(loadWellnessPrefs);
  const [wellnessLogs, setWellnessLogs] = useState(loadWellnessLogs);
  const wellnessRef = useRef(wellnessLogs);
  const [isRescheduling, setIsRescheduling] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [undoToast, setUndoToast] = useState<Toast | null>(null);
  const [inAppAlert, setInAppAlert] = useState<InAppAlert | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [bedtimeSheetOpen, setBedtimeSheetOpen] = useState(false);
  const [windDownOpen, setWindDownOpen] = useState(false);
  const [chatReloadNonce, setChatReloadNonce] = useState(0);
  const overnightPlan = useRef<{ planDate: string; calendarDate: string }>(undefined);
  const [profileFocus, setProfileFocus] = useState<ProfileFocus>();
  const profileFocusNonce = useRef(0);
  const assistantUndoRevision = useRef(0);
  const [editingItem, setEditingItem] = useState<ScheduleItem | null>(null);

  const calendarToday = getTodayDateStr(now);
  const today = resolveActivePlanDate(now, dayPlans, sleepRecords, aiConfig.targetBedTime, overnightPlan.current);
  const todayPlan = dayPlans[today];
  const unfinishedCount = todayPlan?.items.filter(isUnfinishedItem).length ?? 0;
  const nowPlanMinutes = getNowPlanMinutes(now, today, todayPlan?.wakeTime);
  const nowTimeStr = getCurrentTimeStr(now);
  const targetBedTime = todayPlan?.targetBedTime || aiConfig.targetBedTime || '23:30';
  const caffeineCutoffTime = todayPlan?.caffeineCutoffTime ||
    computeCaffeineCutoff(targetBedTime, aiConfig.caffeineCutoffHoursBeforeBed, todayPlan?.wakeTime);
  const openBedtimeSheet = () => setBedtimeSheetOpen(true);
  const localWeather = weatherForCity(weather, customCity);
  const weatherDisplay = resolveDisplayedScene(localWeather, weatherPrefs.override);
  const weatherBadgeText = [
    WEATHER_SCENE_EMOJI[weatherDisplay.scene],
    weatherDisplay.label,
    weatherDisplay.tempText,
    localWeather?.city ?? customCity?.name,
  ].filter(Boolean).join(' ');

  const showToast = useCallback((text: string, kind: 'info' | 'warn' = 'info', undo?: () => void) => {
    if (undo) {
      setToast(null);
      setUndoToast({ kind, text, undo });
    } else {
      setToast({ kind, text });
    }
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4800);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!undoToast) return;
    const timer = window.setTimeout(() => setUndoToast(null), 7000);
    return () => window.clearTimeout(timer);
  }, [undoToast]);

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
      showToast('壁纸未能保存，请检查设备存储空间', 'warn');
      return false;
    }
    setWallpaper(next);
    if (suggestDark !== undefined) {
      const currentActive = resolveActiveTheme(themePref);
      const currentMeta = THEMES.find((t) => t.id === currentActive);
      if (suggestDark && !currentMeta?.isDark) {
        handleSelectTheme('ocean');
        showToast('已应用暗色壁纸并自动切到深色液态玻璃，文字更清晰！');
        return true;
      }
      if (!suggestDark && currentMeta?.isDark) {
        handleSelectTheme('paper');
        showToast('已应用浅色壁纸并自动切到浅色液态玻璃！');
        return true;
      }
    }
    const active = resolveActiveTheme(themePref);
    const meta = THEMES.find((t) => t.id === active);
    applyWallpaperToDocument(next, Boolean(meta?.isDark));
    return true;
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

  useEffect(() => {
    const tick = () => {
      const nextNow = new Date();
      setNow((previous) => Math.floor(previous.getTime() / 60_000) === Math.floor(nextNow.getTime() / 60_000)
        ? previous
        : nextNow);
    };
    tick();
    const timer = window.setInterval(tick, 5000);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);

  const pullWidgetCompletions = useCallback(async () => {
    const status = await fetchWidgetStatus(true);
    setWidgetCount(status.widgetCount);
    if (status.completedIds.length > 0) {
      const doneSet = new Set(status.completedIds);
      commitPlans((prev) => {
        let next = prev;
        for (const [date, plan] of Object.entries(prev)) {
          if (!plan.items.some((item) => doneSet.has(item.id) && item.status !== 'done')) continue;
          const completedAt = new Date().toISOString();
          const items = plan.items.map((item) => doneSet.has(item.id) && item.status !== 'done'
            ? { ...item, status: 'done' as const, completedAt }
            : item);
          if (next === prev) next = { ...prev };
          next[date] = { ...plan, updatedAt: completedAt, items };
        }
        return next;
      });
    }
  }, [commitPlans]);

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

  useEffect(() => setInAppAlert(null), [today]);

  // Sync reminders & Android widget/lockscreen card
  useEffect(() => {
    const activeTheme = resolveActiveTheme(themePref);
    void syncNativeWidgetAndLockscreen(
      todayPlan,
      nowPlanMinutes,
      notifPrefs.ongoingLockScreenCard,
      activeTheme,
      aiConfig.targetBedTime
    );
    const alert = checkWebNotifications(todayPlan, nowPlanMinutes, notifPrefs);
    if (alert) {
      setInAppAlert(alert);
    }
  }, [todayPlan, nowPlanMinutes, notifPrefs, themePref, aiConfig.targetBedTime]);

  useEffect(() => {
    void scheduleNativeReminders(todayPlan, notifPrefs);
  }, [todayPlan, notifPrefs]);

  const updateTodayPlan = useCallback(
    (updater: (prev: DayPlan) => DayPlan) => {
      commitPlans((prev) => {
        const current = prev[today];
        if (!current) return prev;
        const nextPlan = updater(current);
        if (nextPlan === current) return prev;
        const nextMap = { ...prev, [today]: nextPlan };
        return nextMap;
      });
    },
    [today, commitPlans]
  );

  const handleCompleteOnboarding = (prefs: SurveyPreferences) => {
    const firstSetup = !surveyPrefs?.completed;
    saveSurveyPrefs(prefs);
    changeWellnessPrefs({ ...wellnessPrefs, enabled: prefs.selectedHabitIds.includes('wellness') });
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
    handleAIConfigChange(nextConfig);

    if (firstSetup) {
      const generated = generateCircadianPlan({
        date: today,
        sleepRecord: sleepRecords[0],
        recentRecords: sleepRecords,
        habits: nextHabits,
        aiConfig: nextConfig,
      });
      commitPlans((plans) => ({ ...plans, [today]: generated }));
    }
    setShowOnboarding(false);
    setActiveTab('today');
    showToast(firstSetup ? '已按你的偏好生成今日计划' : '已更新日常偏好');
  };

  const handleSkipOnboarding = () => {
    if (!surveyPrefs?.completed) changeWellnessPrefs({ ...wellnessPrefs, enabled: false });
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

  const createPlan = (date: string) => generateCircadianPlan({
    date,
    sleepRecord: sleepRecords.find((record) => record.date <= date),
    recentRecords: sleepRecords.filter((record) => record.date <= date),
    habits,
    aiConfig,
  });

  useEffect(() => {
    if (todayPlan) return;
    commitPlans((plans) => plans[today] ? plans : { ...plans, [today]: createPlan(today) });
  }, [today, todayPlan, sleepRecords, habits, aiConfig, commitPlans]);

  const handleCarryOverToTomorrow = (carryIds: string[], skipRemaining: boolean) => {
    setWindDownOpen(false);
    const tomorrowDate = dateDaysFrom(today, 1);
    const beforeToday = plansRef.current[today];
    if (!beforeToday) return;
    const beforeTomorrow = plansRef.current[tomorrowDate];
    const baseTomorrow = beforeTomorrow ?? createPlan(tomorrowDate);
    const result = carryUnfinishedToTomorrow({
      todayPlan: beforeToday, tomorrowPlan: baseTomorrow, carryIds,
      skipRemainingUnfinished: skipRemaining, timestamp: new Date().toISOString(),
    });
    if (result.todayPlan === beforeToday) {
      showToast('暂无可收尾的未完成事项。');
      return;
    }
    const afterTomorrow = result.tomorrowPlan !== baseTomorrow ? result.tomorrowPlan : beforeTomorrow;
    if (today !== calendarToday) overnightPlan.current = { planDate: today, calendarDate: calendarToday };
    commitPlans((plans) => ({
      ...plans, [today]: result.todayPlan, ...(afterTomorrow && { [tomorrowDate]: afterTomorrow }),
    }));
    setInAppAlert(null);
    const cleared = !result.todayPlan.items.some(isUnfinishedItem);
    const text = result.carriedCount
      ? '已将 ' + result.carriedCount + ' 项移至明日续做' + (cleared ? '，今晚清空啦' : '')
      : result.skippedCount ? '已收尾跳过今晚剩余事项' : '已收尾，所选事项已在明日续做';
    showToast(text, 'info', () => {
      const current = plansRef.current;
      const restored = restoreWindDownPlans(current, beforeToday, result.todayPlan, beforeTomorrow, afterTomorrow);
      commitPlans(() => restored);
      showToast(restored === current ? '相关日程已变化，无法撤销这次收尾。' : '已撤销睡前收尾');
    });
  };

  const changeWellnessPrefs = (prefs: WellnessPrefs) => {
    saveWellnessPrefs(prefs);
    setWellnessPrefs(prefs);
  };

  const updateWellness = (update: (log: DailyWellnessLog) => DailyWellnessLog, date = today) => {
    const logs = wellnessRef.current;
    const next = { ...logs, [date]: update(getOrCreateDailyWellness(logs, wellnessPrefs, date)) };
    saveWellnessLogs(next);
    wellnessRef.current = next;
    setWellnessLogs(next);
  };

  const changeWater = (deltaMl: number) => {
    updateWellness((log) => ({ ...log, waterMl: Math.max(0, log.waterMl + deltaMl) }));
  };

  const getAssistantContext = () => {
    const clock = new Date();
    const config = aiConfigRef.current;
    const date = resolveActivePlanDate(clock, plansRef.current, sleepRecords, config.targetBedTime, overnightPlan.current);
    return {
      planDate: date,
      plan: plansRef.current[date],
      wellness: getOrCreateDailyWellness(wellnessRef.current, wellnessPrefs, date),
      latestSleep: sleepRecords[0],
      weatherText: weatherBadgeText,
      nowTime: getCurrentTimeStr(clock),
      aiConfig: config,
    };
  };

  const executeAssistantActions = (actions: AssistantAction[], planDate: string) => {
    const clock = new Date();
    const beforeConfig = aiConfigRef.current;
    const activeDate = resolveActivePlanDate(clock, plansRef.current, loadSleepRecords(), beforeConfig.targetBedTime, overnightPlan.current);
    if (activeDate !== planDate) {
      return { applied: [], failures: ['节律日已切换，请按当前日程重新发送这条请求。'] };
    }
    const before = plansRef.current[planDate];
    const tomorrowDate = dateDaysFrom(planDate, 1);
    const beforeTomorrow = plansRef.current[tomorrowDate];
    const result = applyAssistantActions(
      actions, before, getNowPlanMinutes(clock, planDate), clock.toISOString(), beforeConfig.caffeineCutoffHoursBeforeBed,
      () => beforeTomorrow ?? createPlan(tomorrowDate),
    );
    if (result.targetBedTime) {
      overnightPlan.current = { planDate, calendarDate: getTodayDateStr(clock) };
      persistAIConfig({ ...beforeConfig, targetBedTime: result.targetBedTime });
    }
    const after = result.plan;
    const afterTomorrow = result.tomorrowPlan ?? beforeTomorrow;
    if (result.windDownChanged && planDate !== getTodayDateStr(clock)) {
      overnightPlan.current = { planDate, calendarDate: getTodayDateStr(clock) };
    }
    if (after && after !== before) {
      commitPlans((plans) => ({
        ...plans, [planDate]: after, ...(result.tomorrowPlan && { [tomorrowDate]: result.tomorrowPlan }),
      }));
      setInAppAlert(null);
    }
    if (result.waterMl) {
      updateWellness((log) => ({ ...log, waterMl: log.waterMl + result.waterMl }), planDate);
    }
    const revision = assistantUndoRevision.current;
    const canUndo = after !== before || result.waterMl > 0 ||
      (result.targetBedTime && result.targetBedTime !== beforeConfig.targetBedTime);
    return {
      ...result,
      undo: canUndo ? () => {
        if (assistantUndoRevision.current !== revision) return '日程或数据已重置，无法撤销这次修改。';
        const currentPlans = plansRef.current;
        const restoredWindDown = result.windDownChanged && before && after
          ? restoreWindDownPlans(currentPlans, before, after, beforeTomorrow, afterTomorrow) : undefined;
        if (restoredWindDown === currentPlans) return '相关日程已变化，无法撤销这次收尾。';
        let reverted = false;
        const config = aiConfigRef.current;
        const restoredConfig = result.targetBedTime
          ? undoAssistantBedtimeConfig(config, beforeConfig, result.targetBedTime)
          : config;
        if (restoredWindDown && !restoredConfig) return '入睡设置已变化，无法撤销这次收尾。';
        if (restoredConfig && restoredConfig !== config) {
          persistAIConfig(restoredConfig);
          reverted = true;
        }
        if (restoredWindDown) {
          commitPlans(() => restoredWindDown);
          reverted = true;
        } else if (before && after && before !== after) {
          commitPlans((plans) => {
            const current = plans[planDate];
            if (!current) return plans;
            const restored = undoAssistantPlan(current, before, after, Boolean(restoredConfig));
            if (restored === current) return plans;
            reverted = true;
            return { ...plans, [planDate]: restored };
          });
        }
        if (result.waterMl) {
          updateWellness((log) => {
            const waterMl = Math.max(0, log.waterMl - result.waterMl);
            if (waterMl !== log.waterMl) reverted = true;
            return { ...log, waterMl };
          }, planDate);
        }
        return reverted ? '已撤销助手上次修改。' : '相关事项已变化，无法撤销这次修改。';
      } : undefined,
    };
  };

  const handleRescheduleRemaining = async (sleepSaved = false, userContext?: string, planDate = today) => {
    const before = plansRef.current[planDate];
    const prefix = sleepSaved ? '睡眠记录已保存。' : '';
    if (!before || rescheduleInFlight.current) {
      if (sleepSaved) showToast(prefix);
      return;
    }

    const requestNow = getNowPlanMinutes(new Date(), planDate, before.wakeTime);
    const config = aiConfigRef.current;
    rescheduleInFlight.current = true;
    setIsRescheduling(true);
    try {
      let next = before;
      if (config.apiKey.trim()) {
        try {
          next = await rescheduleWithAI({ plan: before, nowPlanMinutes: requestNow, aiConfig: config, userContext });
        } catch {
          // A failed or invalid AI suggestion falls back to the built-in scheduler.
        }
      }
      const currentTime = new Date();
      const activeDate = resolveActivePlanDate(
        currentTime, plansRef.current, loadSleepRecords(), aiConfigRef.current.targetBedTime, overnightPlan.current,
      );
      if (activeDate !== planDate || plansRef.current[planDate] !== before) {
        showToast(`${prefix}日程已变化，可再次顺延。`);
        return;
      }
      if (next === before) next = rescheduleRemainingCircadian(before, getNowPlanMinutes(currentTime, planDate, before.wakeTime)).plan;
      if (next === before) {
        showToast(`${prefix}暂无可顺延的未完成任务。`);
        return;
      }

      const originalItems = new Map(before.items.map((item) => [item.id, item]));
      const movedItems = new Map(next.items.filter((item) => originalItems.get(item.id) !== item).map((item) => [item.id, item]));
      commitPlans((plans) => ({ ...plans, [planDate]: next }));
      setInAppAlert(null);
      showToast(`${prefix}已顺延 ${movedItems.size} 项未完成任务`, 'info', () => {
        commitPlans((plans) => {
          const current = plans[planDate];
          if (!current) return plans;
          if (current === next) return { ...plans, [planDate]: before };
          const items = current.items.map((item) => movedItems.get(item.id) === item ? originalItems.get(item.id)! : item);
          if (items.every((item, index) => item === current.items[index])) return plans;
          return {
            ...plans,
            [planDate]: { ...current, items: sortScheduleItems(items, current.wakeTime), updatedAt: new Date().toISOString() },
          };
        });
        showToast('已撤销顺延');
      });
    } finally {
      rescheduleInFlight.current = false;
      setIsRescheduling(false);
    }
  };

  const handleSaveSleep = (record: SleepRecord, reschedule: boolean) => {
    const next = [record, ...sleepRecords.filter((r) => r.date !== record.date)]
      .sort((a, b) => b.date.localeCompare(a.date));
    saveSleepRecords(next);
    setSleepRecords(next);
    if (reschedule && record.date === calendarToday) {
      commitPlans((plans) => plans[record.date] ? plans : {
        ...plans,
        [record.date]: generateCircadianPlan({
          date: record.date, sleepRecord: record, recentRecords: next, habits, aiConfig,
        }),
      });
      void handleRescheduleRemaining(true, record.note, record.date);
    } else {
      showToast(`已保存 ${record.date} 的睡眠记录`);
    }
  };

  const handleDeleteSleep = (date: string) => {
    setSleepRecords((records) => {
      const next = records.filter((record) => record.date !== date);
      saveSleepRecords(next);
      return next;
    });
    showToast('睡眠记录已删除');
  };

  const handleResetToday = () => {
    assistantUndoRevision.current++;
    setUndoToast(null);
    const reset = createPlan(today);
    commitPlans((plans) => ({ ...plans, [today]: reset }));
    setInAppAlert(null);
    showToast('已按当前习惯重置今日安排');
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
    const item = plansRef.current[today]?.items.find((entry) => entry.id === id);
    if (!item) return;
    const snoozed = snoozeScheduleItem(item, nowPlanMinutes, deltaMinutes, todayPlan?.wakeTime);
    if (snoozed === item) {
      showToast('已到今日可顺延的最晚时间', 'warn');
      return;
    }
    updateTodayPlan((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      items: sortScheduleItems(prev.items.map((entry) => entry.id === id ? snoozed : entry), prev.wakeTime),
    }));
    if (inAppAlert?.taskId === id) setInAppAlert(null);
    showToast(snoozed.reason);
  };

  const handleDeleteTask = (id: string) => {
    updateTodayPlan((prev) => ({
      ...prev,
      updatedAt: new Date().toISOString(),
      items: prev.items.filter((item) => item.id !== id),
    }));
  };

  const handleSaveTaskModal = (saved: ScheduleItem, date: string) => {
    commitPlans((plans) => {
      const plan = plans[date] ?? createPlan(date);
      const exists = plan.items.some((item) => item.id === saved.id);
      const items = exists ? plan.items.map((item) => item.id === saved.id ? saved : item) : [...plan.items, saved];
      return {
        ...plans,
        [date]: { ...plan, updatedAt: new Date().toISOString(), items: sortScheduleItems(items, plan.wakeTime) },
      };
    });
    showToast(editingItem ? '已更新事项' : date === today ? '已加入今日时间表' : `已加入 ${date} 的日程`);
  };

  const handleHabitsChange = (next: HabitTemplate[]) => {
    setHabits(next);
    saveHabits(next);
  };

  const handleAIConfigChange = (next: AIConfig, syncBedtime = false) => {
    const previous = aiConfigRef.current;
    const bedtimeChanged = next.targetBedTime !== previous.targetBedTime;
    const cutoffChanged = next.caffeineCutoffHoursBeforeBed !== previous.caffeineCutoffHoursBeforeBed;
    if (bedtimeChanged || cutoffChanged || syncBedtime) {
      updateTodayPlan((plan) => {
        const cutoff = computeCaffeineCutoff(next.targetBedTime, next.caffeineCutoffHoursBeforeBed, plan.wakeTime);
        if (plan.targetBedTime === next.targetBedTime && plan.caffeineCutoffTime === cutoff) return plan;
        return { ...plan, targetBedTime: next.targetBedTime, caffeineCutoffTime: cutoff, updatedAt: new Date().toISOString() };
      });
      if (bedtimeChanged || next.targetBedTime !== todayPlan?.targetBedTime) {
        overnightPlan.current = { planDate: today, calendarDate: calendarToday };
      }
    }
    persistAIConfig(next);
  };

  const handleUpdateTargetBedTime = (nextBedTime: string, reschedulePending = false) => {
    handleAIConfigChange({ ...aiConfigRef.current, targetBedTime: nextBedTime }, true);
    showToast(`已保存计划入睡 ${formatCircadianClock(nextBedTime, todayPlan?.wakeTime)}`);
    if (reschedulePending) void handleRescheduleRemaining();
  };

  const handleNotifPrefsChange = (next: NotificationPrefs) => {
    setNotifPrefs(next);
    saveNotifPrefs(next);
  };

  const handleReloadAll = () => {
    setChatReloadNonce((previous) => previous + 1);
    assistantUndoRevision.current++;
    setUndoToast(null);
    setSleepRecords(loadSleepRecords());
    setHabits(loadHabits());
    commitPlans(() => loadDayPlans());
    setWellnessPrefs(loadWellnessPrefs());
    wellnessRef.current = loadWellnessLogs();
    setWellnessLogs(wellnessRef.current);
    overnightPlan.current = undefined;
    aiConfigRef.current = loadAIConfig();
    setAIConfig(aiConfigRef.current);
    setNotifPrefs(loadNotifPrefs());
    const nextSurvey = loadSurveyPrefs();
    setSurveyPrefs(nextSurvey);
    if (nextSurvey?.completed) setShowOnboarding(false);
    const nextTheme = loadThemePreference();
    setThemePref(nextTheme);
    applyThemeToDocument(nextTheme);
    showToast('已同步恢复所有数据、AI 配置与主题');
  };

  const overdueBadge =
    todayPlan?.items.filter(
      (i) => isUnfinishedItem(i) &&
        toPlanRange(i.startTime, i.endTime, todayPlan.wakeTime).end <= nowPlanMinutes
    ).length || 0;

  const activeThemeId = resolveActiveTheme(themePref);
  const activeThemeIsDark = Boolean(THEMES.find((t) => t.id === activeThemeId)?.isDark);

  return (
    <div className="app-ambient-shell relative min-h-screen overflow-x-hidden">
      {/* Custom Uploaded Wallpaper Layer + Adaptive Readability Veil */}
      {wallpaper.dataUrl && (
        <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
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

      <div className={`relative z-10 mx-auto flex max-w-md flex-col ${
        activeTab === 'today' && !showOnboarding ? 'h-dvh overflow-hidden' : 'min-h-screen'
      }`}>
        {showOnboarding ? (
          <OnboardingFlow initial={surveyPrefs} onComplete={handleCompleteOnboarding} onSkip={handleSkipOnboarding} />
        ) : (
          <>
            {/* Liquid Glass Top Header */}
            <header
              className="pt-safe sticky top-0 z-30 shrink-0 border-b border-[var(--border)] px-4 py-3 backdrop-blur-2xl"
              style={{
                backgroundColor: 'var(--surface-glass)',
                boxShadow: 'inset 0 -1px 0 var(--border)',
              }}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <img
                    src="/icon-192.png"
                    alt=""
                    aria-hidden="true"
                    className="h-8 w-8 shrink-0 rounded-[10px] border border-white/40 object-cover shadow-sm"
                  />
                  <div>
                    <h1 className="text-base font-bold leading-tight tracking-tight text-[var(--text)]">有谱</h1>
                    <p className="text-[11px] font-medium text-[var(--text-muted)]">{formatChineseDate(today)}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {activeTab === 'today' && (
                    <button
                      onClick={() => setActiveTab('sleep')}
                      className="liquid-btn inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold"
                    >
                      <MoonStar className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                      {sleepRecords.some((r) => r.date === calendarToday) ? '更新睡眠' : '记睡眠'}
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
                    onClick={() => void handleRescheduleRemaining()}
                    disabled={isRescheduling}
                    className="rounded-full border border-current/35 px-3.5 py-1.5 text-xs font-semibold"
                  >
                    顺延未完成
                  </button>
                </div>
              </div>
            )}

            {/* Toast */}
            {(undoToast || toast) && (
              <div className="pointer-events-none fixed left-1/2 top-16 z-[60] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 space-y-1.5">
                {[undoToast, toast].map((entry, index) => entry && (
                  <div
                    key={index}
                    className="pointer-events-auto rounded-full border px-4 py-2.5 text-center text-xs font-semibold shadow-lg backdrop-blur-2xl"
                    style={entry.kind === 'warn'
                      ? { backgroundColor: 'var(--warn-bg)', borderColor: 'var(--warn-border)', color: 'var(--warn-text)' }
                      : { backgroundColor: 'var(--accent)', borderColor: 'var(--border)', color: 'var(--accent-fg)' }}
                  >
                    <span role="status">{entry.text}</span>
                    {entry.undo && (
                      <button
                        type="button"
                        onClick={() => {
                          setUndoToast(null);
                          entry.undo?.();
                        }}
                        className="ml-2 rounded-full border border-current px-2.5 py-1 font-bold"
                      >
                        撤销
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Main Content */}
            <main className={`flex-1 space-y-4 px-4 pt-4 ${
              activeTab === 'today' ? 'min-h-0 overflow-y-auto pb-4' : 'pb-32'
            }`}>
              {activeTab === 'today' && (
                <>
                  <NowFocusCard
                    plan={todayPlan}
                    targetBedTime={targetBedTime}
                    caffeineCutoffTime={caffeineCutoffTime}
                    onOpenBedtimeSheet={openBedtimeSheet}
                    unfinishedCount={unfinishedCount}
                    onOpenWindDown={() => setWindDownOpen(true)}
                    nowPlanMinutes={nowPlanMinutes}
                    nowTimeStr={nowTimeStr}
                    weatherScene={weatherDisplay.scene}
                    weatherBadgeText={weatherBadgeText}
                    onOpenWeatherSheet={() => setWeatherSheetOpen(true)}
                    isRescheduling={isRescheduling}
                    onComplete={handleToggleDone}
                    onStart={handleStartTask}
                    onSnooze={handleSnoozeTask}
                    onReschedule={() => void handleRescheduleRemaining()}
                    onGoSleepTab={() => setActiveTab('sleep')}
                  />
                  <WellnessCard
                    log={getOrCreateDailyWellness(wellnessLogs, wellnessPrefs, today)}
                    showChecks={wellnessPrefs.enabled}
                    onWaterChange={changeWater}
                    onToggleCheck={(id) => updateWellness((log) => ({
                      ...log,
                      checks: log.checks.map((check) => check.id === id ? { ...check, done: !check.done } : check),
                    }))}
                  />
                  <TimelineView
                    plan={todayPlan}
                    nowPlanMinutes={nowPlanMinutes}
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
                    onReschedule={() => void handleRescheduleRemaining()}
                  />
                </>
              )}

              {activeTab === 'sleep' && (
                <SleepPanel
                  records={sleepRecords}
                  aiConfig={aiConfig}
                  today={calendarToday}
                  isRescheduling={isRescheduling}
                  targetBedTime={targetBedTime}
                  caffeineCutoffHoursBeforeBed={aiConfig.caffeineCutoffHoursBeforeBed}
                  planWakeTime={todayPlan?.wakeTime}
                  onChangeTargetBedTime={handleUpdateTargetBedTime}
                  onOpenBedtimeSheet={openBedtimeSheet}
                  onSaveSleep={handleSaveSleep}
                  onDeleteSleep={handleDeleteSleep}
                  onGoSettings={() => setActiveTab('profile')}
                />
              )}

              {activeTab === 'profile' && (
                <ProfilePanel
                  focusSection={profileFocus}
                  planWakeTime={todayPlan?.wakeTime}
                  habits={habits}
                  aiConfig={aiConfig}
                  notifPrefs={notifPrefs}
                  themePref={themePref}
                  wallpaper={wallpaper}
                  widgetCount={widgetCount}
                  wellnessPrefs={wellnessPrefs}
                  onChangeWellnessPrefs={changeWellnessPrefs}
                  onResetToday={handleResetToday}
                  onChangeTheme={handleSelectTheme}
                  onOpenWallpaperSheet={() => setThemeSheetOpen(true)}
                  onChangeHabits={handleHabitsChange}
                  onChangeAIConfig={handleAIConfigChange}
                  onChangeTargetBedTime={handleUpdateTargetBedTime}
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
            <div className={`pb-safe pointer-events-none z-30 flex flex-col items-center px-5 ${
              activeTab === 'today' ? 'relative shrink-0' : 'fixed bottom-2.5 left-0 right-0'
            }`}>
              {activeTab === 'today' && (
                <div className="w-full max-w-[340px]">
                  <button
                    type="button"
                    onClick={() => setChatOpen(true)}
                    className="liquid-btn-primary pointer-events-auto mb-2 ml-auto flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-bold"
                    aria-haspopup="dialog"
                  >
                    <Sparkles className="h-4 w-4" />
                    问 AI
                  </button>
                </div>
              )}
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
                      onClick={() => {
                        if (tab.id !== 'profile') setProfileFocus(undefined);
                        setActiveTab(tab.id);
                      }}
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

            <AIChatSheet
              open={chatOpen}
              planDate={today}
              reloadNonce={chatReloadNonce}
              onClose={() => setChatOpen(false)}
              onOpenAudioSettings={() => {
                setChatOpen(false);
                setProfileFocus({ section: 'ai', openAudio: true, nonce: ++profileFocusNonce.current });
                setActiveTab('profile');
              }}
              model={aiConfig.apiKey.trim() ? aiConfig.model : '本地模式'}
              getContext={getAssistantContext}
              executeActions={executeAssistantActions}
            />

            {modalOpen && (
              <TaskEditModal
                editingItem={editingItem}
                today={today}
                nowMinutes={timeToMinutes(nowTimeStr)}
                wakeTimeForDate={(date) => dayPlans[date]?.wakeTime ?? sleepRecords.find((record) => record.date <= date)?.wakeTime}
                defaultStartTime={minutesToTime(Math.min(
                  1440 + getCircadianDayCutoffMinutes(todayPlan?.wakeTime) - 10,
                  Math.round((nowPlanMinutes + 15) / 5) * 5
                ))}
                onClose={() => setModalOpen(false)}
                onSave={handleSaveTaskModal}
              />
            )}

            <ThemeSheet
              open={themeSheetOpen}
              preference={themePref}
              wallpaper={wallpaper}
              onSelectTheme={handleSelectTheme}
              onChangeWallpaper={handleChangeWallpaper}
              onClearWallpaper={handleClearWallpaper}
              onClose={() => setThemeSheetOpen(false)}
            />

            {bedtimeSheetOpen && (
              <BedtimeSheet
                key={today}
                targetBedTime={targetBedTime}
                caffeineCutoffHoursBeforeBed={aiConfig.caffeineCutoffHoursBeforeBed}
                wakeTime={todayPlan?.wakeTime}
                nowPlanMinutes={nowPlanMinutes}
                unfinishedCount={unfinishedCount}
                onOpenWindDown={() => {
                  setBedtimeSheetOpen(false);
                  setWindDownOpen(true);
                }}
                canReschedule={!isRescheduling && Boolean(todayPlan?.items.some(canRescheduleItem))}
                onSave={(time, reschedule) => {
                  setBedtimeSheetOpen(false);
                  handleUpdateTargetBedTime(time, reschedule);
                }}
                onClose={() => setBedtimeSheetOpen(false)}
              />
            )}

            {windDownOpen && todayPlan && (
              <WindDownSheet
                key={today}
                todayPlan={todayPlan}
                tomorrowPlan={dayPlans[dateDaysFrom(today, 1)] ?? createPlan(dateDaysFrom(today, 1))}
                onConfirm={handleCarryOverToTomorrow}
                onClose={() => setWindDownOpen(false)}
              />
            )}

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
          </>
        )}
      </div>
    </div>
  );
}

export default App;
