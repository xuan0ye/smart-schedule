import { describe, expect, it } from 'vitest';
import {
  analyzeSleepInsights,
  carryUnfinishedToTomorrow,
  getDefaultCarryoverIds,
  generateCircadianPlan,
  rescheduleRemainingCircadian,
  snoozeScheduleItem,
} from './circadian';
import { buildHabitsFromSurvey, DEFAULT_AI_CONFIG, DEFAULT_HABITS } from './storage';
import { computeCaffeineCutoff, computeSleepDurationMinutes, sortScheduleItems, timeToMinutes, toPlanMinutes } from './time';
import type { DayPlan, ScheduleItem, SleepRecord } from '../types/schedule';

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

describe('bedtime carryover', () => {
  const timestamp = '2026-12-07T15:30:00Z';
  const task = (id: string, props: Partial<ScheduleItem> = {}): ScheduleItem => ({
    id, title: id, category: 'study', startTime: '21:00', endTime: '21:30', durationMinutes: 30,
    status: 'pending', priority: 2, energyTag: 'medium', reason: '继续阅读',
    snoozeCount: 0, reminderFollowUpMin: 10, ...props,
  });
  const plan = (items: ScheduleItem[], props: Partial<DayPlan> = {}): DayPlan => ({
    date: '2026-12-07', items, wakeTime: '07:30', targetBedTime: '23:00', caffeineCutoffTime: '15:00',
    energySummary: '', aiSummary: '', generatedBy: 'circadian', updatedAt: 'original', ...props,
  });
  const carry = (todayPlan: DayPlan, tomorrowPlan: DayPlan, carryIds: string[], skipRemainingUnfinished = false) =>
    carryUnfinishedToTomorrow({ todayPlan, tomorrowPlan, carryIds, skipRemainingUnfinished, timestamp });

  it('excludes duplicate daily habits by normalized title or habit ID and selects substantive work', () => {
    const habits = [
      task('hydration', { category: 'routine', title: 'Ｗａｔｅｒ　 break ' }),
      task('coffee', { category: 'caffeine', habitId: 'habit-coffee' }),
      task('tea', { category: 'tea' }), task('lunch', { category: 'meal' }), task('rest', { category: 'rest' }),
    ];
    const substantive = (['research', 'study', 'exercise', 'wellness', 'custom'] as const)
      .map((category) => task(category, { category, status: 'in_progress' }));
    const nonDuplicate = task('dinner', { category: 'meal' });
    const today = plan([...habits, ...substantive, nonDuplicate, task('done', { status: 'done' }),
      task('skipped', { status: 'skipped' })]);
    const tomorrow = plan([
      ...habits.map((item) => ({ ...item, title: item.id === 'hydration' ? 'water break' : item.id === 'coffee' ? '美式' : item.title })),
      ...substantive, task('dinner', { category: 'custom' }),
    ]);
    expect(getDefaultCarryoverIds(today, tomorrow)).toEqual([...substantive, nonDuplicate].map((item) => item.id));
    expect(getDefaultCarryoverIds(today)).toEqual([...habits, ...substantive, nonDuplicate].map((item) => item.id));
  });

  it('copies tasks in circadian order into the first slots with a five-minute buffer', () => {
    const late = task('late', { status: 'in_progress', startTime: '01:00', endTime: '01:30' });
    const early = task('early', { isFixed: true, snoozeCount: 3, completedAt: timestamp });
    const today = plan([late, early, task('untouched')]);
    const meeting = task('meeting', { startTime: '09:00', endTime: '09:37', durationMinutes: 37, isFixed: true });
    const tomorrow = plan([meeting], { wakeTime: '08:15' });
    const result = carry(today, tomorrow, [late.id, early.id, early.id, 'missing']);
    expect(result).toMatchObject({ carriedCount: 2, skippedCount: 0 });
    expect(result.todayPlan.updatedAt).toBe(timestamp);
    expect(result.tomorrowPlan.updatedAt).toBe(timestamp);
    expect(result.todayPlan.items.map((item) => item.status)).toEqual(['skipped', 'skipped', 'pending']);
    expect(result.todayPlan.items[1].reason).toBe('继续阅读（已移至明日续做）');
    expect(result.tomorrowPlan.items).toMatchObject([
      meeting, { title: early.title, startTime: '09:42', endTime: '10:12', status: 'pending',
        reason: '昨日续做 · 继续阅读', snoozeCount: 0, isFixed: false, completedAt: undefined },
      { title: late.title, startTime: '10:17', endTime: '10:47', status: 'pending' },
    ]);
    expect(result.tomorrowPlan.items[1].id).toMatch(/^task_/);
    expect(result.tomorrowPlan.items[1].id).not.toBe(early.id);
    expect(result.tomorrowPlan.items[0]).toBe(meeting);
    expect(today.items[1].status).toBe('pending');
    expect(tomorrow.items).toEqual([meeting]);
  });

  it('deduplicates exact titles across attempts and applies each reason marker once', () => {
    const today = plan([
      task('first', { title: '写作', reason: '昨日续做 · 写草稿（已移至明日续做）' }),
      task('second', { title: '写作' }),
    ]);
    const first = carry(today, plan([]), ['first', 'second']);
    expect(first.carriedCount).toBe(1);
    expect(first.todayPlan.items[0].reason).toBe(today.items[0].reason);
    expect(first.tomorrowPlan.items[0].reason).toBe('昨日续做 · 写草稿');
    expect(carry(first.todayPlan, first.tomorrowPlan, ['first', 'second'])).toEqual({ ...first, carriedCount: 0 });
    const retry = carry(today, first.tomorrowPlan, ['second']);
    expect(retry.carriedCount).toBe(0);
    expect(retry.tomorrowPlan).toBe(first.tomorrowPlan);
    expect(retry.todayPlan.items[1].status).toBe('skipped');
  });

  it('skips only the other unfinished items on request and leaves tomorrow alone for skip-only', () => {
    const today = plan([task('pending'), task('progress', { status: 'in_progress' }),
      task('done', { status: 'done' }), task('skipped', { status: 'skipped' })]);
    const tomorrow = plan([]);
    const noop = carry(today, tomorrow, []);
    expect(noop.todayPlan).toBe(today);
    expect(noop.tomorrowPlan).toBe(tomorrow);
    const result = carry(today, tomorrow, [], true);
    expect(result.skippedCount).toBe(2);
    expect(result.tomorrowPlan).toBe(tomorrow);
    expect(result.todayPlan.items.map((item) => item.status)).toEqual(['skipped', 'skipped', 'done', 'skipped']);
    expect(result.todayPlan.items[1].reason).toBe(today.items[1].reason);
    expect(result.todayPlan.items[2]).toBe(today.items[2]);
    expect(carry(today, tomorrow, ['progress', 'done'], true)).toMatchObject({ carriedCount: 1, skippedCount: 1 });
  });

  it('uses a free morning slot before falling back to an occupied slot', () => {
    const result = carry(plan([task('read')]), plan([task('booked', { startTime: '09:00', endTime: '22:50' })]), ['read']);
    expect(result.tomorrowPlan.items[0]).toMatchObject({ title: 'read', startTime: '08:25', endTime: '08:55' });
  });

  it('bounds crowded fallback and oversized tasks by the day end', () => {
    const booked = task('booked', { startTime: '08:00', endTime: '09:15' });
    const tomorrow = plan([booked], { wakeTime: '08:00', targetBedTime: '09:20' });
    expect(carry(plan([task('read')]), tomorrow, ['read']).tomorrowPlan.items.find((item) => item.title === 'read'))
      .toMatchObject({ startTime: '08:40', endTime: '09:10', durationMinutes: 30 });
    expect(carry(plan([task('read', { durationMinutes: 120 })]), tomorrow, ['read']).tomorrowPlan.items.find((item) => item.title === 'read'))
      .toMatchObject({ startTime: '08:00', endTime: '09:10', durationMinutes: 70 });
  });

  it('finds available after-midnight time before a post-midnight bedtime', () => {
    const tomorrow = plan([task('booked', { startTime: '07:30', endTime: '00:05' })], { targetBedTime: '01:00' });
    expect(carry(plan([task('read')]), tomorrow, ['read']).tomorrowPlan.items[1])
      .toMatchObject({ startTime: '00:10', endTime: '00:40' });
  });
});
