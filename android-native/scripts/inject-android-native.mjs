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
  'TodayScheduleWidget.java',
  'OngoingScheduleHelper.java',
]) {
  fs.copyFileSync(path.join(nativeSrc, javaFile), path.join(pkgDir, javaFile));
}

// Copy XML resources
for (const [sub, file] of [
  ['layout', 'widget_today_schedule.xml'],
  ['xml', 'widget_today_schedule_info.xml'],
  ['drawable', 'widget_bg.xml'],
  ['drawable', 'ic_stat_rhythm.xml'],
]) {
  const targetDir = path.join(resDir, sub);
  fs.mkdirSync(targetDir, { recursive: true });
  fs.copyFileSync(path.join(nativeSrc, 'res', sub, file), path.join(targetDir, file));
}

// Register ScheduleWidgetPlugin in MainActivity.java
const mainActivityPath = path.join(pkgDir, 'MainActivity.java');
const mainActivityCode = `package com.rhythmai.smartschedule;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ScheduleWidgetPlugin.class);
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
];

for (const perm of permissions) {
  if (!manifest.includes(perm)) {
    manifest = manifest.replace(
      '<application',
      `    <uses-permission android:name="${perm}" />\n\n    <application`
    );
  }
}

if (!manifest.includes('TodayScheduleWidget')) {
  const widgetReceiver = `
        <receiver
            android:name=".TodayScheduleWidget"
            android:exported="true"
            android:label="朝夕智排 · 此刻焦点">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/widget_today_schedule_info" />
        </receiver>
    </application>`;
  manifest = manifest.replace('</application>', widgetReceiver);
}

fs.writeFileSync(manifestPath, manifest, 'utf8');
console.log('[inject-android-native] 已成功注入 Android 桌面小组件、锁屏常驻通知插件与通知权限！');
