import { build } from 'vite';
import { requireOk } from './native.mjs';

export async function buildStaff(outDir) {
  for (const key of Object.keys(process.env)) if (key.startsWith('VITE_')) delete process.env[key];
  await build({
    envDir: false,
    logLevel: 'error',
    build: { outDir, emptyOutDir: true, sourcemap: false },
    plugins: [
      {
        name: 'private-entry',
        transformIndexHtml: {
          order: 'pre',
          handler(html) {
            requireOk(html.includes('/src/main.tsx'));
            return html
              .replace('/src/main.tsx', '/src/managed/entry.tsx')
              .replace(/<link[^>]*fonts\.g[^>]*>/gs, '');
          },
        },
      },
    ],
  });
}
