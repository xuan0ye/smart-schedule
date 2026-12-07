import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSleepRecords } from './storage';

const sleepKey = 'rhythmai_sleep_records_v1';

describe('loadSleepRecords', () => {
  let values: Map<string, string>;

  beforeEach(() => {
    values = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('returns no records on a fresh install', () => {
    expect(loadSleepRecords()).toEqual([]);
    expect(values.has(sleepKey)).toBe(false);
  });

  it('removes fake legacy records from memory and storage while retaining real ones', () => {
    const actual = { id: 'sleep_actual', date: '2026-12-04' };
    const placeholder = {
      id: 'quick_today', date: '2026-12-05', bedTime: '23:30', wakeTime: '07:25',
      durationMinutes: 475, qualityScore: 82, feeling: 4, source: 'manual',
    };
    const edited = { ...placeholder, date: '2026-12-06', note: '用户记录' };
    values.set(sleepKey, JSON.stringify([{ id: 'seed_sleep_example' }, placeholder, edited, actual]));
    expect(loadSleepRecords()).toEqual([edited, actual]);
    expect(JSON.parse(values.get(sleepKey)!)).toEqual([edited, actual]);
  });
});
