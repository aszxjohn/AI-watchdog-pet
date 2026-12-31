/**
 * How scripts/preview.mjs has Playwright show the packs (./show.ts): one app
 * at a time, each open until the user quits it, so no timeout. Apart from
 * the root's playwright.config.ts, so that `npm run e2e` never runs it;
 * vitest takes `*.test.ts` and `*.test.tsx` only. No screenshots, videos or
 * traces.
 */
import { defineConfig } from '@playwright/test';
import path from 'node:path';

export default defineConfig({
  testDir: '.',
  testMatch: 'show.ts',
  workers: 1,
  retries: 0,
  timeout: 0,
  outputDir: path.join(process.env.AWP_PREVIEW_ROOT ?? '.', 'results'),
  reporter: 'dot',
  use: {
    screenshot: 'off',
    video: 'off',
    trace: 'off',
  },
});
