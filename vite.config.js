import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  define: {
    __BUILD_VERSION__: JSON.stringify(Date.now().toString(36)),
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
  },
  server: {
    port: 5173,
    open: false,
  },
});
