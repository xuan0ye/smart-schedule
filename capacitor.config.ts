import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.rhythmai.smartschedule',
  appName: '有谱',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_rhythm',
      iconColor: '#2563EB',
      sound: 'default',
    },
  },
};

export default config;
