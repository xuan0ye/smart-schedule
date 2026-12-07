import type {
  AIConfig,
  DayPlan,
  EnergyLevel,
  HabitTemplate,
  PreferredWindow,
  ScheduleItem,
  SleepRecord,
  TaskCategory,
} from '../types/schedule';
import {
  clampMinutes,
  computeCaffeineCutoff,
  formatDuration,
  getTodayDateStr,
  minutesToTime,
  roundToFiveMinutes,
  timeToMinutes,
  uid,
} from './time';

export interface SleepInsights {
  avgDurationMinutes: number;
  sleepDebtMinutes: number;
  latestDurationMinutes: number;
  latestScore: number;
  recoveryMode: boolean;
  energyLabel: string;
  energyDescription: string;
}

export function analyzeSleepInsights(
  records: SleepRecord[],
  targetSleepHours = 7.5
): SleepInsights {
  const targetMin = Math.round(targetSleepHours * 60);
  if (records.length === 0) {
    return {
      avgDurationMinutes: targetMin,
      sleepDebtMinutes: 0,
      latestDurationMinutes: targetMin,
      latestScore: 80,
      recoveryMode: false,
      energyLabel: '节律良好',
      energyDescription: '暂无历史记录，已按 7.5 小时标准睡眠为你生成精力节律。',
    };
  }

  const recent = records.slice(0, 7);
  const latest = recent[0];
  const avg = Math.round(recent.reduce((sum, r) => sum + r.durationMinutes, 0) / recent.length);
  const debt = Math.max(
    0,
    Math.round(recent.slice(0, 5).reduce((sum, r) => sum + Math.max(0, targetMin - r.durationMinutes), 0))
  );

  const recoveryMode =
    latest.durationMinutes < 390 || latest.qualityScore < 72 || latest.feeling <= 2;

  if (recoveryMode) {
    return {
      avgDurationMinutes: avg,
      sleepDebtMinutes: debt,
      latestDurationMinutes: latest.durationMinutes,
      latestScore: latest.qualityScore,
      recoveryMode: true,
      energyLabel: '轻度缺觉 · 护航模式',
      energyDescription: `昨晚睡眠 ${formatDuration(latest.durationMinutes)}（评分 ${latest.qualityScore}），今天自动缩短单段高强度科研时长，延长午间恢复，并把傍晚运动调温和。`,
    };
  }

  if (latest.durationMinutes >= targetMin && latest.qualityScore >= 82) {
    return {
      avgDurationMinutes: avg,
      sleepDebtMinutes: debt,
      latestDurationMinutes: latest.durationMinutes,
      latestScore: latest.qualityScore,
      recoveryMode: false,
      energyLabel: '精力充沛 · 黄金状态',
      energyDescription: `昨晚睡眠 ${formatDuration(latest.durationMinutes)}（评分 ${latest.qualityScore}），上午皮质醇回落后将迎来高专注窗口，适合攻坚核心科研任务。`,
    };
  }

  return {
    avgDurationMinutes: avg,
    sleepDebtMinutes: debt,
    latestDurationMinutes: latest.durationMinutes,
    latestScore: latest.qualityScore,
    recoveryMode: false,
    energyLabel: '状态平稳 · 稳步推进',
    energyDescription: `昨晚睡眠 ${formatDuration(latest.durationMinutes)}，近 ${recent.length} 天均值 ${formatDuration(avg)}，按标准昼夜节律分配学习、科研与饮品时间。`,
  };
}

interface TimeSlot {
  start: number;
  end: number;
}

function overlaps(a: TimeSlot, b: TimeSlot): boolean {
  return a.start < b.end && b.start < a.end;
}

function findAvailableStart(
  desiredStart: number,
  duration: number,
  minStart: number,
  maxEnd: number,
  occupied: TimeSlot[],
  buffer = 5
): number | null {
  const step = 5;
  const clampedDesired = roundToFiveMinutes(clampMinutes(desiredStart, minStart, maxEnd - duration));

  // Search forward from desiredStart first
  for (let start = clampedDesired; start + duration <= maxEnd; start += step) {
    const candidate = { start, end: start + duration };
    if (!occupied.some((slot) => overlaps(candidate, { start: slot.start - buffer, end: slot.end + buffer }))) {
      return start;
    }
  }

  // Fallback: search earlier within [minStart, clampedDesired)
  for (let start = clampedDesired - step; start >= minStart; start -= step) {
    const candidate = { start, end: start + duration };
    if (!occupied.some((slot) => overlaps(candidate, { start: slot.start - buffer, end: slot.end + buffer }))) {
      return start;
    }
  }

  return null;
}

