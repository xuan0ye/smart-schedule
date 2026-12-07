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
  const fenced = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) return fenced[1].trim();
  const firstBrace = rawText.indexOf('{');
  const lastBrace = rawText.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return rawText.slice(firstBrace, lastBrace + 1);
  }
  return rawText.trim();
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
}): Promise<string> {
  if (!params.apiKey.trim()) {
    throw new Error('请先在「设置」中填入大模型 API Key');
  }
  const endpoint = `${params.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: params.model.trim(),
      messages: params.messages,
      temperature: params.temperature ?? 0.3,
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`模型接口返回 ${response.status}: ${errText.slice(0, 180) || response.statusText}`);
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
  });
  return reply.trim().slice(0, 40) || '连接成功';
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

export async function parseHuaweiSleepScreenshot(
  imageDataUrl: string,
  aiConfig: AIConfig
): Promise<ParsedSleepResult> {
  const visionBaseUrl = (aiConfig.visionBaseUrl || aiConfig.baseUrl).trim();
  const visionApiKey = (aiConfig.visionApiKey || aiConfig.apiKey).trim();
  const visionModel = (aiConfig.visionModel || aiConfig.model).trim();

  if (!visionApiKey) {
    throw new Error('请先在「设置」里填写支持识图的大模型 API Key（如通义千问 qwen-vl-max / Gemini / GPT-4o-mini）');
  }

  const raw = await callOpenAICompatible({
    baseUrl: visionBaseUrl,
    apiKey: visionApiKey,
    model: visionModel,
    messages: [
      {
        role: 'system',
        content: `你是睡眠数据提取助手，专门识别华为运动健康（Huawei Health）等手环 App 的睡眠详情截图。
请准确读取截图中的入睡时间、起床时间、总睡眠时长、睡眠评分、深睡时长、浅睡时长、快速眼动(REM)时长、清醒次数，并只输出 JSON：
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
如果某项在截图中没有出现，省略该字段或给合理推算值，务必保证 bedTime 和 wakeTime 为 24 小时制 HH:mm。`,
      },
      {
        role: 'user',
        content: [
          { type: 'text', text: '请识别这张华为手环/运动健康睡眠截图中的睡眠数据，只返回 JSON。' },
          { type: 'image_url', image_url: { url: imageDataUrl } },
        ],
      },
    ],
    temperature: 0.1,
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
    summary: parsed.summary || '已从华为运动健康截图识别睡眠数据',
  };
}
