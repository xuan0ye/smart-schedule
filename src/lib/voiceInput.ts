import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { TaskCategory } from '../types/schedule';
import { minutesToTime } from './time';

export type VoiceTask = {
  kind: 'task';
  title: string;
  startTime: string;
  durationMinutes: number;
  category: TaskCategory;
  rawText: string;
  dayOffset?: number;
};

export type VoiceCommand = VoiceTask | { kind: 'water'; ml: number; rawText: string };

const numeral = '[0-9零〇一二两三四五六七八九十百千]+';
const chineseDigits: Record<string, number> = {
  零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9,
};
const places: Record<string, number> = { 十: 10, 百: 100, 千: 1000 };

function readNumber(text: string): number {
  if (/^\d+$/.test(text)) return Number(text);
  let total = 0;
  let units: number | undefined;
  for (const char of text) {
    if (char in places) {
      total += (units ?? 1) * places[char];
      units = undefined;
    } else {
      units = (units ?? 0) * 10 + (chineseDigits[char] ?? Number(char));
    }
  }
  return total + (units ?? 0);
}

const clockPhrase = new RegExp(
  '(凌晨|早上|上午|中午|下午|傍晚|晚上|夜里)?\\s*(?:(\\d{1,2})\\s*:\\s*(\\d{2})(?!\\d)|(' +
    numeral + ')\\s*[点时](?!整?间|[0-9零〇一二两三四五六七八九十百千]*分钟)(?:\\s*(半|一刻|三刻|整|' +
    numeral + '\\s*分?(?!钟)))?)'
);
const durationPhrase = new RegExp(
  '(半\\s*(?:个\\s*)?(?:小时|钟头)|(' + numeral +
    ')\\s*(?:个\\s*)?(?:半\\s*(?:小时|钟头)|(?:小时|钟头)(?:\\s*(半|(' +
    numeral + ')\\s*分(?:钟)?))?)|(' + numeral + ')\\s*(?:分钟|分(?!钟)))'
);
const waterAction = /^(?:我)?(?:今天|刚刚|刚才|刚)?(?:帮我)?(?:记录|记下|记)?(?:我)?(?:刚刚|刚才|刚)?\s*(?:喝(?:了|完了|过了)?\s*|饮水\s*)(.*)$/;
const waterQuantity = new RegExp('^(' + numeral + '(?:\\.\\d+)?)\\s*(毫升|ml|升|l|杯)\\s*(?:的)?\\s*(?:(?:温|白开|开|矿泉|纯净|凉|热|冷|冰)水|水)?(?:了)?$', 'i');

function categorize(title: string): TaskCategory {
  if (/跑步|运动|健身|拉伸|散步|游泳|骑车|瑜伽/.test(title)) return 'exercise';
  if (/组会|论文|实验|科研|数据分析/.test(title)) return 'research';
  if (/背.*单词|学习|复习|备考|上课|写作业|阅读/.test(title)) return 'study';
  if (/午睡|午休|休息|冥想/.test(title)) return 'rest';
  if (/护眼|维生素|抗氧化/.test(title)) return 'wellness';
  if (/吃饭|早餐|午餐|晚餐|吃.*饭/.test(title)) return 'meal';
  return 'custom';
}

export function parseVoiceCommand(text: string, nowMinutes: number): VoiceCommand {
  const rawText = text.trim();
  let title = rawText.normalize('NFKC').replace(/[。！？!?，,、；;]+$/u, '').trim();
  const water = waterAction.exec(title.replace(/\s+/g, ''));
  if (water) {
    const remainder = water[1];
    const quantity = waterQuantity.exec(remainder);
    if (quantity) {
      const amount = /^\d+(?:\.\d+)?$/.test(quantity[1]) ? Number(quantity[1]) : readNumber(quantity[1]);
      const unit = quantity[2].toLowerCase();
      const ml = Math.round(amount * (unit === '杯' ? 250 : unit === '升' || unit === 'l' ? 1000 : 1));
      if (Number.isSafeInteger(ml) && ml > 0) return { kind: 'water', ml, rawText };
    }
    if (/^(?:(?:温|白开|开|矿泉|纯净|凉|热|冷|冰)?水|了)?$/.test(remainder)) {
      return { kind: 'water', ml: 250, rawText };
    }
  }

  const relativeDay = /^(?:帮我(?:安排|添加)?\s*)?(今天|明天|后天|大后天)(?!能|会)/.exec(title);
  const dayOffset = relativeDay?.[1] === '明天' ? 1 : relativeDay?.[1] === '后天' ? 2 :
    relativeDay?.[1] === '大后天' ? 3 : 0;
  if (relativeDay) title = title.slice(relativeDay[0].length).trim();

  const clock = clockPhrase.exec(title);
  let start = dayOffset ? 9 * 60 : Math.min(1439, Math.ceil((Math.max(0, nowMinutes) + 5) / 5) * 5);
  if (clock) {
    const [, period, arabicHour, arabicMinute, spokenHour, spokenMinute = ''] = clock;
    let hour = readNumber(arabicHour ?? spokenHour);
    const minute = arabicMinute !== undefined ? Number(arabicMinute) :
      spokenMinute === '半' ? 30 : spokenMinute === '一刻' ? 15 : spokenMinute === '三刻' ? 45 :
      spokenMinute === '整' ? 0 : readNumber(spokenMinute.replace(/[\s分]/g, ''));
    if (/下午|傍晚|晚上|夜里/.test(period ?? '') && hour >= 1 && hour < 12) hour += 12;
    if (period === '中午' && hour >= 1 && hour < 6) hour += 12;
    if (/凌晨|早上|上午/.test(period ?? '') && hour === 12) hour = 0;
    if (hour < 24 && minute < 60) {
      start = hour * 60 + minute;
      title = title.replace(clock[0], '');
    }
  }

  const duration = durationPhrase.exec(title);
  let durationMinutes = 30;
  if (duration) {
    const [, phrase, hours, extra, extraMinutes, minutes] = duration;
    const parsed = minutes ? readNumber(minutes) : hours ? readNumber(hours) * 60 +
      (extraMinutes ? readNumber(extraMinutes) : phrase.includes('半') || extra === '半' ? 30 : 0) : 30;
    if (parsed > 0) durationMinutes = Math.max(5, Math.min(360, parsed));
    title = title.replace(phrase, '');
  }
  title = title.trim().replace(/^[\s，,、。:：]+|[\s，,、。:：]+$/g, '')
    .replace(/^(?:帮我|请帮我|记得)\s*/, '').trim() || (relativeDay ? '新事项' : rawText || '新事项');

  return {
    kind: 'task', title, startTime: minutesToTime(start), durationMinutes,
    category: categorize(title), rawText, ...(dayOffset ? { dayOffset } : {}),
  };
}

