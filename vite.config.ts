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
    // We deliberately do NOT cross-origin-isolate (no COEP, COOP set to
    // `same-origin-allow-popups`). Isolation would give ffmpeg.wasm its
    // multi-threaded core a SharedArrayBuffer, but it breaks Razorpay's
    // embedded checkout (credentialless iframe → "api.razorpay.com refused to
    // connect") and severs window.opener for Razorpay/Clerk popups. Instead
    // ffmpeg.wasm runs on its single-threaded core (no SAB needed). Mirrors
    // public/_headers (Cloudflare Pages). See media-client-runner.ts.
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    },
  },
});
