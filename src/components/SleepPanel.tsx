import { useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Loader2,
  Moon,
  Sun,
  TrendingUp,
  Watch,
} from 'lucide-react';
import { parseWatchSleepScreenshot } from '../lib/aiService';
import { InlineConfirm } from './InlineConfirm';
import {
  computeCaffeineCutoff,
  computeSleepDurationMinutes,
  formatCircadianClock,
  formatDuration,
  getCurrentTimeStr,
  dateDaysFrom,
  isCalendarDate,
  shiftBedtimeMinutes,
  uid,
} from '../lib/time';
import type { AIConfig, ParsedSleepResult, SleepRecord } from '../types/schedule';

interface SleepPanelProps {
  records: SleepRecord[];
  aiConfig: AIConfig;
  today: string;
  isRescheduling: boolean;
  targetBedTime: string;
  caffeineCutoffHoursBeforeBed: number;
  planWakeTime?: string;
  onChangeTargetBedTime: (time: string) => void;
  onOpenBedtimeSheet: () => void;
  onSaveSleep: (record: SleepRecord, reschedule: boolean) => void;
  onDeleteSleep: (date: string) => void;
  onGoSettings: () => void;
}

function prepareSleepScreenshotImages(file: File): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = String(reader.result || '');
      if (!rawDataUrl) {
        reject(new Error('图片内容为空'));
        return;
      }
      const img = new Image();
      const timer = window.setTimeout(() => resolve([rawDataUrl]), 6000);
      img.onload = () => {
        window.clearTimeout(timer);
        try {
          const srcW = img.width || 1;
          const srcH = img.height || 1;
          const aspect = srcH / srcW;

          // Long vertical share screenshots (e.g. Huawei/Xiaomi/Apple 1:3~1:5):
          // Preserve crisp readable width (~1080px) and slice into overlapping high-res tiles
          if (aspect > 2.0) {
            const targetW = Math.min(srcW, 1080);
            const scale = targetW / srcW;
            const tileSrcH = Math.max(1, Math.round(srcW * 2.0));
            const overlapSrcH = Math.round(tileSrcH * 0.14);
            const stepSrcH = Math.max(1, tileSrcH - overlapSrcH);
            const tiles: string[] = [];

            for (let sy = 0; sy < srcH && tiles.length < 3; sy += stepSrcH) {
              const sh = Math.min(tileSrcH, srcH - sy);
              if (sh < srcW * 0.3 && tiles.length > 0) break;
              const canvas = document.createElement('canvas');
              canvas.width = Math.max(1, Math.round(targetW));
              canvas.height = Math.max(1, Math.round(sh * scale));
              const ctx = canvas.getContext('2d');
              if (!ctx) continue;
              ctx.drawImage(img, 0, sy, srcW, sh, 0, 0, canvas.width, canvas.height);
              tiles.push(canvas.toDataURL('image/jpeg', 0.9));
              if (sy + sh >= srcH) break;
            }
            if (tiles.length > 0) {
              resolve(tiles);
              return;
            }
          }

          // Standard single-screen screenshot: preserve up to 1440px max edge at high quality
          const scale = Math.min(1, 1440 / Math.max(srcW, srcH));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(srcW * scale));
          canvas.height = Math.max(1, Math.round(srcH * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve([rawDataUrl]);
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve([canvas.toDataURL('image/jpeg', 0.9)]);
        } catch {
          resolve([rawDataUrl]);
        }
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        resolve([rawDataUrl]);
      };
      img.src = rawDataUrl;
    };
    reader.onerror = () => reject(new Error('读取相册图片失败，请确认已允许相册权限'));
    reader.readAsDataURL(file);
  });
}

