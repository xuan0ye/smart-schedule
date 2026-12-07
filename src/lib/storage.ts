import type {
  AIConfig,
  AIProviderPreset,
  DayPlan,
  HabitTemplate,
  NotificationPrefs,
  SleepRecord,
  SurveyPreferences,
  UserRolePreset,
} from '../types/schedule';
import { loadThemePreference, saveThemePreference, type ThemePreference } from './themes';
import { getTodayDateStr } from './time';

const KEYS = {
  sleepRecords: 'rhythmai_sleep_records_v1',
  habits: 'rhythmai_habits_v1',
  dayPlans: 'rhythmai_day_plans_v1',
  aiConfig: 'rhythmai_ai_config_v1',
  notifPrefs: 'rhythmai_notif_prefs_v1',
  surveyPrefs: 'rhythmai_survey_prefs_v1',
} as const;

export const AI_PROVIDER_PRESETS: Record<
  AIProviderPreset,
  { label: string; baseUrl: string; defaultModel: string; defaultVisionModel: string; hint: string }
> = {
  deepseek: {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    defaultVisionModel: 'qwen-vl-max',
    hint: '性价比极高，排程逻辑清晰（识图建议在下方视觉模型栏配通义千问或 Gemini）',
  },
  qwen: {
    label: '通义千问 (阿里云百炼)',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-plus',
    defaultVisionModel: 'qwen-vl-plus',
    hint: '国内直连稳定；识图推荐 qwen-vl-plus / qwen-vl-max / qwen2.5-vl-72b-instruct',
  },
  doubao: {
    label: '豆包 (火山引擎)',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    defaultModel: 'doubao-1-5-pro-32k-250115',
    defaultVisionModel: 'doubao-1-5-vision-pro-32k-250115',
    hint: '模型名可填你的火山方舟推理接入点 ID（ep-xxx）',
  },
  gemini: {
    label: 'Google Gemini (OpenAI 兼容)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.0-flash',
    defaultVisionModel: 'gemini-2.0-flash',
    hint: '同时支持排程与多模态截图识别，速度快',
  },
  openai: {
    label: 'OpenAI / 兼容中转',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    defaultVisionModel: 'gpt-4o-mini',
    hint: '支持原生文本排程与多模态识图',
  },
  custom: {
    label: '自定义 OpenAI 兼容接口',
    baseUrl: 'https://api.example.com/v1',
    defaultModel: 'gpt-4o-mini',
    defaultVisionModel: 'gpt-4o-mini',
    hint: '兼容任何 OpenAI /chat/completions 接口或本地 Ollama',
  },
};

export const DEFAULT_HABITS: HabitTemplate[] = [
  {
    id: 'habit_hydrate',
    title: '晨起温水补水 + 晒太阳清醒',
    category: 'routine',
    durationMinutes: 15,
    preferredWindow: 'morning_early',
    priority: 2,
    enabled: true,
    description: '醒来先喝温水并接触自然光，快速校准生物钟',
    offsetAfterWakeMin: 5,
    reminderFollowUpMin: 10,
  },
  {
    id: 'habit_coffee',
    title: '喝一杯晨间咖啡',
    category: 'caffeine',
    durationMinutes: 15,
    preferredWindow: 'morning_early',
    priority: 2,
    enabled: true,
    description: '醒后 60-90 分钟皮质醇回落后饮用，提神更稳且不易下午犯困',
    caffeineSafe: true,
    offsetAfterWakeMin: 75,
    reminderFollowUpMin: 15,
  },
  {
    id: 'habit_research_am',
    title: '上午深度专注块',
    category: 'research',
    durationMinutes: 90,
    preferredWindow: 'morning_peak',
    priority: 1,
    enabled: true,
    description: '趁上午认知精力高峰推进最核心的科研、学习或工作任务',
    reminderFollowUpMin: 10,
  },
  {
    id: 'habit_cet6_am',
    title: '背单词 / 备考核心记忆',
    category: 'study',
    durationMinutes: 30,
    preferredWindow: 'morning_peak',
    priority: 1,
    enabled: true,
    description: '趁上午记忆效率高完成当日新词或核心知识点积累',
    reminderFollowUpMin: 10,
  },
  {
    id: 'habit_lunch_rest',
    title: '午饭 + 短暂午休',
    category: 'rest',
    durationMinutes: 45,
    preferredWindow: 'midday',
    priority: 2,
    enabled: true,
    description: '午休控制在 20 分钟左右，防止睡沉影响下午效率',
    reminderFollowUpMin: 15,
  },
  {
    id: 'habit_tea',
    title: '下午喝杯茶提神',
    category: 'tea',
    durationMinutes: 15,
    preferredWindow: 'afternoon',
    priority: 2,
    enabled: true,
    description: '午后轻度提神，严格安排在咖啡因截止时间前，不干扰夜间睡眠',
    caffeineSafe: true,
    reminderFollowUpMin: 15,
  },
  {
    id: 'habit_research_pm',
    title: '下午主力推进块',
    category: 'research',
    durationMinutes: 90,
    preferredWindow: 'afternoon',
    priority: 1,
    enabled: true,
    description: '推进实验、项目开发、写作整理或阶段复盘',
    reminderFollowUpMin: 10,
  },
  {
    id: 'habit_exercise',
    title: '傍晚轻运动 / 慢跑或拉伸',
    category: 'exercise',
    durationMinutes: 30,
    preferredWindow: 'evening',
    priority: 1,
    enabled: true,
    description: '傍晚体温高峰适合适度运动，释放压力并提升夜间深睡质量',
    reminderFollowUpMin: 15,
  },
  {
    id: 'habit_cet6_pm',
    title: '晚间单词复盘 / 听力巩固',
    category: 'study',
    durationMinutes: 25,
    preferredWindow: 'night',
    priority: 1,
    enabled: true,
    description: '按遗忘曲线复习当天内容，睡眠期间进一步巩固记忆',
    reminderFollowUpMin: 10,
  },
  {
    id: 'habit_winddown',
    title: '今日复盘 & 睡前远离屏幕',
    category: 'rest',
    durationMinutes: 20,
    preferredWindow: 'night',
    priority: 2,
    enabled: true,
    description: '核对今日未完成事项，调暗灯光准备入睡',
    reminderFollowUpMin: 10,
  },
];

