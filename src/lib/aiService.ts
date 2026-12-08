import type {
  AIConfig,
  DayPlan,
  EnergyLevel,
  HabitTemplate,
  ParsedSleepResult,
  ScheduleItem,
  SleepRecord,
  TaskCategory,
} from '../types/schedule';
import { canRescheduleItem } from './circadian';
import {
  computeCaffeineCutoff,
  computeSleepDurationMinutes,
  getCircadianDayCutoffMinutes,
  getCurrentTimeStr,
  getPlanDayEndMinutes,
  getTodayDateStr,
  isCalendarDate,
  minutesToTime,
  sortScheduleItems,
  toPlanMinutes,
  toPlanRange,
  uid,
} from './time';

const VALID_CLOCK = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

const VALID_CATEGORIES: TaskCategory[] = [
  'caffeine',
  'tea',
  'wellness',
  'research',
  'study',
  'exercise',
  'meal',
  'rest',
  'routine',
  'custom',
];

export function stripThinking(rawText: string): string {
  return rawText
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/gi, '')
    .trim();
}

export function extractJsonBlock(rawText: string): string {
  const cleaned = stripThinking(rawText);
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) return fenced[1].trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return cleaned.slice(firstBrace, lastBrace + 1);
  }
  if (firstBrace !== -1) {
    return cleaned.slice(firstBrace);
  }
  return cleaned;
}

export function parseSleepJsonRobust(rawText: string): Partial<ParsedSleepResult> {
  const candidate = extractJsonBlock(rawText);
  if (candidate) {
    try {
      return JSON.parse(candidate) as Partial<ParsedSleepResult>;
    } catch {
      // Try repairing slightly truncated JSON (missing closing brace)
      const repaired = candidate.replace(/,\s*$/, '') + '}';
      try {
        return JSON.parse(repaired) as Partial<ParsedSleepResult>;
      } catch {
        // Fall through to regex field extraction
      }
    }
  }

  // Regex fallback if model returned prose or truncated JSON
  const bedMatch = rawText.match(/"?bedTime"?\s*[:：]\s*"?(\d{1,2}:\d{2})"?/i);
  const wakeMatch = rawText.match(/"?wakeTime"?\s*[:：]\s*"?(\d{1,2}:\d{2})"?/i);
  const durMatch = rawText.match(/"?durationMinutes"?\s*[:：]\s*(\d{2,3})/i);
  const dateMatch = rawText.match(/"?date"?\s*[:：]\s*"?(\d{4}-\d{2}-\d{2})/i);
  const scoreMatch = rawText.match(/"?qualityScore"?\s*[:：]\s*(\d{1,3})/i);
  const deepMatch = rawText.match(/"?deepSleepMinutes"?\s*[:：]\s*(\d{1,3})/i);
  const summaryMatch = rawText.match(/"?summary"?\s*[:：]\s*"([^"]+)"/i);

  if (bedMatch || wakeMatch) {
    return {
      date: dateMatch?.[1],
      bedTime: bedMatch?.[1],
      wakeTime: wakeMatch?.[1],
      durationMinutes: durMatch ? Number.parseInt(durMatch[1], 10) : undefined,
      qualityScore: scoreMatch ? Number.parseInt(scoreMatch[1], 10) : undefined,
      deepSleepMinutes: deepMatch ? Number.parseInt(deepMatch[1], 10) : undefined,
      summary: summaryMatch?.[1],
    };
  }

  const preview = rawText.replace(/\s+/g, ' ').trim().slice(0, 140);
  throw new Error(
    preview
      ? `模型未返回可识别的睡眠 JSON（返回内容：${preview}）`
      : '模型返回内容为空（可能思考字数超限或接口超时），请重试或切换非思考型视觉模型'
  );
}

