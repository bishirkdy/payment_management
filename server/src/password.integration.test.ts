import { config } from 'dotenv';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import app from './app.js';
import { Audit, User } from './models.js';

config({ path: resolve(process.cwd(), '../.env') });

describe('password change with local MongoDB', () => {
  it.skipIf(!process.env.MONGODB_URI)('verifies the current password and revokes old tokens and refresh cookies', async () => {
    await mongoose.connect(process.env.MONGODB_URI!, { serverSelectionTimeoutMS: 5000 });
    const oldPassword = 'Old-password-unique-2026';
    const newPassword = 'New-password-unique-2026';
    const user = await User.create({ email: `password-test-${randomUUID()}@example.invalid`, role: 'Admin', active: true, passwordHash: await bcrypt.hash(oldPassword, 12) });
    try {
      const login = await request(app).post('/api/v1/auth/login').send({ email: user.email, password: oldPassword });
      expect(login.status).toBe(200);
      const oldToken = login.body.data.token as string;
      const oldCookie = (login.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
      expect((await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${oldToken}`)).status).toBe(200);

      const change = (currentPassword: string, password: string) => request(app).post('/api/v1/auth/change-password').set('Authorization', `Bearer ${oldToken}`).send({ currentPassword, newPassword: password });
      expect((await change('incorrect-password', newPassword)).status).toBe(401);
      expect((await change(oldPassword, oldPassword)).status).toBe(422);
      const changed = await change(oldPassword, newPassword);
      expect(changed.status).toBe(200);
      expect(changed.headers['set-cookie']).toBeDefined();
      expect((await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${oldToken}`)).status).toBe(401);
      expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', oldCookie)).status).toBe(401);
      expect((await request(app).post('/api/v1/auth/login').send({ email: user.email, password: oldPassword })).status).toBe(401);
      const fresh = await request(app).post('/api/v1/auth/login').send({ email: user.email, password: newPassword });
      expect(fresh.status).toBe(200);
      expect((await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${fresh.body.data.token}`)).status).toBe(200);
      expect(await Audit.countDocuments({ entityId: user._id, action: 'change-password' })).toBe(1);
    } finally {
      await Audit.deleteMany({ entityId: user._id });
      await User.deleteOne({ _id: user._id });
      await mongoose.disconnect();
    }
  }, 30000);
});
