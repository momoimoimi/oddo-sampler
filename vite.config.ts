import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const root = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/**
 * Builds `sw.js`, the service worker that keeps the app working offline.
 * It precaches every built file and everything in public/, under a version
 * that changes whenever any of them changes, so a new deploy replaces the old
 * copy on the next visit. Google Fonts are cached too (best effort).
 */
function offlineServiceWorker(): Plugin {
  return {
    name: 'oddo-offline-sw',
    apply: 'build',
    generateBundle(_options, bundle) {
      const built = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      const publicFiles = readdirSync(root('./public')).filter((f) => !f.startsWith('.'));
      const files = [...new Set(['./', 'index.html', ...publicFiles, ...built])];
      const indexHtml = readFileSync(root('./index.html'), 'utf8');

      const hash = createHash('sha256');
      for (const f of built) {
        const out = bundle[f];
        hash.update(f);
        hash.update(out.type === 'chunk' ? out.code : out.source);
      }
      for (const f of publicFiles) hash.update(f).update(readFileSync(root(`./public/${f}`)));
      hash.update(indexHtml);
      const version = hash.digest('hex').slice(0, 12);

      const fontCss = /href="(https:\/\/fonts\.googleapis\.com\/css2[^"]+)"/.exec(indexHtml)?.[1] ?? null;

      const source = readFileSync(root('./src/sw-template.js'), 'utf8')
        .replace('__VERSION__', version)
        .replace('__FILES__', JSON.stringify(files))
        .replace('__FONT_CSS__', JSON.stringify(fontCss && fontCss.replace(/&amp;/g, '&')));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  // relative paths: the build works at any address (GitHub Pages serves it under /oddo-sampler/)
  base: './',
  plugins: [react(), offlineServiceWorker()],
});