export const ROLE_PRESETS: Record<
  UserRolePreset,
  {
    label: string;
    subtitle: string;
    emoji: string;
    focusAmTitle: string;
    focusPmTitle: string;
    studyAmTitle: string;
    studyPmTitle: string;
    persona: string;
    defaultPicks: string[];
  }
> = {
  researcher: {
    label: '科研 / 读研备考',
    subtitle: '深度科研 + 英语考试 + 科学提神',
    emoji: '🔬',
    focusAmTitle: '上午深度科研专注块',
    focusPmTitle: '下午科研推进 / 实验整理',
    studyAmTitle: '六级 / 英语单词记忆',
    studyPmTitle: '晚间单词复盘 + 听力',
    persona: '平时以科研与学习为主，希望科学安排喝咖啡、下午茶、深度学习、背单词与适量运动，避免忙起来忘事。',
    defaultPicks: ['coffee', 'tea', 'focus', 'study', 'exercise', 'winddown'],
  },
  student: {
    label: '在校学习 / 备考',
    subtitle: '高效复习 + 记忆巩固 + 劳逸结合',
    emoji: '📚',
    focusAmTitle: '上午核心课程 / 刷题专注',
    focusPmTitle: '下午专题复习 / 整理笔记',
    studyAmTitle: '单词 / 核心考点背诵',
    studyPmTitle: '晚间错题与单词复盘',
    persona: '在校备考节奏，希望每天有清晰的学习主线、定时背单词复习，并保持规律运动和作息。',
    defaultPicks: ['coffee', 'focus', 'study', 'exercise', 'winddown'],
  },
  worker: {
    label: '上班族高效节律',
    subtitle: '精力管理 + 午休恢复 + 下班运动',
    emoji: '💼',
    focusAmTitle: '上午核心高优工作块',
    focusPmTitle: '下午项目推进 / 沟通处理',
    studyAmTitle: '个人成长 / 英语充电',
    studyPmTitle: '晚间轻量阅读学习',
    persona: '职场通勤作息，希望合理安排咖啡和下午茶提神，在精力高峰处理难题，下班后留出运动和放松时间。',
    defaultPicks: ['coffee', 'tea', 'focus', 'exercise', 'winddown'],
  },
  freelancer: {
    label: '自由职业 / 居家自律',
    subtitle: '防拖延锚点 + 弹性工作 + 规律睡眠',
    emoji: '✨',
    focusAmTitle: '上午核心创作 / 产出块',
    focusPmTitle: '下午主线任务推进',
    studyAmTitle: '每日技能 / 语言精进',
    studyPmTitle: '晚间复盘与灵感整理',
    persona: '时间较自由但容易拖延或忘记吃饭运动，需要清晰的每日时间锚点与温和提醒。',
    defaultPicks: ['coffee', 'tea', 'focus', 'exercise', 'winddown'],
  },
};

