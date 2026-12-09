import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ command }) => ({
    plugins: [react()],
    base: command === 'build' ? '/app/' : '/',
    server: {
        host: 'localhost', port: 5173, strictPort: true,
        proxy: Object.fromEntries(['/api', '/branding', '/manifest.webmanifest', '/icons'].map(path => [path, {
            target: 'http://localhost:8000', changeOrigin: false,
        }])),
    },
    build: { sourcemap: false },
}));
