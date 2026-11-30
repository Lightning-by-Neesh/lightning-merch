import { defineConfig } from 'vite';

export default defineConfig({
  root: 'web',
  esbuild: { jsx: 'automatic' },
  build: { outDir: '../dist', emptyOutDir: true }
});