export function buildHabitsFromSurvey(survey: SurveyPreferences): HabitTemplate[] {
  const preset = ROLE_PRESETS[survey.role] || ROLE_PRESETS.researcher;
  const picks = new Set(survey.selectedHabitIds);

  return DEFAULT_HABITS.map((h) => {
    let title = h.title;
    if (h.id === 'habit_research_am') title = preset.focusAmTitle;
    if (h.id === 'habit_research_pm') title = preset.focusPmTitle;
    if (h.id === 'habit_cet6_am') title = preset.studyAmTitle;
    if (h.id === 'habit_cet6_pm') title = preset.studyPmTitle;

    let enabled = true;
    if (h.id === 'habit_coffee') enabled = picks.has('coffee');
    else if (h.id === 'habit_tea') enabled = picks.has('tea');
    else if (h.id === 'habit_research_am' || h.id === 'habit_research_pm') enabled = picks.has('focus');
    else if (h.id === 'habit_cet6_am' || h.id === 'habit_cet6_pm') enabled = picks.has('study');
    else if (h.id === 'habit_exercise') enabled = picks.has('exercise');
    else if (h.id === 'habit_winddown') enabled = picks.has('winddown');
    else if (h.id === 'habit_hydrate') enabled = picks.has('hydrate') || picks.has('coffee');
    else if (h.id === 'habit_lunch_rest') enabled = picks.has('nap');

    return { ...h, title, enabled };
  });
}

export function loadSurveyPrefs(): SurveyPreferences | null {
  return safeRead<SurveyPreferences | null>(KEYS.surveyPrefs, null);
}

export function saveSurveyPrefs(prefs: SurveyPreferences): void {
  safeWrite(KEYS.surveyPrefs, prefs);
}

export const DEFAULT_AI_CONFIG: AIConfig = {
  provider: 'qwen',
  baseUrl: AI_PROVIDER_PRESETS.qwen.baseUrl,
  apiKey: '',
  model: AI_PROVIDER_PRESETS.qwen.defaultModel,
  visionBaseUrl: '',
  visionApiKey: '',
  visionModel: AI_PROVIDER_PRESETS.qwen.defaultVisionModel,
  userPersona:
    '平时以科研为主，正在备考英语六级；喜欢科学时间点喝咖啡和下午茶，每天希望稍微运动一下，容易忙起来忘事，需要清晰可执行且不过度焦虑的日程节奏。',
  targetSleepHours: 7.5,
  targetBedTime: '23:30',
  caffeineCutoffHoursBeforeBed: 8,
};

export const DEFAULT_NOTIF_PREFS: NotificationPrefs = {
  enabled: true,
  beforeStartMinutes: 0,
  overdueFollowUpMinutes: 10,
  ongoingLockScreenCard: true,
  soundEnabled: true,
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors in restricted webviews
  }
}

export function loadSleepRecords(): SleepRecord[] {
  const existing = safeRead<SleepRecord[] | null>(KEYS.sleepRecords, null);
  if (existing && existing.length > 0) return existing;

  // Seed 4 days of realistic sample history so charts & sleep debt look meaningful on first launch
  const today = new Date();
  const sample: SleepRecord[] = [3, 2, 1].map((daysAgo, idx) => {
    const d = new Date(today);
    d.setDate(d.getDate() - daysAgo);
    const date = getTodayDateStr(d);
    const presets = [
      { bedTime: '23:45', wakeTime: '07:20', durationMinutes: 455, qualityScore: 84, deep: 112, feeling: 4 as const },
      { bedTime: '00:15', wakeTime: '07:35', durationMinutes: 440, qualityScore: 79, deep: 96, feeling: 3 as const },
      { bedTime: '23:30', wakeTime: '07:15', durationMinutes: 465, qualityScore: 87, deep: 124, feeling: 4 as const },
    ][idx];
    return {
      id: `seed_sleep_${daysAgo}`,
      date,
      bedTime: presets.bedTime,
      wakeTime: presets.wakeTime,
      durationMinutes: presets.durationMinutes,
      qualityScore: presets.qualityScore,
      deepSleepMinutes: presets.deep,
      lightSleepMinutes: Math.round(presets.durationMinutes * 0.55),
      remSleepMinutes: Math.round(presets.durationMinutes * 0.2),
      awakeCount: 1,
      feeling: presets.feeling,
      source: 'manual',
      note: '示例历史数据（录入你的睡眠记录后将自动更新）',
      createdAt: d.toISOString(),
    };
  });
  safeWrite(KEYS.sleepRecords, sample);
  return sample;
}

