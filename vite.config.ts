import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
    dedupe: ['react', 'react-dom', 'react/jsx-runtime'],
  },
  server: {
    port: 3000,
    proxy: {
      // Same-origin proxy for backend API (avoids CORS in dev).
      '/api': {
        target: 'http://localhost:8787',
        changeOrigin: true,
      },
    },
    // Cross-origin isolation headers — required by SharedArrayBuffer,
    // which ffmpeg.wasm 0.12+ uses for its multi-threaded core.
    // Production sets the same pair via public/_headers (Cloudflare Pages).
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
});