interface VoiceInputPlugin {
  startListening(options: { lang: string }): Promise<unknown>;
  stopListening(): Promise<unknown>;
  cancelListening(): Promise<unknown>;
  addListener(event: 'voiceResult', listener: (result: { text: string; isFinal: boolean }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'voiceError', listener: (result: { message: string }) => void): Promise<PluginListenerHandle>;
}

interface SpeechResult {
  isFinal: boolean;
  0: { transcript: string };
}

interface BrowserRecognition {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<SpeechResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

const NativeVoice = registerPlugin<VoiceInputPlugin>('VoiceInput');

interface VoiceSession {
  stop: () => void;
  cancel: () => void;
}

let activeSession: VoiceSession | undefined;

export function startVoiceInput(callbacks: {
  onPartial: (text: string) => void;
  onFinish: (text: string) => void;
  onError: (message: string) => void;
}): VoiceSession {
  if (activeSession) throw new Error('麦克风正在使用，请稍后重试');
  const android = Capacitor.getPlatform() === 'android';
  const browser = window as Window & {
    SpeechRecognition?: new () => BrowserRecognition;
    webkitSpeechRecognition?: new () => BrowserRecognition;
  };
  const Recognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
  if (!android && !Recognition) throw new Error('当前浏览器不支持语音识别');

  const handles: PluginListenerHandle[] = [];
  let recognition: BrowserRecognition | undefined;
  let latest = '';
  let result: { text: string; error?: string } | undefined;
  let released = false;
  let closed = false;
  let ready = false;
  let nativeRequested = false;
  let timer: number | undefined;

  const cleanup = async () => {
    try {
      if (android && nativeRequested) await NativeVoice.cancelListening();
      if (recognition) {
        recognition.onresult = recognition.onerror = recognition.onend = null;
        recognition.abort();
      }
    } catch {
      // Recognition may already have ended.
    } finally {
      await Promise.allSettled(handles.map((handle) => handle.remove()));
      if (activeSession === session) activeSession = undefined;
    }
  };

  const close = () => {
    closed = true;
    window.clearTimeout(timer);
    void startup.then(cleanup);
  };

  const finish = () => {
    if (closed || !released || !result) return;
    close();
    if (result.error) callbacks.onError(result.error);
    else if (result.text.trim()) callbacks.onFinish(result.text.trim());
    else callbacks.onError('没有听清说话内容，请再试一次');
  };

  const complete = (text: string, error?: string) => {
    if (closed || result) return;
    result = { text, error };
    finish();
  };

  const stopEngine = () => {
    if (closed || !ready || result) return;
    timer = window.setTimeout(() => complete(latest), 3500);
    try {
      if (android) void NativeVoice.stopListening().catch(() => complete(latest));
      else recognition?.stop();
    } catch {
      complete(latest);
    }
  };

  const session: VoiceSession = {
    stop: () => {
      if (closed || released) return;
      released = true;
      if (result) finish();
      else stopEngine();
    },
    cancel: () => { if (!closed) close(); },
  };
  activeSession = session;

  const startup = Promise.resolve().then(async () => {
    if (closed) return;
    if (android) {
      handles.push(await NativeVoice.addListener('voiceResult', ({ text, isFinal }) => {
        if (closed || result) return;
        if (text) {
          latest = text;
          callbacks.onPartial(text);
        }
        if (isFinal) complete(latest);
      }));
      handles.push(await NativeVoice.addListener('voiceError', ({ message }) => {
        complete(latest, latest ? undefined : message);
      }));
      if (closed || released) {
        complete('', '请按住按钮说话');
        return;
      }
      nativeRequested = true;
      await NativeVoice.startListening({ lang: 'zh-CN' });
    } else if (Recognition) {
      recognition = new Recognition();
      recognition.lang = 'zh-CN';
      recognition.interimResults = true;
      recognition.onresult = ({ results }) => {
        latest = Array.from(results, (entry) => entry[0].transcript).join('');
        if (!closed && !result) callbacks.onPartial(latest);
      };
      recognition.onend = () => complete(latest);
      recognition.onerror = ({ error }) => {
        const message = error === 'not-allowed' || error === 'service-not-allowed' ?
          '请允许浏览器使用麦克风' : '语音识别失败，请再试一次';
        complete(latest, latest ? undefined : message);
      };
      recognition.start();
    }
    ready = true;
    if (released) stopEngine();
  }).catch((err: unknown) => complete('', err instanceof Error ? err.message : '无法启动语音识别'));

  return session;
}