function normalizeHHMM(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const match = val.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return fallback;
  const h = Math.min(23, Math.max(0, Number.parseInt(match[1], 10)));
  const m = Math.min(59, Math.max(0, Number.parseInt(match[2], 10)));
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function normalizeCategory(val: unknown): TaskCategory {
  if (typeof val === 'string' && VALID_CATEGORIES.includes(val as TaskCategory)) {
    return val as TaskCategory;
  }
  return 'custom';
}

function normalizeEnergy(val: unknown): EnergyLevel {
  if (val === 'high' || val === 'medium' || val === 'low') return val;
  return 'medium';
}

export async function callOpenAICompatible(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: unknown[];
  temperature?: number;
  maxTokens?: number;
  allowReasoningFallback?: boolean;
}): Promise<string> {
  if (!params.apiKey.trim()) {
    throw new Error('请先在「设置」中填入大模型 API Key');
  }
  const normalizedBase = params.baseUrl.trim().replace(/\/+$/, '');
  const endpoint = normalizedBase.endsWith('/chat/completions')
    ? normalizedBase
    : `${normalizedBase}/chat/completions`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 55000);

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: params.model.trim(),
        messages: params.messages,
        temperature: params.temperature ?? 0.3,
        max_tokens: params.maxTokens ?? 4096,
      }),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('模型请求超时（超过 55 秒），请检查网络或更换响应更快的模型');
    }
    throw new Error(`网络请求失败：${err instanceof Error ? err.message : '无法连接接口'}`);
  } finally {
    clearTimeout(timeoutId);
  }

  const rawBody = await response.text().catch(() => '');

  if (!response.ok) {
    throw new Error(`接口返回 ${response.status}（模型 ${params.model.trim()}）：${rawBody.slice(0, 260) || response.statusText}`);
  }

  if (!rawBody.trim()) {
    throw new Error(`接口返回空响应（模型 ${params.model.trim()}），请稍后重试`);
  }

  let data: {
    choices?: Array<{
      finish_reason?: string;
      message?: {
        content?: string | Array<{ text?: string }>;
        reasoning_content?: string;
      };
    }>;
  };
  try {
    data = JSON.parse(rawBody);
  } catch {
    throw new Error(`接口返回的不是合法 JSON：${rawBody.slice(0, 160)}`);
  }

  const choice = data.choices?.[0];
  const content = choice?.message?.content;
  if (typeof content === 'string' && content.trim()) return content;
  if (Array.isArray(content)) {
    const joined = content.map((part) => part.text || '').join('\n').trim();
    if (joined) return joined;
  }
  if (params.allowReasoningFallback !== false && typeof choice?.message?.reasoning_content === 'string' && choice.message.reasoning_content.trim()) {
    return choice.message.reasoning_content;
  }
  throw new Error(
    `模型（${params.model.trim()}）返回内容为空${choice?.finish_reason ? `（finish_reason=${choice.finish_reason}）` : ''}，请检查模型名或重试`
  );
}

export async function testAIConnection(config: AIConfig): Promise<string> {
  const reply = await callOpenAICompatible({
    baseUrl: config.baseUrl,
    apiKey: config.apiKey,
    model: config.model,
    messages: [
      { role: 'system', content: '你是一个简洁的测试助手。' },
      { role: 'user', content: '请只回复“连接成功”四个字。' },
    ],
    temperature: 0,
    maxTokens: 256,
  });
  return reply.replace(/<think>[\s\S]*?<\/think>/gi, '').trim().slice(0, 40) || '连接成功';
}

function createValidTestPngDataUrl(): string {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#1F7A68';
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('OK', 32, 34);
      return canvas.toDataURL('image/png');
    }
  }
  // Standard valid 1x1 PNG fallback for non-DOM test environments
  return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
}

export async function testVisionConnection(config: AIConfig): Promise<string> {
  const visionBaseUrl = (config.visionBaseUrl?.trim() || config.baseUrl).trim();
  const visionApiKey = (config.visionApiKey?.trim() || config.apiKey).trim();
  const visionModel = (config.visionModel?.trim() || config.model).trim();
  const testImage = createValidTestPngDataUrl();

  const reply = await callOpenAICompatible({
    baseUrl: visionBaseUrl,
    apiKey: visionApiKey,
    model: visionModel,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url: testImage } },
          { type: 'text', text: '这是一张绿底白字测试图，请只回复图中的两个字母或“识图正常”。' },
        ],
      },
    ],
    temperature: 0,
    maxTokens: 256,
  });
  return reply.replace(/<think>[\s\S]*?<\/think>/gi, '').trim().slice(0, 40) || '识图正常';
}

