import { describe, expect, it, vi } from 'vitest';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { DayPlan, ScheduleItem, SleepRecord } from '../types/schedule';
import { buildWidgetSnapshot } from './nativeBridge';
import { checkWebNotifications, getReminderDate, scheduleNativeReminders } from './notifications';
import { DEFAULT_NOTIF_PREFS } from './storage';
import {
  getCircadianDayCutoffMinutes,
  getNowPlanMinutes,
  isPostMidnightTime,
  resolveActivePlanDate,
  sortScheduleItems,
  toPlanMinutes,
  toPlanRange,
} from './time';

vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    getPending: vi.fn().mockResolvedValue({ notifications: [] }),
    createChannel: vi.fn().mockResolvedValue(undefined),
    schedule: vi.fn().mockResolvedValue({ notifications: [] }),
  },
}));

function task(startTime: string, endTime: string, status: ScheduleItem['status'] = 'pending'): ScheduleItem {
  return {
    id: startTime + '-' + endTime,
    title: startTime,
    category: 'custom',
    startTime,
    endTime,
    durationMinutes: 30,
    status,
    priority: 1,
    energyTag: 'medium',
    reason: '',
    snoozeCount: 0,
    reminderFollowUpMin: 10,
  };
}

const planDate = '2026-12-07';
const nextDate = '2026-12-08';
const morning = task('07:30', '08:00');
const late = task('01:00', '01:30');
const plan: DayPlan = {
  date: planDate, wakeTime: '07:30', targetBedTime: '02:00', caffeineCutoffTime: '18:00',
  energySummary: '', aiSummary: '', generatedBy: 'circadian', updatedAt: '', items: [late, morning],
};
const plans = { [planDate]: plan };
const sleep: SleepRecord = {
  id: 'sleep', date: nextDate, bedTime: '01:30', wakeTime: '04:30', durationMinutes: 180,
  feeling: 3, source: 'manual', createdAt: '',
};

describe('circadian time', () => {
  it.each([
    [undefined, 300], ['10:00', 300], ['05:30', 300], ['05:29', 299], ['04:30', 240], ['02:10', 120],
  ])('sets the cutoff for wake time %s to %i', (wakeTime, expected) => {
    expect(getCircadianDayCutoffMinutes(wakeTime)).toBe(expected);
  });

  it('wraps only times strictly below the cutoff', () => {
    expect(toPlanMinutes('00:00')).toBe(1440);
    expect(toPlanMinutes('04:59')).toBe(1739);
    expect(toPlanMinutes('05:00')).toBe(300);
    expect(isPostMidnightTime('03:59', '04:30')).toBe(true);
    expect(isPostMidnightTime('04:00', '04:30')).toBe(false);
  });

  it('retains duration across midnight and the cutoff boundary', () => {
    expect(toPlanRange('23:30', '00:00')).toEqual({ start: 1410, end: 1440 });
    expect(toPlanRange('23:30', '00:30')).toEqual({ start: 1410, end: 1470 });
    expect(toPlanRange('04:45', '05:15')).toEqual({ start: 1725, end: 1755 });
    expect(toPlanRange('08:00', '08:00')).toEqual({ start: 480, end: 1920 });
  });

  it('sorts by circadian start and then circadian end without changing the input', () => {
    const crossing = task('23:30', '00:30');
    const shorter = task('23:30', '00:00');
    const items = [late, crossing, shorter, morning];
    expect(sortScheduleItems(items)).toEqual([morning, shorter, crossing, late]);
    expect(items).toEqual([late, crossing, shorter, morning]);
  });

  it('keeps 01:00 upcoming at 23:08 and marks it as next day in the widget', () => {
    const now = new Date(2026, 11, 7, 23, 8);
    expect(resolveActivePlanDate(now, plans, [], '02:00')).toBe(planDate);
    const minutes = getNowPlanMinutes(now, planDate);
    expect(minutes).toBe(1388);
    expect(toPlanMinutes(late.startTime) - minutes).toBe(112);
    const snapshot = buildWidgetSnapshot({ ...plan, items: [late, { ...morning, status: 'done' }] }, minutes, true);
    expect(snapshot.overdueCount).toBe(0);
    expect(snapshot.currentTimeRange).toBe('次日 01:00 – 01:30');
    expect(snapshot.dayCutoffMin).toBe(300);
  });

  it('keeps the old plan active at 00:30 and distinguishes finished, ongoing, and upcoming ranges', () => {
    const now = new Date(2026, 11, 8, 0, 30);
    const activeDate = resolveActivePlanDate(now, plans, [], '23:30');
    expect(activeDate).toBe(planDate);
    const minutes = getNowPlanMinutes(now, activeDate);
    expect(minutes).toBe(1470);
    expect(toPlanRange('23:30', '23:50').end).toBeLessThan(minutes);
    const ongoing = toPlanRange('00:20', '01:00');
    expect(ongoing.start).toBeLessThan(minutes);
    expect(ongoing.end).toBeGreaterThan(minutes);
    expect(toPlanMinutes(late.startTime) - minutes).toBe(30);
    const snapshot = buildWidgetSnapshot({
      ...plan, items: [late, task('00:20', '01:00'), task('23:30', '23:50')],
    }, minutes, true);
    expect(snapshot.currentTimeRange).toBe('次日 00:20 – 01:00');
    expect(snapshot.nextTime).toBe('次日 01:00');
    expect(snapshot.overdueCount).toBe(1);
  });

  it('uses the calendar plan before dawn on a fresh install or after sleep is logged', () => {
    const now = new Date(2026, 11, 8, 0, 30);
    expect(resolveActivePlanDate(now, {}, [], '02:00')).toBe(nextDate);
    expect(resolveActivePlanDate(now, plans, [sleep], '02:00')).toBe(nextDate);
    expect(getNowPlanMinutes(now, nextDate)).toBe(30);
    expect(toPlanMinutes('09:00')).toBeGreaterThan(30);
    expect(toPlanMinutes('01:00')).toBeGreaterThan(toPlanMinutes('09:00'));
  });

  it('rolls over at the exact cutoff, including for early risers', () => {
    expect(resolveActivePlanDate(new Date(2026, 11, 8, 4, 59), plans, [], '02:00')).toBe(planDate);
    expect(resolveActivePlanDate(new Date(2026, 11, 8, 5), plans, [], '02:00')).toBe(nextDate);
    const early = { [planDate]: { ...plan, wakeTime: '04:30' } };
    expect(resolveActivePlanDate(new Date(2026, 11, 8, 3, 59), early, [], '02:00')).toBe(planDate);
    expect(resolveActivePlanDate(new Date(2026, 11, 8, 4), early, [], '02:00')).toBe(nextDate);
  });

  it('keeps a plan for a late bedtime or an unfinished task extending past midnight', () => {
    const now = new Date(2026, 11, 8, 0, 0);
    const finished = { [planDate]: { ...plan, items: [{ ...late, status: 'done' as const }] } };
    const skipped = { [planDate]: { ...plan, items: [{ ...late, status: 'skipped' as const }] } };
    expect(resolveActivePlanDate(now, finished, [], '23:30')).toBe(nextDate);
    expect(resolveActivePlanDate(now, skipped, [], '23:30')).toBe(nextDate);
    expect(resolveActivePlanDate(now, finished, [], '02:00')).toBe(planDate);
    const crossing = { [planDate]: { ...plan, items: [task('23:30', '00:30', 'in_progress')] } };
    expect(resolveActivePlanDate(now, crossing, [], '23:30')).toBe(planDate);
  });
});

