import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Hébergé sous https://flores-studio.tekao.fr/oracleedge/
export default defineConfig({
  base: '/oracleedge/',
  plugins: [react()],
  server: {
    port: 3000,
    strictPort: true,
    hmr: {
      port: 3000,
    },
  },
});
