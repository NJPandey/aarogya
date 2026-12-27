import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const backendSrc = path.resolve(root, '../backend/src');
const demoShims = path.resolve(root, 'src/lib/demo');
const demoEntry = path.resolve(root, 'src/demo');

/**
 * The Pages bundle reuses the real frontend pages and the real Nest service
 * classes. This plugin swaps only their infrastructure dependencies for
 * browser-safe equivalents. The Next/Docker graph never runs this config.
 */
function aarogyaDemoRuntime(): Plugin {
  return {
    name: 'aarogya-demo-runtime',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source === '@nestjs/common') return path.join(demoShims, 'nest-shim.ts');
      if (source === 'node:crypto') return path.join(demoShims, 'crypto-shim.ts');
      if (source === 'next/navigation') return path.join(demoEntry, 'next-navigation.ts');
      if (source === 'next/link') return path.join(demoEntry, 'next-link.tsx');
      if (!importer) return null;
      const importerFile = importer.split('?')[0];
      if (!importerFile.includes('/backend/src/')) return null;
      const resolved = path
        .resolve(path.dirname(importerFile), source)
        .replace(/\.(ts|tsx)$/, '');
      if (resolved === path.join(backendSrc, 'database/db')) return path.join(demoShims, 'db.ts');
      if (resolved === path.join(backendSrc, 'shared/auth')) return path.join(demoShims, 'auth-shim.ts');
      return null;
    },
  };
}

export default defineConfig({
  // Relative assets work at https://<owner>.github.io/aarogya/ and on localhost.
  base: './',
  plugins: [aarogyaDemoRuntime(), react()],
  resolve: {
    alias: { '@': path.resolve(root, 'src') },
  },
  server: { port: 5173 },
  build: {
    outDir: 'dist-pages',
    emptyOutDir: true,
    target: 'es2022',
  },
});