describe('overnight reminders', () => {
  it('constructs local triggers with the correct calendar day', () => {
    expect(getReminderDate(planDate, toPlanMinutes('01:00'))).toEqual(new Date(2026, 11, 8, 1));
    const crossing = toPlanRange('23:30', '00:30');
    expect(getReminderDate(planDate, crossing.end + 10)).toEqual(new Date(2026, 11, 8, 0, 40));
    expect(getReminderDate('2026-12-31', 1440)).toEqual(new Date(2027, 0, 1));
  });

  it('passes next-day dates to Capacitor for the task start and follow-up', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 7, 23, 8));
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    vi.spyOn(Capacitor, 'getPlatform').mockReturnValue('android');
    const schedule = vi.mocked(LocalNotifications.schedule);
    try {
      const prefs = { ...DEFAULT_NOTIF_PREFS, enabled: true };
      const items = [task('23:30', '00:30'), late];
      expect(await scheduleNativeReminders({ ...plan, items }, prefs)).toBe(4);
      const triggers = schedule.mock.calls[0][0].notifications.map(({ schedule }) => schedule?.at);
      expect(triggers).toEqual([
        new Date(2026, 11, 7, 23, 30),
        new Date(2026, 11, 8, 0, 40),
        new Date(2026, 11, 8, 1),
        new Date(2026, 11, 8, 1, 40),
      ]);
    } finally {
      vi.restoreAllMocks();
      vi.useRealTimers();
    }
  });

  it('fires web alerts at the overnight start and follow-up, including a lead time before midnight', () => {
    const prefs = { ...DEFAULT_NOTIF_PREFS, enabled: true, soundEnabled: false };
    const lateOnly = { ...plan, items: [late] };
    expect(checkWebNotifications(lateOnly, 1388, prefs)).toBeNull();
    expect(checkWebNotifications(lateOnly, 1470, prefs)).toBeNull();
    expect(checkWebNotifications(lateOnly, 1500, prefs)?.kind).toBe('start');
    expect(checkWebNotifications(lateOnly, 1539, prefs)).toBeNull();
    expect(checkWebNotifications(lateOnly, 1540, prefs)?.kind).toBe('overdue');
    const midnight = { ...plan, items: [task('00:00', '00:30')] };
    expect(checkWebNotifications(midnight, 1435, { ...prefs, beforeStartMinutes: 5 })?.kind).toBe('start');
  });
});
