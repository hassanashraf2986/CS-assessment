import { defineConfig } from 'vitest/config';

const shared = { globals: true };

export default defineConfig({
  test: {
    projects: [
      // Clinical rules. No database, so these finish in under a second.
      { test: { ...shared, name: 'rules', include: ['src/**/*.spec.ts'] } },
      // The whole API against a real PostgreSQL. Needs Docker.
      {
        test: {
          ...shared,
          name: 'api',
          include: ['test/**/*.spec.ts'],
          globalSetup: ['test/database-server.ts'],
          testTimeout: 20_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
