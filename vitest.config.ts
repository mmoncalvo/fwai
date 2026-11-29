import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    env: { NODE_ENV: 'test', JWT_SECRET: 'test' },
    // Las pruebas comparten la base (SQLite temporal o fwai_test): una a la vez.
    fileParallelism: false,
  },
});
