import type { AIConfig, DayPlan, ScheduleItem } from '../types/schedule';
import type { AssistantAction } from './aiChat';
import { carryUnfinishedToTomorrow, getDefaultCarryoverIds, rescheduleRemainingCircadian, snoozeScheduleItem } from './circadian';
import { computeCaffeineCutoff, dateDaysFrom, formatCircadianClock, getCircadianDayCutoffMinutes, minutesToTime, sortScheduleItems, toPlanMinutes, uid } from './time';

type TargetedAction = Extract<AssistantAction, { taskId?: string; titleMatch?: string }>;

function findTask(items: ScheduleItem[], { taskId, titleMatch }: TargetedAction): ScheduleItem | undefined {
  if (taskId) return items.find((item) => item.id === taskId);
  if (!titleMatch) return undefined;
  const normalize = (value: string) => value.normalize('NFKC').trim().toLowerCase();
  const title = normalize(titleMatch);
  const exact = items.filter((item) => normalize(item.title) === title);
  if (exact.length) return exact.length === 1 ? exact[0] : undefined;
  const partial = items.filter((item) => normalize(item.title).includes(title));
  return partial.length === 1 ? partial[0] : undefined;
}

export function applyAssistantActions(
  actions: AssistantAction[], initialPlan: DayPlan | undefined, nowPlanMinutes: number, timestamp: string,
  caffeineCutoffHoursBeforeBed = 8, getTomorrowPlan?: () => DayPlan
) {
  let plan = initialPlan;
  let tomorrowPlan: DayPlan | undefined;
  let windDownChanged = false;
  let waterMl = 0;
  let targetBedTime: string | undefined;
  const applied: string[] = [];
  const failures: string[] = [];
  for (const action of actions) {
    if (action.type === 'add_water') {
      waterMl += action.ml;
      applied.push('已记录饮水 +' + action.ml + ' ml');
      continue;
    }
    if (action.type === 'set_target_bedtime') {
      targetBedTime = action.targetBedTime;
      applied.push('已调整计划入睡为 ' + formatCircadianClock(targetBedTime, plan?.wakeTime));
      if (plan) {
        const caffeineCutoffTime = computeCaffeineCutoff(targetBedTime, caffeineCutoffHoursBeforeBed, plan.wakeTime);
        if (plan.targetBedTime !== targetBedTime || plan.caffeineCutoffTime !== caffeineCutoffTime) {
          plan = { ...plan, targetBedTime, caffeineCutoffTime, updatedAt: timestamp };
        }
      }
      continue;
    }
    if (!plan) {
      failures.push('当前暂无日程可修改。');
      continue;
    }
    if (action.type === 'carry_over_tomorrow') {
      const tomorrow = tomorrowPlan ?? getTomorrowPlan?.();
      if (!tomorrow) {
        failures.push('当前无法准备明日日程。');
        continue;
      }
      const result = carryUnfinishedToTomorrow({
        todayPlan: plan,
        tomorrowPlan: tomorrow,
        carryIds: getDefaultCarryoverIds(plan, tomorrow),
        skipRemainingUnfinished: true,
        timestamp,
      });
      if (result.todayPlan === plan) {
        failures.push('暂无可收尾的未完成事项。');
        continue;
      }
      windDownChanged = true;
      plan = result.todayPlan;
      if (result.tomorrowPlan !== tomorrow) tomorrowPlan = result.tomorrowPlan;
      if (result.carriedCount) applied.push('已将 ' + result.carriedCount + ' 项移至明日续做');
      else applied.push(result.skippedCount ? '已收尾跳过今晚剩余事项' : '已收尾，所选事项已在明日续做');
      continue;
    }
    if (action.type === 'reschedule_remaining') {
      const result = rescheduleRemainingCircadian(plan, nowPlanMinutes);
      plan = result.plan;
      if (result.movedCount) applied.push('已顺延 ' + result.movedCount + ' 项未完成事项');
      else failures.push('暂无可顺延的未完成事项。');
      continue;
    }

    const wakeTime = plan.wakeTime;
    const displayTime = (time: string) => formatCircadianClock(time, wakeTime);
    const original = action.type === 'add_task' ? undefined : findTask(plan.items, action);
    let next: ScheduleItem | undefined;
    let badge: string;
    if (action.type === 'add_task' || (action.type === 'update_task' && original)) {
      const startTime = action.startTime ?? original!.startTime;
      const start = toPlanMinutes(startTime, wakeTime);
      const durationMinutes = action.durationMinutes ?? original?.durationMinutes ?? 30;
      const end = start + durationMinutes;
      const timingChanged = !original || startTime !== original.startTime || durationMinutes !== original.durationMinutes;
      if (timingChanged && end >= 1440 + getCircadianDayCutoffMinutes(wakeTime)) {
        failures.push('「' + (action.title ?? original?.title) + '」超出本节律日的结束时间，请缩短时长或提前开始。');
        continue;
      }
      if (action.type === 'add_task') {
        next = {
          id: uid('task'), title: action.title, category: action.category ?? 'custom', startTime,
          endTime: minutesToTime(end), durationMinutes, status: 'pending', priority: 2,
          energyTag: 'medium', reason: action.reason ?? '由 AI 随身助手添加。',
          isFixed: action.isFixed ?? false, snoozeCount: 0, reminderFollowUpMin: 10,
        };
        badge = '已添加 ' + displayTime(startTime) + ' ' + next.title;
      } else {
        const item = original!;
        const title = action.title ?? item.title;
        if (!timingChanged && title === item.title) {
          failures.push('「' + title + '」已经是这个安排。');
          continue;
        }
        next = { ...item, title, startTime, durationMinutes, endTime: timingChanged ? minutesToTime(end) : item.endTime };
        badge = '已更新 ' + displayTime(startTime) + ' ' + title;
      }
    } else if (!original) {
      failures.push('日程中找不到唯一匹配的事项，请提供完整标题或时间。');
      continue;
    } else if (action.type === 'complete_task') {
      if (original.status === 'done') {
        failures.push('「' + original.title + '」已经完成。');
        continue;
      }
      next = { ...original, status: 'done', completedAt: timestamp };
      badge = '已完成 ' + original.title;
    } else if (action.type === 'snooze_task') {
      if (original.status !== 'pending' && original.status !== 'in_progress') {
        failures.push('「' + original.title + '」已结束，无需顺延。');
        continue;
      }
      next = snoozeScheduleItem(original, nowPlanMinutes, action.deltaMinutes, wakeTime);
      if (next === original) {
        failures.push('「' + original.title + '」已到今日可顺延的最晚时间。');
        continue;
      }
      badge = '已顺延至 ' + displayTime(next.startTime) + ' ' + next.title;
    } else {
      badge = '已删除 ' + original.title;
    }

    const items = original
      ? plan.items.flatMap((item) => item.id !== original.id ? [item] : next ? [next] : [])
      : [...plan.items, next!];
    plan = { ...plan, items: sortScheduleItems(items, wakeTime), updatedAt: timestamp };
    applied.push(badge);
  }
  return { plan, tomorrowPlan, windDownChanged, waterMl, targetBedTime, applied, failures: [...new Set(failures)] };
}

