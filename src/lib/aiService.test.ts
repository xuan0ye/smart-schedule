import { describe, expect, it } from 'vitest';
import { extractJsonBlock, parseSleepJsonRobust } from './aiService';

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
