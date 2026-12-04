import os from 'node:os'
import path from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    setupFiles: ['test/setup.ts'],
    unstubGlobals: true,
    unstubEnvs: true,
    // Logger instances are cached per category, so the log directory must stay
    // the same for the whole run instead of following a per-test temp dir.
    env: {
      LOG_DIR: path.join(os.tmpdir(), 'nmvc-test-logs'),
      LOG_LEVEL: 'error',
    },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/main.ts', 'src/models/response.ts'],
      reporter: ['text'],
      thresholds: {
        lines: 95,
        branches: 90,
      },
    },
  },
})
