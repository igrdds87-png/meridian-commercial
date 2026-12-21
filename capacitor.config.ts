import type { CapacitorConfig } from '@capacitor/cli';

const personal = process.env.CAP_PERSONAL === 'true';

const config: CapacitorConfig = {
  appId: personal ? 'com.igordias.meridian.pessoal' : 'com.igordias.meridian',
  appName: personal ? 'Meridian Pessoal' : 'Meridian',
  webDir: 'dist',
  android: {
    backgroundColor: '#FAFAFA',
  },
  server: {
    url: personal
      ? 'https://igrdds87-png.github.io/meridian-commercial/pessoal/'
      : 'https://igrdds87-png.github.io/meridian-commercial/',
    cleartext: false,
    androidScheme: 'https',
  },
};

export default config;
