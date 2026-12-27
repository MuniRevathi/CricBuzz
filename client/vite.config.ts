import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const API_PORT = 4000;
const API_ORIGIN = `http://localhost:${API_PORT}`;

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Same-origin in development, so no CORS setup is needed.
    proxy: {
      '/api': API_ORIGIN,
      '/ws': { target: API_ORIGIN, ws: true },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
