<div align="center">
  <img src="public/icon.svg" width="96" height="96" alt="朝夕智排 RhythmAI 图标" />
  <h1>朝夕智排 · RhythmAI</h1>
  <p><strong>贴合真实昼夜节律的 AI 个人日程与睡眠伴侣</strong></p>
  <p>
    动态实况天气焦点卡 · 夜猫子跨午夜生理日排程 · 重力感应液态玻璃饮水试管 · 随身 AI 对话改日程 · 全品牌手表睡眠识图
  </p>

  <p>
    <a href="https://github.com/xuan0ye/smart-schedule/releases/latest">
      <img src="https://img.shields.io/github/v/release/xuan0ye/smart-schedule?label=Android%20APK%20%E4%B8%8B%E8%BD%BD&color=1f7a68&style=for-the-badge" alt="Latest Release" />
    </a>
    <img src="https://img.shields.io/badge/React-19-149eca?style=for-the-badge&logo=react&logoColor=white" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5.8-3178c6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Capacitor-Android-119eff?style=for-the-badge&logo=capacitor&logoColor=white" alt="Capacitor Android" />
    <img src="https://img.shields.io/badge/%E9%9A%90%E7%A7%81-%E7%BA%AF%E6%9C%AC%E6%9C%BA%E5%AD%98%E5%82%A8-0f766e?style=for-the-badge" alt="Local First" />
  </p>
</div>

---

## 这是什么？

**朝夕智排（RhythmAI）** 是一款专为手机端打造的昼夜节律与 AI 日程伴侣应用。它不靠复杂表单和密集打卡制造焦虑，而是结合你昨晚的真实睡眠、咖啡因半衰期、实时天气与当下精力状态，帮你把一天排得清清楚楚、顺手好执行——**即使你是凌晨 1–2 点睡的夜猫子，也能完全顺着你的作息自然运转**。

> **隐私优先（Local-First）**：所有睡眠记录、每日日程、聊天记录、自定义壁纸与 AI API Key 均**仅保存在你的手机本地**，无任何自建后端服务器，也不采集个人数据。

---

## 核心功能亮点

### 1. 实况天气氛围焦点卡 + 高可读大字时钟
- **6 种动态天空氛围**：根据当地实时天气与真实日出/日落时间自动切换「静谧月夜（弯月星光）」「傍晚晚霞」「雨滴特效」「晴朗大太阳」「多云微风」「冬日飘雪」，也可随时手动切换预览。
- **全国 396 城离线词典**：内置 34 个省级行政区与 333 个地级市离线坐标库 + 智能消歧，定位与手选城市秒级精准。
- **38px 大字实时时钟**：避开天气特效区的高对比等宽时钟，配合当前任务倒计时、进度条与「完成了 / 开始 / +15m」快捷操作，抬眼即知此刻该做什么。

### 2. 夜猫子友好「生理日」跨午夜排程 & 一键睡前收尾
- **跨午夜自动归入今日末尾**：凌晨 `00:00–04:59` 的安排自动归入今晚末尾并标注 `次日`（如 `次日 01:00`），23 点不再误报逾期，跨过 0 点不断档，通知提醒与 Android 桌面小部件全链路同步。
- **四处快捷调「计划入睡」**：首页天气卡底部、睡眠页快捷条、设置页、甚至在 AI 对话里直接说一句「今晚我打算 1 点半睡」，都能即时调整计划入睡时间并自动重算咖啡因截止时间，**绝不清空当天已有安排**。
- **一键「睡前收尾 / 明日续做」**：夜深还有未完成任务时，一键勾选移到明天白天不冲突空档（智能避开明天本来就有的重复日常习惯），顺手清零今晚红点，并支持 7 秒内一键撤销。

