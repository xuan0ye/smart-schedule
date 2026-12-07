export function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

export function getTodayDateStr(date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function dateDaysFrom(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  return getTodayDateStr(new Date(year, month - 1, day + days));
}

export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return dateDaysFrom(value, 0) === value;
}

export function getCurrentTimeStr(date = new Date()): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function timeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number.parseInt(hStr || '0', 10);
  const m = Number.parseInt(mStr || '0', 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function minutesToTime(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

export function clampMinutes(minutes: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, minutes));
}

export function roundToFiveMinutes(minutes: number): number {
  return Math.round(minutes / 5) * 5;
}

export function computeSleepDurationMinutes(bedTime: string, wakeTime: string): number {
  const bed = timeToMinutes(bedTime);
  const wake = timeToMinutes(wakeTime);
  if (wake >= bed) {
    return wake - bed;
  }
  return 1440 - bed + wake;
}

export function formatDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}分钟`;
  if (m === 0) return `${h}小时`;
  return `${h}小时${m}分`;
}

export function computeCaffeineCutoff(targetBedTime: string, hoursBeforeBed = 8): string {
  const bedMin = timeToMinutes(targetBedTime);
  // Treat bedtime between 00:00 and 04:00 as next-day midnight + minutes
  const adjustedBed = bedMin < 240 ? bedMin + 1440 : bedMin;
  const cutoff = adjustedBed - Math.round(hoursBeforeBed * 60);
  return minutesToTime(clampMinutes(cutoff, 12 * 60, 18 * 60));
}

export function formatChineseDate(dateStr: string): string {
  const parts = dateStr.split('-').map((p) => Number.parseInt(p, 10));
  if (parts.length !== 3) return dateStr;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return `${parts[1]}月${parts[2]}日 ${weekdays[d.getDay()]}`;
}

export function getMinutesRemaining(endTime: string, nowMinutes: number): number {
  return timeToMinutes(endTime) - nowMinutes;
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
