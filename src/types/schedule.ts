export type TaskCategory =
  | 'caffeine'
  | 'tea'
  | 'wellness'
  | 'research'
  | 'study'
  | 'exercise'
  | 'meal'
  | 'rest'
  | 'routine'
  | 'custom';

export interface WellnessCheckItem {
  id: string;
  label: string;
  done: boolean;
}

export interface DailyWellnessLog {
  date: string;
  waterMl: number;
  waterGoalMl: number;
  checks: WellnessCheckItem[];
}

export interface WellnessPrefs {
  enabled: boolean;
  waterGoalMl: number;
  cupSizeMl: number;
  defaultChecks: Array<{ id: string; label: string }>;
}

export type TaskStatus = 'pending' | 'in_progress' | 'done' | 'skipped';

export type EnergyLevel = 'high' | 'medium' | 'low';

export type PreferredWindow =
  | 'morning_early'
  | 'morning_peak'
  | 'midday'
  | 'afternoon'
  | 'evening'
  | 'night'
  | 'flexible';

export interface SleepRecord {
  id: string;
  date: string; // YYYY-MM-DD (wake date)
  bedTime: string; // HH:mm
  wakeTime: string; // HH:mm
  durationMinutes: number;
  qualityScore?: number; // 0-100 when recorded
  deepSleepMinutes?: number;
  lightSleepMinutes?: number;
  remSleepMinutes?: number;
  awakeCount?: number;
  feeling: 1 | 2 | 3 | 4 | 5;
  source: 'manual' | 'watch_screenshot' | 'huawei_screenshot' | 'health_import';
  note?: string;
  createdAt: string;
}

export type UserRolePreset = 'researcher' | 'student' | 'worker' | 'freelancer';

export interface SurveyPreferences {
  completed: boolean;
  role: UserRolePreset;
  selectedHabitIds: string[];
  targetBedTime: string;
  usesWatch: boolean;
}

export interface HabitTemplate {
  id: string;
  title: string;
  category: TaskCategory;
  durationMinutes: number;
  preferredWindow: PreferredWindow;
  priority: 1 | 2 | 3;
  enabled: boolean;
  description: string;
  caffeineSafe?: boolean;
  offsetAfterWakeMin?: number;
  reminderFollowUpMin: number;
}

export interface ScheduleItem {
  id: string;
  habitId?: string;
  title: string;
  category: TaskCategory;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  durationMinutes: number;
  status: TaskStatus;
  priority: 1 | 2 | 3;
  energyTag: EnergyLevel;
  reason: string;
  tip?: string;
  isFixed?: boolean;
  snoozeCount: number;
  reminderFollowUpMin: number;
  completedAt?: string;
  carriedOverFrom?: string;
}

export interface DayPlan {
  date: string;
  sleepRecordId?: string;
  wakeTime: string;
  targetBedTime: string;
  caffeineCutoffTime: string;
  energySummary: string;
  aiSummary: string;
  generatedBy: 'ai' | 'circadian';
  updatedAt: string;
  items: ScheduleItem[];
}

export type AIProviderPreset = 'deepseek' | 'qwen' | 'doubao' | 'gemini' | 'openai' | 'custom';

export interface AIConfig {
  provider: AIProviderPreset;
  baseUrl: string;
  apiKey: string;
  model: string;
  audioModel?: string;
  audioBaseUrl?: string;
  audioApiKey?: string;
  voiceInputEnabled?: boolean;
  visionBaseUrl: string;
  visionApiKey: string;
  visionModel: string;
  userPersona: string;
  targetSleepHours: number;
  targetBedTime: string;
  caffeineCutoffHoursBeforeBed: number;
}

export interface NotificationPrefs {
  enabled: boolean;
  beforeStartMinutes: number;
  overdueFollowUpMinutes: number;
  ongoingLockScreenCard: boolean;
  soundEnabled: boolean;
}

export interface ParsedSleepResult {
  date?: string;
  bedTime: string;
  wakeTime: string;
  durationMinutes: number;
  qualityScore?: number;
  deepSleepMinutes?: number;
  lightSleepMinutes?: number;
  remSleepMinutes?: number;
  awakeCount?: number;
  summary?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  actionsApplied?: string[];
  createdAt: string;
}
