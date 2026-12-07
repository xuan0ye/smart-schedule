import { Check, Droplets } from 'lucide-react';
import type { DailyWellnessLog } from '../types/schedule';

interface WellnessCardProps {
  log: DailyWellnessLog;
  onWaterChange: (deltaMl: number) => void;
  onToggleCheck: (id: string) => void;
}

export function WellnessCard({ log, onWaterChange, onToggleCheck }: WellnessCardProps) {
  const progress = Math.min(log.waterMl, log.waterGoalMl);
  return (
    <section className="liquid-card space-y-2.5 rounded-[24px] px-3.5 py-3" aria-label="养生与抗氧化">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text)]">
          <Droplets className="h-4 w-4 text-[var(--accent-text)]" />
          <span className="tabular-nums">{log.waterMl} / {log.waterGoalMl} ml</span>
        </div>
        <div className="flex items-center gap-1.5">
          {log.waterMl > 0 && (
            <button type="button" onClick={() => onWaterChange(-250)} className="liquid-chip rounded-full px-2.5 py-1 text-[11px]">
              −250ml
            </button>
          )}
          <button type="button" onClick={() => onWaterChange(250)} className="liquid-btn-primary rounded-full px-2.5 py-1 text-[11px] font-bold">
            +250ml 喝水
          </button>
        </div>
      </div>
      <div
        role="progressbar"
        aria-label="今日饮水进度"
        aria-valuenow={progress}
        aria-valuemax={log.waterGoalMl}
        className="h-1 overflow-hidden rounded-full bg-[var(--surface-2)]"
      >
        <div className="h-full rounded-full bg-[var(--accent)] transition-[width] motion-reduce:transition-none" style={{ width: `${100 * progress / log.waterGoalMl}%` }} />
      </div>
      <div className="flex flex-wrap gap-1">
        {log.checks.map((check) => (
          <button
            key={check.id}
            type="button"
            aria-pressed={check.done}
            onClick={() => onToggleCheck(check.id)}
            className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] ${check.done ? 'liquid-chip-active' : 'liquid-chip'}`}
          >
            {check.done && <Check className="h-3 w-3" />}
            {check.label}
          </button>
        ))}
      </div>
    </section>
  );
}
