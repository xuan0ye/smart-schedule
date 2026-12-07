import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_AI_CONFIG } from './storage';
import {
  canTranscribeAudio, clearSystemSpeechBlocked, getMicStatus, isSystemSpeechBlocked,
  markSystemSpeechBlocked, parseVoiceCommand, startVoiceInput,
} from './voiceInput';

const { getPlatform, nativeVoice } = vi.hoisted(() => ({
  getPlatform: vi.fn(() => 'web'),
  nativeVoice: {
    addListener: vi.fn(),
    cancelListening: vi.fn(),
    getMicStatus: vi.fn(),
    startListening: vi.fn(),
  },
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform },
  registerPlugin: () => nativeVoice,
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe('parseVoiceCommand', () => {
  it.each([
    ['喝了300毫升水', 300],
    ['喝水', 250],
    ['刚喝了一杯水', 250],
    ['记录我刚喝了三百毫升温水。', 300],
    ['喝了０.５升水', 500],
  ])('logs %s as %i ml', (text, ml) => {
    expect(parseVoiceCommand(text, 600)).toEqual({ kind: 'water', ml, rawText: text });
  });

  it.each([
    ['下午三点半开组会一个小时', '15:30', '开组会', 60, 'research'],
    ['晚上8点去跑步30分钟', '20:00', '去跑步', 30, 'exercise'],
    ['15:30 交论文', '15:30', '交论文', 30, 'research'],
    ['背半小时单词', '10:05', '背单词', 30, 'study'],
    ['上午九点一刻复习一小时二十分钟', '09:15', '复习', 80, 'study'],
    ['晚上差点忘了写报告', '10:05', '晚上差点忘了写报告', 30, 'custom'],
    ['十五点三十分散步一个半小时', '15:30', '散步', 90, 'exercise'],
    ['下午三点喝水', '15:00', '喝水', 30, 'custom'],
    ['喝茶', '10:05', '喝茶', 30, 'custom'],
    ['取快递', '10:05', '取快递', 30, 'custom'],
  ])('parses %s', (text, startTime, title, durationMinutes, category) => {
    expect(parseVoiceCommand(text, 600)).toEqual({
      kind: 'task', title, startTime, durationMinutes, category, rawText: text,
    });
  });

  it('resolves relative dates without writing into today', () => {
    expect(parseVoiceCommand('明天15:30 交论文', 600)).toMatchObject({
      kind: 'task', dayOffset: 1, title: '交论文', startTime: '15:30',
    });
    expect(parseVoiceCommand('明天', 600)).toMatchObject({
      kind: 'task', dayOffset: 1, title: '新事项', startTime: '09:00',
    });
  });

  it('keeps a usable title when the utterance has only a clock time', () => {
    expect(parseVoiceCommand('15:30', 600)).toMatchObject({
      title: '15:30', startTime: '15:30', durationMinutes: 30, category: 'custom',
    });
  });
});

describe('Android voice input', () => {
  it('reports app permission independently of speech service availability', async () => {
    getPlatform.mockReturnValue('android');
    nativeVoice.getMicStatus.mockResolvedValue({ permissionGranted: true, speechServiceAvailable: false });

    await expect(getMicStatus()).resolves.toEqual({ permissionGranted: true, speechServiceAvailable: false });
  });

  it('forwards structured service rejection after releasing the hold', async () => {
    getPlatform.mockReturnValue('android');
    vi.stubGlobal('window', { clearTimeout });
    const remove = vi.fn().mockResolvedValue(undefined);
    const payload = {
      code: 9,
      message: '系统后台语音服务未向第三方开放（本应用麦克风权限已开启）',
      serviceRejected: true,
      permissionGranted: true,
    };
    nativeVoice.addListener.mockImplementation(async (name, listener) => {
      if (name === 'voiceError') nativeVoice.startListening.mockImplementation(async () => listener(payload));
      return { remove };
    });
    nativeVoice.cancelListening.mockResolvedValue(undefined);
    const onError = vi.fn();
    const onFinish = vi.fn();
    const session = startVoiceInput({ onPartial: vi.fn(), onFinish, onError });

    await vi.waitFor(() => expect(nativeVoice.startListening).toHaveBeenCalledOnce());
    expect(onError).not.toHaveBeenCalled();
    session.stop();

    expect(onError).toHaveBeenCalledExactlyOnceWith(payload.message, {
      serviceRejected: true,
      permissionGranted: true,
    });
    expect(onFinish).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(remove).toHaveBeenCalledTimes(2));
  });
});

describe('system speech block', () => {
  it('persists the flag and removes it when cleared', async () => {
    const entries = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => entries.set(key, value),
      removeItem: (key: string) => entries.delete(key),
    });

    expect(isSystemSpeechBlocked()).toBe(false);
    markSystemSpeechBlocked();
    expect(entries.get('rhythmai_sys_speech_blocked')).toBe('true');
    vi.resetModules();
    expect((await import('./voiceInput')).isSystemSpeechBlocked()).toBe(true);
    clearSystemSpeechBlocked();
    expect(isSystemSpeechBlocked()).toBe(false);
  });

  it('handles unavailable storage', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(() => markSystemSpeechBlocked()).not.toThrow();
    expect(isSystemSpeechBlocked()).toBe(false);
    expect(() => clearSystemSpeechBlocked()).not.toThrow();
  });
});

describe('canTranscribeAudio', () => {
  const config = { ...DEFAULT_AI_CONFIG, model: 'text-only', apiKey: 'main-key' };

  it.each(['GEMINI-2.5-flash', 'qwen-omni', 'gpt-audio'])('supports the %s audio chat model', (model) => {
    expect(canTranscribeAudio({ ...config, model })).toBe(true);
    expect(canTranscribeAudio({ ...config, model, apiKey: ' ' })).toBe(false);
  });

  it('rejects a text-only model and ignores a blank audio model', () => {
    expect(canTranscribeAudio({ ...config, audioModel: ' ' })).toBe(false);
  });

  it('accepts any explicit transcription model with a usable key', () => {
    const audio = { ...config, audioModel: 'FunAudioLLM/SenseVoiceSmall' };
    expect(canTranscribeAudio(audio)).toBe(true);
    expect(canTranscribeAudio({ ...audio, audioBaseUrl: 'https://api.siliconflow.cn/v1' })).toBe(false);
    expect(canTranscribeAudio({ ...audio, apiKey: '', audioBaseUrl: 'https://api.siliconflow.cn/v1', audioApiKey: 'speech-key' })).toBe(true);
    expect(canTranscribeAudio({ ...audio, apiKey: '' })).toBe(false);
  });
});