function getWindowBounds(
  window: PreferredWindow,
  wakeMin: number,
  bedMin: number,
  caffeineCutoffMin: number
): { desired: number; min: number; max: number; energy: EnergyLevel } {
  switch (window) {
    case 'morning_early':
      return {
        desired: wakeMin + 10,
        min: wakeMin + 5,
        max: Math.min(wakeMin + 160, 11 * 60 + 30),
        energy: 'medium',
      };
    case 'morning_peak':
      return {
        desired: Math.max(wakeMin + 95, 9 * 60),
        min: wakeMin + 45,
        max: 12 * 60 + 15,
        energy: 'high',
      };
    case 'midday':
      return {
        desired: 12 * 60 + 15,
        min: 11 * 60 + 45,
        max: 14 * 60 + 15,
        energy: 'low',
      };
    case 'afternoon':
      return {
        desired: 14 * 60 + 30,
        min: 13 * 60 + 45,
        max: Math.min(18 * 60, bedMin - 240),
        energy: 'high',
      };
    case 'evening':
      return {
        desired: 17 * 60 + 45,
        min: 16 * 60 + 45,
        max: Math.min(20 * 60 + 15, bedMin - 150),
        energy: 'medium',
      };
    case 'night':
      return {
        desired: Math.max(20 * 60 + 15, bedMin - 135),
        min: 19 * 60 + 30,
        max: bedMin - 15,
        energy: 'low',
      };
    case 'flexible':
    default:
      return {
        desired: Math.min(Math.max(wakeMin + 120, 10 * 60), caffeineCutoffMin),
        min: wakeMin + 30,
        max: bedMin - 30,
        energy: 'medium',
      };
  }
}

function buildReason(
  habit: HabitTemplate,
  startMin: number,
  wakeMin: number,
  caffeineCutoffMin: number,
  recoveryMode: boolean
): string {
  const afterWake = startMin - wakeMin;
  if (habit.category === 'caffeine') {
    return `醒后约 ${Math.max(30, afterWake)} 分钟皮质醇自然回落，此时喝咖啡提神效率最高，且远早于 ${minutesToTime(caffeineCutoffMin)} 咖啡因截止线。`;
  }
  if (habit.category === 'tea') {
    return `午后精力容易走低，在 ${minutesToTime(caffeineCutoffMin)} 咖啡因截止前喝茶温和提神，不会干扰今晚深睡。`;
  }
  if (habit.category === 'research') {
    return recoveryMode
      ? '今日处于缺觉护航模式，已适当控制单段时长，保持专注不透支。'
      : '卡在你的认知专注黄金窗口，适合推进科研思考、写代码或读论文。';
  }
  if (habit.category === 'study') {
    return startMin < 13 * 60
      ? '上午记忆编码效率高，适合攻克六级新单词与核心搭配。'
      : '晚间按遗忘曲线复盘当天单词，睡眠过程会进一步巩固长时记忆。';
  }
  if (habit.category === 'exercise') {
    return recoveryMode
      ? '昨晚睡眠略少，建议改为 20-30 分钟轻松拉伸或快走，避免过度疲劳。'
      : '傍晚核心体温达到峰值，轻运动既解压又能显著提升今晚深睡比例。';
  }
  return habit.description || '按昼夜节律动态编排，保持全天松弛有度。';
}

