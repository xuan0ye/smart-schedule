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

// Install 1A-v2 Porcelain-Blue Liquid Glass adaptive & legacy App icons across all densities
const drawableV24Dir = path.join(resDir, 'drawable-v24');
const drawableDir = path.join(resDir, 'drawable');
fs.mkdirSync(drawableV24Dir, { recursive: true });
fs.mkdirSync(drawableDir, { recursive: true });
fs.copyFileSync(
  path.join(nativeSrc, 'res', 'drawable', 'ic_launcher_background.xml'),
  path.join(drawableV24Dir, 'ic_launcher_background.xml')
);
// Remove legacy vector foregrounds so Android adaptive icon loads crisp @mipmap/ic_launcher_foreground PNGs
for (const stale of [
  path.join(drawableV24Dir, 'ic_launcher_foreground.xml'),
  path.join(drawableDir, 'ic_launcher_foreground.xml'),
]) {
  if (fs.existsSync(stale)) fs.unlinkSync(stale);
}
fs.writeFileSync(
  path.join(drawableDir, 'ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path android:fillColor="#E6F2FC" android:pathData="M0,0h108v108h-108z" />
</vector>
`,
  'utf8'
);

for (const density of ['mipmap-mdpi', 'mipmap-hdpi', 'mipmap-xhdpi', 'mipmap-xxhdpi', 'mipmap-xxxhdpi']) {
  const targetMipmapDir = path.join(resDir, density);
  fs.mkdirSync(targetMipmapDir, { recursive: true });
  for (const iconFile of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
    const srcIcon = path.join(nativeSrc, 'res', density, iconFile);
    if (fs.existsSync(srcIcon)) {
      fs.copyFileSync(srcIcon, path.join(targetMipmapDir, iconFile));
    }
  }
}

// Keep Android launcher & activity title synced to "有谱"
const stringsPath = path.join(resDir, 'values', 'strings.xml');
if (fs.existsSync(stringsPath)) {
  let stringsXml = fs.readFileSync(stringsPath, 'utf8');
  stringsXml = stringsXml.replace(/<string name="app_name">[^<]*<\/string>/, '<string name="app_name">有谱</string>');
  stringsXml = stringsXml.replace(/<string name="title_activity_main">[^<]*<\/string>/, '<string name="title_activity_main">有谱</string>');
  fs.writeFileSync(stringsPath, stringsXml, 'utf8');
}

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
            android:label="有谱 · 桌面提醒">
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