export function SleepPanel({
  records,
  aiConfig,
  today,
  isRescheduling,
  targetBedTime,
  caffeineCutoffHoursBeforeBed,
  planWakeTime,
  onChangeTargetBedTime,
  onOpenBedtimeSheet,
  onSaveSleep,
  onDeleteSleep,
  onGoSettings,
}: SleepPanelProps) {
  const [selectedDate, setSelectedDate] = useState(today);
  const selectedRecord = records.find((r) => r.date === selectedDate);
  const [bedTime, setBedTime] = useState(selectedRecord?.bedTime ?? '');
  const [wakeTime, setWakeTime] = useState(selectedRecord?.wakeTime ?? '');
  const [qualityScore, setQualityScore] = useState(String(selectedRecord?.qualityScore ?? ''));
  const [deepSleepMinutes, setDeepSleepMinutes] = useState(String(selectedRecord?.deepSleepMinutes ?? ''));
  const [feeling, setFeeling] = useState<1 | 2 | 3 | 4 | 5>(selectedRecord?.feeling ?? 4);
  const [source, setSource] = useState<SleepRecord['source']>(selectedRecord?.source ?? 'manual');
  const [extraNote, setExtraNote] = useState(selectedRecord?.note ?? '');
  const [showMore, setShowMore] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [parsedMetrics, setParsedMetrics] = useState<ParsedSleepResult | null>(null);

  const [isParsing, setIsParsing] = useState(false);
  const [parseMessage, setParseMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const durationSource = parsedMetrics ?? selectedRecord;
  const computedDuration = computeSleepDurationMinutes(bedTime, wakeTime);
  const durationMinutes = durationSource?.bedTime === bedTime && durationSource.wakeTime === wakeTime
    ? durationSource.durationMinutes : computedDuration;
  const validForm = Boolean(bedTime && wakeTime && durationMinutes > 0);
  const hasVisionKey = Boolean((aiConfig.visionApiKey?.trim() || aiConfig.apiKey).trim());

  const selectDate = (date: string, ignoreSaved = false) => {
    if (!isCalendarDate(date) || date > today) return;
    const record = ignoreSaved ? undefined : records.find((r) => r.date === date);
    setSelectedDate(date);
    setBedTime(record?.bedTime ?? '');
    setWakeTime(record?.wakeTime ?? '');
    setQualityScore(String(record?.qualityScore ?? ''));
    setDeepSleepMinutes(String(record?.deepSleepMinutes ?? ''));
    setFeeling(record?.feeling ?? 4);
    setSource(record?.source ?? 'manual');
    setExtraNote(record?.note ?? '');
    setParsedMetrics(null);
    setParseMessage(null);
  };

  const handleScreenshotChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseMessage(null);
    setIsParsing(true);
    try {
      const images = await prepareSleepScreenshotImages(file);
      const parsed = await parseWatchSleepScreenshot(images, aiConfig);
      const detected = parsed.date && parsed.date <= today ? parsed.date : undefined;
      if (detected && detected !== selectedDate) selectDate(detected);
      setBedTime(parsed.bedTime);
      setWakeTime(parsed.wakeTime);
      if (parsed.qualityScore !== undefined) setQualityScore(String(parsed.qualityScore));
      setDeepSleepMinutes(String(parsed.deepSleepMinutes ?? ''));
      setParsedMetrics(parsed);
      setSource('watch_screenshot');
      setParseMessage({
        type: 'ok',
        text: `${detected ? `识别日期 ${detected}` : `当前记录日期 ${selectedDate}，请核对`} · ${parsed.bedTime} → ${parsed.wakeTime}（${formatDuration(parsed.durationMinutes)}）`,
      });
    } catch (err) {
      setParseMessage({
        type: 'err',
        text: err instanceof Error ? err.message : '截图识别失败，请检查「我的」中的识图配置',
      });
    } finally {
      setIsParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = (reschedule: boolean) => {
    if (!validForm || isParsing) return;
    const deep = deepSleepMinutes === '' ? undefined : Math.round(Number(deepSleepMinutes));
    const record: SleepRecord = {
      id: selectedRecord && selectedRecord.id !== 'quick_today' ? selectedRecord.id : uid('sleep'),
      date: selectedDate,
      bedTime,
      wakeTime,
      durationMinutes,
      qualityScore: qualityScore === '' ? undefined : Math.min(100, Math.max(0, Number(qualityScore))),
      deepSleepMinutes: deep !== undefined && deep >= 0 && deep <= durationMinutes ? deep : undefined,
      lightSleepMinutes: durationSource?.lightSleepMinutes,
      remSleepMinutes: durationSource?.remSleepMinutes,
      awakeCount: durationSource?.awakeCount,
      feeling,
      source,
      note: extraNote.trim() || undefined,
      createdAt: selectedRecord?.createdAt ?? new Date().toISOString(),
    };
    onSaveSleep(record, reschedule);
    setParsedMetrics(null);
  };

  const chartRecords = records.filter((r) => r.date >= dateDaysFrom(today, -6) && r.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date));
  const targetMin = Math.round(aiConfig.targetSleepHours * 60);

  const bedtimePresets = ['23:00', '23:30', '00:00', '00:30', '01:00', '02:00'];
  const caffeineCutoff = computeCaffeineCutoff(targetBedTime, caffeineCutoffHoursBeforeBed, planWakeTime);

  return (
    <div className="space-y-3.5">
      <section className="liquid-card rounded-[24px] p-3.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-xs font-semibold text-[var(--text-secondary)]">今晚计划入睡</h2>
            <p className="mt-0.5 text-xl font-bold text-[var(--text)] tabular-nums">{formatCircadianClock(targetBedTime, planWakeTime)}</p>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)] tabular-nums">咖啡因截止 {caffeineCutoff}</p>
          </div>
          <button type="button" onClick={onOpenBedtimeSheet} aria-haspopup="dialog"
            className="liquid-btn min-h-9 rounded-full px-3 text-xs font-semibold">
            自定义
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="微调入睡时间">
          {[-30, 30].map((step) => {
            const next = shiftBedtimeMinutes(targetBedTime, step, planWakeTime);
            return (
              <button key={step} type="button" disabled={next === targetBedTime} onClick={() => onChangeTargetBedTime(next)}
                className="liquid-btn min-h-9 rounded-full px-3 text-xs font-semibold disabled:opacity-50">
                {step > 0 ? '+' : ''}{step}分
              </button>
            );
          })}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="入睡时间预设">
          {bedtimePresets.map((time) => (
            <button key={time} type="button" aria-pressed={time === targetBedTime} onClick={() => onChangeTargetBedTime(time)}
              className={`min-h-9 rounded-full px-2.5 text-xs font-semibold tabular-nums ${time === targetBedTime ? 'liquid-chip-active' : 'liquid-chip'}`}>
              {formatCircadianClock(time, planWakeTime)}
            </button>
          ))}
        </div>
      </section>
      <div className="liquid-card flex flex-wrap items-center justify-between gap-2 rounded-[24px] p-3">
        <div className="flex gap-1.5">
          {['今天', '昨天', '前天'].map((label, index) => {
            const date = dateDaysFrom(today, -index);
            return (
              <button
                key={label}
                type="button"
                disabled={isParsing}
                aria-pressed={selectedDate === date}
                onClick={() => selectDate(date)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold ${selectedDate === date ? 'liquid-chip-active' : 'liquid-chip'}`}
              >
                {label}
              </button>
            );
          })}
        </div>
        <input
          type="date"
          aria-label="睡眠记录日期"
          max={today}
          disabled={isParsing}
          value={selectedDate}
          onChange={(e) => selectDate(e.target.value)}
          className="liquid-btn min-w-0 rounded-full px-2.5 py-1.5 text-xs text-[var(--text)]"
        />
      </div>

      {/* Universal Watch Screenshot Card */}
      <div className="liquid-card rounded-[26px] p-4">
        <div className="flex items-center gap-3">
          <div className="liquid-btn-soft flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl">
            <Watch className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-bold text-[var(--text)]">手表 / 手环截图导入</h2>
            <p className="text-[11px] text-[var(--text-muted)]">
              支持 Apple Watch、华为、小米、荣耀、Garmin、三星等睡眠截图
            </p>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleScreenshotChange}
          className="hidden"
        />

        <button
          type="button"
          disabled={isParsing}
          onClick={() => (hasVisionKey ? fileInputRef.current?.click() : onGoSettings())}
          className="liquid-btn-primary mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-semibold disabled:opacity-60"
        >
          {isParsing ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              正在识别截图...
            </>
          ) : hasVisionKey ? (
            <>
              <Camera className="h-4 w-4" />
              上传睡眠截图
            </>
          ) : (
            <>
              <Camera className="h-4 w-4" />
              去「我的」配置识图 Key 后解锁
            </>
          )}
        </button>

        {parseMessage && (
          <div
            className="mt-2.5 break-all rounded-xl border px-3 py-2 text-xs leading-relaxed"
            style={
              parseMessage.type === 'ok'
                ? {
                    backgroundColor: 'var(--accent-soft)',
                    borderColor: 'var(--border)',
                    color: 'var(--accent-text)',
                  }
                : {
                    backgroundColor: 'var(--warn-bg)',
                    borderColor: 'var(--warn-border)',
                    color: 'var(--warn-text)',
                  }
            }
          >
            {parseMessage.text}
          </div>
        )}
      </div>

      {/* Minimalist Sleep Check-in */}
      <div className="liquid-card rounded-[26px] p-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[var(--text)]">该日睡眠记录</h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              总时长{' '}
              <strong className="font-mono text-[var(--text)]">
                {validForm ? formatDuration(durationMinutes) : '—'}
              </strong>
            </p>
          </div>
          <button
            type="button"
            disabled={selectedDate !== today || isParsing}
            onClick={() => {
              setWakeTime(getCurrentTimeStr());
              setSource('manual');
            }}
            className="liquid-btn-soft inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
          >
            <Sun className="h-3.5 w-3.5" />
            我刚醒
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-3">
            <label className="flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)]">
              <Moon className="h-3.5 w-3.5" />
              昨晚入睡
            </label>
            <input
              type="time"
              value={bedTime}
              onChange={(e) => setBedTime(e.target.value)}
              className="mt-1 w-full bg-transparent font-mono text-lg font-bold text-[var(--text)] outline-none"
            />
          </div>
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-3">
            <label className="flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)]">
              <Sun className="h-3.5 w-3.5" />
              今早起床
            </label>
            <input
              type="time"
              value={wakeTime}
              onChange={(e) => setWakeTime(e.target.value)}
              className="mt-1 w-full bg-transparent font-mono text-lg font-bold text-[var(--text)] outline-none"
            />
          </div>
        </div>

        <div className="mt-3 grid grid-cols-5 gap-1.5">
          {(
            [
              { v: 1, label: '很困' },
              { v: 2, label: '偏累' },
              { v: 3, label: '一般' },
              { v: 4, label: '清醒' },
              { v: 5, label: '满血' },
            ] as const
          ).map((opt) => {
            const active = feeling === opt.v;
            return (
              <button
                key={opt.v}
                type="button"
                onClick={() => setFeeling(opt.v)}
                className={`rounded-full py-2 text-xs font-semibold ${
                  active ? 'liquid-chip-active' : 'liquid-chip'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setShowMore((v) => !v)}
          className="liquid-btn mt-3 flex w-full items-center justify-between rounded-2xl px-3.5 py-2 text-[11px] font-medium text-[var(--text-secondary)]"
        >
          <span>补充备注或手环评分（可选）</span>
          {showMore ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>

        {showMore && (
          <div className="mt-2.5 space-y-2.5 rounded-2xl bg-[var(--surface-2)] p-3">
            <input
              type="text"
              value={extraNote}
              onChange={(e) => setExtraNote(e.target.value)}
              placeholder="记录睡眠感受或其他备注"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text)] outline-none"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="sleep-quality" className="text-[11px] text-[var(--text-secondary)]">睡眠评分</label>
                <input
                  id="sleep-quality"
                  type="number"
                  min={0}
                  max={100}
                  value={qualityScore}
                  onChange={(e) => setQualityScore(e.target.value)}
                  placeholder="可选"
                  className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs text-[var(--text)] outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] text-[var(--text-secondary)]">深睡（分钟）</label>
                <input
                  type="number"
                  min={0}
                  max={360}
                  value={deepSleepMinutes}
                  onChange={(e) => setDeepSleepMinutes(e.target.value)}
                  placeholder="可选"
                  className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs text-[var(--text)] outline-none"
                />
              </div>
            </div>
          </div>
        )}

        <button
          type="button"
          disabled={!validForm || isParsing}
          onClick={() => handleSubmit(false)}
          className="liquid-btn-primary mt-3.5 w-full rounded-full px-4 py-3 text-xs font-bold disabled:opacity-60"
        >
          仅保存该日睡眠记录
        </button>
        {selectedDate === today && (
          <button
            type="button"
            disabled={!validForm || isParsing || isRescheduling}
            onClick={() => handleSubmit(true)}
            className="liquid-btn mt-2 w-full rounded-full px-4 py-2.5 text-xs font-semibold disabled:opacity-60"
          >
            {isRescheduling ? '正在顺延…' : '保存并顺延未完成任务'}
          </button>
        )}
      </div>

      {/* 7-day Sleep Chart */}
      <div className="liquid-card rounded-[26px] p-4">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <TrendingUp className="h-4 w-4 text-[var(--accent-text)]" />
          <h3 className="text-sm font-bold text-[var(--text)]">近 7 天睡眠</h3>
          <span className="text-[10px]" style={{ color: 'var(--bar-ok-to)' }}>● 达标 (≥{aiConfig.targetSleepHours}h)</span>
          <span className="text-[10px]" style={{ color: 'var(--bar-low-to)' }}>● 偏短 (&lt;{aiConfig.targetSleepHours}h)</span>
        </div>
        {chartRecords.length === 0 && (
          <p className="mt-3 text-xs text-[var(--text-muted)]">
            {records.length ? '近 7 天暂无睡眠记录。' : '上传截图或保存睡眠记录后，这里会显示最近 7 天的睡眠时长。'}
          </p>
        )}

        {chartRecords.length > 0 && (
          <div className="mt-3.5 flex h-24 items-end justify-between gap-2 px-1">
            {chartRecords.map((rec) => {
              const pct = Math.min(100, Math.max(18, Math.round((rec.durationMinutes / 540) * 100)));
              const metTarget = rec.durationMinutes >= targetMin;
              return (
                <div key={rec.date} className="flex flex-1 flex-col items-center gap-1">
                  <span className="font-mono text-[10px] font-medium text-[var(--text-muted)]">
                    {(rec.durationMinutes / 60).toFixed(1)}h
                  </span>
                  <div className="flex h-16 w-full items-end justify-center">
                    <div
                      className="w-full max-w-[22px] rounded-t-xl"
                      style={{
                        height: `${pct}%`,
                        background: metTarget
                          ? 'linear-gradient(to top, var(--bar-ok-from), var(--bar-ok-to))'
                          : 'linear-gradient(to top, var(--bar-low-from), var(--bar-low-to))',
                      }}
                    />
                  </div>
                  <span className="text-[10px] text-[var(--text-muted)]">{rec.date.slice(5)}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <section className="liquid-card rounded-[26px] p-4">
        <button
          type="button"
          aria-expanded={historyOpen}
          onClick={() => setHistoryOpen((open) => !open)}
          className="flex w-full items-center justify-between text-sm font-bold text-[var(--text)]"
        >
          已记录的睡眠历史 ({records.length}天)
          {historyOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
        {historyOpen && (
          <div className="mt-2 space-y-1.5">
            {records.length === 0 && <p className="text-xs text-[var(--text-muted)]">暂无历史记录</p>}
            {records.map((record) => (
              <div key={record.date} className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[var(--border)] pt-1.5">
                <button
                  type="button"
                  disabled={isParsing}
                  className="liquid-chip rounded-full px-3 py-1.5 text-xs"
                  onClick={() => {
                    selectDate(record.date);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                >
                  {record.date} · {formatDuration(record.durationMinutes)} · 编辑
                </button>
                <InlineConfirm
                  label="删除"
                  disabled={isParsing}
                  message={`删除 ${record.date} 的睡眠记录？`}
                  onConfirm={() => {
                    onDeleteSleep(record.date);
                    if (selectedDate === record.date) selectDate(record.date, true);
                  }}
                />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
