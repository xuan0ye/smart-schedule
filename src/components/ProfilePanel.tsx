import { useRef, useState } from 'react';
import {
  Bell,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  ListChecks,
  Loader2,
  RotateCcw,
  Smartphone,
  Upload,
} from 'lucide-react';
import { testAIConnection, testVisionConnection } from '../lib/aiService';
import { CATEGORY_META } from '../lib/circadian';
import { isNativeAndroid } from '../lib/nativeBridge';
import {
  getWebNotificationStatus,
  requestNotificationPermission,
  sendTestNotification,
} from '../lib/notifications';
import { AI_PROVIDER_PRESETS, exportAllData, importAllData } from '../lib/storage';
import { computeCaffeineCutoff } from '../lib/time';
import type { AIConfig, AIProviderPreset, HabitTemplate, NotificationPrefs } from '../types/schedule';
import { HabitsPanel } from './HabitsPanel';

interface ProfilePanelProps {
  habits: HabitTemplate[];
  aiConfig: AIConfig;
  notifPrefs: NotificationPrefs;
  onChangeHabits: (habits: HabitTemplate[]) => void;
  onChangeAIConfig: (config: AIConfig) => void;
  onChangeNotifPrefs: (prefs: NotificationPrefs) => void;
  onDataImported: () => void;
  onRestartSurvey: () => void;
}

const PROVIDERS = Object.keys(AI_PROVIDER_PRESETS) as AIProviderPreset[];

