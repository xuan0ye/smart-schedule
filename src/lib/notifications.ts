import { LocalNotifications } from '@capacitor/local-notifications';
import type { DayPlan, NotificationPrefs } from '../types/schedule';
import { isNativeAndroid } from './nativeBridge';
import { toPlanRange } from './time';

const FIRED_STORAGE_KEY = 'rhythmai_fired_web_notifs_v1';

function getFiredSet(date: string): Set<string> {
  try {
    const raw = localStorage.getItem(FIRED_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as { date?: string; ids?: string[] };
    if (parsed.date !== date) return new Set();
    return new Set(parsed.ids || []);
  } catch {
    return new Set();
  }
}

function saveFiredSet(date: string, set: Set<string>): void {
  try {
    localStorage.setItem(FIRED_STORAGE_KEY, JSON.stringify({ date, ids: Array.from(set) }));
  } catch {
    // ignore
  }
}

export function playGentleChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, now); // D5
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.16); // A5
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.46);
  } catch {
    // ignore autoplay restriction
  }
}

export async function requestNotificationPermission(): Promise<'granted' | 'denied' | 'unsupported'> {
  if (isNativeAndroid()) {
    try {
      const res = await LocalNotifications.requestPermissions();
      return res.display === 'granted' ? 'granted' : 'denied';
    } catch {
      return 'denied';
    }
  }

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  const result = await Notification.requestPermission();
  return result === 'granted' ? 'granted' : 'denied';
}

export function getWebNotificationStatus(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

function hashToIntId(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return Math.abs(hash % 900000) + 1000;
}

export function getReminderDate(planDate: string, planMinutes: number): Date {
  const [year, month, day] = planDate.split('-').map(Number);
  return new Date(year, month - 1, day, 0, planMinutes);
}

export async function scheduleNativeReminders(
  plan: DayPlan | undefined,
  prefs: NotificationPrefs
): Promise<number> {
  if (!isNativeAndroid() || !plan) return 0;

  try {
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({ notifications: pending.notifications });
    }
  } catch {
    // ignore
  }

  if (!prefs.enabled) return 0;

  const now = new Date();
  const notifications: Array<{
    id: number;
    title: string;
    body: string;
    schedule: { at: Date; allowWhileIdle: boolean };
    channelId: string;
  }> = [];

  for (const item of plan.items) {
    if (item.status !== 'pending' && item.status !== 'in_progress') continue;

    // 1. Start notification
    const { start, end } = toPlanRange(item.startTime, item.endTime, plan.wakeTime);
    const startAt = getReminderDate(plan.date, Math.max(0, start - prefs.beforeStartMinutes));
    if (startAt.getTime() > now.getTime() + 5000) {
      notifications.push({
        id: hashToIntId(`${plan.date}_start_${item.id}`),
        title: `⏰ 该开始了：${item.title}`,
        body: `${item.startTime}-${item.endTime} · ${item.reason}`,
        schedule: { at: startAt, allowWhileIdle: true },
        channelId: 'rhythm_schedule_alerts',
      });
    }

    // 2. Overdue follow-up reminder (only remains scheduled if not marked done!)
    const followDelay = item.reminderFollowUpMin || prefs.overdueFollowUpMinutes || 10;
    const followAt = getReminderDate(plan.date, end + followDelay);
    if (followAt.getTime() > now.getTime() + 5000) {
      notifications.push({
        id: hashToIntId(`${plan.date}_followup_${item.id}`),
        title: `🔔 还没打卡：${item.title}`,
        body: '刚才这项任务完成了吗？打开「朝夕智排」可一键打卡或让 AI 顺延重排剩余时间。',
        schedule: { at: followAt, allowWhileIdle: true },
        channelId: 'rhythm_schedule_alerts',
      });
    }
  }

  if (notifications.length === 0) return 0;

  try {
    await LocalNotifications.createChannel({
      id: 'rhythm_schedule_alerts',
      name: '日程到点与漏做提醒',
      description: '到点开始提醒与超时未打卡二次催促',
      importance: 4,
      visibility: 1,
      vibration: true,
    });
    await LocalNotifications.schedule({ notifications });
    return notifications.length;
  } catch {
    return 0;
  }
}

export interface InAppAlert {
  id: string;
  kind: 'start' | 'overdue';
  title: string;
  body: string;
  taskId: string;
}

export function checkWebNotifications(
  plan: DayPlan | undefined,
  nowPlanMinutes: number,
  prefs: NotificationPrefs
): InAppAlert | null {
  if (!plan || !prefs.enabled) return null;
  const fired = getFiredSet(plan.date);
  let latestAlert: InAppAlert | null = null;

  for (const item of plan.items) {
    if (item.status !== 'pending' && item.status !== 'in_progress') continue;

    const { start, end } = toPlanRange(item.startTime, item.endTime, plan.wakeTime);
    const startTrigger = Math.max(0, start - prefs.beforeStartMinutes);
    const startKey = `start_${item.id}_${item.startTime}`;
    if (nowPlanMinutes >= startTrigger && nowPlanMinutes <= startTrigger + 3 && !fired.has(startKey)) {
      fired.add(startKey);
      latestAlert = {
        id: startKey,
        kind: 'start',
        title: `⏰ 该开始了：${item.title}`,
        body: `${item.startTime} - ${item.endTime} · ${item.reason}`,
        taskId: item.id,
      };
    }

    const followDelay = item.reminderFollowUpMin || prefs.overdueFollowUpMinutes || 10;
    const followTrigger = end + followDelay;
    const followKey = `overdue_${item.id}_${item.endTime}`;
    if (nowPlanMinutes >= followTrigger && nowPlanMinutes <= followTrigger + 60 && !fired.has(followKey)) {
      fired.add(followKey);
      latestAlert = {
        id: followKey,
        kind: 'overdue',
        title: `🔔 漏做提醒：${item.title}`,
        body: `原定 ${item.endTime} 结束但尚未打卡。可立即完成，或点「AI 重排」把今天剩下安排理顺。`,
        taskId: item.id,
      };
    }
  }

  if (latestAlert) {
    saveFiredSet(plan.date, fired);
    if (prefs.soundEnabled) playGentleChime();
    if (!isNativeAndroid() && typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(latestAlert.title, {
          body: latestAlert.body,
          icon: '/icon.svg',
          tag: latestAlert.id,
        });
      } catch {
        // ignore
      }
    }
  }

  return latestAlert;
}

export async function sendTestNotification(prefs: NotificationPrefs): Promise<boolean> {
  if (prefs.soundEnabled) playGentleChime();
  if (isNativeAndroid()) {
    try {
      await LocalNotifications.schedule({
        notifications: [
          {
            id: Math.floor(Math.random() * 100000) + 10,
            title: '☀️ 朝夕智排 · 提醒通道测试正常',
            body: '到点提醒和超时未打卡二次催促已就绪，不会再忘事啦！',
            schedule: { at: new Date(Date.now() + 1500), allowWhileIdle: true },
            channelId: 'rhythm_schedule_alerts',
          },
        ],
      });
      return true;
    } catch {
      return false;
    }
  }
  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    new Notification('☀️ 朝夕智排 · 提醒测试正常', {
      body: '到点提醒和漏做二次催促已就绪！',
      icon: '/icon.svg',
    });
    return true;
  }
  return false;
}
