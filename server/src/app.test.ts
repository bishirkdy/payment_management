import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from './app.js';
describe('HTTP boundary without database', () => {
  it('rejects protected routes before reading data', async () => { const response = await request(app).get('/api/v1/profiles'); expect(response.status).toBe(401); expect(response.body.error.message).toBe('Sign in required'); });
  it('validates login payload', async () => { const response = await request(app).post('/api/v1/auth/login').send({ email: 'invalid', password: '' }); expect(response.status).toBe(422); });
});
