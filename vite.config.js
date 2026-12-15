import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const pages = ['index.html', 'preview/index.html', 'admin/index.html', 'info/contact.html', 'info/delivery-returns.html', 'info/privacy.html', 'info/terms.html'];

export default defineConfig({
  appType: 'mpa',
  esbuild: { jsx: 'automatic' },
  build: {
    rollupOptions: {
      input: pages.map(page => fileURLToPath(new URL(page, import.meta.url)))
    }
  }
});