export function saveSleepRecords(records: SleepRecord[]): void {
  const sorted = [...records].sort((a, b) => b.date.localeCompare(a.date));
  safeWrite(KEYS.sleepRecords, sorted);
}

export function loadHabits(): HabitTemplate[] {
  return safeRead<HabitTemplate[]>(KEYS.habits, DEFAULT_HABITS);
}

export function saveHabits(habits: HabitTemplate[]): void {
  safeWrite(KEYS.habits, habits);
}

export function loadDayPlans(): Record<string, DayPlan> {
  return safeRead<Record<string, DayPlan>>(KEYS.dayPlans, {});
}

export function saveDayPlans(plans: Record<string, DayPlan>): void {
  safeWrite(KEYS.dayPlans, plans);
}

export function loadAIConfig(): AIConfig {
  const merged = { ...DEFAULT_AI_CONFIG, ...safeRead<Partial<AIConfig>>(KEYS.aiConfig, {}) };
  // Heal stale default visionBaseUrl from v1 when user changed main baseUrl without setting a separate vision key
  if (
    merged.provider !== 'deepseek' &&
    !merged.visionApiKey?.trim() &&
    merged.visionBaseUrl === AI_PROVIDER_PRESETS.qwen.baseUrl &&
    merged.baseUrl !== AI_PROVIDER_PRESETS.qwen.baseUrl
  ) {
    merged.visionBaseUrl = '';
  }
  return merged;
}

export function saveAIConfig(config: AIConfig): void {
  safeWrite(KEYS.aiConfig, config);
}

export function loadNotifPrefs(): NotificationPrefs {
  return { ...DEFAULT_NOTIF_PREFS, ...safeRead<Partial<NotificationPrefs>>(KEYS.notifPrefs, {}) };
}

export function saveNotifPrefs(prefs: NotificationPrefs): void {
  safeWrite(KEYS.notifPrefs, prefs);
}

export interface BackupPayload {
  version: number;
  exportedAt: string;
  sleepRecords: SleepRecord[];
  habits: HabitTemplate[];
  dayPlans: Record<string, DayPlan>;
  notifPrefs: NotificationPrefs;
  aiConfig?: AIConfig;
  surveyPrefs?: SurveyPreferences | null;
  themePref?: ThemePreference;
}

export function exportAllData(includeAI = true): string {
  const payload: BackupPayload = {
    version: 2,
    exportedAt: new Date().toISOString(),
    sleepRecords: loadSleepRecords(),
    habits: loadHabits(),
    dayPlans: loadDayPlans(),
    notifPrefs: loadNotifPrefs(),
    surveyPrefs: loadSurveyPrefs(),
    themePref: loadThemePreference(),
    ...(includeAI ? { aiConfig: loadAIConfig() } : {}),
  };
  return JSON.stringify(payload, null, 2);
}

export function importAllData(jsonStr: string): BackupPayload {
  const trimmed = jsonStr.trim();
  const parsed = JSON.parse(trimmed) as Partial<BackupPayload>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('备份内容格式不正确');
  }
  const sleepRecords = Array.isArray(parsed.sleepRecords) ? parsed.sleepRecords : loadSleepRecords();
  const habits = Array.isArray(parsed.habits) ? parsed.habits : loadHabits();
  const dayPlans = parsed.dayPlans && typeof parsed.dayPlans === 'object' ? parsed.dayPlans : loadDayPlans();
  const notifPrefs = parsed.notifPrefs ? { ...DEFAULT_NOTIF_PREFS, ...parsed.notifPrefs } : loadNotifPrefs();

  saveSleepRecords(sleepRecords);
  saveHabits(habits);
  saveDayPlans(dayPlans);
  saveNotifPrefs(notifPrefs);

  if (parsed.aiConfig && typeof parsed.aiConfig === 'object') {
    saveAIConfig({ ...DEFAULT_AI_CONFIG, ...parsed.aiConfig });
  }
  if (parsed.surveyPrefs && typeof parsed.surveyPrefs === 'object') {
    saveSurveyPrefs(parsed.surveyPrefs);
  }
  if (parsed.themePref) {
    saveThemePreference(parsed.themePref);
  }

  return {
    version: parsed.version || 2,
    exportedAt: parsed.exportedAt || new Date().toISOString(),
    sleepRecords,
    habits,
    dayPlans,
    notifPrefs,
    aiConfig: loadAIConfig(),
    surveyPrefs: loadSurveyPrefs(),
    themePref: loadThemePreference(),
  };
}