export function generateCircadianPlan(params: {
  date?: string;
  sleepRecord?: SleepRecord;
  recentRecords: SleepRecord[];
  habits: HabitTemplate[];
  aiConfig: AIConfig;
  fixedItems?: ScheduleItem[];
  extraNote?: string;
}): DayPlan {
  const date = params.date || getTodayDateStr();
  const wakeTime = params.sleepRecord?.wakeTime || '07:30';
  const targetBedTime = params.aiConfig.targetBedTime || '23:30';
  const caffeineCutoffTime = computeCaffeineCutoff(
    targetBedTime,
    params.aiConfig.caffeineCutoffHoursBeforeBed || 8
  );

  const wakeMin = timeToMinutes(wakeTime);
  const rawBedMin = timeToMinutes(targetBedTime);
  const bedMin = rawBedMin < 240 ? rawBedMin + 1440 : rawBedMin;
  const maxDayEnd = Math.min(bedMin - 10, 23 * 60 + 50);
  const caffeineCutoffMin = timeToMinutes(caffeineCutoffTime);

  const insights = analyzeSleepInsights(
    params.sleepRecord ? [params.sleepRecord, ...params.recentRecords.filter((r) => r.id !== params.sleepRecord?.id)] : params.recentRecords,
    params.aiConfig.targetSleepHours
  );

  const occupied: TimeSlot[] = [];
  const items: ScheduleItem[] = [];

  // Keep any fixed items first (e.g., user-added meetings)
  if (params.fixedItems && params.fixedItems.length > 0) {
    for (const fixed of params.fixedItems) {
      const s = timeToMinutes(fixed.startTime);
      const e = timeToMinutes(fixed.endTime);
      occupied.push({ start: s, end: e });
      items.push({ ...fixed });
    }
  }

  const enabledHabits = params.habits
    .filter((h) => h.enabled)
    .sort((a, b) => {
      // Wake-offset anchors first (hydration, coffee), then by window chronology & priority
      const aOffset = a.offsetAfterWakeMin !== undefined ? 0 : 1;
      const bOffset = b.offsetAfterWakeMin !== undefined ? 0 : 1;
      if (aOffset !== bOffset) return aOffset - bOffset;
      const order: Record<PreferredWindow, number> = {
        morning_early: 1,
        morning_peak: 2,
        midday: 3,
        afternoon: 4,
        evening: 5,
        night: 6,
        flexible: 4,
      };
      if (order[a.preferredWindow] !== order[b.preferredWindow]) {
        return order[a.preferredWindow] - order[b.preferredWindow];
      }
      return a.priority - b.priority;
    });

  for (const habit of enabledHabits) {
    let duration = habit.durationMinutes;
    if (insights.recoveryMode) {
      if (habit.category === 'research' && duration >= 75) duration -= 15;
      if (habit.category === 'rest' && habit.preferredWindow === 'midday') duration += 15;
      if (habit.category === 'exercise' && duration >= 30) duration = 25;
    }

    const bounds = getWindowBounds(habit.preferredWindow, wakeMin, maxDayEnd, caffeineCutoffMin);
    let desiredStart =
      habit.offsetAfterWakeMin !== undefined ? wakeMin + habit.offsetAfterWakeMin : bounds.desired;
    let minStart = bounds.min;
    let maxEnd = bounds.max;

    // Enforce caffeine cutoff strictly for coffee/tea
    if (habit.caffeineSafe || habit.category === 'caffeine' || habit.category === 'tea') {
      maxEnd = Math.min(maxEnd, caffeineCutoffMin);
      desiredStart = Math.min(desiredStart, maxEnd - duration);
      if (habit.category === 'tea') {
        desiredStart = Math.min(Math.max(14 * 60 + 20, wakeMin + 390), caffeineCutoffMin - duration);
        minStart = Math.max(13 * 60 + 30, wakeMin + 300);
      }
    }

    // Wind-down should sit right before target bedtime
    if (habit.id === 'habit_winddown' || (habit.category === 'rest' && habit.preferredWindow === 'night')) {
      desiredStart = maxDayEnd - duration;
      minStart = maxDayEnd - 90;
      maxEnd = maxDayEnd;
    }

    if (maxEnd - minStart < duration) {
      minStart = Math.max(wakeMin + 5, maxEnd - duration - 60);
    }

    let placedStart = findAvailableStart(desiredStart, duration, minStart, maxEnd, occupied, 5);
    if (placedStart === null && !(habit.caffeineSafe || habit.category === 'caffeine' || habit.category === 'tea')) {
      // Broader fallback across entire day for non-caffeine items
      placedStart = findAvailableStart(desiredStart, duration, wakeMin + 10, maxDayEnd, occupied, 5);
    }

    if (placedStart === null) continue;

    const placedEnd = placedStart + duration;
    occupied.push({ start: placedStart, end: placedEnd });

    items.push({
      id: uid('task'),
      habitId: habit.id,
      title: habit.title,
      category: habit.category,
      startTime: minutesToTime(placedStart),
      endTime: minutesToTime(placedEnd),
      durationMinutes: duration,
      status: 'pending',
      priority: habit.priority,
      energyTag: bounds.energy,
      reason: buildReason(habit, placedStart, wakeMin, caffeineCutoffMin, insights.recoveryMode),
      tip: habit.description,
      snoozeCount: 0,
      reminderFollowUpMin: habit.reminderFollowUpMin || 10,
    });
  }

  items.sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));

  const extraSuffix = params.extraNote ? `（已参考你的备注：${params.extraNote}）` : '';

  return {
    date,
    sleepRecordId: params.sleepRecord?.id,
    wakeTime,
    targetBedTime,
    caffeineCutoffTime,
    energySummary: insights.energyLabel,
    aiSummary: `${insights.energyDescription} 今日咖啡因建议在 ${caffeineCutoffTime} 前结束，${targetBedTime} 左右准备入睡。${extraSuffix}`,
    generatedBy: 'circadian',
    updatedAt: new Date().toISOString(),
    items,
  };
}

