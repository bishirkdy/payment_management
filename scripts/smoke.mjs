import { config } from 'dotenv';
import { resolve } from 'node:path';
config({ path: resolve(process.cwd(), '.env') });
const port = Number(process.env.PORT || 4000);
const clientPort = Number(process.env.VITE_DEV_PORT || 5173);

async function request(url, options) {
  const response = await fetch(url, options);
  const body = await response.json();
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}: ${body.error?.message || 'unknown error'}`);
  return body.data;
}

try {
  const health = await request(`http://127.0.0.1:${port}/api/v1/health`);
  if (health.status !== 'ready') throw new Error('Database is not ready');
  const proxyHealth = await request(`http://localhost:${clientPort}/api/v1/health`);
  if (proxyHealth.status !== 'ready') throw new Error('Client proxy cannot reach the API');
  if (process.env.SMOKE_EMAIL && process.env.SMOKE_PASSWORD) {
    const { user, token } = await request(`http://localhost:${clientPort}/api/v1/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: process.env.SMOKE_EMAIL, password: process.env.SMOKE_PASSWORD })
    });
    const overview = await request(`http://localhost:${clientPort}/api/v1/overview`, { headers: { Authorization: `Bearer ${token}` } });
    console.log(`API ready; Vite proxy ready; ${user.role} login succeeded; overview hand-over ${overview.handOverPaise} paise.`);
  } else {
    console.log('API ready; Vite proxy ready. Login check skipped: supply SMOKE_EMAIL and SMOKE_PASSWORD for an existing account. Bootstrap credentials may no longer be current.');
  }
} catch (error) { console.error(`Smoke test failed: ${error.message}`); process.exitCode = 1; }
