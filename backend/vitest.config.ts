import path from 'path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      supertest: path.resolve(__dirname, 'node_modules/supertest/index.js'),
    },
  },
  test: {
    include: [path.resolve(__dirname, '../tests/**/*.test.ts')],
    environment: 'node',
  },
});
