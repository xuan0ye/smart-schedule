import { describe, expect, it } from 'vitest';
import {
  analyzeSleepInsights,
  generateCircadianPlan,
  rescheduleRemainingCircadian,
  snoozeScheduleItem,
} from './circadian';
import { buildHabitsFromSurvey, DEFAULT_AI_CONFIG, DEFAULT_HABITS } from './storage';
import { computeCaffeineCutoff, computeSleepDurationMinutes, sortScheduleItems, timeToMinutes, toPlanMinutes } from './time';
import type { ScheduleItem, SleepRecord } from '../types/schedule';

describe('circadian scheduler & anti-forget reschedule engine', () => {
  it('computes overnight sleep duration accurately across midnight', () => {
    expect(computeSleepDurationMinutes('23:30', '07:15')).toBe(465);
    expect(computeSleepDurationMinutes('00:30', '07:30')).toBe(420);
  });

  it('computes caffeine cutoff safely before target bedtime', () => {
    expect(computeCaffeineCutoff('23:30', 8)).toBe('15:30');
    expect(computeCaffeineCutoff('00:00', 8)).toBe('16:00');
  });

  it('schedules coffee 60-90m after wake and tea before caffeine cutoff', () => {
    const sleep: SleepRecord = {
      id: 's1',
      date: '2026-12-07',
      bedTime: '23:30',
      wakeTime: '07:30',
      durationMinutes: 480,
      qualityScore: 88,
      feeling: 5,
      source: 'huawei_screenshot',
      createdAt: '2026-12-07T07:35:00Z',
    };

    const plan = generateCircadianPlan({
      date: '2026-12-07',
      sleepRecord: sleep,
      recentRecords: [sleep],
      habits: DEFAULT_HABITS,
      aiConfig: DEFAULT_AI_CONFIG,
    });

    const coffee = plan.items.find((i) => i.category === 'caffeine');
    const tea = plan.items.find((i) => i.category === 'tea');
    const cutoffMin = timeToMinutes(plan.caffeineCutoffTime);

    expect(coffee).toBeDefined();
    expect(tea).toBeDefined();
    expect(timeToMinutes(coffee!.startTime)).toBeGreaterThanOrEqual(timeToMinutes('08:30'));
    expect(timeToMinutes(coffee!.startTime)).toBeLessThanOrEqual(timeToMinutes('09:15'));
    expect(timeToMinutes(tea!.endTime)).toBeLessThanOrEqual(cutoffMin);

    // Ensure no overlapping tasks
    for (let i = 1; i < plan.items.length; i++) {
      expect(timeToMinutes(plan.items[i].startTime)).toBeGreaterThanOrEqual(
        timeToMinutes(plan.items[i - 1].endTime)
      );
    }
  });

  it('keeps overdue caffeine intact and only retimes eligible pending tasks', () => {
    const shortSleep: SleepRecord = {
      id: 's_short',
      date: '2026-12-07',
      bedTime: '01:30',
      wakeTime: '07:10',
      durationMinutes: 340,
      qualityScore: 65,
      feeling: 2,
      source: 'manual',
      createdAt: '2026-12-07T07:15:00Z',
    };

    const insights = analyzeSleepInsights([shortSleep], 7.5);
    expect(insights.recoveryMode).toBe(true);

    const plan = generateCircadianPlan({
      date: '2026-12-07',
      sleepRecord: shortSleep,
      recentRecords: [shortSleep],
      habits: DEFAULT_HABITS,
      aiConfig: DEFAULT_AI_CONFIG,
    });

    const overdue = { startTime: '09:00', endTime: '09:30', durationMinutes: 30 };
    const base = plan.items[0];
    const locked = [
      { ...base, ...overdue, id: 'done', status: 'done' as const, completedAt: '2026-12-07T09:20:00Z' },
      { ...base, ...overdue, id: 'skipped', status: 'skipped' as const },
      { ...base, ...overdue, id: 'in_progress', status: 'in_progress' as const },
      { ...base, ...overdue, id: 'fixed', status: 'pending' as const, isFixed: true },
      { ...base, ...overdue, id: 'caffeine', status: 'pending' as const, isFixed: false, category: 'caffeine' as const },
    ];
    const movable = { ...base, ...overdue, id: 'movable', status: 'pending' as const, isFixed: false, category: 'study' as const };
    const { plan: rescheduled, movedCount } = rescheduleRemainingCircadian(
      { ...plan, items: [...locked, movable] }, timeToMinutes('16:30')
    );

    expect(movedCount).toBe(1);
    expect(rescheduled.items).toHaveLength(locked.length + 1);
    for (const item of locked) {
      expect(rescheduled.items.find((next) => next.id === item.id)).toBe(item);
    }
    expect(rescheduled.items.find((next) => next.id === movable.id)).toEqual({
      ...movable, startTime: '16:35', endTime: '17:05',
    });
  });

  it('builds a tailored, minimal habit set from 3-step onboarding survey', () => {
    const habits = buildHabitsFromSurvey({
      completed: true,
      role: 'worker',
      selectedHabitIds: ['coffee', 'focus', 'exercise'],
      targetBedTime: '23:00',
      usesWatch: true,
    });

    const enabled = habits.filter((h) => h.enabled);
    expect(enabled.some((h) => h.category === 'caffeine')).toBe(true);
    expect(enabled.some((h) => h.category === 'exercise')).toBe(true);
    expect(enabled.some((h) => h.category === 'tea')).toBe(false);
    expect(enabled.some((h) => h.category === 'study')).toBe(false);
    expect(enabled.some((h) => h.title.includes('工作'))).toBe(true);
  });
});

