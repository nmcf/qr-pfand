import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Dedicated test config so the PWA / basic-ssl plugins from vite.config.ts don't
// run under the test harness. Only the React plugin is needed to transform JSX.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/main.tsx', 'src/vite-env.d.ts'],
    },
  },
});
