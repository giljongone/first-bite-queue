import { defineConfig } from 'vitest/config';
// Tests always run against an in-memory database and run jobs inline. Render exposes the service's
// environment (DATABASE_URL, RENDER_API_KEY) during the build, so blank it here: a test must never
// reach the production database or start real Workflows runs.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    testTimeout: 20000,
    env: { DATABASE_URL: '', RENDER_API_KEY: '', WORKFLOW_SLUG: '' },
  },
});
