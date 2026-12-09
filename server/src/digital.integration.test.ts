import { config } from 'dotenv';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import app from './app.js';
import { Profile, User } from './models.js';

config({ path: resolve(process.cwd(), '../.env') });
describe('digital receipts and office handover', () => {
  it.skipIf(!process.env.MONGODB_URI)('allocates leaves once, limits books, and posts cash/bank only on handover', async () => {
    const uri = new URL(process.env.MONGODB_URI!);
    uri.pathname = `/digital_${randomUUID().slice(0, 12)}`;
    await mongoose.connect(uri.toString(), { serverSelectionTimeoutMS: 5000 });
    try {
      await mongoose.syncIndexes();
       const user = await User.create({ email: `digital-${randomUUID()}@example.invalid`, role: 'Admin', passwordHash: await bcrypt.hash('digital-test-password', 12) });
       const cashier = await User.create({ email: `cashier-${randomUUID()}@example.invalid`, role: 'Accountant', cashier: true, passwordHash: await bcrypt.hash('cashier-test-password', 12) });
      const office = await Profile.create({ code: 'O', name: 'Office', status: 'Active', work: { department: 'Office' } });
      const login = await request(app).post('/api/v1/auth/login').send({ email: user.email, password: 'digital-test-password' });
       const token = login.body.data.token;
       const cashierLogin = await request(app).post('/api/v1/auth/login').send({ email: cashier.email, password: 'cashier-test-password' });
       const cashierToken = cashierLogin.body.data.token;
      const post = (path: string, body: object) => request(app).post(`/api/v1/${path}`).set('Authorization', `Bearer ${token}`).set('Idempotency-Key', randomUUID()).send(body);
      const get = (path: string) => request(app).get(`/api/v1/${path}`).set('Authorization', `Bearer ${token}`);
      const date = '2026-12-06';
      const created = await post('digital/books', { type: 'R', start: 1, count: 2, firstLeaf: 1, leavesPerBook: 10 });
      expect(created.status).toBe(200);
      const ids = created.body.data.map((b: { _id: string }) => b._id);
      expect((await post('digital/books', { type: 'R', start: 5, count: 1, firstLeaf: 10, leavesPerBook: 10 })).status).toBe(409);
      expect((await post('digital/books/issue', { profileId: String(office._id), ids: [ids[0]], date })).status).toBe(200);
      expect((await post('digital/books/issue', { profileId: String(office._id), ids: [ids[1]], date })).status).toBe(409);
      const receipt = { profileId: String(office._id), bookId: ids[0], leaf: 1, date, name: 'Synthetic Donor', place: 'Example', cashPaise: 2500, bankPaise: 500 };
      expect((await post('digital/receipts', receipt)).status).toBe(200);
      expect((await post('digital/receipts', receipt)).status).toBe(409);
      expect((await get('overview')).body.data).toMatchObject({ cashPaise: 0, bankPaise: 0 });
      expect((await post('digital/handovers', { profileId: String(office._id), date, to: cashier.email, toUserId: String(cashier._id), cashPaise: 2501, bankPaise: 0 })).status).toBe(409);
       const handover = await post('digital/handovers', { profileId: String(office._id), date, to: cashier.email, toUserId: String(cashier._id), cashPaise: 2500, bankPaise: 500 });
      expect(handover.status).toBe(200);
      expect(handover.body.data.status).toBe('Pending');
      expect((await get('overview')).body.data).toMatchObject({ cashPaise: 0, bankPaise: 0 });
      expect((await get(`digital/balances?profileId=${office._id}`)).body.data).toMatchObject({ cashPaise: 2500, bankPaise: 500, pendingCashPaise: 2500, pendingBankPaise: 500, availableCashPaise: 0, availableBankPaise: 0 });
       expect((await post(`digital/handovers/${handover.body.data._id}/done`, {})).status).toBe(403);
       expect((await request(app).post(`/api/v1/digital/handovers/${handover.body.data._id}/done`).set('Authorization', `Bearer ${cashierToken}`).set('Idempotency-Key', randomUUID()).send({})).status).toBe(200);
      expect((await get('overview')).body.data).toMatchObject({ cashPaise: 2500, bankPaise: 500 });
      expect((await get(`digital/balances?profileId=${office._id}`)).body.data).toMatchObject({ cashPaise: 0, bankPaise: 0, settledCashPaise: 2500, settledBankPaise: 500 });
    } finally { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); }
  }, 60000);
});
