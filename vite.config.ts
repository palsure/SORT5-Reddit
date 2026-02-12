import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  root: 'game',
  build: {
    outDir: '../webroot',
    emptyOutDir: true,
    sourcemap: true,
  },
});