export function rescheduleRemainingCircadian(
  plan: DayPlan,
  nowMinutes: number
): { plan: DayPlan; movedCount: number; droppedCaffeineTitles: string[] } {
  const locked = plan.items.filter(
    (item) =>
      item.status === 'done' ||
      item.status === 'skipped' ||
      (item.isFixed && timeToMinutes(item.endTime) > nowMinutes)
  );

  const movable = plan.items
    .filter(
      (item) =>
        (item.status === 'pending' || item.status === 'in_progress') &&
        !(item.isFixed && timeToMinutes(item.endTime) > nowMinutes)
    )
    .sort((a, b) => {
      const aOverdue = timeToMinutes(a.endTime) <= nowMinutes ? 0 : 1;
      const bOverdue = timeToMinutes(b.endTime) <= nowMinutes ? 0 : 1;
      if (aOverdue !== bOverdue) return aOverdue - bOverdue;
      if (a.priority !== b.priority) return a.priority - b.priority;
      return timeToMinutes(a.startTime) - timeToMinutes(b.startTime);
    });

  const rawBedMin = timeToMinutes(plan.targetBedTime || '23:30');
  const bedMin = rawBedMin < 240 ? rawBedMin + 1440 : rawBedMin;
  const maxDayEnd = Math.min(bedMin - 10, 23 * 60 + 50);
  const caffeineCutoffMin = timeToMinutes(plan.caffeineCutoffTime || '15:30');

  const occupied: TimeSlot[] = locked
    .filter((i) => timeToMinutes(i.endTime) > nowMinutes)
    .map((i) => ({ start: timeToMinutes(i.startTime), end: timeToMinutes(i.endTime) }));

  let cursor = roundToFiveMinutes(Math.max(nowMinutes + 5, 6 * 60));
  const rescheduled: ScheduleItem[] = [...locked];
  const droppedCaffeineTitles: string[] = [];
  let movedCount = 0;

  for (const item of movable) {
    const isCaffeine = item.category === 'caffeine' || item.category === 'tea';
    if (isCaffeine && cursor + item.durationMinutes > caffeineCutoffMin) {
      droppedCaffeineTitles.push(item.title);
      rescheduled.push({
        ...item,
        status: 'skipped',
        reason: `当前已临近/超过 ${plan.caffeineCutoffTime} 咖啡因截止线，为保护今晚睡眠已自动跳过（可改喝温水或花茶）。`,
      });
      movedCount += 1;
      continue;
    }

    const originalStart = timeToMinutes(item.startTime);
    const desiredStart = Math.max(cursor, originalStart);
    const maxEnd = isCaffeine ? Math.min(caffeineCutoffMin, maxDayEnd) : maxDayEnd;

    let slotStart = findAvailableStart(desiredStart, item.durationMinutes, cursor, maxEnd, occupied, 5);
    let duration = item.durationMinutes;

    // If tight on time today, compress long blocks slightly so high-priority tasks still fit!
    if (slotStart === null && duration > 25) {
      duration = Math.max(20, Math.round(duration * 0.65 / 5) * 5);
      slotStart = findAvailableStart(cursor, duration, cursor, maxEnd, occupied, 5);
    }

    if (slotStart === null) {
      // Couldn't fit before bedtime; keep at end with clear warning
      rescheduled.push({
        ...item,
        reason: '今天剩余时间已满，建议优先完成高优任务或将此项转入明天。',
      });
      continue;
    }

    const slotEnd = slotStart + duration;
    occupied.push({ start: slotStart, end: slotEnd });
    const changed = slotStart !== originalStart || duration !== item.durationMinutes;
    if (changed) movedCount += 1;

    rescheduled.push({
      ...item,
      startTime: minutesToTime(slotStart),
      endTime: minutesToTime(slotEnd),
      durationMinutes: duration,
      status: 'pending',
      snoozeCount: changed ? item.snoozeCount + 1 : item.snoozeCount,
      reason: changed
        ? `已根据当前时间 ${minutesToTime(nowMinutes)} 动态重排顺延${duration < item.durationMinutes ? '并精简时长' : ''}，确保不漏做。`
        : item.reason,
    });

    cursor = slotEnd + 5;
  }

  rescheduled.sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));

  return {
    plan: {
      ...plan,
      updatedAt: new Date().toISOString(),
      aiSummary:
        droppedCaffeineTitles.length > 0
          ? `已于 ${minutesToTime(nowMinutes)} 重排剩余日程；为避免影响今晚睡眠，已自动跳过 ${droppedCaffeineTitles.join('、')}。`
          : `已于 ${minutesToTime(nowMinutes)} 根据当前进度智能重排剩余日程，优先保底核心科研、六级学习与运动。`,
      items: rescheduled,
    },
    movedCount,
    droppedCaffeineTitles,
  };
}

