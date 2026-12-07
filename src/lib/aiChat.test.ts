import { afterEach, describe, expect, it, vi } from 'vitest';
import { chatWithAssistant, parseAssistantReply } from './aiChat';
import { applyAssistantActions, undoAssistantBedtimeConfig, undoAssistantPlan } from './assistantActions';
import { DEFAULT_AI_CONFIG } from './storage';
import { AUDIO_UNSUPPORTED_BY_TEXT_MODEL, transcribeAudioWithAI } from './voiceInput';
import type { DayPlan } from '../types/schedule';

const config = {
  ...DEFAULT_AI_CONFIG, baseUrl: 'https://ai.example.test/v1/', apiKey: 'test-key', model: 'deepseek-flash',
};

const completion = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }] }));

afterEach(() => vi.unstubAllGlobals());

describe('chatWithAssistant', () => {
  it('removes thinking, parses fenced JSON, and preserves post-midnight actions', async () => {
    const actions = [
      { type: 'add_task', title: '改论文', startTime: '01:00', durationMinutes: 30 },
      { type: 'add_water', ml: 250 },
      { type: 'complete_task', taskId: 'reading' },
      { type: 'snooze_task', titleMatch: '组会', deltaMinutes: 20 },
    ];
    const reply = '我来安排一下。';
    const fence = String.fromCharCode(96).repeat(3);
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => completion(
      '<think>{"reply":"内部推理","actions":[]}</think>\n' + fence + 'json\n' +
      JSON.stringify({ reply, actions }) + '\n' + fence,
    ));
    vi.stubGlobal('fetch', fetch);

    const plan = {
      date: '2026-12-07', wakeTime: '07:30', targetBedTime: '02:00', caffeineCutoffTime: '17:00',
      items: [{ id: 'reading', title: '阅读', status: 'pending' }],
    } as DayPlan;
    await expect(chatWithAssistant({
      aiConfig: config, userMessage: '请调整这些事项', history: [], plan, nowTime: '21:00',
    })).resolves.toEqual({ reply, actions });

    expect(fetch.mock.calls[0][0]).toBe('https://ai.example.test/v1/chat/completions');
    const body = JSON.parse(String(fetch.mock.calls[0][1].body));
    expect(body.model).toBe('deepseek-flash');
    expect(body.messages[0].content).toContain('00:00–04:59');
    expect(body.messages[0].content).toContain('set_target_bedtime: targetBedTime');
    expect(body.messages[0].content).toContain('"caffeineCutoffTime":"17:00"');
    expect(body.messages[0].content).toContain('"id":"reading"');
  });

  it('uses model prose as a reply without taking actions', () => {
    expect(parseAssistantReply('<think>略</think>今晚可以换成无咖啡因饮品。')).toEqual({
      reply: '今晚可以换成无咖啡因饮品。', actions: [],
    });
  });

  it('drops invalid actions even when other actions in the same reply are valid', () => {
    expect(parseAssistantReply(JSON.stringify({
      reply: '我来处理。', actions: [
        { type: 'delete_task' }, { type: 'snooze_task', taskId: 'x', deltaMinutes: -1 },
        { type: 'add_task', startTime: '25:00', title: '错时间' }, { type: 'add_water', ml: 200 },
      ],
    }))).toMatchObject({ actions: [{ type: 'add_water', ml: 200 }] });
  });

  it('accepts only valid HH:mm values for bedtime actions', () => {
    const actions = ['01:30', '1:30', '24:00', '02:60'].map((targetBedTime) => ({
      type: 'set_target_bedtime', targetBedTime,
    }));
    expect(parseAssistantReply(JSON.stringify({ reply: '我来调整。', actions }))).toEqual({
      reply: '我来调整。\n部分操作缺少有效信息，未执行。',
      actions: [{ type: 'set_target_bedtime', targetBedTime: '01:30' }],
    });
  });

  it.each([
    ['把计划入睡改成1点半', '01:30'],
    ['今晚计划01:00睡', '01:00'],
    ['把计划入睡改成晚上十一点半', '23:30'],
  ])('sets bedtime from an explicit local request: %s', async (userMessage, targetBedTime) => {
    await expect(chatWithAssistant({
      aiConfig: { ...config, apiKey: '' }, userMessage, history: [], nowTime: '21:00',
    })).resolves.toMatchObject({ actions: [{ type: 'set_target_bedtime', targetBedTime }] });
  });

  it.each(['今晚计划01:00睡吗？', '把计划入睡改成25:00', '把计划入睡改成1点半或2点'])(
    'leaves bedtime unchanged for an invalid or ambiguous request: %s',
    async (userMessage) => {
      await expect(chatWithAssistant({
        aiConfig: { ...config, apiKey: '' }, userMessage, history: [], nowTime: '21:00',
      })).resolves.toMatchObject({ actions: [] });
    },
  );

  it('only runs simple explicit local requests without an API key', async () => {
    const send = (userMessage: string) => chatWithAssistant({
      aiConfig: { ...config, apiKey: '' }, userMessage, history: [], nowTime: '21:00',
    });
    await expect(send('我现在还能喝咖啡或茶吗？')).resolves.toMatchObject({ actions: [] });
    await expect(send('刚喝了一杯水，帮我记一下')).resolves.toMatchObject({
      actions: [{ type: 'add_water', ml: 250 }],
    });
    await expect(send('帮我今晚凌晨1点加个改论文')).resolves.toMatchObject({
      actions: [{ type: 'add_task', title: '改论文', startTime: '01:00' }],
    });
  });
});

