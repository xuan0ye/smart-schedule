import { useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Loader2,
  Moon,
  Sparkles,
  Sun,
  TrendingUp,
  Upload,
  Watch,
} from 'lucide-react';
import { parseHuaweiSleepScreenshot } from '../lib/aiService';
import { analyzeSleepInsights } from '../lib/circadian';
import {
  computeSleepDurationMinutes,
  formatChineseDate,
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
    reader.onerror = () => reject(new Error('读取相册图片失败，请确认已允许存储/相册权限'));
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

  const [bedTime, setBedTime] = useState(todayRecord?.bedTime || '23:40');
  const [wakeTime, setWakeTime] = useState(todayRecord?.wakeTime || '07:25');
  const [qualityScore, setQualityScore] = useState(todayRecord?.qualityScore || 83);
  const [deepSleepMinutes, setDeepSleepMinutes] = useState<string>(
    todayRecord?.deepSleepMinutes ? String(todayRecord.deepSleepMinutes) : '105'
  );
  const [feeling, setFeeling] = useState<1 | 2 | 3 | 4 | 5>(todayRecord?.feeling || 4);
  const [source, setSource] = useState<SleepRecord['source']>(todayRecord?.source || 'manual');
  const [extraNote, setExtraNote] = useState('');

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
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
      setPreviewUrl(dataUrl);
      const parsed = await parseHuaweiSleepScreenshot(dataUrl, aiConfig);
      setBedTime(parsed.bedTime);
      setWakeTime(parsed.wakeTime);
      setQualityScore(parsed.qualityScore);
      if (parsed.deepSleepMinutes !== undefined) {
        setDeepSleepMinutes(String(parsed.deepSleepMinutes));
      }
      setSource('huawei_screenshot');
      setParseMessage({
        type: 'ok',
        text: `识图成功：${parsed.bedTime} 入睡 → ${parsed.wakeTime} 起床（${formatDuration(parsed.durationMinutes)}，评分 ${parsed.qualityScore}）。${parsed.summary || ''}`,
      });
    } catch (err) {
      setParseMessage({
        type: 'err',
        text: err instanceof Error ? err.message : '截图识别失败，请检查视觉模型配置后重试',
      });
    } finally {
      setIsParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDemoHuaweiParse = () => {
    setBedTime('23:52');
    setWakeTime('07:18');
    setQualityScore(81);
    setDeepSleepMinutes('98');
    setFeeling(4);
    setSource('huawei_screenshot');
    setParseMessage({
      type: 'ok',
      text: '已载入模拟华为手环数据（23:52 → 07:18，7小时26分，评分81）。配置通义千问/Gemini API Key 后即可真实识图。',
    });
  };

  const handleSubmit = async (useAI: boolean) => {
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
    await onSaveSleepAndGenerate(record, extraNote.trim(), useAI);
  };

  const chartRecords = [...records].slice(0, 7).reverse();
  const targetMin = Math.round(aiConfig.targetSleepHours * 60);

  return (
    <div className="space-y-4">
      {/* Huawei Band Screenshot Import Card */}
      <div className="rounded-3xl border border-blue-200/80 bg-gradient-to-br from-blue-50 via-white to-sky-50 p-4 shadow-xs">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-sm">
              <Watch className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">华为手环睡眠截图 · AI 自动导入</h2>
              <p className="text-[11px] text-slate-500">
                在「华为运动健康」截一张昨晚睡眠详情图，直接上传自动提取数据
              </p>
            </div>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleScreenshotChange}
          className="hidden"
        />

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isParsing}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-blue-600 px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm transition active:scale-95 disabled:opacity-60"
          >
            {isParsing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                正在 AI 识图解析...
              </>
            ) : (
              <>
                <Camera className="h-4 w-4" />
                选择华为运动健康截图
              </>
            )}
          </button>

          {!hasVisionKey && (
            <button
              type="button"
              onClick={handleDemoHuaweiParse}
              className="inline-flex items-center gap-1 rounded-2xl border border-blue-200 bg-white px-3 py-2.5 text-xs font-semibold text-blue-700 transition active:scale-95"
            >
              <Upload className="h-3.5 w-3.5" />
              模拟导入
            </button>
          )}
        </div>

        {!hasVisionKey && (
          <div className="mt-2.5 flex items-center justify-between rounded-xl bg-white/80 px-3 py-2 text-[11px] text-slate-600">
            <span>配置视觉模型 Key 后即可直接识别手环截图</span>
            <button onClick={onGoSettings} className="font-semibold text-blue-600 underline">
              去配置
            </button>
          </div>
        )}

        {previewUrl && (
          <div className="mt-3 flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-2">
            <img
              src={previewUrl}
              alt="华为睡眠截图预览"
              className="h-16 w-12 rounded-xl object-cover"
            />
            <div className="text-xs text-slate-600">
              <p className="font-semibold text-slate-800">已加载睡眠截图</p>
              <p className="text-[11px] text-slate-500">下方表单已自动同步解析结果，可微调后保存。</p>
            </div>
          </div>
        )}

        {parseMessage && (
          <div
            className={`mt-2.5 break-all rounded-xl px-3 py-2 text-xs leading-relaxed ${
              parseMessage.type === 'ok'
                ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
            }`}
          >
            {parseMessage.text}
          </div>
        )}
      </div>

      {/* Sleep Check-in Form */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">今日起床打卡 & 睡眠记录</h3>
            <p className="text-[11px] text-slate-500">{formatChineseDate(today)}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setWakeTime(getCurrentTimeStr());
              setSource('manual');
            }}
            className="inline-flex items-center gap-1 rounded-xl bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200 transition active:scale-95"
          >
            <Sun className="h-3.5 w-3.5" />
            我刚醒 ({getCurrentTimeStr()})
          </button>
        </div>

        <div className="mt-3.5 grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-slate-50 p-3">
            <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
              <Moon className="h-3.5 w-3.5 text-indigo-500" />
              昨晚入睡
            </label>
            <input
              type="time"
              value={bedTime}
              onChange={(e) => setBedTime(e.target.value)}
              className="mt-1 w-full bg-transparent font-mono text-lg font-bold text-slate-900 outline-none"
            />
          </div>
          <div className="rounded-2xl bg-slate-50 p-3">
            <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">
              <Sun className="h-3.5 w-3.5 text-amber-500" />
              今早起床
            </label>
            <input
              type="time"
              value={wakeTime}
              onChange={(e) => setWakeTime(e.target.value)}
              className="mt-1 w-full bg-transparent font-mono text-lg font-bold text-slate-900 outline-none"
            />
          </div>
        </div>

        {/* Computed summary strip */}
        <div className="mt-3 flex items-center justify-between rounded-2xl bg-slate-900 px-3.5 py-2.5 text-xs text-white">
          <span>昨晚总睡眠时长</span>
          <span className="font-mono text-sm font-bold text-sky-300">
            {formatDuration(durationMinutes)}
          </span>
        </div>

        <div className="mt-3.5 grid grid-cols-2 gap-3">
          <div>
            <label className="flex items-center justify-between text-xs font-semibold text-slate-700">
              <span>手环睡眠评分</span>
              <span className="font-mono text-blue-600">{qualityScore} 分</span>
            </label>
            <input
              type="range"
              min={40}
              max={100}
              value={qualityScore}
              onChange={(e) => setQualityScore(Number(e.target.value))}
              className="mt-2 w-full accent-blue-600"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-700">深睡时长（分钟，可选）</label>
            <input
              type="number"
              min={0}
              max={360}
              value={deepSleepMinutes}
              onChange={(e) => setDeepSleepMinutes(e.target.value)}
              placeholder="例如 110"
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-sm outline-none focus:border-blue-500"
            />
          </div>
        </div>

        <div className="mt-3.5">
          <label className="text-xs font-semibold text-slate-700">醒来精力体感</label>
          <div className="mt-1.5 grid grid-cols-5 gap-1.5">
            {(
              [
                { v: 1, label: '很困' },
                { v: 2, label: '偏累' },
                { v: 3, label: '一般' },
                { v: 4, label: '清醒' },
                { v: 5, label: '满血' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.v}
                type="button"
                onClick={() => setFeeling(opt.v)}
                className={`rounded-xl py-2 text-xs font-semibold transition ${
                  feeling === opt.v
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3.5">
          <label className="text-xs font-semibold text-slate-700">
            今天有什么特别安排？（告诉 AI）
          </label>
          <input
            type="text"
            value={extraNote}
            onChange={(e) => setExtraNote(e.target.value)}
            placeholder="例如：下午3点要开组会 / 今天想多背一轮六级单词 / 稍微有点累"
            className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-blue-500 focus:bg-white"
          />
        </div>

        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            disabled={isGenerating}
            onClick={() => handleSubmit(hasMainKey)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 px-4 py-3 text-xs font-bold text-white shadow-md transition active:scale-[0.98] disabled:opacity-60"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                正在为你规划今日节律日程...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4 text-amber-300" />
                {hasMainKey ? '保存睡眠并用 AI 定制今日日程' : '保存睡眠并按科学节律生成今日日程'}
              </>
            )}
          </button>

          {hasMainKey && (
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => handleSubmit(false)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 py-2 text-[11px] font-semibold text-slate-600"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              离线秒排（使用内置昼夜节律算法）
            </button>
          )}
        </div>
      </div>

      {/* 7-day Sleep Trend & Sleep Debt */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <TrendingUp className="h-4 w-4 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900">近 7 天睡眠节律 & 睡眠债</h3>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              insights.recoveryMode
                ? 'bg-amber-50 text-amber-700'
                : 'bg-emerald-50 text-emerald-700'
            }`}
          >
            {insights.energyLabel}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-slate-50 p-2.5">
            <p className="text-[11px] text-slate-500">近期均值</p>
            <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
              {formatDuration(insights.avgDurationMinutes)}
            </p>
          </div>
          <div className="rounded-2xl bg-slate-50 p-2.5">
            <p className="text-[11px] text-slate-500">累计睡眠债</p>
            <p
              className={`mt-0.5 font-mono text-sm font-bold ${
                insights.sleepDebtMinutes > 60 ? 'text-amber-600' : 'text-emerald-600'
              }`}
            >
              {insights.sleepDebtMinutes > 0 ? formatDuration(insights.sleepDebtMinutes) : '无欠觉'}
            </p>
          </div>
          <div className="rounded-2xl bg-slate-50 p-2.5">
            <p className="text-[11px] text-slate-500">目标睡眠</p>
            <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
              {aiConfig.targetSleepHours}小时
            </p>
          </div>
        </div>

        {/* Bar Chart */}
        {chartRecords.length > 0 && (
          <div className="mt-4">
            <div className="flex h-28 items-end justify-between gap-2 px-1">
              {chartRecords.map((rec) => {
                const pct = Math.min(100, Math.max(18, Math.round((rec.durationMinutes / 540) * 100)));
                const metTarget = rec.durationMinutes >= targetMin;
                const hoursText = (rec.durationMinutes / 60).toFixed(1);
                return (
                  <div key={rec.id} className="flex flex-1 flex-col items-center gap-1">
                    <span className="font-mono text-[10px] font-semibold text-slate-500">
                      {hoursText}h
                    </span>
                    <div className="flex h-20 w-full items-end justify-center">
                      <div
                        className={`w-full max-w-[26px] rounded-t-xl transition-all ${
                          metTarget
                            ? 'bg-gradient-to-t from-blue-600 to-sky-400'
                            : 'bg-gradient-to-t from-amber-500 to-amber-300'
                        }`}
                        style={{ height: `${pct}%` }}
                      />
                    </div>
                    <span className="text-[10px] text-slate-400">{rec.date.slice(5)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
