import { config } from 'dotenv';
import { resolve } from 'node:path';
config({ path: resolve(process.cwd(), '.env') });
const port = Number(process.env.PORT || 4000);

async function request(url, options) {
  const response = await fetch(url, options);
  const body = await response.json();
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}: ${body.error?.message || 'unknown error'}`);
  return body.data;
}

try {
  const health = await request(`http://127.0.0.1:${port}/api/v1/health`);
  if (health.status !== 'ready') throw new Error('Database is not ready');
  const proxyHealth = await request('http://localhost:5173/api/v1/health');
  if (proxyHealth.status !== 'ready') throw new Error('Client proxy cannot reach the API');
  const { user, token } = await request('http://localhost:5173/api/v1/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: process.env.INITIAL_ADMIN_EMAIL, password: process.env.INITIAL_ADMIN_PASSWORD })
  });
  const overview = await request('http://localhost:5173/api/v1/overview', { headers: { Authorization: `Bearer ${token}` } });
  console.log(`API ready; Vite proxy ready; ${user.role} login succeeded; overview hand-over ${overview.handOverPaise} paise.`);
} catch (error) { console.error(`Smoke test failed: ${error.message}`); process.exitCode = 1; }