function describeLateNight(wakeTime: string): string {
  const lastLateMinute = minutesToTime(getCircadianDayCutoffMinutes(wakeTime) - 1);
  return `00:00–${lastLateMinute} 表示本节律日入睡前的深夜（次日凌晨），排在 23:59 之后。任务可以跨过午夜，时间仍用 HH:mm。`;
}

export async function generateScheduleWithAI(params: {
  date?: string;
  sleepRecord?: SleepRecord;
  recentRecords: SleepRecord[];
  habits: HabitTemplate[];
  aiConfig: AIConfig;
  fixedItems?: ScheduleItem[];
  extraNote?: string;
}): Promise<DayPlan> {
  const date = params.date || getTodayDateStr();
  const wakeTime = params.sleepRecord?.wakeTime || '07:30';
  const targetBedTime = params.aiConfig.targetBedTime || '23:30';
  const caffeineCutoffTime = computeCaffeineCutoff(
    targetBedTime,
    params.aiConfig.caffeineCutoffHoursBeforeBed || 8,
    wakeTime
  );

  const enabledHabits = params.habits.filter((h) => h.enabled);

  const systemPrompt = `你是用户的私人昼夜节律与日程规划师。你要结合用户昨晚的睡眠数据和今日日常习惯，安排一份科学、可执行、不焦虑的今日时间表。
必须遵守以下科学约束：
1. 喝咖啡尽量安排在起床后 60-90 分钟（皮质醇自然回落后），且咖啡与含咖啡因的茶都必须严格安排在咖啡因截止时间 ${caffeineCutoffTime} 之前。
2. 如果昨晚睡眠不足（<6.5小时或评分<72），请适当缩短单个深度科研块、加长午休，并让运动更温和。
3. 所有任务时间不能重叠，按时间先后排序，留出 5-15 分钟缓冲。
4. 保留用户指定的固定日程（isFixed=true）时间不动。
5. ${describeLateNight(wakeTime)}
6. 只输出合法 JSON，不要输出任何额外解释文本。

JSON 格式如下：
{
  "energySummary": "4-10字精力状态标签",
  "aiSummary": "2-3句温和具体的今日节奏总建议",
  "items": [
    {
      "title": "任务名称",
      "category": "caffeine|tea|research|study|exercise|meal|rest|routine|custom",
      "startTime": "HH:mm",
      "endTime": "HH:mm",
      "priority": 1,
      "energyTag": "high|medium|low",
      "reason": "1句为什么安排在这个时间点",
      "tip": "1句执行小贴士",
      "isFixed": false
    }
  ]
}`;

  const userPayload = {
    today: date,
    nowTime: getCurrentTimeStr(),
    userPersona: params.aiConfig.userPersona,
    lastNightSleep: params.sleepRecord || { wakeTime, note: '未打卡，按默认时间推算' },
    recentSleepCount: params.recentRecords.length,
    targetBedTime,
    caffeineCutoffTime,
    habitsToInclude: enabledHabits.map((h) => ({
      title: h.title,
      category: h.category,
      durationMinutes: h.durationMinutes,
      preferredWindow: h.preferredWindow,
      priority: h.priority,
      description: h.description,
    })),
    fixedEvents: (params.fixedItems || []).map((f) => ({
      title: f.title,
      startTime: f.startTime,
      endTime: f.endTime,
      category: f.category,
    })),
    todayExtraNote: params.extraNote || '',
  };

  const raw = await callOpenAICompatible({
    baseUrl: params.aiConfig.baseUrl,
    apiKey: params.aiConfig.apiKey,
    model: params.aiConfig.model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: JSON.stringify(userPayload, null, 2) },
    ],
    temperature: 0.35,
  });

  const parsed = JSON.parse(extractJsonBlock(raw)) as {
    energySummary?: string;
    aiSummary?: string;
    items?: Array<Record<string, unknown>>;
  };

  if (!Array.isArray(parsed.items) || parsed.items.length === 0) {
    throw new Error('AI 未返回有效的日程条目');
  }

  const normalizedItems: ScheduleItem[] = parsed.items.map((rawItem) => {
    const startTime = normalizeHHMM(rawItem.startTime, '09:00');
    const defaultEnd = minutesToTime(toPlanMinutes(startTime, wakeTime) + 30);
    const normalizedEnd = normalizeHHMM(rawItem.endTime, defaultEnd);
    const endTime = normalizedEnd === startTime ? defaultEnd : normalizedEnd;
    const { start, end } = toPlanRange(startTime, endTime, wakeTime);
    const durationMinutes = end - start;

    return {
      id: uid('ai_task'),
      title: String(rawItem.title || '未命名任务').trim(),
      category: normalizeCategory(rawItem.category),
      startTime,
      endTime,
      durationMinutes,
      status: 'pending' as const,
      priority: (rawItem.priority === 1 || rawItem.priority === 2 || rawItem.priority === 3
        ? rawItem.priority
        : 2) as 1 | 2 | 3,
      energyTag: normalizeEnergy(rawItem.energyTag),
      reason: String(rawItem.reason || 'AI 根据今日精力曲线动态安排'),
      tip: rawItem.tip ? String(rawItem.tip) : undefined,
      isFixed: Boolean(rawItem.isFixed),
      snoozeCount: 0,
      reminderFollowUpMin: 10,
    };
  });

  return {
    date,
    sleepRecordId: params.sleepRecord?.id,
    wakeTime,
    targetBedTime,
    caffeineCutoffTime,
    energySummary: String(parsed.energySummary || 'AI 动态节律'),
    aiSummary: String(parsed.aiSummary || '已根据你的睡眠与日常目标完成今日排程。'),
    generatedBy: 'ai',
    updatedAt: new Date().toISOString(),
    items: sortScheduleItems(normalizedItems, wakeTime),
  };
}