export function restoreWindDownPlans(
  plans: Record<string, DayPlan>, beforeToday: DayPlan, afterToday: DayPlan,
  beforeTomorrow: DayPlan | undefined, afterTomorrow: DayPlan | undefined,
): Record<string, DayPlan> {
  const date = beforeToday.date;
  const tomorrowDate = dateDaysFrom(date, 1);
  const changedTomorrow = beforeTomorrow !== afterTomorrow;
  // Restore the two days together so a later edit cannot leave a task duplicated or lost.
  if (plans[date] !== afterToday || (changedTomorrow && plans[tomorrowDate] !== afterTomorrow)) return plans;
  const restored = { ...plans, [date]: beforeToday };
  if (changedTomorrow) {
    if (beforeTomorrow) restored[tomorrowDate] = beforeTomorrow;
    else delete restored[tomorrowDate];
  }
  return restored;
}

export function undoAssistantBedtimeConfig(
  current: AIConfig, before: AIConfig, appliedBedtime: string
): AIConfig | undefined {
  if (current.targetBedTime !== appliedBedtime ||
    current.caffeineCutoffHoursBeforeBed !== before.caffeineCutoffHoursBeforeBed) return undefined;
  return current.targetBedTime === before.targetBedTime ? current : { ...current, targetBedTime: before.targetBedTime };
}

export function undoAssistantPlan(current: DayPlan, before: DayPlan, after: DayPlan, restoreBedtime = true): DayPlan {
  if (current === after && restoreBedtime) return before;
  const bedtimeChanged = before.targetBedTime !== after.targetBedTime || before.caffeineCutoffTime !== after.caffeineCutoffTime;
  const undoBedtime = restoreBedtime && bedtimeChanged &&
    current.targetBedTime === after.targetBedTime && current.caffeineCutoffTime === after.caffeineCutoffTime;
  const originals = new Map(before.items.map((item) => [item.id, item]));
  const changed = new Map(after.items.map((item) => [item.id, item]));
  const currentIds = new Set(current.items.map((item) => item.id));
  let undone = false;
  const items = current.items.flatMap((item) => {
    const original = originals.get(item.id);
    if (changed.get(item.id) !== item || original === item) return [item];
    undone = true;
    return original ? [original] : [];
  });
  for (const original of before.items) {
    if (!changed.has(original.id) && !currentIds.has(original.id)) {
      items.push(original);
      undone = true;
    }
  }
  return undone || undoBedtime ? {
    ...current,
    ...(undoBedtime && { targetBedTime: before.targetBedTime, caffeineCutoffTime: before.caffeineCutoffTime }),
    updatedAt: new Date().toISOString(),
    items: undone ? sortScheduleItems(items, current.wakeTime) : current.items,
  } : current;
}
