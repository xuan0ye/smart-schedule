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
import {
  computeCaffeineCutoff,
  computeSleepDurationMinutes,
  getCurrentTimeStr,
  getTodayDateStr,
  minutesToTime,
  timeToMinutes,
  uid,
} from './time';

const VALID_CATEGORIES: TaskCategory[] = [
  'caffeine',
  'tea',
  'research',
  'study',
  'exercise',
  'meal',
  'rest',
  'routine',
  'custom',
];

function extractJsonBlock(rawText: string): string {
  // Strip <think>...</think> reasoning blocks emitted by Qwen3/DeepSeek-R1/thinking models
  const cleaned = rawText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) return fenced[1].trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return cleaned.slice(firstBrace, lastBrace + 1);
  }
  return cleaned;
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

async function callOpenAICompatible(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: unknown[];
  temperature?: number;
  maxTokens?: number;
}): Promise<string> {
  if (!params.apiKey.trim()) {
    throw new Error('请先在「设置」中填入大模型 API Key');
  }
  const normalizedBase = params.baseUrl.trim().replace(/\/+$/, '');
  const endpoint = normalizedBase.endsWith('/chat/completions')
    ? normalizedBase
    : `${normalizedBase}/chat/completions`;

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 55000);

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
    window.clearTimeout(timeoutId);
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`接口返回 ${response.status}（模型 ${params.model.trim()}）：${errText.slice(0, 260) || response.statusText}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
  };

  const content = data.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map((part) => part.text || '').join('\n');
  }
  throw new Error('模型返回内容为空，请检查模型名称与额度');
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
    maxTokens: 64,
  });
  return reply.replace(/<think>[\s\S]*?<\/think>/gi, '').trim().slice(0, 40) || '连接成功';
}

// Tiny 16x16 solid PNG for testing whether the configured Vision model accepts image_url
const TEST_VISION_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGP4z8BAEmIY1TCqYfgZAACn+QH/8f1c7AAAAABJRU5ErkJggg==';

export async function testVisionConnection(config: AIConfig): Promise<string> {
  const visionBaseUrl = (config.visionBaseUrl?.trim() || config.baseUrl).trim();
  const visionApiKey = (config.visionApiKey?.trim() || config.apiKey).trim();
  const visionModel = (config.visionModel?.trim() || config.model).trim();

  const reply = await callOpenAICompatible({
    baseUrl: visionBaseUrl,
    apiKey: visionApiKey,
    model: visionModel,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: '这是一张测试图片。如果你能看到图片，请只回复“识图正常”四个字。' },
          { type: 'image_url', image_url: { url: TEST_VISION_PNG } },
        ],
      },
    ],
    temperature: 0,
    maxTokens: 64,
  });
  return reply.replace(/<think>[\s\S]*?<\/think>/gi, '').trim().slice(0, 40) || '识图正常';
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
    params.aiConfig.caffeineCutoffHoursBeforeBed || 8
  );

  const enabledHabits = params.habits.filter((h) => h.enabled);

  const systemPrompt = `你是用户的私人昼夜节律与日程规划师。你要结合用户昨晚的睡眠数据和今日日常习惯，安排一份科学、可执行、不焦虑的今日时间表。
必须遵守以下科学约束：
1. 喝咖啡尽量安排在起床后 60-90 分钟（皮质醇自然回落后），且咖啡与含咖啡因的茶都必须严格安排在咖啡因截止时间 ${caffeineCutoffTime} 之前。
2. 如果昨晚睡眠不足（<6.5小时或评分<72），请适当缩短单个深度科研块、加长午休，并让运动更温和。
3. 所有任务时间不能重叠，按时间先后排序，留出 5-15 分钟缓冲。
4. 保留用户指定的固定日程（isFixed=true）时间不动。
5. 只输出合法 JSON，不要输出任何额外解释文本。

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

  const normalizedItems: ScheduleItem[] = parsed.items
    .map((rawItem) => {
      const startTime = normalizeHHMM(rawItem.startTime, '09:00');
      const startMin = timeToMinutes(startTime);
      const rawEnd = normalizeHHMM(rawItem.endTime, minutesToTime(startMin + 30));
      let endMin = timeToMinutes(rawEnd);
      if (endMin <= startMin) endMin = startMin + 30;
      const durationMinutes = endMin - startMin;

      return {
        id: uid('ai_task'),
        title: String(rawItem.title || '未命名任务').trim(),
        category: normalizeCategory(rawItem.category),
        startTime,
        endTime: minutesToTime(endMin),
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
    })
    .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));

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
    items: normalizedItems,
  };
}

