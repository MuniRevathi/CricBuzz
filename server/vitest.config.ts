import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    setupFiles: ['./src/test/loadEnv.ts'],
    // Database tests share one test database, so files must not run at the same time.
    fileParallelism: false,
  },
});