export async function rescheduleWithAI(params: {
  plan: DayPlan;
  nowPlanMinutes: number;
  aiConfig: AIConfig;
  userContext?: string;
}): Promise<DayPlan> {
  const { plan, nowPlanMinutes, aiConfig } = params;
  const { wakeTime } = plan;
  const pending = plan.items.filter(canRescheduleItem);
  if (!pending.length) return plan;
  const dayEnd = getPlanDayEndMinutes(plan.targetBedTime, wakeTime);
  const cutoff = toPlanMinutes(plan.caffeineCutoffTime, wakeTime);
  const raw = await callOpenAICompatible({
    baseUrl: aiConfig.baseUrl,
    apiKey: aiConfig.apiKey,
    model: aiConfig.model,
    messages: [
      {
        role: 'system',
        content: `只顺延 pendingItems 中的任务。保留原时长，开始时间不早于当前时间和原开始时间。避开其他任务，最晚于 ${minutesToTime(dayEnd)} 结束。${describeLateNight(wakeTime)}咖啡和茶在截止前结束。无法安排则省略该项。只返回 JSON {"items":[{"id":"原任务id","startTime":"HH:mm"}]}。`,
      },
      {
        role: 'user',
        content: JSON.stringify({
          nowTime: minutesToTime(nowPlanMinutes),
          isAfterPlanMidnight: nowPlanMinutes >= 1440,
          wakeTime, targetBedTime: plan.targetBedTime, caffeineCutoffTime: plan.caffeineCutoffTime,
          userNote: params.userContext,
          lockedItems: plan.items.filter((item) => !canRescheduleItem(item) && item.status !== 'skipped')
            .map(({ title, startTime, endTime }) => ({ title, startTime, endTime })),
          pendingItems: pending.map(({ id, title, category, startTime, durationMinutes, priority }) =>
            ({ id, title, category, startTime, durationMinutes, priority })),
        }),
      },
    ],
    temperature: 0.25,
  });

  const parsed = JSON.parse(extractJsonBlock(raw)) as { items?: { id: string; startTime: string }[] };
  if (!Array.isArray(parsed.items)) throw new Error('排程模型返回格式无效');
  const suggestions = new Map(parsed.items.map(({ id, startTime }) => [id, startTime]));
  const next = plan.items.map((item) => {
    if (!canRescheduleItem(item)) return item;
    const startTime = suggestions.get(item.id);
    if (!startTime || !VALID_CLOCK.test(startTime) || startTime === item.startTime) return item;
    const start = toPlanMinutes(startTime, wakeTime);
    const end = start + item.durationMinutes;
    const isCaffeine = item.category === 'caffeine' || item.category === 'tea';
    if (start < Math.max(nowPlanMinutes, toPlanMinutes(item.startTime, wakeTime)) ||
      end > (isCaffeine ? Math.min(dayEnd, cutoff) : dayEnd)) return item;
    return { ...item, startTime, endTime: minutesToTime(end) };
  });

  for (const [index, item] of next.entries()) {
    if (item === plan.items[index]) continue;
    const { start, end } = toPlanRange(item.startTime, item.endTime, wakeTime);
    if (next.some((other) => {
      if (other.id === item.id || other.status === 'skipped') return false;
      const range = toPlanRange(other.startTime, other.endTime, wakeTime);
      return start < range.end && range.start < end;
    })) {
      throw new Error('排程模型返回了重叠的时间段');
    }
  }
  if (next.every((item, index) => item === plan.items[index])) return plan;
  return {
    ...plan,
    updatedAt: new Date().toISOString(),
    items: sortScheduleItems(next, wakeTime),
  };
}