describe('assistant actions', () => {
  it('applies and undoes bedtime and its caffeine cutoff, retaining later task edits', () => {
    const plan: DayPlan = {
      date: '2026-12-07', wakeTime: '07:30', targetBedTime: '23:30', caffeineCutoffTime: '16:00',
      generatedBy: 'circadian', aiSummary: '', energySummary: '', updatedAt: '',
      items: [{
        id: 'read', title: '阅读', category: 'study', startTime: '22:00', endTime: '22:30',
        durationMinutes: 30, status: 'pending', priority: 2, energyTag: 'medium', reason: '',
        reminderFollowUpMin: 10, snoozeCount: 0,
      }],
    };
    const result = applyAssistantActions(
      [{ type: 'set_target_bedtime', targetBedTime: '01:30' }],
      plan, 23 * 60, '2026-12-07T15:00:00Z', 7.5,
    );
    const after = result.plan!;
    expect(result.targetBedTime).toBe('01:30');
    expect(result.applied).toEqual(['已调整计划入睡为 次日 01:30']);
    expect(after).toMatchObject({ targetBedTime: '01:30', caffeineCutoffTime: '18:00' });
    expect(after.items).toBe(plan.items);
    expect(undoAssistantPlan(after, plan, after)).toBe(plan);

    const laterEdit = { ...after, items: [{ ...after.items[0], status: 'done' as const }] };
    expect(undoAssistantPlan(laterEdit, plan, after)).toMatchObject({
      targetBedTime: '23:30', caffeineCutoffTime: '16:00', items: laterEdit.items,
    });
    const laterBedtime = { ...laterEdit, targetBedTime: '02:30', caffeineCutoffTime: '19:00' };
    expect(undoAssistantPlan(laterBedtime, plan, after)).toBe(laterBedtime);
    expect(undoAssistantPlan(after, plan, after, false)).toBe(after);
  });

  it('restores the default bedtime and respects subsequent configuration changes', () => {
    const before = { ...config, targetBedTime: '00:00' };
    const after = { ...before, targetBedTime: '01:30', model: 'new-model' };
    expect(undoAssistantBedtimeConfig(after, before, '01:30')).toEqual({ ...after, targetBedTime: '00:00' });
    expect(undoAssistantBedtimeConfig({ ...after, targetBedTime: '02:00' }, before, '01:30')).toBeUndefined();
    expect(undoAssistantBedtimeConfig({ ...after, caffeineCutoffHoursBeforeBed: 7 }, before, '01:30')).toBeUndefined();
  });

  it('sorts added post-midnight tasks, logs water, and preserves a later task edit during undo', () => {
    const plan: DayPlan = {
      date: '2026-12-07', wakeTime: '07:30', targetBedTime: '02:00', caffeineCutoffTime: '17:00',
      generatedBy: 'circadian', aiSummary: '', energySummary: '', updatedAt: '',
      items: [{
        id: 'reading', title: '阅读', status: 'pending', category: 'study', startTime: '22:00', endTime: '22:30',
        durationMinutes: 30, energyTag: 'medium', priority: 2, reason: '', reminderFollowUpMin: 10, snoozeCount: 0,
      }],
    };
    const result = applyAssistantActions([
      { type: 'add_task', title: '改论文', startTime: '01:00' },
      { type: 'add_water', ml: 250 },
    ], plan, 21 * 60, '2026-12-07T13:00:00Z');
    expect(result.waterMl).toBe(250);
    expect(result.plan?.items.map((item) => item.startTime)).toEqual(['22:00', '01:00']);
    expect(result.applied).toContain('已添加 次日 01:00 改论文');
    const after = result.plan!;
    const edited = { ...after.items[0], title: '阅读论文' };
    expect(undoAssistantPlan({ ...after, items: [edited, after.items[1]] }, plan, after).items).toEqual([edited]);
  });
});

describe('transcribeAudioWithAI', () => {
  const audio = { base64: 'AAEC', mimeType: 'audio/mp4' };

  it('uses the explicit Whisper model and sends the audio as multipart form data', async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response('{"text":"喝了一杯水"}'));
    vi.stubGlobal('fetch', fetch);
    await expect(transcribeAudioWithAI(audio, {
      ...config, model: 'gemini-test', audioModel: 'whisper-1',
      audioBaseUrl: 'https://speech.example.test/v1/chat/completions', audioApiKey: 'speech-key',
    })).resolves.toBe('喝了一杯水');
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://speech.example.test/v1/audio/transcriptions');
    expect(init.headers).toEqual({ Authorization: 'Bearer speech-key' });
    const form = init.body as FormData;
    expect(form.get('model')).toBe('whisper-1');
    expect(form.get('language')).toBe('zh');
    expect(form.get('file')).toMatchObject({ name: 'voice_note.m4a', type: 'audio/mp4', size: 3 });
  });

  it('uses input_audio in a Gemini-compatible chat request', async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => completion('今晚改论文'));
    vi.stubGlobal('fetch', fetch);
    await expect(transcribeAudioWithAI(audio, { ...config, model: 'gemini-test' })).resolves.toBe('今晚改论文');
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://ai.example.test/v1/chat/completions');
    expect(JSON.parse(String(init.body)).messages[0].content).toContainEqual({
      type: 'input_audio', input_audio: { data: audio.base64, format: 'mp4' },
    });
  });

  it('returns an actionable error for text-only models without sending any audio', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(transcribeAudioWithAI(audio, config)).rejects.toMatchObject({
      code: AUDIO_UNSUPPORTED_BY_TEXT_MODEL,
      message: expect.stringContaining('输入法麦克风'),
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});