export function ProfilePanel({
  habits,
  aiConfig,
  notifPrefs,
  onChangeHabits,
  onChangeAIConfig,
  onChangeNotifPrefs,
  onDataImported,
  onRestartSurvey,
}: ProfilePanelProps) {
  const [openSection, setOpenSection] = useState<'habits' | 'ai' | 'devices' | null>(null);
  const [deviceTab, setDeviceTab] = useState<'android' | 'ios' | 'desktop'>('android');

  const [showKey, setShowKey] = useState(false);
  const [showSeparateVision, setShowSeparateVision] = useState(
    () =>
      Boolean(aiConfig.visionApiKey?.trim()) ||
      (Boolean(aiConfig.visionBaseUrl?.trim()) &&
        aiConfig.visionBaseUrl.trim() !== aiConfig.baseUrl.trim())
  );
  const [testing, setTesting] = useState<'text' | 'vision' | null>(null);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [notifMsg, setNotifMsg] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const enabledHabits = habits.filter((h) => h.enabled);
  const hasAIKey = Boolean(aiConfig.apiKey.trim());
  const cutoffPreview = computeCaffeineCutoff(
    aiConfig.targetBedTime,
    aiConfig.caffeineCutoffHoursBeforeBed
  );

  const toggleSection = (key: 'habits' | 'ai' | 'devices') => {
    setOpenSection((prev) => (prev === key ? null : key));
  };

  const handleSelectProvider = (provider: AIProviderPreset) => {
    const p = AI_PROVIDER_PRESETS[provider];
    const needSeparate = provider === 'deepseek';
    setShowSeparateVision(needSeparate);
    onChangeAIConfig({
      ...aiConfig,
      provider,
      baseUrl: p.baseUrl,
      model: p.defaultModel,
      visionBaseUrl: needSeparate ? AI_PROVIDER_PRESETS.qwen.baseUrl : '',
      visionApiKey: needSeparate ? aiConfig.visionApiKey : '',
      visionModel: p.defaultVisionModel,
    });
  };

  const handleTestAPI = async () => {
    setTesting('text');
    setTestResult(null);
    try {
      const reply = await testAIConnection(aiConfig);
      setTestResult({ ok: true, msg: `排程模型（${aiConfig.model}）正常：${reply}` });
    } catch (err) {
      setTestResult({
        ok: false,
        msg: err instanceof Error ? err.message : '连接失败，请检查接口地址与 Key',
      });
    } finally {
      setTesting(null);
    }
  };

  const handleTestVision = async () => {
    setTesting('vision');
    setTestResult(null);
    try {
      const reply = await testVisionConnection(aiConfig);
      const m = (aiConfig.visionModel || aiConfig.model).trim();
      setTestResult({ ok: true, msg: `识图模型（${m}）正常：${reply}` });
    } catch (err) {
      setTestResult({
        ok: false,
        msg: err instanceof Error ? err.message : '识图测试失败，请更换支持图片的模型名',
      });
    } finally {
      setTesting(null);
    }
  };

  const handleEnableNotifications = async () => {
    const status = await requestNotificationPermission();
    if (status === 'granted') {
      onChangeNotifPrefs({ ...notifPrefs, enabled: true });
      const sent = await sendTestNotification(notifPrefs);
      setNotifMsg(sent ? '已授权并发送测试提醒！' : '已开启通知权限！');
    } else if (status === 'unsupported') {
      setNotifMsg('当前浏览器不支持系统通知，添加到主屏幕或使用 Android 客户端可获得原生提醒。');
    } else {
      setNotifMsg('通知权限未开启，请在手机系统设置中允许通知。');
    }
  };

  const handleExport = () => {
    const data = exportAllData();
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rhythmai-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMsg('已导出备份文件。');
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      importAllData(text);
      onDataImported();
      setBackupMsg('数据恢复成功！');
    } catch (err) {
      setBackupMsg(err instanceof Error ? err.message : '导入失败');
    } finally {
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-3">
      {/* 1. My Rhythm & Habits Summary */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
              <ListChecks className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">我的日常节奏</h2>
              <p className="text-[11px] text-slate-500">
                已开启 {enabledHabits.length} 项 · 目标 {aiConfig.targetBedTime} 入睡（咖啡因截止 {cutoffPreview}）
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRestartSurvey}
            className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 active:scale-95"
          >
            <RotateCcw className="h-3 w-3" />
            重选偏好
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {enabledHabits.map((h) => (
            <span
              key={h.id}
              className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700"
            >
              <span>{CATEGORY_META[h.category].emoji}</span>
              <span>{h.title}</span>
            </span>
          ))}
        </div>

        <button
          type="button"
          onClick={() => toggleSection('habits')}
          className="mt-3 flex w-full items-center justify-between rounded-2xl bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700"
        >
          <span>精细调整每日习惯（增删 / 改时长）</span>
          {openSection === 'habits' ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {openSection === 'habits' && (
          <div className="mt-3 border-t border-slate-100 pt-3">
            <HabitsPanel habits={habits} onChangeHabits={onChangeHabits} />
          </div>
        )}
      </div>

      {/* 2. Calm Notification Controls */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
              <Bell className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">防忘提醒</h3>
              <p className="text-[11px] text-slate-500">
                {isNativeAndroid() ? 'Android 原生通知已就绪' : `浏览器提醒 (${getWebNotificationStatus()})`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleEnableNotifications}
            className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white active:scale-95"
          >
            测试提醒
          </button>
        </div>

        {notifMsg && <p className="rounded-xl bg-blue-50 px-3 py-2 text-xs text-blue-800">{notifMsg}</p>}

        <label className="flex items-center justify-between rounded-2xl bg-slate-50 px-3.5 py-2.5 text-xs">
          <span className="font-medium text-slate-700">到点提醒 & 超时未打卡二次提醒</span>
          <input
            type="checkbox"
            checked={notifPrefs.enabled}
            onChange={(e) => onChangeNotifPrefs({ ...notifPrefs, enabled: e.target.checked })}
            className="h-4 w-4 accent-blue-600"
          />
        </label>

        <label className="flex items-center justify-between rounded-2xl bg-slate-50 px-3.5 py-2.5 text-xs">
          <span className="font-medium text-slate-700">锁屏 / 状态栏常驻当前任务（Android App）</span>
          <input
            type="checkbox"
            checked={notifPrefs.ongoingLockScreenCard}
            onChange={(e) =>
              onChangeNotifPrefs({ ...notifPrefs, ongoingLockScreenCard: e.target.checked })
            }
            className="h-4 w-4 accent-blue-600"
          />
        </label>
      </div>

      {/* 3. Collapsible AI Config */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs">
        <button
          type="button"
          onClick={() => toggleSection('ai')}
          className="flex w-full items-center justify-between text-left"
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-violet-50 text-violet-600">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">AI 模型与手表识图配置</h3>
              <p className="text-[11px] text-slate-500">
                {hasAIKey
                  ? `已连接 · ${aiConfig.model} / 识图 ${aiConfig.visionModel || aiConfig.model}`
                  : '选填：不填也能用科学节律排程，填 Key 解锁 AI 与截图识图'}
              </p>
            </div>
          </div>
          {openSection === 'ai' ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
          )}
        </button>

        {openSection === 'ai' && (
          <div className="mt-4 space-y-3 border-t border-slate-100 pt-3.5">
            <div className="flex flex-wrap gap-1.5">
              {PROVIDERS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => handleSelectProvider(p)}
                  className={`rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
                    aiConfig.provider === p
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {AI_PROVIDER_PRESETS[p].label}
                </button>
              ))}
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">API Base URL</label>
              <input
                type="url"
                value={aiConfig.baseUrl}
                onChange={(e) =>
                  onChangeAIConfig({
                    ...aiConfig,
                    baseUrl: e.target.value,
                    visionBaseUrl: showSeparateVision ? aiConfig.visionBaseUrl : '',
                  })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs outline-none focus:border-blue-500 focus:bg-white"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">API Key（仅存本机）</label>
              <div className="mt-1 flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 focus-within:border-blue-500 focus-within:bg-white">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={aiConfig.apiKey}
                  onChange={(e) => onChangeAIConfig({ ...aiConfig, apiKey: e.target.value })}
                  placeholder="sk-..."
                  className="w-full bg-transparent font-mono text-xs outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-xs font-semibold text-slate-700">排程模型名</label>
                <input
                  type="text"
                  value={aiConfig.model}
                  onChange={(e) => onChangeAIConfig({ ...aiConfig, model: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs outline-none focus:border-blue-500 focus:bg-white"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700">手表截图识图模型</label>
                <input
                  type="text"
                  value={aiConfig.visionModel}
                  onChange={(e) => onChangeAIConfig({ ...aiConfig, visionModel: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs outline-none focus:border-blue-500 focus:bg-white"
                />
              </div>
            </div>

            {aiConfig.provider === 'qwen' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-500">百炼识图推荐：</span>
                {['qwen-vl-plus', 'qwen-vl-max', 'qwen2.5-vl-72b-instruct', 'qwen3-vl-plus'].map(
                  (m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onChangeAIConfig({ ...aiConfig, visionModel: m })}
                      className={`rounded-lg px-2 py-0.5 font-mono text-[10px] font-medium ${
                        aiConfig.visionModel === m
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {m}
                    </button>
                  )
                )}
              </div>
            )}

            <label className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-[11px]">
              <span className="font-medium text-slate-600">为识图单独指定接口和 Key</span>
              <input
                type="checkbox"
                checked={showSeparateVision}
                onChange={(e) => {
                  const enabled = e.target.checked;
                  setShowSeparateVision(enabled);
                  if (!enabled) {
                    onChangeAIConfig({ ...aiConfig, visionBaseUrl: '', visionApiKey: '' });
                  }
                }}
                className="h-4 w-4 accent-blue-600"
              />
            </label>

            {showSeparateVision && (
              <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50/70 p-3">
                <input
                  type="url"
                  value={aiConfig.visionBaseUrl}
                  onChange={(e) => onChangeAIConfig({ ...aiConfig, visionBaseUrl: e.target.value })}
                  placeholder="识图专用 Base URL（留空复用上方）"
                  className="w-full rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 font-mono text-[11px] outline-none"
                />
                <input
                  type="password"
                  value={aiConfig.visionApiKey}
                  onChange={(e) => onChangeAIConfig({ ...aiConfig, visionApiKey: e.target.value })}
                  placeholder="识图专用 API Key（留空复用上方）"
                  className="w-full rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 font-mono text-[11px] outline-none"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={testing !== null}
                onClick={handleTestAPI}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-blue-600 py-2.5 text-xs font-semibold text-white active:scale-95 disabled:opacity-60"
              >
                {testing === 'text' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                测试排程模型
              </button>
              <button
                type="button"
                disabled={testing !== null}
                onClick={handleTestVision}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-slate-900 py-2.5 text-xs font-semibold text-white active:scale-95 disabled:opacity-60"
              >
                {testing === 'vision' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                测试识图模型
              </button>
            </div>

            {testResult && (
              <div
                className={`break-all rounded-xl px-3 py-2 text-xs leading-relaxed ${
                  testResult.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-700'
                }`}
              >
                {testResult.msg}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="rounded-xl bg-slate-50 p-2.5">
                <label className="text-[11px] text-slate-500">目标入睡时间</label>
                <input
                  type="time"
                  value={aiConfig.targetBedTime}
                  onChange={(e) => onChangeAIConfig({ ...aiConfig, targetBedTime: e.target.value })}
                  className="mt-1 w-full bg-transparent font-mono text-sm font-bold outline-none"
                />
              </div>
              <div className="rounded-xl bg-slate-50 p-2.5">
                <label className="text-[11px] text-slate-500">目标睡眠（小时）</label>
                <input
                  type="number"
                  min={5.5}
                  max={10}
                  step={0.5}
                  value={aiConfig.targetSleepHours}
                  onChange={(e) =>
                    onChangeAIConfig({ ...aiConfig, targetSleepHours: Number(e.target.value) || 7.5 })
                  }
                  className="mt-1 w-full bg-transparent font-mono text-sm font-bold outline-none"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 4. Collapsible Cross-OS Guide & Backup */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xs">
        <button
          type="button"
          onClick={() => toggleSection('devices')}
          className="flex w-full items-center justify-between text-left"
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
              <Smartphone className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">全设备适配与数据备份</h3>
              <p className="text-[11px] text-slate-500">Android / iPhone / 电脑使用与备份恢复</p>
            </div>
          </div>
          {openSection === 'devices' ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
          )}
        </button>

        {openSection === 'devices' && (
          <div className="mt-3.5 space-y-3 border-t border-slate-100 pt-3">
            <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-100 p-1">
              {(
                [
                  { id: 'android', label: 'Android' },
                  { id: 'ios', label: 'iPhone / iPad' },
                  { id: 'desktop', label: '电脑浏览器' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDeviceTab(t.id)}
                  className={`rounded-xl py-1.5 text-xs font-semibold transition ${
                    deviceTab === t.id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {deviceTab === 'android' && (
              <ul className="space-y-1.5 text-xs leading-relaxed text-slate-600">
                <li>• 支持所有品牌 Android 手机（小米、华为、荣耀、OPPO、vivo、三星、Pixel 等）。</li>
                <li>• 安装 APK 后，长按桌面 → 添加小部件 → 选「朝夕智排」即可放桌面。</li>
                <li>• 如需准时后台提醒，请在系统设置中开启自启动、允许锁屏通知并设为省电无限制。</li>
              </ul>
            )}

            {deviceTab === 'ios' && (
              <ul className="space-y-1.5 text-xs leading-relaxed text-slate-600">
                <li>• 用 Safari 打开网页版 → 点底部分享按钮 → 「添加到主屏幕」，即可全屏使用。</li>
                <li>• Apple Watch 用户直接在「健康 App」截一张睡眠页上传即可自动识别。</li>
              </ul>
            )}

            {deviceTab === 'desktop' && (
              <ul className="space-y-1.5 text-xs leading-relaxed text-slate-600">
                <li>• Chrome / Edge 地址栏右侧点「安装应用」即可变成独立桌面窗口。</li>
                <li>• 开启浏览器通知权限后，工作学习时会在右下角定时提醒。</li>
              </ul>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 py-2 text-xs font-semibold text-slate-700"
              >
                <Download className="h-3.5 w-3.5" />
                导出备份
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 py-2 text-xs font-semibold text-slate-700"
              >
                <Upload className="h-3.5 w-3.5" />
                导入恢复
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept="application/json"
                onChange={handleImport}
                className="hidden"
              />
            </div>
            {backupMsg && <p className="text-xs text-blue-700">{backupMsg}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
