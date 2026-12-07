import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const androidAppMain = path.join(root, 'android', 'app', 'src', 'main');
const pkgDir = path.join(androidAppMain, 'java', 'com', 'rhythmai', 'smartschedule');
const resDir = path.join(androidAppMain, 'res');
const nativeSrc = path.join(root, 'android-native');

if (!fs.existsSync(androidAppMain)) {
  console.error('[inject-android-native] 未找到 android/ 目录，请先运行 npx cap add android');
  process.exit(1);
}

fs.mkdirSync(pkgDir, { recursive: true });
for (const javaFile of [
  'ScheduleWidgetPlugin.java',
  'WeatherLocationPlugin.java',
  'VoiceInputPlugin.java',
  'GravitySensorPlugin.java',
  'TodayScheduleWidget.java',
  'OngoingScheduleHelper.java',
]) {
  fs.copyFileSync(path.join(nativeSrc, javaFile), path.join(pkgDir, javaFile));
}

// Copy XML resources
for (const [sub, file] of [
  ['layout', 'widget_today_schedule.xml'],
  ['xml', 'widget_today_schedule_info.xml'],
  ['drawable', 'widget_bg_paper.xml'],
  ['drawable', 'widget_bg_porcelain.xml'],
  ['drawable', 'widget_bg_matcha.xml'],
  ['drawable', 'widget_bg_lavender.xml'],
  ['drawable', 'widget_bg_ocean.xml'],
  ['drawable', 'widget_bg_amber.xml'],
  ['drawable', 'widget_pill_bg.xml'],
  ['drawable', 'widget_warn_bg.xml'],
  ['drawable', 'ic_stat_rhythm.xml'],
  ['mipmap-anydpi-v26', 'ic_launcher.xml'],
  ['mipmap-anydpi-v26', 'ic_launcher_round.xml'],
]) {
  const targetDir = path.join(resDir, sub);
  fs.mkdirSync(targetDir, { recursive: true });
  fs.copyFileSync(path.join(nativeSrc, 'res', sub, file), path.join(targetDir, file));
}

