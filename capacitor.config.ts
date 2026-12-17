import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.igordias.meridian',
  appName: 'Meridian',
  webDir: 'dist',
  android: {
    backgroundColor: '#FAFAFA',
  },
  server: {
    url: 'https://igrdds87-png.github.io/meridian-commercial/',
    cleartext: false,
    androidScheme: 'https',
  },
};

export default config;