export async function rescheduleWithAI(params: {
  plan: DayPlan;
  nowTime: string;
  aiConfig: AIConfig;
  userContext?: string;
}): Promise<DayPlan> {
  const locked = params.plan.items.filter(
    (item) =>
      item.status === 'done' ||
      item.status === 'skipped' ||
      (item.isFixed && timeToMinutes(item.endTime) > timeToMinutes(params.nowTime))
  );

  const pendingItems = params.plan.items.filter(
    (item) =>
      (item.status === 'pending' || item.status === 'in_progress') &&
      !(item.isFixed && timeToMinutes(item.endTime) > timeToMinutes(params.nowTime))
  );

  const systemPrompt = `你是用户的动态日程重排助手。现在时间是 ${params.nowTime}，用户可能延误或漏做了一些任务。
请只重新安排 pendingItems 列表里的任务，全部排在 ${params.nowTime} 之后且 ${params.plan.targetBedTime} 之前，避免与 fixedFutureItems 时间重叠。
规则：
1. 咖啡和茶（category 为 caffeine 或 tea）若当前已经超过或临近 ${params.plan.caffeineCutoffTime}，直接设为 status="skipped" 并解释原因，绝对不要排在晚上。
2. 优先保障 priority=1 的核心任务（如科研、六级背单词、运动），时间紧张时可适度压缩时长，减少用户焦虑。
3. 只返回 JSON：
{
  "aiSummary": "1-2句鼓励式重排说明",
  "items": [
    {
      "id": "原任务id",
      "startTime": "HH:mm",
      "endTime": "HH:mm",
      "status": "pending|skipped",
      "reason": "重排说明"
    }
  ]
}`;

  const raw = await callOpenAICompatible({
    baseUrl: params.aiConfig.baseUrl,
    apiKey: params.aiConfig.apiKey,
    model: params.aiConfig.model,
    messages: [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: JSON.stringify(
          {
            nowTime: params.nowTime,
            targetBedTime: params.plan.targetBedTime,
            caffeineCutoffTime: params.plan.caffeineCutoffTime,
            userNote: params.userContext || '刚忙完/稍微拖延了一会，请帮我顺延剩下的安排',
            fixedFutureItems: locked
              .filter((i) => i.isFixed)
              .map((i) => ({ title: i.title, startTime: i.startTime, endTime: i.endTime })),
            pendingItems: pendingItems.map((i) => ({
              id: i.id,
              title: i.title,
              category: i.category,
              originalStart: i.startTime,
              durationMinutes: i.durationMinutes,
              priority: i.priority,
            })),
          },
          null,
          2
        ),
      },
    ],
    temperature: 0.25,
  });

  const parsed = JSON.parse(extractJsonBlock(raw)) as {
    aiSummary?: string;
    items?: Array<{ id?: string; startTime?: string; endTime?: string; status?: string; reason?: string }>;
  };

  const updateMap = new Map<string, { startTime?: string; endTime?: string; status?: string; reason?: string }>();
  for (const entry of parsed.items || []) {
    if (entry.id) updateMap.set(entry.id, entry);
  }

  const updatedPending: ScheduleItem[] = pendingItems.map((item) => {
    const patch = updateMap.get(item.id);
    if (!patch) return item;
    const startTime = normalizeHHMM(patch.startTime, item.startTime);
    const startMin = timeToMinutes(startTime);
    let endMin = timeToMinutes(normalizeHHMM(patch.endTime, item.endTime));
    if (endMin <= startMin) endMin = startMin + item.durationMinutes;
    return {
      ...item,
      startTime,
      endTime: minutesToTime(endMin),
      durationMinutes: endMin - startMin,
      status: patch.status === 'skipped' ? 'skipped' : 'pending',
      snoozeCount: item.snoozeCount + 1,
      reason: patch.reason || `AI 已于 ${params.nowTime} 动态重排`,
    };
  });

  const merged = [...locked, ...updatedPending].sort(
    (a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime)
  );

  return {
    ...params.plan,
    aiSummary: parsed.aiSummary || `AI 已于 ${params.nowTime} 重新平衡今天剩余安排。`,
    updatedAt: new Date().toISOString(),
    items: merged,
  };
}

