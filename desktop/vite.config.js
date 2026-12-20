import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'renderer',
  plugins: [react()],
  resolve: { dedupe: ['react', 'react-dom', 'pdfjs-dist'] },
  build: { outDir: '../dist', emptyOutDir: true, sourcemap: false },
  test: { root: '.', environment: 'node', include: ['main/**/*.test.js', 'renderer/**/*.test.js'] },
});
