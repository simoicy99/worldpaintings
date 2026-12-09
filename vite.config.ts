import { defineConfig } from 'vite';

// Relative base so the built site works from any GitHub Pages sub-path.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    target: 'es2022',
    // three.js is a single large dependency; keep it in its own chunk.
    chunkSizeWarningLimit: 900,
  },
});
