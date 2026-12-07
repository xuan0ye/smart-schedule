import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatMessage } from '../types/schedule';
import {
  clearChatHistory, exportAllData, importAllData, loadChatHistories, loadChatHistory,
  loadSleepRecords, saveChatHistories, saveChatHistory,
} from './storage';

const sleepKey = 'rhythmai_sleep_records_v1';

const chatKey = 'rhythmai_chat_history_v1';
let values: Map<string, string>;

beforeEach(() => {
  values = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('loadSleepRecords', () => {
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

describe('chat history storage', () => {
  const today = '2026-12-08';
  const yesterday = '2026-12-07';
  const user: ChatMessage = {
    id: 'user-1', role: 'user', content: '睡前收尾', createdAt: '2026-12-07T17:15:00Z',
  };
  const reply: ChatMessage = {
    ...user, id: 'assistant-1', role: 'assistant', content: '帮你收尾。', actionsApplied: ['已将 2 项移至明日续做'],
  };

  it('saves messages under the supplied circadian day and replaces only that day on update', () => {
    expect(loadChatHistory(yesterday)).toEqual([]);
    saveChatHistory(yesterday, [user]);
    saveChatHistory(today, [reply]);
    saveChatHistory(yesterday, [user, reply]);
    expect(loadChatHistories()).toEqual({ [today]: [reply], [yesterday]: [user, reply] });
    expect(loadChatHistory(yesterday)).toEqual([user, reply]);

    const undone = { ...reply, content: '已撤销助手上次修改。', actionsApplied: undefined };
    saveChatHistory(yesterday, [user, undone]);
    expect(loadChatHistory(yesterday)).toEqual([user, undone]);
    expect(loadChatHistory(today)).toEqual([reply]);
  });

  it('retains only the last 80 messages when saving a day', () => {
    const messages = Array.from({ length: 85 }, (_, index) => ({ ...user, id: 'message-' + index }));
    saveChatHistory(today, messages);
    expect(loadChatHistory(today)).toEqual(messages.slice(-80));
    expect(JSON.parse(values.get(chatKey)!)[today]).toHaveLength(80);
  });

  it('retains only the newest 14 non-empty days and removes old days from storage', () => {
    const date = (day: number) => '2026-12-' + String(day).padStart(2, '0');
    const dates = Array.from({ length: 17 }, (_, index) => date(index + 1));
    saveChatHistories(Object.fromEntries([...dates, date(18)].map((day) => [day, day === date(18) ? [] : [user]])));
    expect(Object.keys(loadChatHistories())).toEqual(dates.slice(-14).reverse());
    expect(Object.keys(JSON.parse(values.get(chatKey)!))).toHaveLength(14);
    saveChatHistory(date(19), [reply]);
    expect(loadChatHistory(date(4))).toEqual([]);
    expect(loadChatHistory(date(19))).toEqual([reply]);
  });

  it('removes a day when saved empty or cleared explicitly', () => {
    saveChatHistories({ [today]: [user], [yesterday]: [reply] });
    saveChatHistory(today, []);
    expect(cloneStored()).toEqual({ [yesterday]: [reply] });
    clearChatHistory(yesterday);
    clearChatHistory('missing');
    expect(cloneStored()).toEqual({});
    expect(loadChatHistory(yesterday)).toEqual([]);
  });

  function cloneStored() {
    return JSON.parse(values.get(chatKey)!);
  }

  it('filters malformed dates, message lists, and message objects', () => {
    values.set(chatKey, JSON.stringify({
      [today]: [null, { ...reply, actionsApplied: [42] }, { ...user, role: 'system' }, { ...user, id: ' ' },
        { ...user, content: {} }, { ...user, createdAt: 'bad-date' }, user, reply],
      [yesterday]: 'not a list',
      '2026-02-30': [user], '2026-12-9': [user], invalid: [user],
    }));
    expect(loadChatHistories()).toEqual({ [today]: [user, reply] });
    expect(loadChatHistory('__proto__')).toEqual([]);
    saveChatHistory('2026-02-30', [user]);
    expect(loadChatHistory('2026-02-30')).toEqual([]);
    for (const raw of ['not JSON', 'null', '[]', '12']) {
      values.set(chatKey, raw);
      expect(loadChatHistories()).toEqual({});
    }
  });

  it('round-trips histories through backup export and restore', () => {
    const histories = { [today]: [user, reply], [yesterday]: [user] };
    saveChatHistories(histories);
    const backup = exportAllData(false);
    expect(JSON.parse(backup).chatHistories).toEqual(histories);
    clearChatHistory(today);
    clearChatHistory(yesterday);
    expect(importAllData(backup).chatHistories).toEqual(histories);
    expect(loadChatHistories()).toEqual(histories);
  });

  it('preserves history for legacy backups and validates chat data when restoring', () => {
    saveChatHistory(today, [user]);
    importAllData(JSON.stringify({ version: 1 }));
    importAllData(JSON.stringify({ chatHistories: [] }));
    expect(loadChatHistory(today)).toEqual([user]);
    importAllData(JSON.stringify({ chatHistories: { [yesterday]: [reply, null], '2026-02-30': [reply] } }));
    expect(loadChatHistories()).toEqual({ [yesterday]: [reply] });
    importAllData(JSON.stringify({ chatHistories: {} }));
    expect(loadChatHistories()).toEqual({});
  });
});
