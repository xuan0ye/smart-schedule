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
import { analyzeSleepInsights } from '../lib/circadian';
import {
  computeSleepDurationMinutes,
  formatDuration,
  getCurrentTimeStr,
  getTodayDateStr,
  uid,
} from '../lib/time';
import type { AIConfig, SleepRecord } from '../types/schedule';

interface SleepPanelProps {
  records: SleepRecord[];
  aiConfig: AIConfig;
  isGenerating: boolean;
  onSaveSleepAndGenerate: (record: SleepRecord, extraNote: string, useAI: boolean) => Promise<void>;
  onGoSettings: () => void;
}

function compressImageToDataUrl(file: File, maxDim = 1080): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = String(reader.result || '');
      if (!rawDataUrl) {
        reject(new Error('图片内容为空'));
        return;
      }
      const img = new Image();
      const timer = window.setTimeout(() => resolve(rawDataUrl), 6000);
      img.onload = () => {
        window.clearTimeout(timer);
        try {
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        resolve(rawDataUrl);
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
  isGenerating,
  onSaveSleepAndGenerate,
  onGoSettings,
}: SleepPanelProps) {
  const today = getTodayDateStr();
  const todayRecord = records.find((r) => r.date === today);

  const [bedTime, setBedTime] = useState(todayRecord?.bedTime || '23:30');
  const [wakeTime, setWakeTime] = useState(todayRecord?.wakeTime || '07:25');
  const [qualityScore, setQualityScore] = useState(todayRecord?.qualityScore || 83);
  const [deepSleepMinutes, setDeepSleepMinutes] = useState<string>(
    todayRecord?.deepSleepMinutes ? String(todayRecord.deepSleepMinutes) : ''
  );
  const [feeling, setFeeling] = useState<1 | 2 | 3 | 4 | 5>(todayRecord?.feeling || 4);
  const [source, setSource] = useState<SleepRecord['source']>(todayRecord?.source || 'manual');
  const [extraNote, setExtraNote] = useState('');
  const [showMore, setShowMore] = useState(false);

  const [isParsing, setIsParsing] = useState(false);
  const [parseMessage, setParseMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const durationMinutes = computeSleepDurationMinutes(bedTime, wakeTime);
  const insights = analyzeSleepInsights(records, aiConfig.targetSleepHours);
  const hasVisionKey = Boolean((aiConfig.visionApiKey || aiConfig.apiKey).trim());
  const hasMainKey = Boolean(aiConfig.apiKey.trim());

  const handleScreenshotChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseMessage(null);
    setIsParsing(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      const parsed = await parseWatchSleepScreenshot(dataUrl, aiConfig);
      setBedTime(parsed.bedTime);
      setWakeTime(parsed.wakeTime);
      setQualityScore(parsed.qualityScore);
      if (parsed.deepSleepMinutes !== undefined) {
        setDeepSleepMinutes(String(parsed.deepSleepMinutes));
      }
      setSource('watch_screenshot');
      setParseMessage({
        type: 'ok',
        text: `已识别：${parsed.bedTime} → ${parsed.wakeTime}（${formatDuration(parsed.durationMinutes)}，评分 ${parsed.qualityScore}）。点下方保存即可更新今日安排。`,
      });
    } catch (err) {
      setParseMessage({
        type: 'err',
        text: err instanceof Error ? err.message : '截图识别失败，请在「我的 → AI 配置」测试识图模型',
      });
    } finally {
      setIsParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async () => {
    const record: SleepRecord = {
      id: todayRecord?.id || uid('sleep'),
      date: today,
      bedTime,
      wakeTime,
      durationMinutes,
      qualityScore,
      deepSleepMinutes: Number.parseInt(deepSleepMinutes, 10) || undefined,
      feeling,
      source,
      note: extraNote.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    await onSaveSleepAndGenerate(record, extraNote.trim(), hasMainKey);
  };

  const chartRecords = [...records].slice(0, 7).reverse();
  const targetMin = Math.round(aiConfig.targetSleepHours * 60);

  return (
    <div className="space-y-3.5">
      {/* Universal Watch Screenshot Card */}
      <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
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
          className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-semibold transition active:scale-[0.98] disabled:opacity-60"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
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
      <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[var(--text)]">今日睡眠记录</h3>
            <p className="text-[11px] text-[var(--text-muted)]">
              总时长{' '}
              <strong className="font-mono text-[var(--text)]">
                {formatDuration(durationMinutes)}
              </strong>
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setWakeTime(getCurrentTimeStr());
              setSource('manual');
            }}
            className="inline-flex items-center gap-1 rounded-xl bg-[var(--accent-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--accent-text)] active:scale-95"
          >
            <Sun className="h-3.5 w-3.5" />
            我刚醒
          </button>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl bg-[var(--surface-2)] p-3">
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
          <div className="rounded-2xl bg-[var(--surface-2)] p-3">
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
                className="rounded-xl py-2 text-xs font-semibold transition"
                style={
                  active
                    ? { backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }
                    : { backgroundColor: 'var(--surface-2)', color: 'var(--text-secondary)' }
                }
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setShowMore((v) => !v)}
          className="mt-3 flex w-full items-center justify-between rounded-xl bg-[var(--surface-2)] px-3 py-2 text-[11px] font-medium text-[var(--text-muted)]"
        >
          <span>补充今日备注或手环评分（可选）</span>
          {showMore ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>

        {showMore && (
          <div className="mt-2.5 space-y-2.5 rounded-2xl bg-[var(--surface-2)] p-3">
            <input
              type="text"
              value={extraNote}
              onChange={(e) => setExtraNote(e.target.value)}
              placeholder="今日特别安排，如：下午3点开会 / 今天有点累排松一点"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text)] outline-none"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="flex justify-between text-[11px] text-[var(--text-secondary)]">
                  <span>睡眠评分</span>
                  <span className="font-mono font-bold text-[var(--accent-text)]">{qualityScore}</span>
                </label>
                <input
                  type="range"
                  min={40}
                  max={100}
                  value={qualityScore}
                  onChange={(e) => setQualityScore(Number(e.target.value))}
                  className="mt-1.5 w-full accent-[var(--accent)]"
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
          disabled={isGenerating}
          onClick={handleSubmit}
          className="mt-3.5 inline-flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-xs font-bold transition active:scale-[0.98] disabled:opacity-60"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
        >
          {isGenerating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              正在更新今日安排...
            </>
          ) : (
            '保存并更新今日安排'
          )}
        </button>
      </div>

      {/* 7-day Sleep Chart */}
      <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <TrendingUp className="h-4 w-4 text-[var(--accent-text)]" />
            <h3 className="text-sm font-bold text-[var(--text)]">近 7 天睡眠</h3>
          </div>
          <span className="text-xs text-[var(--text-muted)]">
            均值{' '}
            <strong className="font-mono text-[var(--text)]">
              {formatDuration(insights.avgDurationMinutes)}
            </strong>
          </span>
        </div>

        {chartRecords.length > 0 && (
          <div className="mt-3.5 flex h-24 items-end justify-between gap-2 px-1">
            {chartRecords.map((rec) => {
              const pct = Math.min(100, Math.max(18, Math.round((rec.durationMinutes / 540) * 100)));
              const metTarget = rec.durationMinutes >= targetMin;
              return (
                <div key={rec.id} className="flex flex-1 flex-col items-center gap-1">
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
    </div>
  );
}
