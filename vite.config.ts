import { defineConfig } from 'vite';

// Two ES-module entries: the plugin can bootstrap the worker from another origin.
export default defineConfig({
  base: './',
  server: { cors: true },
  build: {
    rollupOptions: {
      input: { plugin: 'src/plugin.ts', worker: 'src/worker.ts' },
      output: { format: 'es', entryFileNames: '[name].js', chunkFileNames: 'chunks/[name]-[hash].js' },
      preserveEntrySignatures: 'strict',
    },
  },
});
