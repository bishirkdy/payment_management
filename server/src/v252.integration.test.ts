import { config } from 'dotenv';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import app from './app.js';
import { Bill, Book, Box, DigitalBook, DigitalHandover, DigitalReceipt, OfficeCustomer, OfficeSequence, PartnerLedger, Profile, Reactivation, User } from './models.js';

config({ path: resolve(process.cwd(), '../.env') });

async function isolated(fn: (token: string) => Promise<void>) {
  const uri = new URL(process.env.MONGODB_URI!);
  uri.pathname = `/v252_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
  await mongoose.connect(uri.toString(), { serverSelectionTimeoutMS: 5000 });
  try {
    await mongoose.syncIndexes();
    const user = await User.create({ email: `v252-${randomUUID()}@example.invalid`, role: 'Admin', passwordHash: await bcrypt.hash('v252-test-password', 12) });
    const response = await request(app).post('/api/v1/auth/login').send({ email: user.email, password: 'v252-test-password' });
    expect(response.status).toBe(200);
    await fn(response.body.data.token);
  } finally { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); }
}

describe('V252 linked reactivation and current-bill debt', () => {
  it.skipIf(!process.env.MONGODB_URI)('retains original history while moving only outstanding profile links', () => isolated(async token => {
    const post = (path: string, body: object) => request(app).post(`/api/v1/${path}`).set('Authorization', `Bearer ${token}`).set('Idempotency-Key', randomUUID()).send(body);
    const source = await Profile.create({ code: 'OLD', name: 'Archived Office', status: 'Archive', work: { department: 'Office' } });
    const book = await Book.create({ type: 'General', bookNo: 'G100', status: 'Issued', holderId: source._id });
    const box = await Box.create({ boxNo: 'Q100', status: 'Issued', officeNumber: 'L1', holderId: source._id, collectionProfileId: source._id });
    const customer = await OfficeCustomer.create({ currentProfileId: source._id, originalProfileId: source._id, name: 'Original Customer', mobile: '9876543210' });
    box.customerId = customer._id; await box.save();
    await OfficeSequence.create({ profileId: source._id, prefix: 'L', next: 2 });
    const digitalBook = await DigitalBook.create({ type: 'R', bookNo: '1', leafStart: 1, leafEnd: 10, status: 'Issued', holderId: source._id });
    await DigitalReceipt.create({ profileId: source._id, bookId: digitalBook._id, leaf: 1, date: '2026-12-01', name: 'Donor', cashPaise: 2500, bankPaise: 500 });
    const pendingDigital = await DigitalHandover.create({ profileId: source._id, to: 'Cashier', date: '2026-12-01', cashPaise: 500, bankPaise: 100, status: 'Pending' });
    await PartnerLedger.create({ profileId: source._id, type: 'Given', date: '2026-12-01', amountPaise: 10000 });
    const completed = await Bill.create({ billNo: 1, profileId: source._id, personNameSnapshot: source.name, date: '2026-11-01', mode: 'Non-Commission', netAmountPaise: 9000 });
    expect((await request(app).patch(`/api/v1/profiles/${source._id}/status`).set('Authorization', `Bearer ${token}`).send({ status: 'Active' })).status).toBe(422);
    const result = await post(`profiles/${source._id}/reactivate`, { date: '2026-12-09' });
    expect(result.status).toBe(200);
    const nextId = result.body.data._id;
    expect(nextId).not.toBe(String(source._id));
    expect((await Profile.findById(source._id))?.status).toBe('Archive');
    expect(String((await Profile.findById(source._id))?.reactivatedToId)).toBe(nextId);
    expect(String((await Profile.findById(nextId))?.reactivatedFromId)).toBe(String(source._id));
    expect(String((await Book.findById(book._id))?.holderId)).toBe(nextId);
    expect(String((await Box.findById(box._id))?.holderId)).toBe(nextId);
    expect(String((await OfficeCustomer.findById(customer._id))?.currentProfileId)).toBe(nextId);
    expect(String((await OfficeSequence.findOne({ prefix: 'L' }))?.profileId)).toBe(nextId);
    expect(String((await DigitalBook.findById(digitalBook._id))?.holderId)).toBe(nextId);
    expect(String((await DigitalHandover.findById(pendingDigital._id))?.profileId)).toBe(nextId);
    const newBalance = await request(app).get(`/api/v1/digital/balances?profileId=${nextId}`).set('Authorization', `Bearer ${token}`);
    expect(newBalance.body.data).toMatchObject({ cashPaise: 2500, bankPaise: 500, pendingCashPaise: 500, pendingBankPaise: 100, availableCashPaise: 2000, availableBankPaise: 400 });
    expect((await request(app).get(`/api/v1/digital/balances?profileId=${source._id}`).set('Authorization', `Bearer ${token}`)).body.data).toMatchObject({ cashPaise: 0, bankPaise: 0 });
    expect(String((await Bill.findById(completed._id))?.profileId)).toBe(String(source._id));
    const transfer = await Reactivation.findOne({ fromProfileId: source._id });
    expect(transfer?.balancePaise).toBe(10000);
    expect((await PartnerLedger.find({ profileId: source._id })).reduce((sum, entry) => sum + (entry.type === 'Given' ? 1 : -1) * (entry.amountPaise || 0), 0)).toBe(0);
    expect((await PartnerLedger.find({ profileId: nextId })).reduce((sum, entry) => sum + (entry.type === 'Given' ? 1 : -1) * (entry.amountPaise || 0), 0)).toBe(10000);
    expect((await post(`profiles/${source._id}/reactivate`, { date: '2026-12-09' })).status).toBe(409);
  }), 60000);

  it.skipIf(!process.env.MONGODB_URI)('refreshes pending bills, blocks a one-paise shortfall and releases only with confirmed attachment', () => isolated(async token => {
    const post = (path: string, body: object) => request(app).post(`/api/v1/${path}`).set('Authorization', `Bearer ${token}`).set('Idempotency-Key', randomUUID()).send(body);
    const get = (path: string) => request(app).get(`/api/v1/${path}`).set('Authorization', `Bearer ${token}`);
    const profile = await Profile.create({ code: 'FIELD', name: 'Field Executive', work: { department: 'Field Executive' }, salary: { general: 0, allowancePaise: 100 } });
    const books = await Book.create([1, 2, 3].map(n => ({ type: 'General', bookNo: `G${n}`, status: 'Fresh', leafStart: n * 100, leafEnd: n * 100 + 99 })));
    const issue = (id: string) => post('books/issue', { profileId: String(profile._id), ids: [id], date: '2026-12-01' });
    expect((await issue(String(books[0]._id))).status).toBe(200);
    await PartnerLedger.create({ profileId: profile._id, date: '2026-11-30', type: 'Given', amountPaise: 200000 });
    const body = (id: string, cashPaise: number) => ({ profileId: String(profile._id), date: '2026-12-06', mode: 'Commission', items: [{ bookId: id, collectionMode: 'Collected', amountPaise: 100000 }], cashPaise, bankPaise: 0, bankVerified: true, bookVerified: true });
    const first = await post('bills', body(String(books[0]._id), 99900));
    expect(first.status).toBe(200);
    expect(first.body.data.currentDebtPaise).toBe(0);
    expect((await issue(String(books[1]._id))).status).toBe(200);
    expect((await post('bills/preview', { ...body(String(books[1]._id), 1), advanceAppliedPaise: 99900 })).status).toBe(422);
    const laterPreview = await post('bills/preview', { ...body(String(books[1]._id), 99900), date: '2027-03-01' });
    expect(laterPreview.body.data).toMatchObject({ netAmountPaise: 100000, settlement: { allowanceCutPaise: 100, currentDebtPaise: 100, categoryCode: 'CX' } });
    expect(laterPreview.body.data.items[0].overdueDays).toBeGreaterThan(0);
    const pending = await post('bills/pending', body(String(books[1]._id), 99899));
    expect(pending.status).toBe(200);
    const reloaded = await post(`bills/pending/${pending.body.data._id}/reopen`, {});
    expect(reloaded.status).toBe(200);
    expect(reloaded.body.data.draft.date).not.toBe('2026-12-06');
    expect(reloaded.body.data.draft.payload.bankVerified).toBe(false);
    expect((await get('overview')).body.data.cashPaise).toBe(99900);
    const second = await post('bills', { ...body(String(books[1]._id), 99899), date: reloaded.body.data.draft.date, pendingId: pending.body.data._id });
    expect(second.status).toBe(200);
    expect(second.body.data.currentDebtPaise).toBe(101);
    expect(second.body.data.allowanceCutPaise).toBe(100);
    expect(second.body.data.categoryCode).toBe('CX');
    expect((await issue(String(books[2]._id))).status).toBe(409);
    const letter = await request(app).post(`/api/v1/bills/${second.body.data._id}/debt-permission/file`).set('Authorization', `Bearer ${token}`).attach('file', Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF'), 'permission.pdf');
    expect(letter.status).toBe(200);
    expect((await issue(String(books[2]._id))).status).toBe(409);
    expect((await post(`bills/${second.body.data._id}/debt-permission/done`, {})).status).toBe(200);
    expect((await issue(String(books[2]._id))).status).toBe(200);
    const report = await get('reports/debt-permission');
    expect(report.body.data.rows).toMatchObject([{ status: 'Done', debtPaise: 101, fileName: 'permission.pdf' }]);
    expect((await Bill.findById(second.body.data._id))?.currentDebtPaise).toBe(101);
  }), 90000);

  it.skipIf(!process.env.MONGODB_URI)('uses L1-style Office numbers and reconciles Office/Field replacement stock', () => isolated(async token => {
    const post = (path: string, body: object) => request(app).post(`/api/v1/${path}`).set('Authorization', `Bearer ${token}`).set('Idempotency-Key', randomUUID()).send(body);
    const [a, b, field] = await Profile.create([
      { code: 'OA', name: 'Office A', work: { department: 'Office' } },
      { code: 'OB', name: 'Office B', work: { department: 'Office' } },
      { code: 'FE', name: 'Field', work: { department: 'Field Executive' } },
    ]);
    await Box.create([1,2,3,4].map(n => ({ boxNo: `BOX-${n}`, type: 'Box' })));
    expect((await post('office/sequences', { profileId: String(a._id), prefix: 'L', start: 1, separator: '' })).status).toBe(200);
    expect((await post('office/sequences', { profileId: String(b._id), prefix: 'M', start: 1, separator: '' })).status).toBe(200);
    const move = (profileId: string) => post('boxes/issue', { profileId, boxType: 'Box', qty: 1, date: '2026-12-09' });
    expect((await move(String(a._id))).status).toBe(200);
    expect((await move(String(b._id))).status).toBe(200);
    expect((await move(String(field._id))).status).toBe(200);
    const first = await Box.findOne({ officeNumber: 'L1' });
    const officeReplacement = await Box.findOne({ officeNumber: 'M1' });
    const fieldReplacement = await Box.findOne({ holderId: field._id });
    const customer = await post('office/customers', { profileId: String(a._id), name: 'Test Customer', mobile: '0000000001' });
    const customerId = customer.body.data._id;
    expect((await post(`office/customers/${customerId}/issue`, { profileId: String(a._id), number: 'L1', date: '2026-12-09' })).status).toBe(200);
    const aa = await post('office/transfers', { destinationProfileId: String(b._id), number: 'L1', mode: 'Replacement', replacementBoxId: String(officeReplacement!._id), condition: 'Medium', date: '2026-12-09' });
    expect(aa.status).toBe(200);
    expect(String((await OfficeCustomer.findById(customerId))?.currentProfileId)).toBe(String(b._id));
    expect((await Box.findById(first!._id))?.transferPending).toBe(true);
    expect((await post(`office/customers/${customerId}/issue`, { profileId: String(b._id), boxId: String(first!._id), number: 'L1', date: '2026-12-09' })).status).toBe(409);
    const numbered = await post(`office/transfer-stock/${first!._id}/assign-number`, { profileId: String(b._id), date: '2026-12-09' });
    expect(numbered.body.data.officeNumber).toBe('M2');
    const af = await post('office/transfers', { destinationProfileId: String(field._id), number: 'M1', mode: 'Replacement', replacementBoxId: String(fieldReplacement!._id), condition: 'Used', amountPaise: 120, date: '2026-12-09' });
    expect(af.status).toBe(200);
    expect(String((await OfficeCustomer.findById(customerId))?.currentProfileId)).toBe(String(field._id));
    expect((await Box.findById(officeReplacement!._id))?.officeNumber).toBeUndefined();
    expect(String((await Box.findById(fieldReplacement!._id))?.customerId)).toBe(customerId);
    const fa = await post('office/transfers', { destinationProfileId: String(b._id), boxId: String(fieldReplacement!._id), mode: 'Replacement', replacementBoxId: String(first!._id), condition: 'Fresh', amountPaise: 150, date: '2026-12-09' });
    expect(fa.body.data).toMatchObject({ action: 'FieldToOfficeExchange', officeNumberAfter: 'M2' });
    expect(String((await OfficeCustomer.findById(customerId))?.currentProfileId)).toBe(String(field._id));
    expect((await Box.findById(first!._id))?.officeNumber).toBeUndefined();
    expect((await Box.findById(fieldReplacement!._id))?.officeNumber).toBe('M2');
    const credit = await request(app).get(`/api/v1/office/collections?creditedProfileId=${field._id}`).set('Authorization', `Bearer ${token}`);
    expect(credit.body.data).toMatchObject([{ amountPaise: 150 }]);
    expect((await request(app).get('/api/v1/reports/box-transfers').set('Authorization', `Bearer ${token}`)).body.data.totalCollectionPaise).toBe(270);
  }), 90000);

  it.skipIf(!process.env.MONGODB_URI)('records partial leaves once and reissues only the uncollected remainder', () => isolated(async token => {
    const post = (path: string, body: object) => request(app).post(`/api/v1/${path}`).set('Authorization', `Bearer ${token}`).set('Idempotency-Key', randomUUID()).send(body);
    const field = await Profile.create({ code: 'PART', name: 'Field Agent', work: { department: 'Field Executive' }, salary: { general: 0 } });
    const book = await Book.create({ type: 'General', bookNo: 'P1', leafStart: 1, leafEnd: 5, status: 'Issued', holderId: field._id, lastDate: '2026-12-01' });
    const bill = (collectionMode: string, selectedLeaves: number[]) => ({ profileId: String(field._id), date: '2026-12-09', mode: 'Commission', bankPaise: 0, cashPaise: 10000, bankVerified: true, bookVerified: true, items: [{ bookId: String(book._id), collectionMode, selectedLeaves, amountPaise: 10000 }] });
    expect((await post('bills', bill('Partial', [1,2]))).status).toBe(200);
    const partial = await Book.findById(book._id);
    expect(partial).toMatchObject({ status: 'Partial', collectedLeaves: [1,2], remainingLeaves: [3,4,5] });
    expect(partial?.holderId).toBeNull();
    expect((await post('books/issue', { profileId: String(field._id), ids: [String(book._id)], date: '2026-12-09' })).status).toBe(200);
    expect((await post('bills/preview', bill('Partial', [2]))).status).toBe(422);
    const completed = await post('bills', bill('Collected', []));
    expect(completed.status).toBe(200);
    expect(completed.body.data.items[0].leaves).toEqual([3,4,5]);
    expect((await Book.findById(book._id))?.status).toBe('Collected');
    expect((await post('books/issue', { profileId: String(field._id), ids: [String(book._id)], date: '2026-12-10' })).status).toBe(409);
  }), 90000);
});