### 3. 实体液态玻璃「重力感应」饮水试管
- **物理液面与气泡动效**：常驻首页的实体硼硅玻璃刻度试管，具备双层半透明波浪液面、弯月高光、上升微气泡、注水水柱动效，喝够目标自动变为翡翠绿。
- **Android 原生重力感应（常开 & 零权限）**：内置原生 `GravitySensorPlugin`（直接读取重力/加速度传感器，退后台自动注销省电），左右倾斜或轻晃手机，试管内水面按弹簧阻尼物理实时保持水平并自然晃动；桌面端与平放时亦可点击/左右滑动互动。
- **日常养生与抗氧化打卡**：支持自定义每日饮水目标（`1500 / 2000 / 2500 ml`）及可选养生打卡项。

### 4. 液态玻璃「问 AI」随身对话助手
- **带着完整上下文聊天**：直连你自己配置的任意 OpenAI 兼容模型（DeepSeek、通义千问/百炼、豆包/火山方舟、Google Gemini、OpenAI 或本地 Ollama），自动附带当前时间、天气、睡眠、饮水与今日日程。
- **聊天直接改日程 + 一键撤销**：支持自然语言问答，也支持直接让 AI 添加/编辑/完成/顺延/删除事项、记录饮水、调整计划入睡、或将今晚未完成移至明日，每步变更带确认标签与一键撤销。
- **按节律日本机持久化**：聊天记录自动按节律日保存（最多保留近 14 天、每天最近 80 条），可随时翻阅往日对话，清空带二次确认，并随数据备份一起导出/恢复。

### 5. 全品牌手表 / 手环睡眠截图识图
- 通用支持 **Apple Watch、华为、小米、荣耀、OPPO、vivo、Garmin、三星** 等睡眠截图，上传后 AI 自动识别日期、入睡/起床时间、总时长、深睡与评分。
- 支持手动记录与补录过去多天睡眠，近 7 天柱状图只显示真实记录（无虚假预设值）；保存睡眠时可自由选择仅保存记录或温和顺延未完成安排，不覆盖已完成打卡。

### 6. 液态玻璃 UI、主题壁纸与原生 Android 桌面小部件
- **Apple / HyperOS 风格液态玻璃交互**：内置 6 套精选主题（宣纸白、釉瓷粉、抹茶绿、薰衣草、深海蓝、琥珀暗夜）+ 跟随系统深浅 + 自主上传相册壁纸（自动适配深浅液态玻璃 + 模糊度与遮罩精细调节）。
- **Android 4×2 交互式桌面小部件**：跟随应用主题配色，支持定时自动刷新、逾期提醒，以及**直接在桌面点「✓ 完成」并同步回应用**。
- **可靠的数据备份与覆盖升级**：支持一键复制备份文本、系统分享到微信/备忘录、写入系统 `Download` 目录，以及从剪贴板/文件一键恢复；官方 Release APK 采用固定签名，后续新版本直接覆盖安装不丢数据。

---

## 下载与安装

