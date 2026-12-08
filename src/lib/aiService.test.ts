import { afterEach, describe, expect, it, vi } from 'vitest';
import { extractJsonBlock, generateScheduleWithAI, parseSleepJsonRobust, parseWatchSleepScreenshot, rescheduleWithAI } from './aiService';
import { DEFAULT_AI_CONFIG } from './storage';

describe('AI vision & JSON parser robustness', () => {
  it('strips <think> reasoning tags before extracting JSON', () => {
    const raw = `<think>用户上传了一张睡眠图，里面看到 {测试} 23:40 入睡，07:15 起床。</think>
\`\`\`json
{"bedTime": "23:40", "wakeTime": "07:15", "durationMinutes": 455, "qualityScore": 86}
\`\`\``;
    const parsed = parseSleepJsonRobust(raw);
    expect(parsed.bedTime).toBe('23:40');
    expect(parsed.wakeTime).toBe('07:15');
    expect(parsed.qualityScore).toBe(86);
  });

  it('recovers fields even when JSON is truncated before closing brace', () => {
    const truncated = '{"bedTime": "00:12", "wakeTime": "07:38", "durationMinutes": 446, "qualityScore": 79';
    const parsed = parseSleepJsonRobust(truncated);
    expect(parsed.bedTime).toBe('00:12');
    expect(parsed.wakeTime).toBe('07:38');
    expect(parsed.qualityScore).toBe(79);
  });

  it('throws clear Chinese message instead of raw Unexpected end of JSON input when empty or unclosed think', () => {
    expect(extractJsonBlock('<think>正在思考但被截断了')).toBe('');
    expect(() => parseSleepJsonRobust('<think>正在思考但被截断了')).toThrow(/未返回可识别的睡眠 JSON/);
    expect(() => parseSleepJsonRobust('   ')).toThrow(/返回内容为空/);
  });
});

describe('sleep screenshot dates', () => {
  const config = { ...DEFAULT_AI_CONFIG, visionApiKey: 'test-key' };

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  function mockScreenshot(result: object) {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 7, 12));
    vi.stubGlobal('window', { setTimeout, clearTimeout });
    const request = vi.fn(async (_url: string, _options: RequestInit) => new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify(result) } }],
    })));
    vi.stubGlobal('fetch', request);
    return request;
  }

  it('keeps the wake date and detected duration, and asks for the current year', async () => {
    const request = mockScreenshot({ date: '2026-12-05', bedTime: '23:40', wakeTime: '07:15', durationMinutes: 440 });
    const result = await parseWatchSleepScreenshot('data:image/png;base64,fixture', config);
    expect(result).toMatchObject({ date: '2026-12-05', durationMinutes: 440, qualityScore: undefined });
    expect(String(request.mock.calls[0][1].body)).toContain('使用当前年份 2026');
  });

  it.each(['2026-02-30', '2026-12-08', '12月5日'])('ignores an invalid or future date %s', async (date) => {
    mockScreenshot({ date, bedTime: '23:40', wakeTime: '07:15' });
    expect((await parseWatchSleepScreenshot('data:image/png;base64,fixture', config)).date).toBeUndefined();
  });

  it('does not substitute made-up bed or wake times', async () => {
    mockScreenshot({ date: '2026-12-05', bedTime: '23:40' });
    await expect(parseWatchSleepScreenshot('data:image/png;base64,fixture', config)).rejects.toThrow('未能识别完整');
  });
});

describe('AI circadian schedules', () => {
  const aiConfig = { ...DEFAULT_AI_CONFIG, apiKey: 'test-key', targetBedTime: '02:00' };
  const request = { date: '2026-12-07', recentRecords: [], habits: [], aiConfig };

  afterEach(() => vi.unstubAllGlobals());

  function respondWith(items: Array<Record<string, string>>) {
    vi.stubGlobal('window', { setTimeout, clearTimeout });
    const fetch = vi.fn(async (_url: string, _options: RequestInit) => new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ items }) } }],
    })));
    vi.stubGlobal('fetch', fetch);
    return fetch;
  }

  it('normalizes and sorts midnight-crossing and post-midnight tasks', async () => {
    const fetch = respondWith([
      { title: 'late', startTime: '01:00', endTime: '01:30' },
      { title: 'crossing', startTime: '23:30', endTime: '00:30' },
      { title: 'morning', startTime: '07:30', endTime: '08:00' },
    ]);
    const result = await generateScheduleWithAI(request);
    expect(result.items.map(({ title, durationMinutes }) => [title, durationMinutes])).toEqual([
      ['morning', 30], ['crossing', 60], ['late', 30],
    ]);
    expect(String(fetch.mock.calls[0][1].body)).toContain('00:00–04:59');
  });

  it('accepts an overnight AI reschedule and rejects overlap with a crossing task', async () => {
    respondWith([
      { title: 'move', startTime: '22:00', endTime: '22:30' },
      { title: 'fixed', startTime: '23:30', endTime: '00:30' },
    ]);
    const plan = await generateScheduleWithAI(request);
    plan.items[1].isFixed = true;
    const input = { plan, nowPlanMinutes: 1470, aiConfig };
    const id = plan.items[0].id;
    respondWith([{ id, startTime: '01:00' }]);
    expect((await rescheduleWithAI(input)).items[1]).toMatchObject({ id, startTime: '01:00', endTime: '01:30' });
    respondWith([{ id, startTime: '00:20' }]);
    await expect(rescheduleWithAI({ ...input, nowPlanMinutes: 1388 })).rejects.toThrow('重叠');
  });

  it('sends high-detail tiles for long sleep screenshots and falls back cleanly on strict 400 gateways', async () => {
    const okBody = JSON.stringify({
      choices: [{
        message: {
          content: JSON.stringify({
            date: '2026-12-08',
            bedTime: '05:27',
            wakeTime: '11:39',
            durationMinutes: 354,
            qualityScore: 73,
            deepSleepMinutes: 77,
            awakeCount: 1,
          }),
        },
      }],
    });
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response('{"error":"detail not supported"}', { status: 400 }))
      .mockResolvedValueOnce(new Response(okBody, { status: 200 }));
    vi.stubGlobal('fetch', fetch);

    const parsed = await parseWatchSleepScreenshot(
      ['data:image/jpeg;base64,TILE1', 'data:image/jpeg;base64,TILE2'],
      aiConfig
    );
    expect(parsed).toMatchObject({
      date: '2026-12-08',
      bedTime: '05:27',
      wakeTime: '11:39',
      durationMinutes: 354,
      qualityScore: 73,
      deepSleepMinutes: 77,
      awakeCount: 1,
    });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(String(fetch.mock.calls[0][1].body)).toContain('"detail":"high"');
    expect(String(fetch.mock.calls[0][1].body)).toContain('TILE2');
    expect(String(fetch.mock.calls[1][1].body)).not.toContain('"detail":"high"');
    expect(String(fetch.mock.calls[1][1].body)).not.toContain('TILE2');
  });
});
