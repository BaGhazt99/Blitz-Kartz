import { defineConfig } from 'vite';

function stripImportMap() {
  return {
    name: 'strip-importmap',
    transformIndexHtml(html) {
      return html.replace(/<script\s+type="importmap">[\s\S]*?<\/script>\s*/i, '');
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [stripImportMap()],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 700,
  },
});
