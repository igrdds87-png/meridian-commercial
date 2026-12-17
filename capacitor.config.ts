import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.igordias.meridian',
  appName: 'Meridian',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
