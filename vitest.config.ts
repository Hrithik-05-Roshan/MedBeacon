import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    clearMocks: true,
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      include: ['src/**/*.ts', 'public/js/**/*.js'],
      exclude: ['src/server.ts'],
      thresholds: {
        lines: 99,
        functions: 99,
        branches: 98,
        statements: 99,
      },
    },
  },
});
