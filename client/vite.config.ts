import { defineConfig, loadEnv } from 'vite';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, resolve(process.cwd(), '..'), '');
  const port = Number(env.PORT || 4000);
  const devPort = Number(process.env.VITE_DEV_PORT || env.VITE_DEV_PORT || 5173);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be a valid port number in the root .env');
  return {
    plugins: [react()],
    server: {
      host: 'localhost',
      port: devPort,
      strictPort: true,
      proxy: {
        '/api': {
          target: `http://127.0.0.1:${port}`,
          changeOrigin: true,
          configure(proxy) {
            proxy.on('error', (_error, _req, res) => {
              if ('writeHead' in res && !res.headersSent) {
                res.writeHead(503, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: { code: 'API_UNAVAILABLE', message: `API unavailable on port ${port}. Start MongoDB and the server; check the server terminal for details.` } }));
              }
            });
          }
        }
      }
    }
  };
});
