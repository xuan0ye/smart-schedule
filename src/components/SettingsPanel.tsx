import { useRef, useState } from 'react';
import {
  Bell,
  Bot,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
  Smartphone,
  Upload,
} from 'lucide-react';
import { testAIConnection, testVisionConnection } from '../lib/aiService';
import { isNativeAndroid } from '../lib/nativeBridge';
import {
  getWebNotificationStatus,
  requestNotificationPermission,
  sendTestNotification,
} from '../lib/notifications';
import { AI_PROVIDER_PRESETS, exportAllData, importAllData } from '../lib/storage';
import { computeCaffeineCutoff } from '../lib/time';
import type { AIConfig, AIProviderPreset, NotificationPrefs } from '../types/schedule';

interface SettingsPanelProps {
  aiConfig: AIConfig;
  notifPrefs: NotificationPrefs;
  onChangeAIConfig: (config: AIConfig) => void;
  onChangeNotifPrefs: (prefs: NotificationPrefs) => void;
  onDataImported: () => void;
}

const PROVIDERS = Object.keys(AI_PROVIDER_PRESETS) as AIProviderPreset[];

export function SettingsPanel({
  aiConfig,
  notifPrefs,
  onChangeAIConfig,
  onChangeNotifPrefs,
  onDataImported,
}: SettingsPanelProps) {
  const [showKey, setShowKey] = useState(false);
  const [showSeparateVision, setShowSeparateVision] = useState(
    () => Boolean(aiConfig.visionApiKey?.trim()) || (Boolean(aiConfig.visionBaseUrl?.trim()) && aiConfig.visionBaseUrl.trim() !== aiConfig.baseUrl.trim())
  );
  const [testing, setTesting] = useState<'text' | 'vision' | null>(null);
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [notifMsg, setNotifMsg] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const presetInfo = AI_PROVIDER_PRESETS[aiConfig.provider];
  const cutoffPreview = computeCaffeineCutoff(
    aiConfig.targetBedTime,
    aiConfig.caffeineCutoffHoursBeforeBed
  );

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
      setTestResult({ ok: true, msg: `排程模型（${aiConfig.model}）测试通过：${reply}` });
    } catch (err) {
      setTestResult({
        ok: false,
        msg: err instanceof Error ? err.message : '连接失败，请检查 Base URL、Key 和模型名',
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
      const effectiveModel = (aiConfig.visionModel || aiConfig.model).trim();
      setTestResult({ ok: true, msg: `识图模型（${effectiveModel}）测试通过：${reply}` });
    } catch (err) {
      setTestResult({
        ok: false,
        msg: err instanceof Error ? err.message : '识图测试失败，请检查识图模型名是否支持图片输入',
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
      setNotifMsg(sent ? '已授权并发送了一条测试通知！' : '已获得通知权限！');
    } else if (status === 'unsupported') {
      setNotifMsg('当前浏览器不支持系统通知，打包安装为安卓 APK 后将使用原生系统通知。');
    } else {
      setNotifMsg('通知权限被拒绝，请在小米手机「设置 → 应用管理 → 通知管理」中开启。');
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
    setBackupMsg('已导出本地数据备份 JSON 文件。');
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      importAllData(text);
      onDataImported();
      setBackupMsg('备份数据导入成功，页面已刷新同步！');
    } catch (err) {
      setBackupMsg(err instanceof Error ? err.message : '导入失败');
    } finally {
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-4">
      {/* AI Model Config */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">AI 大模型排程与识图配置</h2>
            <p className="text-[11px] text-slate-500">Key 仅保存在你手机本地，支持任意 OpenAI 兼容接口</p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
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
        <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
          💡 {presetInfo.hint}
        </p>

        <div className="mt-3 space-y-3">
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
            <label className="text-xs font-semibold text-slate-700">API Key</label>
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
              <label className="text-xs font-semibold text-slate-700">手环截图识图模型</label>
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
              <span className="text-[11px] text-slate-500">百炼常用识图模型：</span>
              {['qwen-vl-plus', 'qwen-vl-max', 'qwen2.5-vl-72b-instruct', 'qwen3-vl-plus'].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChangeAIConfig({ ...aiConfig, visionModel: m })}
                  className={`rounded-lg px-2 py-0.5 font-mono text-[10px] font-medium transition ${
                    aiConfig.visionModel === m
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          )}

          <label className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-[11px]">
            <span className="font-medium text-slate-600">
              为手环截图识图单独指定接口地址与 Key（关闭则自动复用上方地址和 Key）
            </span>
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
              className="ml-2 h-4 w-4 shrink-0 accent-blue-600"
            />
          </label>

          {showSeparateVision && (
            <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50/70 p-3">
              <p className="text-[11px] font-semibold text-amber-900">
                单独识图接口（仅当主模型不支持图片时开启；留空则复用主接口）
              </p>
              <input
                type="url"
                value={aiConfig.visionBaseUrl}
                onChange={(e) => onChangeAIConfig({ ...aiConfig, visionBaseUrl: e.target.value })}
                placeholder="识图接口 Base URL（留空复用主 Base URL）"
                className="w-full rounded-xl border border-amber-200 bg-white px-2.5 py-1.5 font-mono text-[11px] outline-none"
              />
              <input
                type="password"
                value={aiConfig.visionApiKey}
                onChange={(e) => onChangeAIConfig({ ...aiConfig, visionApiKey: e.target.value })}
                placeholder="识图专用 API Key（留空复用主 Key）"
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
              className={`rounded-xl px-3 py-2 text-xs break-all leading-relaxed ${
                testResult.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-700'
              }`}
            >
              {testResult.msg}
            </div>
          )}
        </div>
      </div>

      {/* Personal Circadian Profile */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs space-y-3">
        <h3 className="text-sm font-bold text-slate-900">个人节律与作息偏好</h3>
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-2xl bg-slate-50 p-2.5">
            <label className="text-[11px] text-slate-500">目标入睡</label>
            <input
              type="time"
              value={aiConfig.targetBedTime}
              onChange={(e) => onChangeAIConfig({ ...aiConfig, targetBedTime: e.target.value })}
              className="mt-1 w-full bg-transparent font-mono text-sm font-bold outline-none"
            />
          </div>
          <div className="rounded-2xl bg-slate-50 p-2.5">
            <label className="text-[11px] text-slate-500">目标睡眠(h)</label>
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
          <div className="rounded-2xl bg-slate-50 p-2.5">
            <label className="text-[11px] text-slate-500">咖啡因保护</label>
            <input
              type="number"
              min={5}
              max={12}
              value={aiConfig.caffeineCutoffHoursBeforeBed}
              onChange={(e) =>
                onChangeAIConfig({
                  ...aiConfig,
                  caffeineCutoffHoursBeforeBed: Number(e.target.value) || 8,
                })
              }
              className="mt-1 w-full bg-transparent font-mono text-sm font-bold outline-none"
            />
          </div>
        </div>
        <p className="text-[11px] text-slate-500">
          ☕ 当前设置下，咖啡与下午茶将严格安排在 <strong className="font-mono text-slate-800">{cutoffPreview}</strong> 之前，避免晚上失眠。
        </p>

        <div>
          <label className="text-xs font-semibold text-slate-700">给 AI 的个人画像说明</label>
          <textarea
            rows={3}
            value={aiConfig.userPersona}
            onChange={(e) => onChangeAIConfig({ ...aiConfig, userPersona: e.target.value })}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs leading-relaxed outline-none focus:border-blue-500 focus:bg-white"
          />
        </div>
      </div>

      {/* Notification & Anti-forget Settings */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Bell className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">防忘提醒与锁屏常驻</h3>
              <p className="text-[11px] text-slate-500">
                运行环境：{isNativeAndroid() ? '小米 Android 原生 App 模式' : `Web/PWA (${getWebNotificationStatus()})`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleEnableNotifications}
            className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white active:scale-95"
          >
            授权 / 测试
          </button>
        </div>

        {notifMsg && (
          <div className="rounded-xl bg-blue-50 px-3 py-2 text-xs text-blue-800">{notifMsg}</div>
        )}

        <div className="space-y-2.5 pt-1 text-xs">
          <label className="flex items-center justify-between rounded-2xl bg-slate-50 px-3 py-2.5">
            <span className="font-medium text-slate-700">开启到点提醒 & 超时未打卡二次催促</span>
            <input
              type="checkbox"
              checked={notifPrefs.enabled}
              onChange={(e) => onChangeNotifPrefs({ ...notifPrefs, enabled: e.target.checked })}
              className="h-4 w-4 accent-blue-600"
            />
          </label>
          <label className="flex items-center justify-between rounded-2xl bg-slate-50 px-3 py-2.5">
            <span className="font-medium text-slate-700">小米锁屏/状态栏常驻当前任务卡片（APK）</span>
            <input
              type="checkbox"
              checked={notifPrefs.ongoingLockScreenCard}
              onChange={(e) =>
                onChangeNotifPrefs({ ...notifPrefs, ongoingLockScreenCard: e.target.checked })
              }
              className="h-4 w-4 accent-blue-600"
            />
          </label>
          <div className="flex items-center justify-between rounded-2xl bg-slate-50 px-3 py-2.5">
            <span className="font-medium text-slate-700">超时未打卡二次催促间隔</span>
            <select
              value={notifPrefs.overdueFollowUpMinutes}
              onChange={(e) =>
                onChangeNotifPrefs({
                  ...notifPrefs,
                  overdueFollowUpMinutes: Number(e.target.value),
                })
              }
              className="rounded-lg bg-white px-2 py-1 font-mono text-xs font-bold outline-none"
            >
              <option value={5}>结束 5 分钟后</option>
              <option value={10}>结束 10 分钟后</option>
              <option value={15}>结束 15 分钟后</option>
              <option value={20}>结束 20 分钟后</option>
            </select>
          </div>
        </div>
      </div>

      {/* Xiaomi 15 Pro HyperOS Guide */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <Smartphone className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">小米 15 Pro (HyperOS) 专属防忘配置</h3>
            <p className="text-[11px] text-slate-500">确保桌面小组件、锁屏常驻和超时提醒不被系统杀后台</p>
          </div>
        </div>
        <ol className="mt-3 space-y-2 text-xs leading-relaxed text-slate-600">
          <li className="flex gap-2">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 font-mono text-[10px] font-bold text-white">
              1
            </span>
            <span>
              <strong>添加桌面小组件：</strong>安装本项目的 Android APK 后，在小米 15 Pro 桌面双指捏合 → 添加小部件 → 搜索 <strong>「朝夕智排」</strong> 拖到主屏第一页，点亮手机一眼看到当前该干嘛。
            </span>
          </li>
          <li className="flex gap-2">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 font-mono text-[10px] font-bold text-white">
              2
            </span>
            <span>
              <strong>开启锁屏常驻与悬浮通知：</strong>长按应用图标 → 应用信息 → 通知管理 → 开启<strong>锁屏通知、悬浮通知、允许震动/响铃</strong>。
            </span>
          </li>
          <li className="flex gap-2">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 font-mono text-[10px] font-bold text-white">
              3
            </span>
            <span>
              <strong>HyperOS 防杀后台：</strong>在应用信息中开启<strong>自启动</strong>，并将<strong>省电策略</strong>改为「无限制」，保证到点提醒与二次催促准时弹出。
            </span>
          </li>
        </ol>
      </div>

      {/* Data Backup */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-slate-600" />
          <h3 className="text-sm font-bold text-slate-900">数据备份与迁移</h3>
        </div>
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 py-2.5 text-xs font-semibold text-slate-700"
          >
            <Download className="h-3.5 w-3.5" />
            导出 JSON 备份
          </button>
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 py-2.5 text-xs font-semibold text-slate-700"
          >
            <Upload className="h-3.5 w-3.5" />
            导入恢复数据
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept="application/json"
            onChange={handleImport}
            className="hidden"
          />
        </div>
        {backupMsg && <p className="mt-2 text-xs text-blue-700">{backupMsg}</p>}
      </div>
    </div>
  );
}
