import { Check, Droplets, Minus, Plus } from 'lucide-react';
import type { DailyWellnessLog } from '../types/schedule';
import { WaterTestTube } from './WaterTestTube';

interface WellnessCardProps {
  log: DailyWellnessLog;
  showChecks?: boolean;
  onWaterChange: (deltaMl: number) => void;
  onToggleCheck: (id: string) => void;
}

export function WellnessCard({ log, showChecks = true, onWaterChange, onToggleCheck }: WellnessCardProps) {
  const goalReached = log.waterGoalMl > 0 && log.waterMl >= log.waterGoalMl;
  const remainingMl = Math.max(0, log.waterGoalMl - log.waterMl);

  return (
    <section className="liquid-card rounded-[26px] px-3.5 py-3" aria-label="养生与抗氧化">
      <div className="flex items-center gap-3">
        {/* Physical Liquid-Glass Gravity Test Tube */}
        <WaterTestTube waterMl={log.waterMl} goalMl={log.waterGoalMl} />

        {/* Right Controls & Wellness Checks */}
        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text)]">
                <Droplets className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                <span>今日补水</span>
              </div>
              <p className="mt-0.5 text-lg font-black leading-tight tracking-tight text-[var(--text)] tabular-nums">
                {log.waterMl}
                <span className="ml-1 text-xs font-semibold text-[var(--text-muted)]">
                  / {log.waterGoalMl} ml
                </span>
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                {goalReached ? '今日饮水已达标，继续保持' : `距目标还差 ${remainingMl} ml`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onWaterChange(250)}
              className="liquid-btn-primary inline-flex min-h-8 items-center gap-1 rounded-full px-3 py-1 text-xs font-bold"
            >
              <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
              250ml
            </button>
            <button
              type="button"
              onClick={() => onWaterChange(100)}
              className="liquid-btn inline-flex min-h-8 items-center gap-0.5 rounded-full px-2.5 py-1 text-[11px] font-semibold"
            >
              +100ml
            </button>
            {log.waterMl > 0 && (
              <button
                type="button"
                onClick={() => onWaterChange(-250)}
                aria-label="减少 250 毫升"
                className="liquid-chip inline-flex min-h-8 items-center gap-0.5 rounded-full px-2.5 py-1 text-[11px]"
              >
                <Minus className="h-3 w-3" />
                250
              </button>
            )}
          </div>

          {showChecks && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {log.checks.map((check) => (
                <button
                  key={check.id}
                  type="button"
                  aria-pressed={check.done}
                  onClick={() => onToggleCheck(check.id)}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] ${
                    check.done ? 'liquid-chip-active' : 'liquid-chip'
                  }`}
                >
                  {check.done && <Check className="h-3 w-3" />}
                  {check.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