describe('night-owl scheduling', () => {
  const plan = generateCircadianPlan({
    date: '2026-12-07',
    recentRecords: [],
    habits: DEFAULT_HABITS,
    aiConfig: { ...DEFAULT_AI_CONFIG, targetBedTime: '02:00' },
  });
  const task = (id: string, startTime: string, endTime: string, durationMinutes: number): ScheduleItem => ({
    ...plan.items[0], id, title: id, startTime, endTime, durationMinutes, category: 'custom',
    status: 'pending', priority: 2, isFixed: false,
  });

  it('allows wind-down to end after midnight while keeping the bedtime margin', () => {
    const latePlan = generateCircadianPlan({
      date: plan.date,
      recentRecords: [],
      habits: DEFAULT_HABITS,
      aiConfig: { ...DEFAULT_AI_CONFIG, targetBedTime: '01:30' },
    });
    expect(latePlan.caffeineCutoffTime).toBe('17:30');
    expect(latePlan.items.at(-1)?.endTime).toBe('01:20');
  });

  it('reschedules remaining work at 23:10 through midnight in circadian order', () => {
    const late = task('late', '01:00', '01:30', 30);
    const items = [late, task('second', '22:20', '23:00', 40), task('first', '21:00', '21:55', 55)];
    const result = rescheduleRemainingCircadian({ ...plan, items }, toPlanMinutes('23:10'));
    expect(result.movedCount).toBe(2);
    expect(result.plan.items.map(({ startTime, endTime }) => [startTime, endTime])).toEqual([
      ['23:15', '00:10'], ['00:15', '00:55'], ['01:00', '01:30'],
    ]);
    expect(result.plan.items[2]).toBe(late);
  });

  it('keeps a crossing fixed task occupied until its next-day end', () => {
    const fixed = { ...task('fixed', '23:30', '00:30', 60), isFixed: true };
    const items = [fixed, task('overdue', '21:00', '21:30', 30)];
    const result = rescheduleRemainingCircadian({ ...plan, items }, toPlanMinutes('00:15'));
    expect(result.plan.items[0]).toBe(fixed);
    expect(result.plan.items[1].startTime).toBe('00:35');
  });

  it('snoozes 23:50 by 15 minutes to 00:05 and keeps it at the end of the plan', () => {
    const original = task('snoozed', '23:50', '00:20', 30);
    const snoozed = snoozeScheduleItem(original, toPlanMinutes('23:08'), 15, plan.wakeTime);
    expect(snoozed).toMatchObject({ startTime: '00:05', endTime: '00:35', snoozeCount: original.snoozeCount + 1 });
    const earlier = task('earlier', '23:55', '00:00', 5);
    expect(sortScheduleItems([snoozed, earlier], plan.wakeTime)).toEqual([earlier, snoozed]);
  });

  it('caps snoozes before the cutoff without moving starts backwards', () => {
    const original = task('snoozed', '04:40', '04:55', 15);
    const snoozed = snoozeScheduleItem(original, toPlanMinutes('04:40'), 15);
    expect(snoozed).toMatchObject({ startTime: '04:50', endTime: '04:59', durationMinutes: 9 });
    expect(snoozeScheduleItem(snoozed, toPlanMinutes('04:55'), 15)).toBe(snoozed);
  });
});
