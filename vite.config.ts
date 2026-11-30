import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src/web',
  publicDir: '../../public',
  plugins: [react()],
  build: { outDir: '../../dist/web', emptyOutDir: true },
  server: { port: 5300, proxy: { '/api': 'http://127.0.0.1:5301', '/healthz': 'http://127.0.0.1:5301' } },
});
