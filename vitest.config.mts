import { defineConfig } from 'vitest/config';

// Unit tests for pure logic (AD-25). Only test/ is searched, so the demo
// folders at the repo root are never scanned. Tests run under Node; the
// panel render tests (test/panels/render, .test.tsx) ask for a DOM
// themselves with `// @vitest-environment happy-dom` on their first line.
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts', 'test/**/*.test.tsx'],
    environment: 'node',
  },
});
