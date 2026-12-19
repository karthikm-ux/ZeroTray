import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

function csp(apiBase, blobOrigin) {
  const api = apiBase.startsWith('/') ? '' : new URL(apiBase).origin;
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    `connect-src 'self' ${api} ${blobOrigin || 'https://*.amazonaws.com'}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const apiBase = env.VITE_API_BASE_URL || 'http://localhost:8787';
  return {
    plugins: [
      react(),
      {
        // Absolute links in index.html (canonical, link-preview image). Empty locally, which leaves them site-relative.
        name: 'site-url',
        transformIndexHtml: (html) => html.replaceAll('__SITE_URL__', (env.VITE_SITE_URL || '').replace(/\/$/, '')),
      },
      {
        name: 'inject-csp',
        apply: 'build',
        transformIndexHtml: (html) =>
          html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp(apiBase, env.VITE_BLOB_ORIGIN)}" />`),
      },
    ],
    build: { sourcemap: false },
    test: { environment: 'node' },
    server: {
      allowedHosts: ['.trycloudflare.com'],
      proxy: { '/api': { target: 'http://localhost:8787', rewrite: (p) => p.replace(/^\/api/, '') } },
    },
  };
});