export async function parseWatchSleepScreenshot(
  imageDataUrl: string | string[],
  aiConfig: AIConfig
): Promise<ParsedSleepResult> {
  const visionBaseUrl = (aiConfig.visionBaseUrl?.trim() || aiConfig.baseUrl).trim();
  const visionApiKey = (aiConfig.visionApiKey?.trim() || aiConfig.apiKey).trim();
  const visionModel = (aiConfig.visionModel?.trim() || aiConfig.model).trim();

  if (!visionApiKey) {
    throw new Error('请先在「我的 → AI 模型配置」中填写支持识图的大模型 API Key');
  }

  const images = (Array.isArray(imageDataUrl) ? imageDataUrl : [imageDataUrl]).filter(Boolean);
  if (images.length === 0) {
    throw new Error('未读取到有效截图，请重新选择图片');
  }

  // Put instructions inside the user multimodal turn for maximum compatibility across DashScope VL / OpenAI / Gemini gateways
  const multiTileNote = images.length > 1
    ? `本次发送了 ${images.length} 张图，它们是同一张长截图从上到下的高清分段（相邻分段略有重叠），请合并所有分段完整读取。\n`
    : '';
  const promptText = `你是睡眠数据提取助手，专门识别各类智能手表、手环或健康 App（包括 Apple 健康/Apple Watch、华为运动健康、小米运动健康、荣耀运动健康、Garmin Connect、OPPO/vivo 健康、Samsung Health、Sleep Cycle 等）的睡眠详情截图。
${multiTileNote}请准确读取截图中的：入睡时间、起床时间、总睡眠时长（分钟）、睡眠评分（0-100）、深睡时长（分钟）、浅睡时长（分钟）、快速眼动REM时长（分钟）、清醒次数。
重要校对规则：
1. 仔细辨认睡眠阶段图下方左右两侧的「入睡 HH:mm」与「醒来/起床 HH:mm」小字，逐位如实抄录，切勿猜测或把凌晨入睡（例如 05:27）擅自改成昨晚时间。
2. 若图中明确给出「夜间睡眠 / 总睡眠时长」（例如 5小时54分钟 = 354 分钟），请直接换算成总分钟数填入 durationMinutes，并与入睡/起床时间差交叉核对（允许扣除中间清醒时间）。
3. 如果截图清楚显示该次睡眠记录的日期（如 12月8日 或 12/8），提取为 "date": "YYYY-MM-DD"（跨夜取起床日期）。若只显示 MM月DD日 或 MM/DD，使用当前年份 ${getTodayDateStr().slice(0, 4)}。无明确记录日期时省略 date。
请严格只输出以下格式的 JSON（不要输出任何额外解释文字）：
{
  "bedTime": "HH:mm",
  "wakeTime": "HH:mm",
  "durationMinutes": 450,
  "date": "YYYY-MM-DD",
  "qualityScore": 84,
  "deepSleepMinutes": 110,
  "lightSleepMinutes": 240,
  "remSleepMinutes": 100,
  "awakeCount": 1,
  "summary": "1句话简述昨晚睡眠特点"
}
注意：bedTime 和 wakeTime 必须是 24 小时制 HH:mm；如果截图中没有某一项，省略该字段即可。`;

  const requestSleep = (urls: string[], highDetail: boolean) =>
    callOpenAICompatible({
      baseUrl: visionBaseUrl,
      apiKey: visionApiKey,
      model: visionModel,
      messages: [
        {
          role: 'user',
          content: [
            ...urls.map((url) => ({
              type: 'image_url',
              image_url: highDetail ? { url, detail: 'high' } : { url },
            })),
            { type: 'text', text: promptText },
          ],
        },
      ],
      temperature: 0.1,
      maxTokens: 4096,
    });

  let raw: string;
  try {
    raw = await requestSleep(images, true);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    // Some strict OpenAI-compatible gateways reject detail:"high" or multiple image_url parts with HTTP 400/422.
    if (/接口返回\s*(?:400|422)/.test(msg)) {
      raw = await requestSleep([images[0]], false);
    } else {
      throw err;
    }
  }

  const parsed = parseSleepJsonRobust(raw);
  const bedTime = typeof parsed?.bedTime === 'string' ? parsed.bedTime.trim().padStart(5, '0') : '';
  const wakeTime = typeof parsed?.wakeTime === 'string' ? parsed.wakeTime.trim().padStart(5, '0') : '';
  if (!bedTime || !wakeTime || !VALID_CLOCK.test(bedTime) || !VALID_CLOCK.test(wakeTime)) {
    throw new Error('截图中未能识别完整的入睡和起床时间，请手动填写或换一张截图');
  }
  const computedDuration = computeSleepDurationMinutes(bedTime, wakeTime);
  const durationMinutes =
    typeof parsed.durationMinutes === 'number' && parsed.durationMinutes > 60 && parsed.durationMinutes < 960
      ? Math.round(parsed.durationMinutes)
      : computedDuration;

  const date = isCalendarDate(parsed.date) && parsed.date <= getTodayDateStr() ? parsed.date : undefined;
  return {
    date,
    bedTime,
    wakeTime,
    durationMinutes,
    qualityScore:
      typeof parsed.qualityScore === 'number'
        ? Math.min(100, Math.max(0, Math.round(parsed.qualityScore)))
        : undefined,
    deepSleepMinutes: typeof parsed.deepSleepMinutes === 'number' ? Math.round(parsed.deepSleepMinutes) : undefined,
    lightSleepMinutes:
      typeof parsed.lightSleepMinutes === 'number' ? Math.round(parsed.lightSleepMinutes) : undefined,
    remSleepMinutes: typeof parsed.remSleepMinutes === 'number' ? Math.round(parsed.remSleepMinutes) : undefined,
    awakeCount: typeof parsed.awakeCount === 'number' ? Math.round(parsed.awakeCount) : undefined,
    summary: parsed.summary || '已从手表/手环睡眠截图自动识别数据',
  };
}

export const parseHuaweiSleepScreenshot = parseWatchSleepScreenshot;
