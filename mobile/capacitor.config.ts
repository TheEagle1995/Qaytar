import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'uz.qaytar.app',
  appName: 'Qaytar',
  webDir: 'dist',
  server: {
    // Test bosqichida server lokal tarmoqda http:// bo'lishi mumkin (masalan http://192.168.0.10:3000).
    // Production'da faqat HTTPS — bu ikki sozlama o'shanda false qilinadi.
    cleartext: true,
  },
  android: {
    allowMixedContent: true,
    adjustMarginsForEdgeToEdge: 'auto',
  },
};

export default config;
