import { afterEach, describe, expect, it, vi } from 'vitest';
import { extractJsonBlock, parseSleepJsonRobust, parseWatchSleepScreenshot } from './aiService';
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
