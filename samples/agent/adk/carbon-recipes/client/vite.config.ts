import {defineConfig} from 'vite';

export default defineConfig({
  root: '.',
  build: {
    outDir: 'dist',
    // Use esnext — Lit, Carbon, and @a2ui packages ship ES2022+ syntax.
    target: 'esnext',
  },
  resolve: {
    dedupe: ['lit'],
  },
  optimizeDeps: {
    // These packages use deep subpath imports (no "." root export) and are
    // already shipped as ESM — Vite does not need to pre-bundle them.
    exclude: ['@carbon/web-components', '@carbon/ibm-products-web-components'],
    // Prevent Vite from down-transpiling Lit and @a2ui packages to es2020
    // during pre-bundling — they use ES2022+ class field syntax.
    esbuildOptions: {
      target: 'esnext',
    },
  },
});
