import { defineConfig } from 'vitest/config';

export default defineConfig({
  css: {
    postcss: {
      plugins: [],
    },
  },
  test: {
    environment: 'node',
    globals: false,
    include: ['test/**/*.test.js'],
    setupFiles: ['test/helpers/setupEnv.js'],
  },
});