// Install crisp Liquid Glass adaptive App icon (full gradient vectors in drawable-v24 + API 22 safe fallback in drawable)
const drawableV24Dir = path.join(resDir, 'drawable-v24');
const drawableDir = path.join(resDir, 'drawable');
fs.mkdirSync(drawableV24Dir, { recursive: true });
fs.mkdirSync(drawableDir, { recursive: true });
fs.copyFileSync(
  path.join(nativeSrc, 'res', 'drawable', 'ic_launcher_background.xml'),
  path.join(drawableV24Dir, 'ic_launcher_background.xml')
);
fs.copyFileSync(
  path.join(nativeSrc, 'res', 'drawable', 'ic_launcher_foreground.xml'),
  path.join(drawableV24Dir, 'ic_launcher_foreground.xml')
);
fs.writeFileSync(
  path.join(drawableDir, 'ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path android:fillColor="#143242" android:pathData="M0,0h108v108h-108z" />
</vector>
`,
  'utf8'
);
fs.writeFileSync(
  path.join(drawableDir, 'ic_launcher_foreground.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path android:fillColor="#F9C15A" android:pathData="M61.5,35 A10.5,10.5 0 1,0 61.5,56 A10.5,10.5 0 1,0 61.5,35 Z" />
    <path android:fillColor="#FFFFFF" android:pathData="M51.8,31 A18.2,18.2 0 1,0 70.5,60.8 A14.8,14.8 0 1,1 51.8,31 Z" />
    <path android:pathData="M30,74.5 C40,68 48.5,80.5 58.5,73.5 C66.5,68 72.5,71.5 78.5,68" android:strokeColor="#FFFFFF" android:strokeLineCap="round" android:strokeWidth="2.8" />
</vector>
`,
  'utf8'
);

// Register app plugins in MainActivity.java
const mainActivityPath = path.join(pkgDir, 'MainActivity.java');
const mainActivityCode = `package com.rhythmai.smartschedule;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ScheduleWidgetPlugin.class);
        registerPlugin(WeatherLocationPlugin.class);
        registerPlugin(VoiceInputPlugin.class);
        registerPlugin(GravitySensorPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
`;
fs.writeFileSync(mainActivityPath, mainActivityCode, 'utf8');

// Patch AndroidManifest.xml with permissions & AppWidget receiver
const manifestPath = path.join(androidAppMain, 'AndroidManifest.xml');
let manifest = fs.readFileSync(manifestPath, 'utf8');

const permissions = [
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.SCHEDULE_EXACT_ALARM',
  'android.permission.RECEIVE_BOOT_COMPLETED',
  'android.permission.WAKE_LOCK',
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.RECORD_AUDIO',
];

for (const perm of permissions) {
  if (!manifest.includes(perm)) {
    manifest = manifest.replace(
      /^    <application/m,
      `    <uses-permission android:name="${perm}" />\n\n    <application`
    );
  }
}

const speechQuery = '        <intent>\n            <action android:name="android.speech.RecognitionService" />\n        </intent>';
if (!manifest.includes('android.speech.RecognitionService')) {
  if (/<queries\b[^>]*>/.test(manifest)) {
    manifest = manifest.replace(/(<queries\b[^>]*>)/, `$1\n${speechQuery}`);
  } else {
    manifest = manifest.replace(/^    <application/m, `    <queries>\n${speechQuery}\n    </queries>\n\n    <application`);
  }
}

const widgetReceiver = `        <receiver
            android:name=".TodayScheduleWidget"
            android:exported="true"
            android:label="朝夕智排 · 桌面提醒">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
                <action android:name="com.rhythmai.smartschedule.ACTION_WIDGET_REFRESH" />
                <action android:name="com.rhythmai.smartschedule.ACTION_COMPLETE_TASK" />
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.TIME_SET" />
                <action android:name="android.intent.action.DATE_CHANGED" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/widget_today_schedule_info" />
        </receiver>`;

if (manifest.includes('TodayScheduleWidget')) {
  manifest = manifest.replace(/^[ \t]*<receiver\b[^>]*android:name="\.TodayScheduleWidget"[^>]*>[\s\S]*?<\/receiver>/m, widgetReceiver);
} else {
  manifest = manifest.replace('</application>', `\n${widgetReceiver}\n    </application>`);
}

fs.writeFileSync(manifestPath, manifest, 'utf8');

// Patch android/app/build.gradle for fixed persistent signing & monotonic versionCode
const appGradlePath = path.join(root, 'android', 'app', 'build.gradle');
if (fs.existsSync(appGradlePath)) {
  let gradle = fs.readFileSync(appGradlePath, 'utf8');
  const versionCode = Number.parseInt(process.env.APP_VERSION_CODE || '10', 10) || 10;
  const versionName = process.env.APP_VERSION_NAME || `1.0.${versionCode}`;

  gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
  gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);

  if (!gradle.includes('signingConfigs')) {
    const signingBlock = `    signingConfigs {
        persistent {
            def ksPath = System.getenv("KEYSTORE_PATH")
            if (ksPath != null && file(ksPath).exists()) {
                storeFile file(ksPath)
                storeType "PKCS12"
                storePassword System.getenv("KEYSTORE_PASSWORD")
                keyAlias System.getenv("KEY_ALIAS")
                keyPassword System.getenv("KEY_PASSWORD")
            }
        }
    }
    buildTypes {
        debug {
            if (System.getenv("KEYSTORE_PATH") != null && file(System.getenv("KEYSTORE_PATH")).exists()) {
                signingConfig signingConfigs.persistent
            }
        }
        release {
            if (System.getenv("KEYSTORE_PATH") != null && file(System.getenv("KEYSTORE_PATH")).exists()) {
                signingConfig signingConfigs.persistent
            }
            minifyEnabled false
            proguardFiles getDefaultProguardFile('proguard-android.txt'), 'proguard-rules.pro'
        }
    }`;
    gradle = gradle.replace(
      /buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?\}\s*\}/,
      signingBlock
    );
  }

  fs.writeFileSync(appGradlePath, gradle, 'utf8');
  console.log(`[inject-android-native] 已写入固定签名配置，版本号 versionCode=${versionCode} (${versionName})`);
}

console.log('[inject-android-native] 已注入桌面小部件、天气定位和语音输入插件。');
