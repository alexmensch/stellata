import { defineConfig } from 'vitest/config';

import { stuckRunWatchdog } from './scripts/util/stuck-run/stuck-run.ts';

export default defineConfig({
  plugins: [stuckRunWatchdog()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts', 'tests/**/*.test.ts'],
    setupFiles: ['scripts/ci/build-reads.setup.ts'],
    // tests/README.md#no-time-limits.
    testTimeout: 0,
    hookTimeout: 0,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/client/**/*.ts', 'scripts/**/*.ts'],
      exclude: [
        'src/client/main.ts',
        'src/client/stellata.ts',
        'src/worker.ts',
        '**/*.test.ts',
        '**/*.d.ts',
        'scripts/dust/sync-dust.ts',
        'scripts/catalog/validate/verify-catalog.ts',
      ],
    },
  },
});
