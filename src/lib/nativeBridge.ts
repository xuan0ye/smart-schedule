import { Capacitor, registerPlugin } from '@capacitor/core';
import type { DayPlan } from '../types/schedule';
import type { ThemeId } from './themes';
import { getCircadianDayCutoffMinutes, getTodayDateStr, isPostMidnightTime, sortScheduleItems, toPlanRange } from './time';

export interface WidgetSyncPayload {
  date: string;
  themeId: ThemeId;
  targetBedTime: string;
  dayCutoffMin: number;
  hasLateBedtime: boolean;
  itemsJson: string;
  currentTitle: string;
  currentTimeRange: string;
  currentCategory: string;
  nextTitle: string;
  nextTime: string;
  overdueCount: number;
  overdueTitle: string;
  doneCount: number;
  totalCount: number;
  ongoingEnabled: boolean;
  updatedAt: string;
}

export interface PinWidgetResult {
  supported: boolean;
  requested: boolean;
  widgetCount: number;
}

export interface WidgetStatusResult {
  widgetCount: number;
  pinSupported: boolean;
  completedIds: string[];
}

interface ScheduleWidgetPluginInterface {
  syncScheduleState(payload: WidgetSyncPayload): Promise<{ ok: boolean }>;
  requestPinWidget(): Promise<PinWidgetResult>;
  getWidgetStatus(options?: { consumeCompleted?: boolean }): Promise<WidgetStatusResult>;
  clearOngoingNotification(): Promise<{ ok: boolean }>;
  saveBackupToDownloads(options: { filename: string; content: string }): Promise<{ ok: boolean; displayPath: string }>;
  shareBackupText(options: { title: string; content: string }): Promise<{ ok: boolean }>;
}

const ScheduleWidget = registerPlugin<ScheduleWidgetPluginInterface>('ScheduleWidget');

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function buildWidgetSnapshot(
  plan: DayPlan | undefined,
  nowPlanMinutes: number,
  ongoingEnabled: boolean,
  themeId: ThemeId = 'paper',
  configuredBedTime?: string
): WidgetSyncPayload {
  const date = plan?.date || getTodayDateStr();
  const targetBedTime = plan?.targetBedTime || '23:30';
  const wakeTime = plan?.wakeTime;
  const dayCutoffMin = getCircadianDayCutoffMinutes(wakeTime);
  const hasLateBedtime = isPostMidnightTime(configuredBedTime || targetBedTime, wakeTime);
  const items = sortScheduleItems(plan?.items ?? [], wakeTime);
  const itemsJson = JSON.stringify(
    items.map((i) => ({
      id: i.id,
      title: i.title,
      startTime: i.startTime,
      endTime: i.endTime,
      status: i.status,
      category: i.category,
    }))
  );

  if (!plan || plan.items.length === 0) {
    return {
      date,
      themeId,
      targetBedTime,
      dayCutoffMin,
      hasLateBedtime,
      itemsJson: '[]',
      currentTitle: '今日尚未生成节律计划',
      currentTimeRange: '打开朝夕智排 · 记录睡眠',
      currentCategory: 'routine',
      nextTitle: '上传手表睡眠截图或一键打卡',
      nextTime: '--:--',
      overdueCount: 0,
      overdueTitle: '',
      doneCount: 0,
      totalCount: 0,
      ongoingEnabled,
      updatedAt: new Date().toISOString(),
    };
  }

  const activeItems = items.filter((item) => item.status !== 'skipped')
    .map((item) => ({ item, ...toPlanRange(item.startTime, item.endTime, wakeTime) }));
  const doneCount = activeItems.filter(({ item }) => item.status === 'done').length;
  const totalCount = activeItems.length;

  const overdueItems = activeItems.filter(({ item, end }) =>
    (item.status === 'pending' || item.status === 'in_progress') && end <= nowPlanMinutes
  );
  const currentItem = (activeItems.find(({ item, end }) => item.status === 'in_progress' && nowPlanMinutes < end) ||
    activeItems.find(({ item, start, end }) =>
      item.status === 'pending' && start <= nowPlanMinutes && nowPlanMinutes < end
    ))?.item;
  const nextItem = activeItems.find(({ item, start }) => item.status === 'pending' && start > nowPlanMinutes)?.item;

  const focusItem = currentItem || overdueItems[0]?.item || nextItem;
  const displayStart = (time: string) => isPostMidnightTime(time, wakeTime) ? `次日 ${time}` : time;

  return {
    date,
    themeId,
    targetBedTime,
    dayCutoffMin,
    hasLateBedtime,
    itemsJson,
    currentTitle: focusItem
      ? overdueItems.length > 0 && !currentItem
        ? `待补：${focusItem.title}`
        : focusItem.title
      : '今日计划已全部完成',
    currentTimeRange: focusItem ? `${displayStart(focusItem.startTime)} – ${focusItem.endTime}` : '好好休息，准备入睡',
    currentCategory: focusItem?.category || 'rest',
    nextTitle: nextItem && nextItem.id !== focusItem?.id ? nextItem.title : '之后暂无待办安排',
    nextTime: nextItem && nextItem.id !== focusItem?.id ? displayStart(nextItem.startTime) : targetBedTime,
    overdueCount: overdueItems.length,
    overdueTitle: overdueItems[0]?.item.title || '',
    doneCount,
    totalCount,
    ongoingEnabled,
    updatedAt: new Date().toISOString(),
  };
}

export async function syncNativeWidgetAndLockscreen(
  plan: DayPlan | undefined,
  nowPlanMinutes: number,
  ongoingEnabled: boolean,
  themeId: ThemeId = 'paper',
  configuredBedTime?: string
): Promise<void> {
  const payload = buildWidgetSnapshot(plan, nowPlanMinutes, ongoingEnabled, themeId, configuredBedTime);
  try {
    localStorage.setItem('rhythmai_widget_snapshot', JSON.stringify(payload));
  } catch {
    // ignore
  }

  if (!isNativeAndroid()) return;

  try {
    await ScheduleWidget.syncScheduleState(payload);
  } catch {
    // ignore in non-native preview
  }
}

export async function requestPinDesktopWidget(): Promise<PinWidgetResult> {
  if (!isNativeAndroid()) {
    return { supported: false, requested: false, widgetCount: 0 };
  }
  try {
    return await ScheduleWidget.requestPinWidget();
  } catch {
    return { supported: false, requested: false, widgetCount: 0 };
  }
}

export async function fetchWidgetStatus(consumeCompleted = false): Promise<WidgetStatusResult> {
  if (!isNativeAndroid()) {
    return { widgetCount: 0, pinSupported: false, completedIds: [] };
  }
  try {
    return await ScheduleWidget.getWidgetStatus({ consumeCompleted });
  } catch {
    return { widgetCount: 0, pinSupported: false, completedIds: [] };
  }
}

export async function saveNativeBackupFile(
  filename: string,
  content: string
): Promise<{ ok: boolean; displayPath?: string; error?: string }> {
  if (!isNativeAndroid()) {
    return { ok: false, error: 'non-native' };
  }
  try {
    const res = await ScheduleWidget.saveBackupToDownloads({ filename, content });
    return { ok: res.ok, displayPath: res.displayPath };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : '保存失败' };
  }
}

export async function shareNativeBackupText(title: string, content: string): Promise<boolean> {
  if (isNativeAndroid()) {
    try {
      const res = await ScheduleWidget.shareBackupText({ title, content });
      return res.ok;
    } catch {
      return false;
    }
  }
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text: content });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}
