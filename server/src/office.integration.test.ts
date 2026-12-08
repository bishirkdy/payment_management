import { config } from 'dotenv';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import app from './app.js';
import { Box, OfficeCustomer, Profile, User } from './models.js';

config({ path: resolve(process.cwd(), '../.env') });
describe('office box numbering and transfers', () => {
  it.skipIf(!process.env.MONGODB_URI)('allocates one office sequence across types and credits the original office', async () => {
    const uri = new URL(process.env.MONGODB_URI!);
    uri.pathname = `/office_${randomUUID().slice(0, 12)}`;
    await mongoose.connect(uri.toString(), { serverSelectionTimeoutMS: 5000 });
    try {
      await mongoose.syncIndexes();
      const user = await User.create({ email: `office-${randomUUID()}@example.invalid`, role: 'Admin', passwordHash: await bcrypt.hash('office-test-password', 12) });
      const [a, b, field] = await Profile.create([
        { code: 'A', name: 'Office A', status: 'Active', work: { department: 'Office' } },
        { code: 'B', name: 'Office B', status: 'Active', work: { department: 'Office' } },
        { code: 'FE', name: 'Field Executive', status: 'Active', work: { department: 'Field Executive' } },
      ]);
      await Box.create([{ boxNo: 'BOX-1', type: 'Box' }, { boxNo: 'L-1', type: 'Large' }]);
      const login = await request(app).post('/api/v1/auth/login').send({ email: user.email, password: 'office-test-password' });
      const token = login.body.data.token;
      const post = (path: string, body: object) => request(app).post(`/api/v1/${path}`).set('Authorization', `Bearer ${token}`).set('Idempotency-Key', randomUUID()).send(body);
      const get = (path: string) => request(app).get(`/api/v1/${path}`).set('Authorization', `Bearer ${token}`);
      const day = '2026-12-06';
      expect((await post('office/sequences', { profileId: String(a._id), prefix: 'A', start: 50 })).status).toBe(200);
      expect((await post('office/sequences', { profileId: String(b._id), prefix: 'B', start: 1 })).status).toBe(200);
      expect((await post('boxes/issue', { profileId: String(a._id), boxType: 'Box', qty: 1, date: day })).status).toBe(200);
      expect((await post('boxes/issue', { profileId: String(a._id), boxType: 'Large', qty: 1, date: day })).status).toBe(200);
      expect((await get(`office/boxes?profileId=${a._id}`)).body.data.map((x: { officeNumber: string }) => x.officeNumber).sort()).toEqual(['A-50','A-51']);
      const account = await post('users', { email: `office-a-${randomUUID()}@example.invalid`, password: 'assigned-operator-pass', role: 'Accountant', profileId: String(a._id) });
      expect(account.status).toBe(200);
      const operator = await request(app).post('/api/v1/auth/login').send({ email: account.body.data.email, password: 'assigned-operator-pass' });
      const operatorToken = operator.body.data.token;
      expect((await request(app).get(`/api/v1/office/boxes?profileId=${b._id}`).set('Authorization', `Bearer ${operatorToken}`)).status).toBe(403);
      expect((await request(app).post('/api/v1/office/sequences').set('Authorization', `Bearer ${operatorToken}`).set('Idempotency-Key', randomUUID()).send({ profileId: String(b._id), prefix: 'C', start: 1 })).status).toBe(403);
      const customer = await post('office/customers', { profileId: String(a._id), name: 'Customer One', mobile: '1234567890' });
      const id = customer.body.data._id;
      expect((await post(`office/customers/${id}/issue`, { profileId: String(a._id), number: 'A-50', date: day })).status).toBe(200);
      expect((await post(`office/customers/${id}/issue`, { profileId: String(a._id), number: 'A-50', date: day })).status).toBe(409);
      expect((await post('office/collections', { collectorProfileId: String(b._id), number: 'A-50', date: day, amountPaise: 12300 })).status).toBe(200);
      const result = await post('office/transfers', { destinationProfileId: String(b._id), number: 'A-50', date: day, amountPaise: 500, condition: 'Used' });
      expect(result.status).toBe(200);
      expect(result.body.data).toMatchObject({ officeNumberBefore: 'A-50', officeNumberAfter: 'B-1' });
      const collections = await get(`office/collections?creditedProfileId=${a._id}`);
      expect(collections.body.data.map((r: { amountPaise: number }) => r.amountPaise)).toEqual([500,12300]);
      expect(String((await OfficeCustomer.findById(id))!.currentProfileId)).toBe(String(b._id));
      expect((await Box.findOne({ officeNumber: 'B-1' }))?.numberHistory?.[0]?.number).toBe('A-50');
      expect((await post(`office/customers/${id}/issue`, { profileId: String(b._id), number: 'A-50', date: day })).status).toBe(409);
      expect((await post(`office/customers/${id}/issue`, { profileId: String(b._id), number: 'B-1', date: day })).status).toBe(200);
      expect((await post('office/collections', { collectorProfileId: String(field._id), number: 'B-1', date: day, amountPaise: 100 })).status).toBe(200);
      const bCollections = await get(`office/collections?creditedProfileId=${b._id}`);
      expect(bCollections.body.data).toHaveLength(1);
      expect((await get(`profiles/${b._id}/box-summary`)).body.data).toMatchObject({ physicalInHand: 0, withCustomers: 1, transferredIn: 1 });
      expect((await post(`office/customers/${id}/return`, { profileId: String(b._id), number: 'B-1', date: day, condition: 'Fresh' })).status).toBe(200);
      expect((await post('boxes/return', { profileId: String(b._id), boxType: 'Box', qty: 1, date: day })).status).toBe(200);
      const second = await post('office/customers', { profileId: String(a._id), name: 'Second Customer', mobile: '9999999999' });
      const customerId = second.body.data._id;
      expect((await post(`office/customers/${customerId}/issue`, { profileId: String(a._id), number: 'A-51', date: day })).status).toBe(200);
      const fieldTransfer = await post('office/transfers', { destinationProfileId: String(field._id), number: 'A-51', date: day, condition: 'Used' });
      expect(fieldTransfer.body.data).toMatchObject({ officeNumberBefore: 'A-51', officeNumberAfter: '' });
      const unnumbered = await Box.findOne({ holderId: field._id, type: 'Large' });
      expect(unnumbered?.officeNumber).toBeUndefined();
      expect((await post(`office/customers/${customerId}/issue`, { profileId: String(field._id), boxId: String(unnumbered!._id), date: day })).status).toBe(200);
      expect((await post('office/collections', { collectorProfileId: String(b._id), customerId, date: day, amountPaise: 350 })).status).toBe(200);
      expect((await get(`office/collections?creditedProfileId=${field._id}`)).body.data).toHaveLength(1);
      expect((await post('boxes/issue', { profileId: String(b._id), boxType: 'Box', qty: 1, date: day })).status).toBe(200);
      const exchange = await post('office/field-exchange', { destinationProfileId: String(b._id), boxId: String(unnumbered!._id), replacementNumber: 'B-2', date: day, condition: 'Fresh', amountPaise: 100 });
      expect(exchange.status).toBe(200);
      expect(exchange.body.data.officeNumberAfter).toBe('B-3');
      expect(String((await OfficeCustomer.findById(customerId))!.currentProfileId)).toBe(String(field._id));
      expect((await Box.findOne({ officeNumber: 'B-2' }))?.collectionProfileId?.toString()).toBe(String(field._id));
      expect((await post('office/collections', { collectorProfileId: String(a._id), number: 'B-2', date: day, amountPaise: 200 })).status).toBe(200);
      expect((await get(`office/collections?creditedProfileId=${field._id}`)).body.data).toHaveLength(3);
    } finally { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); }
  }, 45000);
});
