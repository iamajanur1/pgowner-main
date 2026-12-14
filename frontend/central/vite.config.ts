import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
const root = 'central';
export default defineConfig({ root, plugins: [react()], base: '/central-ui/', build: { outDir: '../dist-central', emptyOutDir: true, sourcemap: false }, server: { host: 'localhost', port: 5174, strictPort: true, proxy: { '/api': 'http://localhost:8002' } } });