export async function parseWatchSleepScreenshot(
  imageDataUrl: string,
  aiConfig: AIConfig
): Promise<ParsedSleepResult> {
  const visionBaseUrl = (aiConfig.visionBaseUrl?.trim() || aiConfig.baseUrl).trim();
  const visionApiKey = (aiConfig.visionApiKey?.trim() || aiConfig.apiKey).trim();
  const visionModel = (aiConfig.visionModel?.trim() || aiConfig.model).trim();

  if (!visionApiKey) {
    throw new Error('请先在「我的 → AI 模型配置」中填写支持识图的大模型 API Key');
  }

  // Put instructions inside the user multimodal turn for maximum compatibility across DashScope VL / OpenAI / Gemini gateways
  const promptText = `你是睡眠数据提取助手，专门识别各类智能手表、手环或健康 App（包括 Apple 健康/Apple Watch、华为运动健康、小米运动健康、荣耀运动健康、Garmin Connect、OPPO/vivo 健康、Samsung Health、Sleep Cycle 等）的睡眠详情截图。
请准确读取截图中的：入睡时间、起床时间、总睡眠时长（分钟）、睡眠评分（0-100）、深睡时长（分钟）、浅睡时长（分钟）、快速眼动REM时长（分钟）、清醒次数。
请严格只输出以下格式的 JSON（不要输出任何额外解释文字）：
{
  "bedTime": "HH:mm",
  "wakeTime": "HH:mm",
  "durationMinutes": 450,
  "qualityScore": 84,
  "deepSleepMinutes": 110,
  "lightSleepMinutes": 240,
  "remSleepMinutes": 100,
  "awakeCount": 1,
  "summary": "1句话简述昨晚睡眠特点"
}
注意：bedTime 和 wakeTime 必须是 24 小时制 HH:mm；如果截图中没有某一项，省略该字段即可。`;

  const raw = await callOpenAICompatible({
    baseUrl: visionBaseUrl,
    apiKey: visionApiKey,
    model: visionModel,
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url: imageDataUrl } },
          { type: 'text', text: promptText },
        ],
      },
    ],
    temperature: 0.1,
    maxTokens: 1024,
  });

  const parsed = JSON.parse(extractJsonBlock(raw)) as Partial<ParsedSleepResult>;
  const bedTime = normalizeHHMM(parsed.bedTime, '23:30');
  const wakeTime = normalizeHHMM(parsed.wakeTime, '07:30');
  const computedDuration = computeSleepDurationMinutes(bedTime, wakeTime);
  const durationMinutes =
    typeof parsed.durationMinutes === 'number' && parsed.durationMinutes > 60 && parsed.durationMinutes < 960
      ? Math.round(parsed.durationMinutes)
      : computedDuration;

  return {
    bedTime,
    wakeTime,
    durationMinutes,
    qualityScore:
      typeof parsed.qualityScore === 'number'
        ? Math.min(100, Math.max(20, Math.round(parsed.qualityScore)))
        : 80,
    deepSleepMinutes: typeof parsed.deepSleepMinutes === 'number' ? Math.round(parsed.deepSleepMinutes) : undefined,
    lightSleepMinutes:
      typeof parsed.lightSleepMinutes === 'number' ? Math.round(parsed.lightSleepMinutes) : undefined,
    remSleepMinutes: typeof parsed.remSleepMinutes === 'number' ? Math.round(parsed.remSleepMinutes) : undefined,
    awakeCount: typeof parsed.awakeCount === 'number' ? Math.round(parsed.awakeCount) : undefined,
    summary: parsed.summary || '已从手表/手环睡眠截图自动识别数据',
  };
}

export const parseHuaweiSleepScreenshot = parseWatchSleepScreenshot;