export const CATEGORY_META: Record<
  TaskCategory,
  { label: string; emoji: string; badgeBg: string; badgeText: string; dotColor: string; ringColor: string }
> = {
  caffeine: {
    label: '咖啡提神',
    emoji: '☕',
    badgeBg: 'bg-amber-50',
    badgeText: 'text-amber-800',
    dotColor: 'bg-amber-500',
    ringColor: 'border-amber-200',
  },
  tea: {
    label: '下午茶',
    emoji: '🍵',
    badgeBg: 'bg-emerald-50',
    badgeText: 'text-emerald-800',
    dotColor: 'bg-emerald-500',
    ringColor: 'border-emerald-200',
  },
  research: {
    label: '深度科研',
    emoji: '🔬',
    badgeBg: 'bg-blue-50',
    badgeText: 'text-blue-800',
    dotColor: 'bg-blue-600',
    ringColor: 'border-blue-200',
  },
  study: {
    label: '六级学习',
    emoji: '📖',
    badgeBg: 'bg-violet-50',
    badgeText: 'text-violet-800',
    dotColor: 'bg-violet-600',
    ringColor: 'border-violet-200',
  },
  exercise: {
    label: '轻运动',
    emoji: '🏃',
    badgeBg: 'bg-teal-50',
    badgeText: 'text-teal-800',
    dotColor: 'bg-teal-500',
    ringColor: 'border-teal-200',
  },
  meal: {
    label: '饮食补给',
    emoji: '🥗',
    badgeBg: 'bg-orange-50',
    badgeText: 'text-orange-800',
    dotColor: 'bg-orange-500',
    ringColor: 'border-orange-200',
  },
  rest: {
    label: '恢复放松',
    emoji: '🌙',
    badgeBg: 'bg-indigo-50',
    badgeText: 'text-indigo-800',
    dotColor: 'bg-indigo-500',
    ringColor: 'border-indigo-200',
  },
  routine: {
    label: '节律习惯',
    emoji: '☀️',
    badgeBg: 'bg-sky-50',
    badgeText: 'text-sky-800',
    dotColor: 'bg-sky-500',
    ringColor: 'border-sky-200',
  },
  custom: {
    label: '临时事项',
    emoji: '📌',
    badgeBg: 'bg-slate-100',
    badgeText: 'text-slate-700',
    dotColor: 'bg-slate-500',
    ringColor: 'border-slate-200',
  },
};