### Android（推荐，支持小米 / 华为 / 荣耀 / OPPO / vivo / 三星 / Pixel 等全品牌）
1. 前往本仓库右侧或顶部 **[Releases 页面](https://github.com/xuan0ye/smart-schedule/releases/latest)**，下载最新 `RhythmAI-vX.X.X-android.apk`。
2. 直接安装即可（如系统提示允许未知来源安装，授权一次即可）；**后续升级直接下载新版覆盖安装，无需卸载，不会丢失任何本地数据**。
3. **添加桌面小部件**：在 App 内进入 `我的 → 桌面小部件与锁屏提醒 → 一键添加到桌面`；若部分系统限制应用内直推，可回到手机桌面双指捏合 → 添加小部件 → 底部「安卓小部件」→ 选择「朝夕智排」。

### iPhone / iPad（iOS）
- 使用 Safari 打开部署后的网页版 → 点击底部分享图标 → **「添加到主屏幕」**，即可作为全屏独立应用使用（首次轻点饮水试管可开启 iOS 重力感应）。

### 电脑端（Windows / macOS / Linux）
- 使用 Chrome / Edge 打开网页版 → 点击地址栏右侧 **「安装应用」**，即可作为独立桌面窗口运行并接收系统桌面通知。

---

## AI 模型配置说明

打开 App 底部 **「我的 → AI 模型与手表识图配置」** 填入任意 OpenAI 兼容接口即可解锁 AI 排程、随身对话与睡眠截图识别（不填 Key 也可完整使用本地节律排程、饮水试管、天气与小部件）：

| 服务商 | 推荐排程/对话模型 | 推荐睡眠截图识图模型 | 说明 |
| :--- | :--- | :--- | :--- |
| **通义千问（阿里云百炼）** | `qwen-plus` | `qwen-vl-plus` / `qwen-vl-max` | 国内直连稳定，一个 Key 同时搞定排程 + 识图 |
| **DeepSeek** | `deepseek-chat` | 勾选独立识图接口配百炼或 Gemini | 性价比极高，排程与聊天逻辑清晰 |
| **Google Gemini（OpenAI 兼容）** | `gemini-2.0-flash` | `gemini-2.0-flash` | 多模态一体，响应快 |
| **豆包（火山引擎）** | 填方舟推理接入点 ID | 填视觉推理接入点 ID | 国内低延迟 |
| **OpenAI / 兼容中转 / Ollama** | `gpt-4o-mini` 等 | `gpt-4o-mini` 等 | 任意 `/v1/chat/completions` 兼容接口 |

---

## 本地开发与构建

### 技术栈
- **前端**：React 19 + TypeScript 5.8 + Vite 6 + Tailwind CSS v4 + Lucide Icons
- **测试**：Vitest（8 个测试文件，187+ 项单元测试覆盖跨午夜时间计算、昼夜节律排程、睡前续做、天气城市检索、AI 动作解析与存储持久化）
- **原生壳**：Capacitor 6 + 5 个定制 Android 原生插件：
  - `GravitySensorPlugin.java`：原生重力/加速度传感器（饮水试管实时物理）
  - `TodayScheduleWidget.java` + `ScheduleWidgetPlugin.java`：主题化 4×2 交互式桌面小部件 + `MediaStore` 备份与分享
  - `OngoingScheduleHelper.java`：锁屏/状态栏常驻当前任务提醒
  - `WeatherLocationPlugin.java`：原生粗略定位获取当地天气
  - `VoiceInputPlugin.java`：可选实验性原生录音与语音识别插件

### 本地运行
```bash
# 1. 安装依赖
npm install

# 2. 启动开发服务器
npm run dev

# 3. 运行单元测试
npm run test

# 4. 构建生产版本
npm run build
```

### Android APK 自动打包（GitHub Actions）
本仓库内置 [.github/workflows/build-android.yml](.github/workflows/build-android.yml)，推送到 `main` 分支即自动完成 Web 构建、Capacitor Android 平台注入、固定签名与 Release APK 产物生成。如 Fork 后自行打包，只需在仓库 Secrets 中配置：
- `ANDROID_KEYSTORE_BASE64`（PKCS12 `.keystore` 文件的 Base64 编码）
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

---

## 项目结构

```text
smart-schedule/
├── android-native/               # Android 原生插件、桌面小部件布局、自适应液态玻璃图标与注入脚本
│   ├── GravitySensorPlugin.java
│   ├── ScheduleWidgetPlugin.java
│   ├── TodayScheduleWidget.java
│   ├── OngoingScheduleHelper.java
│   ├── WeatherLocationPlugin.java
│   ├── VoiceInputPlugin.java
│   └── scripts/inject-android-native.mjs
├── src/
│   ├── components/               # 焦点天气卡、重力饮水试管、时间轴、睡前收尾、入睡调节、AI 随身对话、睡眠与设置页
│   ├── lib/                      # 昼夜节律排程、跨午夜时间引擎、396 城天气库、重力传感器封装、AI 服务与本地存储
│   └── types/                    # TypeScript 核心类型定义
├── public/                       # App 图标 SVG、PWA Manifest 与 Service Worker
└── .github/workflows/            # GitHub Actions 自动签名打包流水线
```

---

## 致谢与反馈

欢迎在 [Issues](https://github.com/xuan0ye/smart-schedule/issues) 提出建议或反馈机型适配问题；如果觉得这款小工具对你的作息和日常节奏有帮助，欢迎点一个 **Star ⭐** 支持！
