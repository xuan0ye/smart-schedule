import { Capacitor, registerPlugin } from '@capacitor/core';
import type { DayPlan, ScheduleItem } from '../types/schedule';
import { getTodayDateStr, timeToMinutes } from './time';

export interface WidgetSyncPayload {
  date: string;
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

interface ScheduleWidgetPluginInterface {
  syncScheduleState(payload: WidgetSyncPayload): Promise<{ ok: boolean }>;
  clearOngoingNotification(): Promise<{ ok: boolean }>;
}

const ScheduleWidget = registerPlugin<ScheduleWidgetPluginInterface>('ScheduleWidget');

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function buildWidgetSnapshot(
  plan: DayPlan | undefined,
  nowMinutes: number,
  ongoingEnabled: boolean
): WidgetSyncPayload {
  const date = plan?.date || getTodayDateStr();
  if (!plan || plan.items.length === 0) {
    return {
      date,
      currentTitle: '今日尚未生成节律计划',
      currentTimeRange: '打开朝夕智排 · 录入睡眠',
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

  const activeItems = plan.items.filter((i) => i.status !== 'skipped');
  const doneCount = activeItems.filter((i) => i.status === 'done').length;
  const totalCount = activeItems.length;

  const overdueItems = activeItems.filter(
    (i) => (i.status === 'pending' || i.status === 'in_progress') && timeToMinutes(i.endTime) <= nowMinutes
  );

  const currentItem: ScheduleItem | undefined =
    activeItems.find((i) => i.status === 'in_progress') ||
    activeItems.find(
      (i) =>
        i.status === 'pending' &&
        timeToMinutes(i.startTime) <= nowMinutes &&
        timeToMinutes(i.endTime) > nowMinutes
    );

  const nextItem: ScheduleItem | undefined = activeItems.find(
    (i) => i.status === 'pending' && timeToMinutes(i.startTime) > nowMinutes
  );

  const focusItem = currentItem || overdueItems[0] || nextItem;

  return {
    date,
    currentTitle: focusItem
      ? overdueItems.length > 0 && !currentItem
        ? `待补做：${focusItem.title}`
        : focusItem.title
      : '今日计划已全部完成 🎉',
    currentTimeRange: focusItem ? `${focusItem.startTime} - ${focusItem.endTime}` : '好好休息，准备入睡',
    currentCategory: focusItem?.category || 'rest',
    nextTitle: nextItem && nextItem.id !== focusItem?.id ? nextItem.title : '之后暂无待办安排',
    nextTime: nextItem && nextItem.id !== focusItem?.id ? nextItem.startTime : plan.targetBedTime,
    overdueCount: overdueItems.length,
    overdueTitle: overdueItems[0]?.title || '',
    doneCount,
    totalCount,
    ongoingEnabled,
    updatedAt: new Date().toISOString(),
  };
}

export async function syncNativeWidgetAndLockscreen(
  plan: DayPlan | undefined,
  nowMinutes: number,
  ongoingEnabled: boolean
): Promise<void> {
  const payload = buildWidgetSnapshot(plan, nowMinutes, ongoingEnabled);
  try {
    localStorage.setItem('rhythmai_widget_snapshot', JSON.stringify(payload));
  } catch {
    // ignore
  }

  if (!isNativeAndroid()) return;

  try {
    await ScheduleWidget.syncScheduleState(payload);
  } catch {
    // Plugin might not be registered in pure web preview
  }
}
