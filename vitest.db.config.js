import { defineConfig } from 'vite';

// Database permission tests. They start a throwaway PostgreSQL server, so they
// run on their own, not as part of the normal suite.
export default defineConfig({
    test: { environment: 'node', include: ['supabase/tests/**/*.test.js'], testTimeout: 60000, fileParallelism: false },
});
