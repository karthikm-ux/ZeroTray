import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

function csp(apiBase, cognitoRegion, blobOrigin) {
  const api = apiBase.startsWith('/') ? '' : new URL(apiBase).origin;
  const cognito = cognitoRegion ? ` https://cognito-idp.${cognitoRegion}.amazonaws.com` : '';
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    `connect-src 'self' ${api}${cognito} ${blobOrigin || 'https://*.amazonaws.com'}`,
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
        name: 'inject-csp',
        apply: 'build',
        transformIndexHtml: (html) =>
          html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp(apiBase, env.VITE_COGNITO_REGION, env.VITE_BLOB_ORIGIN)}" />`),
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
