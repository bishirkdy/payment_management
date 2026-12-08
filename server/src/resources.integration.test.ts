import { config } from 'dotenv';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import app from './app.js';
import { User } from './models.js';

config({ path: resolve(process.cwd(), '../.env') });
describe('Resources', () => {
  it.skipIf(!process.env.MONGODB_URI)('stores inventory and serves PDF only to signed-in users', async () => {
    const uri = new URL(process.env.MONGODB_URI!);
    uri.pathname = `/resource_${randomUUID().slice(0, 12)}`;
    await mongoose.connect(uri.toString(), { serverSelectionTimeoutMS: 5000 });
    try {
      const user = await User.create({ email: `resource-${randomUUID()}@example.invalid`, role: 'Admin', passwordHash: await bcrypt.hash('resource-test-password', 12) });
      const login = await request(app).post('/api/v1/auth/login').send({ email: user.email, password: 'resource-test-password' });
      const token = login.body.data.token;
      const stock = await request(app).post('/api/v1/resources').set('Authorization', `Bearer ${token}`).field('kind','Office Assets').field('name','Office Chair').field('qty','3');
      expect(stock.status).toBe(200);
      expect(stock.body.data.qty).toBe(3);
      const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
      const file = await request(app).post('/api/v1/resources').set('Authorization', `Bearer ${token}`).field('kind','Printable Files').field('name','Reference Form').attach('file',pdf,{ filename:'form.pdf', contentType:'application/pdf' });
      expect(file.status).toBe(200);
      expect((await request(app).get(`/api/v1/resources/${file.body.data._id}/file`)).status).toBe(401);
      const download = await request(app).get(`/api/v1/resources/${file.body.data._id}/file`).set('Authorization', `Bearer ${token}`);
      expect(download.status).toBe(200);
      expect(download.headers['content-type']).toMatch(/application\/pdf/);
      expect(download.body.equals(pdf)).toBe(true);
      const updated = Buffer.from('%PDF-1.4\n2 0 obj\n<<>>\nendobj\n%%EOF\n');
      const replace = await request(app).post(`/api/v1/resources/${file.body.data._id}/file`).set('Authorization', `Bearer ${token}`).field('name', 'Updated Form').attach('file', updated, { filename:'updated.pdf', contentType:'application/pdf' });
      expect(replace.status).toBe(200);
      expect(replace.body.data.name).toBe('Updated Form');
      const current = await request(app).get(`/api/v1/resources/${file.body.data._id}/file`).set('Authorization', `Bearer ${token}`);
      expect(current.body.equals(updated)).toBe(true);
      expect((await request(app).delete(`/api/v1/resources/${file.body.data._id}`).set('Authorization', `Bearer ${token}`)).status).toBe(200);
    } finally { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); }
  }, 30000);
});
