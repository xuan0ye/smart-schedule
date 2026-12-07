import { describe, expect, it } from 'vitest';
import {
  analyzeSleepInsights,
  generateCircadianPlan,
  rescheduleRemainingCircadian,
} from './circadian';
import { buildHabitsFromSurvey, DEFAULT_AI_CONFIG, DEFAULT_HABITS } from './storage';
import { computeCaffeineCutoff, computeSleepDurationMinutes, timeToMinutes } from './time';
import type { SleepRecord } from '../types/schedule';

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
