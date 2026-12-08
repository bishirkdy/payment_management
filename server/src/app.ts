import express, { type Request, type Response, type NextFunction } from 'express';
import mongoose, { type ClientSession } from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { randomBytes, createHash, randomUUID } from 'node:crypto';
import multer from 'multer';
import { GridFSBucket, ObjectId } from 'mongodb';
import { User, Profile, Counter, Department, Book, BookMovement, Box, BoxMovement, Bill, Payment, Voucher, PartnerLedger, Relief, Asset, SpecialNote, Audit, Idempotency, Person, Handover, PressOrder, BoxType, OfficeSequence, OfficeCustomer, OfficeCollection, OfficeBoxEvent, DigitalBook, DigitalBookMovement, DigitalReceipt, DigitalHandover, Resource } from './models.js';
import { serials, calculateBill, categories, type Category } from './logic.js';
import { balances } from './ledger.js';

const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173', credentials: true }));
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
type AuthRequest = Request & { user?: { id: string; role: string; profileId?: string; department?: string } };
type Handler = (req: AuthRequest, res: Response) => Promise<unknown> | unknown;
const wrap = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req as AuthRequest, res)).catch(next);
class ApiError extends Error { constructor(public status: number, message: string, public code = 'INVALID_REQUEST') { super(message); } }
function fail(status: number, message: string): never { throw new ApiError(status, message); }
const ok = (res: Response, data: unknown, meta?: unknown) => res.json({ data, ...(meta ? { meta } : {}) });
const secret = (): string => { if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters'); return process.env.JWT_SECRET; };
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v), 'Invalid date');
const amount = z.number().int().positive().safe();
const page = (req: Request) => Math.max(1, Math.min(100, Number(req.query.limit) || 30));
const skip = (req: Request) => (Math.max(1, Number(req.query.page) || 1) - 1) * page(req);
const oid = (id: string) => { if (!mongoose.isValidObjectId(id)) fail(400, 'Invalid ID'); return new mongoose.Types.ObjectId(id); };
const list = async (model: mongoose.Model<any>, filter: object, req: Request, sort: Record<string, 1 | -1> = { createdAt: -1 }) => ({ records: await model.find(filter).sort(sort).skip(skip(req)).limit(page(req)).lean(), total: await model.countDocuments(filter) });
const auth = async (rawReq: Request, _res: Response, next: NextFunction) => { const req = rawReq as AuthRequest;
  try {
  const token = req.headers.authorization?.replace(/^Bearer /, '');
  if (!token) fail(401, 'Sign in required');
  let claims: { sub: string; role: string; v?: number };
  try { claims = jwt.verify(token, secret()) as { sub: string; role: string; v?: number }; } catch { fail(401, 'Invalid or expired token'); }
  const user = await User.findById(claims.sub).lean(); if (!user?.active) fail(401, 'Account unavailable');
  if ((claims.v ?? 0) !== (user.authVersion ?? 0)) fail(401, 'Session expired; sign in again');
   const department = user.profileId ? String((await Profile.findById(user.profileId).select('work.department').lean())?.work?.department || '').trim() : '';
   const fullAccess = ['admin', 'management'].includes(department.toLowerCase());
   req.user = { id: claims.sub, role: fullAccess ? 'Admin' : user.role || 'Viewer', profileId: user.profileId ? String(user.profileId) : undefined, department: department || undefined }; next();
  } catch (error) { next(error); }
};
const permit = (...roles: string[]) => (req: Request, _res: Response, next: NextFunction) => { if (!(req as AuthRequest).user || !roles.includes((req as AuthRequest).user!.role)) return next(new ApiError(403, 'Not authorized')); next(); };
const edit = permit('Admin','Accountant');
const admin = permit('Admin');
const canSalary = (req: AuthRequest) => req.user?.role === 'Admin' || req.user?.role === 'Accountant';
const redact = (doc: Record<string, unknown>, req: AuthRequest) => { if (!canSalary(req)) { const { salary: _salary, ...safe } = doc; return safe; } return doc; };
async function nextNumber(key: string, session: ClientSession) { const c = await Counter.findOneAndUpdate({ _id: key }, { $inc: { value: 1 } }, { upsert: true, new: true, session }); return c!.value; }
async function transactional(req: AuthRequest, fn: (session: ClientSession) => Promise<unknown>) {
  const key = req.get('Idempotency-Key');
  if (!key || key.length > 120) fail(400, 'Idempotency-Key header required (maximum 120 characters)');
  const identity = `${req.user!.id}:${req.path}:${key}`;
  const previous = await Idempotency.findOne({ key: identity }).lean();
  if (previous) return previous.response;
  const session = await mongoose.startSession();
  try {
    let result: unknown;
    await session.withTransaction(async () => {
      result = await fn(session);
      await Idempotency.create([{ key: identity, actorId: oid(req.user!.id), path: req.path, response: result }], { session });
    });
    return result;
  } catch (e) {
    if ((e as { code?: number }).code === 112 || (e as { code?: number }).code === 11000) {
      const replay = await Idempotency.findOne({ key: identity }).lean();
      if (replay) return replay.response;
      fail(409, 'Duplicate serial, number or conflicting operation');
    }
    throw e;
  } finally { await session.endSession(); }
}
async function audit(req: AuthRequest, entity: string, id: mongoose.Types.ObjectId, action: string, reason?: string) { await Audit.create({ actorId: req.user!.id, entity, entityId: id, action, reason }); }

app.get('/api/v1/health', wrap(async (_req, res) => ok(res, { status: mongoose.connection.readyState === 1 ? 'ready' : 'database unavailable' })));
app.post('/api/v1/auth/login', rateLimit({ windowMs: 15 * 60 * 1000, limit: 10 }), wrap(async (req, res) => {
  const { email, password } = z.object({ email: z.string().email(), password: z.string() }).parse(req.body);
  const user = await User.findOne({ email: email.toLowerCase(), active: true });
  if (!user || !user.passwordHash || !await bcrypt.compare(password, user.passwordHash)) fail(401, 'Invalid credentials');
  const refresh = randomBytes(48).toString('hex');
  user.refreshHash = createHash('sha256').update(refresh).digest('hex'); await user.save();
  res.cookie('refresh', `${user.id}.${refresh}`, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/api/v1/auth', maxAge: 7 * 86400000 });
  ok(res, { token: jwt.sign({ role: user.role, v: user.authVersion ?? 0 }, secret(), { subject: user.id, expiresIn: '15m' }), user: { id: user.id, email: user.email, role: user.role, profileId: user.profileId } });
}));
app.post('/api/v1/auth/refresh', wrap(async (req, res) => {
  const [id, token] = String(req.cookies.refresh || '').split('.');
  if (!mongoose.isValidObjectId(id) || !token) fail(401, 'Session expired');
  const user = await User.findById(id);
  const hash = createHash('sha256').update(token).digest('hex');
  if (!user?.active || !user.refreshHash || user.refreshHash !== hash) fail(401, 'Session expired');
  const fresh = randomBytes(48).toString('hex'); user.refreshHash = createHash('sha256').update(fresh).digest('hex'); await user.save();
  res.cookie('refresh', `${id}.${fresh}`, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/api/v1/auth', maxAge: 7 * 86400000 });
  ok(res, { token: jwt.sign({ role: user.role, v: user.authVersion ?? 0 }, secret(), { subject: id, expiresIn: '15m' }), user: { id, email: user.email, role: user.role, profileId: user.profileId } });
}));
app.post('/api/v1/auth/logout', wrap(async (req, res) => { const [id] = String(req.cookies.refresh || '').split('.'); if (mongoose.isValidObjectId(id)) await User.updateOne({ _id: id }, { $unset: { refreshHash: 1 } }); res.clearCookie('refresh', { path: '/api/v1/auth' }); ok(res, true); }));
app.use('/api/v1', auth);
app.get('/api/v1/auth/me', wrap(async (req, res) => ok(res, req.user)));
app.get('/api/v1/users', admin, wrap(async (_req, res) => ok(res, await User.find().select('email role active profileId').sort({ email: 1 }).lean())));
app.post('/api/v1/users', admin, wrap(async (req, res) => {
  const v = z.object({ email: z.email(), password: z.string().min(12).max(128), role: z.enum(['Accountant','Viewer']), profileId: z.string() }).parse(req.body);
  const profile = await Profile.findById(oid(v.profileId));
  if (!profile || !['office','field executive','admin','management'].includes((profile.work?.department || '').trim().toLowerCase())) fail(422, 'Assign an Office, Field Executive, Admin or Management profile');
  ok(res, await User.create({ email: v.email.toLowerCase(), passwordHash: await bcrypt.hash(v.password, 12), role: v.role, active: true, profileId: profile._id }));
}));
app.post('/api/v1/auth/change-password', rateLimit({ windowMs: 15 * 60 * 1000, limit: 5 }), wrap(async (req, res) => {
  const { currentPassword, newPassword } = z.object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(12).max(128)
  }).parse(req.body);
  if (currentPassword === newPassword) fail(422, 'Choose a different password');
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const user = await User.findById(req.user!.id).session(session);
      if (!user?.passwordHash || !await bcrypt.compare(currentPassword, user.passwordHash)) fail(401, 'Current password is incorrect');
      user.passwordHash = await bcrypt.hash(newPassword, 12);
      user.authVersion = (user.authVersion ?? 0) + 1;
      user.refreshHash = undefined;
      await user.save({ session });
      await Audit.create([{ actorId: user._id, entity: 'User', entityId: user._id, action: 'change-password' }], { session });
    });
  } finally { await session.endSession(); }
  res.clearCookie('refresh', { path: '/api/v1/auth' });
  ok(res, { message: 'Password changed. Sign in again.' });
}));

const profileInput = z.object({ name: z.string().trim().min(1).max(150), mobile: z.string().max(30).optional(), houseName: z.string().max(150).optional(), place: z.string().max(150).optional(), localBodyType: z.string().max(50).optional(), localBodyName: z.string().max(150).optional(), landmark: z.string().max(150).optional(), pin: z.string().max(20).optional(), district: z.string().max(100).optional(), state: z.string().max(100).optional(), country: z.string().max(100).optional(), fatherName: z.string().max(150).optional(), fatherMobile: z.string().max(30).optional(), fatherPlace: z.string().max(150).optional(), education: z.string().max(500).optional(), joiningDate: z.string().max(10).optional(), archiveDate: z.string().max(10).optional(), endingDate: z.string().max(10).optional(), referral: z.string().max(1000).optional(), work: z.object({ country: z.string().optional(), state: z.string().optional(), district: z.string().optional(), localBodyType: z.string().optional(), localBodyName: z.string().optional(), department: z.string().optional(), ward: z.string().optional(), pins: z.array(z.string()).optional(), areas: z.array(z.string()).optional() }).optional(), salary: z.object({ general: z.number().int().min(0).max(10000).optional(), nercha: z.number().int().min(0).max(10000).optional(), yatheem: z.number().int().min(0).max(10000).optional(), box: z.number().int().min(0).max(10000).optional(), allowancePaise: z.number().int().min(0).optional(), generalCommissionTwo: z.number().int().min(0).max(10000).optional(), generalAllowanceTwoPaise: z.number().int().min(0).optional() }).optional() });
function checkSalary(req: AuthRequest, value: z.infer<typeof profileInput>) { if (value.salary && !canSalary(req)) fail(403, 'Salary access denied'); if (value.salary && value.work?.department !== 'Field Executive') fail(422, 'Salary requires Field Executive department'); }
app.get('/api/v1/profiles', wrap(async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 100);
  const pattern = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const filter = q ? { $or: ['name','mobile','place','pin','work.areas'].map(field => ({ [field]: { $regex: pattern, $options: 'i' } })) } : {};
  const result = await list(Profile, filter, req, { name: 1 }); ok(res, result.records.map(p => redact(p as Record<string, unknown>, req)), { total: result.total });
}));
app.post('/api/v1/profiles', edit, wrap(async (req, res) => { const value = profileInput.parse(req.body); checkSalary(req, value); const data = await transactional(req, async session => (await Profile.create([{ ...value, code: `CMC-${String(await nextNumber('profile', session)).padStart(6, '0')}` }], { session }))[0].toObject()); ok(res, data); }));
app.get('/api/v1/profiles/:id', wrap(async (req, res) => { const item = await Profile.findById(oid(req.params.id)).lean(); if (!item) fail(404, 'Profile not found'); ok(res, redact(item as Record<string, unknown>, req)); }));
app.patch('/api/v1/profiles/:id', edit, wrap(async (req, res) => { const value = profileInput.partial().parse(req.body); const item = await Profile.findById(oid(req.params.id)); if (!item) fail(404, 'Profile not found'); if (value.salary && !canSalary(req)) fail(403, 'Salary access denied'); if (value.salary && (value.work?.department || item.work?.department) !== 'Field Executive') fail(422, 'Salary requires Field Executive department'); if (value.work?.department && value.work.department !== 'Field Executive') item.set('salary', undefined); item.set(value); await item.save(); await audit(req, 'Profile', item._id, 'update'); ok(res, redact(item.toObject() as Record<string, unknown>, req)); }));
app.patch('/api/v1/profiles/:id/status', edit, wrap(async (req, res) => { const { status } = z.object({ status: z.enum(['Active','Archive','Closed']) }).parse(req.body); const item = await Profile.findById(oid(req.params.id)); if (!item) fail(404, 'Profile not found'); if (status === 'Archive' && item.status !== 'Archive') item.archiveDate = new Date().toISOString().slice(0,10); if (status === 'Active' && item.status === 'Archive') item.reactivatedFrom = true; item.status = status; await item.save(); await audit(req, 'Profile', item._id, `status:${status}`); ok(res, item); }));
app.get('/api/v1/departments', wrap(async (_req, res) => ok(res, await Department.find().sort({ name: 1 }).lean())));
app.post('/api/v1/departments', admin, wrap(async (req, res) => { const name = z.string().trim().min(1).max(100).parse(req.body.name); ok(res, await Department.create({ name, normalizedName: name.toLowerCase() })); }));
for (const [path, selectedModel] of [['partner-ledger', PartnerLedger], ['reliefs', Relief], ['assets', Asset]] as const) {
  const model: mongoose.Model<any> = selectedModel;
  app.get(`/api/v1/profiles/:id/${path}`, wrap(async (req, res) => { oid(req.params.id); ok(res, await model.find({ profileId: req.params.id }).sort({ date: -1, createdAt: -1 }).limit(100).lean()); }));
  app.post(`/api/v1/profiles/:id/${path}`, edit, wrap(async (req, res) => {
    const schema = path === 'partner-ledger' ? z.object({ date, type: z.enum(['Given','Recovered']), amountPaise: amount, note: z.string().max(500).default('') }) : path === 'reliefs' ? z.object({ date, note: z.string().max(500).default(''), product: z.string().max(100).default(''), amountPaise: amount }) : z.object({ name: z.string().min(1).max(100), code: z.string().max(100).default(''), valuePaise: z.number().int().min(0), givenDate: date.optional() });
    if (!await Profile.exists({ _id: oid(req.params.id) })) fail(404, 'Profile not found');
    ok(res, await model.create({ ...schema.parse(req.body), profileId: req.params.id }));
  }));
}
app.post('/api/v1/profiles/:id/assets/:assetId/return', edit, wrap(async (req, res) => {
  const { returnDate, returnReason } = z.object({ returnDate: date, returnReason: z.string().trim().min(1).max(500) }).parse(req.body);
  const item = await Asset.findOneAndUpdate({ _id: oid(req.params.assetId), profileId: oid(req.params.id), returnedAt: { $exists: false } }, { returnedAt: new Date(), returnDate, returnReason }, { new: true });
  if (!item) fail(409, 'Asset not found or already returned');
  await audit(req, 'Asset', item._id, 'return', returnReason); ok(res, item);
}));
app.get('/api/v1/profiles/:id/book-history', wrap(async (req, res) => ok(res, await BookMovement.find({ $or: [{ fromHolderId: oid(req.params.id) }, { toHolderId: oid(req.params.id) }] }).populate('bookId').sort({ createdAt: -1 }).limit(100).lean())));
app.get('/api/v1/profiles/:id/box-history', wrap(async (req, res) => ok(res, await BoxMovement.find({ profileId: oid(req.params.id) }).sort({ createdAt: -1 }).limit(100).lean())));
app.get('/api/v1/profiles/:id/box-summary', wrap(async (req, res) => { const id = oid(req.params.id); const events = await BoxMovement.find({ profileId: id }).lean(); const totals = { issued: 0, returned: 0, paid: 0, transferredIn: 0, transferredOut: 0 }; for (const e of events) { if (e.action === 'Issue') totals.issued += e.qty || 0; if (e.action === 'Return') totals.returned += e.qty || 0; if (e.action === 'Paid') totals.paid += e.qty || 0; if (e.action === 'TransferIn') totals.transferredIn += e.qty || 0; if (e.action === 'TransferOut') totals.transferredOut += e.qty || 0; } ok(res, { ...totals, balance: Math.max(0, totals.issued + totals.transferredIn - totals.returned - totals.paid - totals.transferredOut), physicalInHand: await Box.countDocuments({ holderId: id, status: 'Issued', customerId: null }), withCustomers: await Box.countDocuments({ holderId: id, status: 'Issued', customerId: { $ne: null } }) }); }));

app.get('/api/v1/box-types', wrap(async (_req, res) => ok(res, ['Box', ...(await BoxType.find().sort({ name: 1 }).lean()).map(t => t.name).filter(t => t !== 'Box')])));
app.post('/api/v1/box-types', admin, wrap(async (req, res) => { const name = z.string().trim().min(1).max(80).parse(req.body?.name); if (name.toLowerCase() === 'box') fail(409, 'Box already exists'); ok(res, await BoxType.create({ name })); }));
const generator = z.object({ type: z.string().trim().min(1).max(80).default('General'), prefix: z.string().max(20).default(''), start: z.number().int().min(0), count: z.number().int().min(1).max(500), numbering: z.enum(['PairedAB','Single']), leavesPerBook: z.number().int().min(1).max(10000).optional() });
const orderInput = z.object({ date, pressName: z.string().trim().min(1).max(150), mode: z.enum(['Book','Box']), type: z.string().trim().min(1).max(80), prefix: z.string().max(20), start: z.number().int().min(0), count: z.number().int().min(1).max(500), numbering: z.enum(['Single','PairedAB']), leavesPerBook: z.number().int().min(1).max(10000).optional(), amountPerBookPaise: z.number().int().min(0).default(0) }).refine(v => v.mode !== 'Book' || !!v.leavesPerBook, 'Leaves per book required');
app.get('/api/v1/press-orders', wrap(async (req, res) => { const result = await list(PressOrder, {}, req); ok(res, result.records, { total: result.total }); }));
app.post('/api/v1/press-orders', edit, wrap(async (req, res) => {
  const v = orderInput.parse(req.body);
  if (v.mode === 'Box' && req.user?.role !== 'Admin') fail(403, 'Only admin can order box stock');
  if (v.mode === 'Book' && !categories.includes(v.type as Category)) fail(422, 'Choose a supported book type');
  if (v.mode === 'Box' && v.type !== 'Box' && !await BoxType.exists({ name: v.type })) fail(422, 'Save the box type first');
  const names = serials(v.mode === 'Book' && v.type === 'Box' ? 'Q' : v.prefix, v.start, v.count, v.numbering);
  if (v.mode === 'Book' && await Book.exists({ type: v.type, bookNo: { $in: names } })) fail(409, 'Book serial already exists');
  if (v.mode === 'Box' && await Box.exists({ boxNo: { $in: names } })) fail(409, 'Box serial already exists');
  ok(res, await PressOrder.create({ ...v, actorId: req.user!.id }));
}));
app.post('/api/v1/press-orders/:id/receive', edit, wrap(async (req, res) => {
  const receiveDate = date.parse(req.body.date);
  const result = await transactional(req, async session => {
    const order = await PressOrder.findById(oid(req.params.id)).session(session);
    if (!order) fail(404, 'Order not found');
    if (order.mode === 'Box' && req.user?.role !== 'Admin') fail(403, 'Only admin can receive box stock');
    if (order.receivedAt) fail(409, 'Order already received');
    const names = serials(order.mode === 'Book' && order.type === 'Box' ? 'Q' : order.prefix || '', order.start!, order.count!, order.numbering as 'Single'|'PairedAB');
    if (order.mode === 'Book') {
      const existing = await Book.findOne({ type: order.type, bookNo: { $in: names } }).session(session);
      if (existing) fail(409, 'Book serial already exists');
      const size = order.leavesPerBook!;
      const cursor = await Counter.findOneAndUpdate({ _id: 'leaf' }, { $inc: { value: names.length * size } }, { upsert: true, new: true, session });
      const first = cursor!.value - names.length * size + 1;
      await Book.insertMany(names.map((bookNo, i) => ({ type: order.type, prefix: order.prefix, bookNo, leafStart: first + i * size, leafEnd: first + (i + 1) * size - 1, lastDate: receiveDate })), { session });
    } else {
      if (await Box.findOne({ boxNo: { $in: names } }).session(session)) fail(409, 'Box serial already exists');
      await Box.insertMany(names.map(boxNo => ({ boxNo, type: order.type })), { session });
    }
    order.receivedAt = new Date(); order.receiveDate = receiveDate;
    await order.save({ session });
    return order;
  }); ok(res, result);
}));
for (const entity of ['books','boxes'] as const) {
  const model = entity === 'books' ? Book : Box;
  app.get(`/api/v1/${entity}`, wrap(async (req, res) => { const result = await list(model, {}, req); ok(res, result.records, { total: result.total }); }));
  app.post(`/api/v1/${entity}/generate/preview`, wrap((req, res) => { const v = generator.parse(req.body); ok(res, serials(entity === 'books' && v.type === 'Box' ? 'Q' : v.prefix, v.start, v.count, v.numbering)); }));
  app.post(`/api/v1/${entity}/generate`, edit, wrap(async (req, res) => {
    if (entity === 'boxes' && req.user?.role !== 'Admin') fail(403, 'Only admin can create box stock');
    const v = generator.parse(req.body); if (entity === 'books' && !v.leavesPerBook) fail(422, 'Leaves per book required');
    if (entity === 'books' && !categories.includes(v.type as Category)) fail(422, 'Choose a supported book type');
    if (entity === 'boxes' && v.type !== 'Box' && !await BoxType.exists({ name: v.type })) fail(422, 'Save the box type first');
    const prefix = entity === 'books' && v.type === 'Box' ? 'Q' : v.prefix;
    const names = serials(prefix, v.start, v.count, v.numbering);
    const result = await transactional(req, async session => {
      if (entity === 'books') {
        // Counter serializes allocation even when two requests arrive at once.
        const cursor = await Counter.findOneAndUpdate({ _id: 'leaf' }, { $inc: { value: names.length * v.leavesPerBook! } }, { upsert: true, new: true, session });
        const first = cursor!.value - names.length * v.leavesPerBook! + 1;
        return Book.insertMany(names.map((bookNo, i) => ({ type: v.type, prefix, bookNo, leafStart: first + i * v.leavesPerBook!, leafEnd: first + (i + 1) * v.leavesPerBook! - 1 })), { session });
      }
      return Box.insertMany(names.map(boxNo => ({ boxNo, type: v.type })), { session });
    }); ok(res, result);
  }));
}
const bookAction = z.object({ ids: z.array(z.string()).min(1).max(500), profileId: z.string(), date });
for (const action of ['issue','return'] as const) app.post(`/api/v1/books/${action}`, edit, wrap(async (req, res) => {
  const v = bookAction.parse(req.body), ids = v.ids.map(oid), holder = oid(v.profileId);
  if (new Set(v.ids).size !== v.ids.length) fail(422, 'Duplicate book IDs');
  const result = await transactional(req, async session => {
    const profile = await Profile.findById(holder).session(session); if (!profile) fail(404, 'Profile not found');
    if (action === 'issue' && profile.status !== 'Active') fail(422, 'Only active profiles can receive books');
    const books = await Book.find({ _id: { $in: ids } }).session(session);
    if (books.length !== ids.length || books.some(b => action === 'issue' ? !['Fresh','Returned'].includes(b.status) : b.status !== 'Issued' || String(b.holderId) !== String(holder))) fail(409, 'Book state or holder changed');
    const batchId = randomUUID();
    const movements = books.map(b => ({ bookId: b._id, action, fromHolderId: b.holderId, toHolderId: action === 'issue' ? holder : null, date: v.date, actorId: oid(req.user!.id), batchId }));
    for (const b of books) { b.status = action === 'issue' ? 'Issued' : 'Returned'; b.holderId = action === 'issue' ? holder : null; b.lastDate = v.date; await b.save({ session }); }
    await BookMovement.insertMany(movements, { session }); return books;
  }); ok(res, result);
}));
const boxAction = z.object({ profileId: z.string(), qty: z.number().int().min(1).max(500), date, boxType: z.string().default('Box') });
for (const action of ['issue','return','paid'] as const) app.post(`/api/v1/boxes/${action}`, edit, wrap(async (req, res) => {
  const v = boxAction.parse(req.body), holder = oid(v.profileId);
  officeAccess(req, v.profileId);
  const result = await transactional(req, async session => {
    const profile = await Profile.findById(holder).session(session); if (!profile) fail(404, 'Profile not found');
    if (action === 'issue' && profile.status !== 'Active') fail(422, 'Only active profiles can receive boxes');
    const isOffice = profile.work?.department?.trim().toLowerCase() === 'office';
    if (isOffice && action === 'paid') fail(422, 'Record numbered office box collections under Customers → Collection');
    const events = await BoxMovement.find({ profileId: holder, boxType: v.boxType }).session(session);
    const balance = events.reduce((s, e) => s + (['Issue','TransferIn'].includes(e.action || '') ? e.qty! : -e.qty!), 0);
    if (action !== 'issue' && !isOffice && balance < v.qty) fail(409, 'Insufficient collection balance');
    const filter = action === 'issue' ? { status: 'Fresh', type: v.boxType } : { status: 'Issued', holderId: holder, type: v.boxType, customerId: null };
    const units = action === 'paid' ? [] : await Box.find(filter).sort({ boxNo: 1 }).limit(v.qty).session(session);
    if (action !== 'paid' && units.length !== v.qty) fail(409, 'Insufficient physical stock');
    const office = profile.work?.department?.toLowerCase() === 'office' && action === 'issue';
    const config = office ? await OfficeSequence.findOneAndUpdate({ profileId: holder }, { $inc: { next: v.qty } }, { new: true, session }) : null;
    if (office && !config) fail(422, 'Admin must configure this office’s box prefix and starting number before issuing boxes');
    for (const [index, unit] of units.entries()) {
      if (action === 'return' && unit.officeNumber) {
        unit.numberHistory.push({ number: unit.officeNumber, officeId: holder, date: v.date });
        unit.officeNumber = undefined;
      }
      if (office) unit.officeNumber = `${config!.prefix}-${config!.next! - v.qty + index}`;
      unit.status = action === 'issue' ? 'Issued' : 'Fresh'; unit.holderId = action === 'issue' ? holder : null;
      await unit.save({ session });
    }
    if (office && units.length) await OfficeBoxEvent.insertMany(units.map(u => ({ boxId: u._id, toProfileId: holder, officeNumberAfter: u.officeNumber, action: 'OfficeIssue', date: v.date, actorId: oid(req.user!.id) })), { session });
    return (await BoxMovement.create([{ profileId: holder, action: action === 'issue' ? 'Issue' : action === 'return' ? 'Return' : 'Paid', boxType: v.boxType, qty: v.qty, date: v.date, unitIds: units.map(u => u._id), actorId: oid(req.user!.id) }], { session }))[0];
  }); ok(res, result);
}));
app.get('/api/v1/boxes/movements', wrap(async (req, res) => ok(res, await BoxMovement.find().sort({ createdAt: -1 }).skip(skip(req)).limit(page(req)).lean())));

// Office boxes retain the physical Box._id across renumbering and transfers.
// boxNo is the original inventory number; officeNumber is the number on the box.
const boxNumber = z.string().trim().toUpperCase().regex(/^[A-Z0-9]+-[1-9][0-9]*$/).max(40);
const boxCondition = z.enum(['Fresh','Used','Damaged']);
async function officeProfile(id: string, session?: ClientSession, allowField = false) {
  const profile = await Profile.findById(oid(id)).session(session || null);
  if (!profile || profile.status !== 'Active' || !['office', ...(allowField ? ['field executive'] : [])].includes((profile.work?.department || '').trim().toLowerCase())) fail(422, allowField ? 'Select an active Office or Field Executive profile' : 'Select an active Office profile');
  return profile;
}
function officeAccess(req: AuthRequest, profileId: string) {
  if (req.user?.role !== 'Admin' && req.user?.profileId !== profileId) fail(403, 'This profile is not assigned to your account');
}
async function allocatedOfficeNumber(profileId: mongoose.Types.ObjectId, session: ClientSession) {
  const config = await OfficeSequence.findOneAndUpdate({ profileId }, { $inc: { next: 1 } }, { new: true, session });
  if (!config) fail(422, 'Admin must configure the receiving office’s box numbering');
  return `${config.prefix}-${config.next! - 1}`;
}
app.get('/api/v1/office/sequences', wrap(async (req, res) => ok(res, await OfficeSequence.find(req.user?.role === 'Admin' ? {} : { profileId: oid(req.user!.profileId || '') }).select('profileId prefix next').lean())));
app.post('/api/v1/office/sequences', admin, wrap(async (req, res) => {
  const v = z.object({ profileId: z.string(), prefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,12}$/), start: z.number().int().positive().safe() }).parse(req.body);
  await officeProfile(v.profileId);
  const result = await transactional(req, async session => {
    if (await OfficeSequence.exists({ profileId: oid(v.profileId) }).session(session)) fail(409, 'Office numbering is already configured');
    return (await OfficeSequence.create([{ profileId: oid(v.profileId), prefix: v.prefix, next: v.start }], { session }))[0];
  }); ok(res, result);
}));
app.get('/api/v1/office/customers', wrap(async (req, res) => {
  const id = String(req.query.profileId || req.user?.profileId || '');
  if (id) officeAccess(req, id);
  const q = String(req.query.q || '').trim().toLowerCase().slice(0, 100);
  const customers = await OfficeCustomer.find(id ? { currentProfileId: oid(id) } : {}).sort({ name: 1 }).limit(500).lean();
  ok(res, customers.filter(c => !q || `${c.name} ${c.mobile} ${c.address}`.toLowerCase().includes(q)));
}));
app.get('/api/v1/office/customers/multiple', wrap(async (req, res) => {
  const profileId = String(req.query.profileId || req.user?.profileId || '');
  if (!profileId) fail(400, 'Select a profile');
  officeAccess(req, profileId);
  const [customers, profiles] = await Promise.all([OfficeCustomer.find().lean(), Profile.find().select('name').lean()]);
  const normalize = (s: string | undefined) => (s || '').trim().toLowerCase();
  const own = customers.filter(c => String(c.currentProfileId) === profileId);
  ok(res, own.map(c => ({ _id: c._id, name: c.name, mobile: c.mobile, otherProfiles: [...new Set(customers.filter(other => String(other.currentProfileId) !== profileId && normalize(other.name) === normalize(c.name) && ((normalize(c.mobile) && normalize(other.mobile) === normalize(c.mobile)) || (normalize(c.address) && normalize(other.address) === normalize(c.address)))).map(other => profiles.find(p => String(p._id) === String(other.currentProfileId))?.name || 'Other profile'))] })).filter(c => c.otherProfiles.length));
}));
app.post('/api/v1/office/customers', edit, wrap(async (req, res) => {
  const v = z.object({ profileId: z.string(), name: z.string().trim().min(1).max(150), mobile: z.string().trim().max(30).default(''), address: z.string().trim().max(500).default('') }).parse(req.body);
  officeAccess(req, v.profileId);
  await officeProfile(v.profileId, undefined, true);
  ok(res, await OfficeCustomer.create({ currentProfileId: oid(v.profileId), originalProfileId: oid(v.profileId), name: v.name, mobile: v.mobile, address: v.address }));
}));
app.get('/api/v1/office/boxes', wrap(async (req, res) => {
  const profileId = String(req.query.profileId || req.user?.profileId || '');
  if (profileId) officeAccess(req, profileId);
  const q = String(req.query.q || '').trim().toLowerCase().slice(0, 100);
  const boxes = await Box.find(profileId ? { status: 'Issued', $or: [{ holderId: oid(profileId) }, { collectionProfileId: oid(profileId), customerId: { $ne: null } }] } : { status: 'Issued' }).populate('customerId', 'name mobile currentProfileId').sort({ boxNo: 1 }).limit(500).lean();
  ok(res, boxes.filter(b => !q || `${b.officeNumber || ''} ${b.boxNo} ${b.customerId && typeof b.customerId === 'object' ? (b.customerId as { name?: string; mobile?: string }).name + ' ' + (b.customerId as { mobile?: string }).mobile : ''}`.toLowerCase().includes(q)));
}));
app.get('/api/v1/office/lookup', wrap(async (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase().slice(0, 100);
  if (q.length < 2) return ok(res, []);
  const pattern = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const customers = await OfficeCustomer.find({ $or: [{ name: { $regex: pattern, $options: 'i' } }, { mobile: { $regex: pattern, $options: 'i' } }] }).select('name mobile currentProfileId').limit(20).lean();
  const boxes = await Box.find({ status: 'Issued', $or: [{ officeNumber: { $regex: pattern, $options: 'i' } }, { customerId: { $in: customers.map(c => c._id) } }] }).select('officeNumber boxNo customerId holderId collectionProfileId type condition').limit(30).lean();
  ok(res, boxes.map(box => ({ ...box, customer: customers.find(c => String(c._id) === String(box.customerId)) || null })));
}));
app.post('/api/v1/office/customers/:id/issue', edit, wrap(async (req, res) => {
  const v = z.object({ profileId: z.string(), number: boxNumber.optional(), boxId: z.string().optional(), date }).parse(req.body);
  officeAccess(req, v.profileId);
  const result = await transactional(req, async session => {
    const profile = await officeProfile(v.profileId, session, true);
    const customer = await OfficeCustomer.findById(oid(req.params.id)).session(session);
    if (!customer || String(customer.currentProfileId) !== v.profileId) fail(409, 'Customer does not belong to this profile');
    const office = profile.work?.department?.trim().toLowerCase() === 'office';
    if (office && !v.number) fail(422, 'Box number is required for office customer issue');
    if (!office && !v.boxId) fail(422, 'Select the unnumbered Field Executive box');
    const box = await Box.findOne({ ...(office ? { officeNumber: v.number } : { _id: oid(v.boxId!) }), holderId: profile._id, status: 'Issued', customerId: null }).session(session);
    if (!box || (office && !box.officeNumber)) fail(409, 'Numbered box is unavailable or already issued');
    box.customerId = customer._id; box.collectionProfileId = customer.currentProfileId; await box.save({ session });
    customer.status = 'Active'; await customer.save({ session });
    return (await OfficeBoxEvent.create([{ boxId: box._id, customerId: customer._id, toProfileId: profile._id, officeNumberAfter: box.officeNumber, action: 'CustomerIssue', date: v.date, actorId: oid(req.user!.id) }], { session }))[0];
  }); ok(res, result);
}));
app.post('/api/v1/office/customers/:id/return', edit, wrap(async (req, res) => {
  const v = z.object({ profileId: z.string(), number: boxNumber.optional(), boxId: z.string().optional(), date, condition: boxCondition }).parse(req.body);
  officeAccess(req, v.profileId);
  const result = await transactional(req, async session => {
    const profile = await officeProfile(v.profileId, session, true);
    const customer = await OfficeCustomer.findById(oid(req.params.id)).session(session);
    if (!customer || String(customer.currentProfileId) !== v.profileId) fail(409, 'Customer no longer belongs to this profile');
    const office = profile.work?.department?.trim().toLowerCase() === 'office';
    if (office && !v.number) fail(422, 'Box number is required for office customer return');
    if (!office && !v.boxId) fail(422, 'Select a customer box');
    const box = await Box.findOne({ ...(office ? { officeNumber: v.number } : { _id: oid(v.boxId!) }), customerId: customer._id, holderId: profile._id, status: 'Issued' }).session(session);
    if (!box) fail(409, 'Customer box not found or already returned');
    box.customerId = null; box.collectionProfileId = null; box.condition = v.condition; await box.save({ session });
    if (!await Box.exists({ customerId: customer._id }).session(session)) { customer.status = 'Empty'; await customer.save({ session }); }
    return (await OfficeBoxEvent.create([{ boxId: box._id, customerId: customer._id, fromProfileId: profile._id, toProfileId: profile._id, officeNumberBefore: box.officeNumber, action: 'CustomerReturn', condition: v.condition, date: v.date, actorId: oid(req.user!.id) }], { session }))[0];
  }); ok(res, result);
}));
app.get('/api/v1/office/collections', wrap(async (req, res) => {
  const credited = String(req.query.creditedProfileId || ''), collector = String(req.query.collectedByProfileId || '');
  if (credited) officeAccess(req, credited);
  if (collector) officeAccess(req, collector);
  const from = String(req.query.from || ''), to = String(req.query.to || '');
  if (from) date.parse(from); if (to) date.parse(to);
  const filter: Record<string, unknown> = {};
  if (credited) filter.creditedProfileId = oid(credited);
  if (collector) filter.collectedByProfileId = oid(collector);
  if (req.user?.role !== 'Admin' && !credited && !collector) filter.$or = [{ creditedProfileId: oid(req.user?.profileId || '') }, { collectedByProfileId: oid(req.user?.profileId || '') }];
  if (from || to) filter.date = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  ok(res, await OfficeCollection.find(filter).populate('customerId', 'name mobile').populate('creditedProfileId', 'name').populate('collectedByProfileId', 'name').sort({ date: -1, createdAt: -1 }).limit(500).lean());
}));
app.post('/api/v1/office/collections', edit, wrap(async (req, res) => {
  const v = z.object({ collectorProfileId: z.string(), number: boxNumber.optional(), boxId: z.string().optional(), customerId: z.string().optional(), date, amountPaise: amount }).parse(req.body);
  officeAccess(req, v.collectorProfileId);
  if (!v.number && !v.boxId && !v.customerId) fail(422, 'Box number or customer is required');
  const result = await transactional(req, async session => {
    const collector = await officeProfile(v.collectorProfileId, session, true);
    const found = await Box.find({ ...(v.number ? { officeNumber: v.number } : v.boxId ? { _id: oid(v.boxId) } : {}), customerId: v.customerId ? oid(v.customerId) : { $ne: null }, status: 'Issued' }).limit(2).session(session);
    if (found.length > 1) fail(409, 'Customer has multiple boxes; choose a box number');
    const box = found[0];
    if (!box || !box.customerId) fail(404, 'Issued customer box not found; enter a box number or select a customer box');
    const customer = await OfficeCustomer.findById(box.customerId).session(session);
    if (!customer || String(customer.currentProfileId) !== String(box.collectionProfileId || box.holderId)) fail(409, 'Customer ownership changed');
    return (await OfficeCollection.create([{ customerId: customer._id, boxId: box._id, boxNumber: box.officeNumber || '', creditedProfileId: customer.currentProfileId, collectedByProfileId: collector._id, amountPaise: v.amountPaise, date: v.date, actorId: oid(req.user!.id) }], { session }))[0];
  }); ok(res, result);
}));
app.get('/api/v1/office/transfers', wrap(async (req, res) => { const id = String(req.query.profileId || req.user?.profileId || ''); if (id) officeAccess(req, id); ok(res, await OfficeBoxEvent.find({ action: 'CrossOfficeReturn', ...(id ? { $or: [{ fromProfileId: oid(id) }, { toProfileId: oid(id) }] } : {}) }).populate('customerId', 'name mobile').sort({ createdAt: -1 }).limit(500).lean()); }));
app.post('/api/v1/office/transfers', edit, wrap(async (req, res) => {
  const v = z.object({ destinationProfileId: z.string(), number: boxNumber.optional(), boxId: z.string().optional(), date, condition: boxCondition, amountPaise: z.number().int().min(0).safe().default(0) }).parse(req.body);
  officeAccess(req, v.destinationProfileId);
  if (!v.number && !v.boxId) fail(422, 'Box number or box ID is required');
  const result = await transactional(req, async session => {
    const destination = await officeProfile(v.destinationProfileId, session, true);
    const box = await Box.findOne({ ...(v.number ? { officeNumber: v.number } : { _id: oid(v.boxId!) }), status: 'Issued', customerId: { $ne: null } }).session(session);
    if (!box || !box.customerId || !box.holderId || String(box.holderId) === v.destinationProfileId) fail(409, 'Issued box from another profile not found');
    const customer = await OfficeCustomer.findById(box.customerId).session(session);
    if (!customer || String(customer.currentProfileId) !== String(box.collectionProfileId || box.holderId)) fail(409, 'Customer ownership changed');
    if (await Box.exists({ customerId: customer._id, _id: { $ne: box._id } }).session(session)) fail(409, 'Return other customer boxes before transferring this customer');
    const previousNumber = box.officeNumber || '', previousProfile = box.holderId;
    if (v.amountPaise) await OfficeCollection.create([{ customerId: customer._id, boxId: box._id, boxNumber: previousNumber, creditedProfileId: customer.currentProfileId, collectedByProfileId: destination._id, amountPaise: v.amountPaise, date: v.date, actorId: oid(req.user!.id) }], { session });
    const destinationIsOffice = destination.work?.department?.trim().toLowerCase() === 'office';
    const nextNumber = destinationIsOffice ? await allocatedOfficeNumber(destination._id, session) : '';
    if (previousNumber) box.numberHistory.push({ number: previousNumber, officeId: previousProfile, date: v.date });
    box.officeNumber = nextNumber || undefined;
    box.holderId = destination._id; box.customerId = null; box.collectionProfileId = null; box.condition = v.condition;
    await box.save({ session });
    if (String(customer.currentProfileId) === String(previousProfile)) { customer.transferredFromId = previousProfile; customer.currentProfileId = destination._id; }
    customer.status = 'Empty'; await customer.save({ session });
    await BoxMovement.insertMany([
      { profileId: previousProfile, action: 'TransferOut', boxType: box.type, qty: 1, date: v.date, unitIds: [box._id], actorId: oid(req.user!.id) },
      { profileId: destination._id, action: 'TransferIn', boxType: box.type, qty: 1, date: v.date, unitIds: [box._id], actorId: oid(req.user!.id) }
    ], { session });
    return (await OfficeBoxEvent.create([{ boxId: box._id, customerId: customer._id, fromProfileId: previousProfile, toProfileId: destination._id, officeNumberBefore: previousNumber, officeNumberAfter: nextNumber, action: 'CrossOfficeReturn', condition: v.condition, date: v.date, actorId: oid(req.user!.id) }], { session }))[0];
  }); ok(res, result);
}));
app.post('/api/v1/office/field-exchange', edit, wrap(async (req, res) => {
  const v = z.object({ destinationProfileId: z.string(), boxId: z.string(), replacementNumber: boxNumber.optional(), date, condition: boxCondition, amountPaise: z.number().int().min(0).safe().default(0) }).parse(req.body);
  officeAccess(req, v.destinationProfileId);
  const result = await transactional(req, async session => {
    const destination = await officeProfile(v.destinationProfileId, session);
    const oldBox = await Box.findOne({ _id: oid(v.boxId), status: 'Issued', customerId: { $ne: null } }).session(session);
    if (!oldBox?.customerId || !oldBox.holderId || String(oldBox.holderId) === v.destinationProfileId) fail(409, 'Issued customer box from another profile not found');
    const customer = await OfficeCustomer.findById(oldBox.customerId).session(session);
    const owner = customer && await Profile.findById(customer.currentProfileId).session(session);
    if (!customer || !owner || owner.work?.department?.trim().toLowerCase() !== 'field executive' || String(oldBox.collectionProfileId || oldBox.holderId) !== String(owner._id)) fail(422, 'Select a Field Executive customer box');
    if (await Box.exists({ customerId: customer._id, _id: { $ne: oldBox._id } }).session(session)) fail(409, 'Return other boxes with this customer before exchanging');
    const replacement = v.replacementNumber ? await Box.findOne({ holderId: destination._id, status: 'Issued', officeNumber: v.replacementNumber, customerId: null }).session(session) : null;
    if (v.replacementNumber && (!replacement || String(replacement._id) === String(oldBox._id))) fail(409, 'Replacement office box is not available');
    const previousNumber = oldBox.officeNumber || '', previousProfile = oldBox.holderId;
    if (v.amountPaise) await OfficeCollection.create([{ customerId: customer._id, boxId: oldBox._id, boxNumber: previousNumber, creditedProfileId: owner._id, collectedByProfileId: destination._id, amountPaise: v.amountPaise, date: v.date, actorId: oid(req.user!.id) }], { session });
    const newNumber = await allocatedOfficeNumber(destination._id, session);
    if (previousNumber) oldBox.numberHistory.push({ number: previousNumber, officeId: previousProfile, date: v.date });
    oldBox.officeNumber = newNumber; oldBox.holderId = destination._id; oldBox.customerId = null; oldBox.collectionProfileId = null; oldBox.condition = v.condition;
    await oldBox.save({ session });
    if (replacement) { replacement.customerId = customer._id; replacement.collectionProfileId = owner._id; await replacement.save({ session }); }
    customer.status = replacement ? 'Active' : 'Empty'; await customer.save({ session });
    await BoxMovement.insertMany([
      { profileId: previousProfile, action: 'TransferOut', boxType: oldBox.type, qty: 1, date: v.date, unitIds: [oldBox._id], actorId: oid(req.user!.id) },
      { profileId: destination._id, action: 'TransferIn', boxType: oldBox.type, qty: 1, date: v.date, unitIds: [oldBox._id], actorId: oid(req.user!.id) }
    ], { session });
    const [event] = await OfficeBoxEvent.create([{ boxId: oldBox._id, customerId: customer._id, fromProfileId: previousProfile, toProfileId: destination._id, officeNumberBefore: previousNumber, officeNumberAfter: newNumber, action: 'FieldExchange', condition: v.condition, date: v.date, actorId: oid(req.user!.id) }], { session });
    if (replacement) await OfficeBoxEvent.create([{ boxId: replacement._id, customerId: customer._id, fromProfileId: destination._id, toProfileId: owner._id, officeNumberAfter: replacement.officeNumber, action: 'CustomerIssue', date: v.date, actorId: oid(req.user!.id) }], { session });
    return event;
  }); ok(res, result);
}));
app.get('/api/v1/office/events', wrap(async (req, res) => { const id = String(req.query.profileId || req.user?.profileId || ''); if (id) officeAccess(req, id); ok(res, await OfficeBoxEvent.find(id ? { $or: [{ fromProfileId: oid(id) }, { toProfileId: oid(id) }] } : {}).populate('customerId', 'name mobile').sort({ createdAt: -1 }).limit(500).lean()); }));

app.get('/api/v1/digital/books', wrap(async (req, res) => {
  const id = String(req.query.profileId || req.user?.profileId || '');
  if (id) officeAccess(req, id);
  ok(res, await DigitalBook.find(id ? { holderId: oid(id) } : {}).sort({ createdAt: -1 }).limit(1000).lean());
}));
app.post('/api/v1/digital/books', admin, wrap(async (req, res) => {
  const v = z.object({ type: z.string().trim().min(1).max(80), start: z.number().int().positive().safe(), count: z.number().int().min(1).max(500), firstLeaf: z.number().int().positive().safe(), leavesPerBook: z.number().int().min(1).max(10000) }).parse(req.body);
  const result = await transactional(req, async session => {
    await Counter.findOneAndUpdate({ _id: 'digital-leaf-lock' }, { $inc: { value: 1 } }, { upsert: true, session });
    const last = await DigitalBook.findOne().sort({ leafEnd: -1 }).session(session);
    if (last && v.firstLeaf <= last.leafEnd!) fail(409, 'Digital leaf range overlaps existing books');
    const numbers = Array.from({ length: v.count }, (_, i) => `${v.start + i}`);
    return DigitalBook.insertMany(numbers.map((bookNo, i) => ({ type: v.type, bookNo, leafStart: v.firstLeaf + i * v.leavesPerBook, leafEnd: v.firstLeaf + (i + 1) * v.leavesPerBook - 1 })), { session });
  }); ok(res, result);
}));
app.patch('/api/v1/digital/profiles/:id/limit', admin, wrap(async (req, res) => {
  const limit = z.number().int().min(0).max(10000).parse(req.body.limit);
  const profile = await officeProfile(req.params.id);
  const held = await DigitalBook.countDocuments({ holderId: profile._id, status: 'Issued' });
  if (limit < held) fail(422, 'Limit cannot be below books currently in hand');
  profile.digitalBookLimit = limit;
  await profile.save(); ok(res, { limit, held });
}));
const digitalMovement = z.object({ profileId: z.string(), ids: z.array(z.string()).min(1).max(500), date });
for (const action of ['issue','return'] as const) app.post(`/api/v1/digital/books/${action}`, edit, wrap(async (req, res) => {
  const v = digitalMovement.parse(req.body);
  officeAccess(req, v.profileId);
  if (new Set(v.ids).size !== v.ids.length) fail(422, 'Duplicate book selection');
  const result = await transactional(req, async session => {
    const profile = await officeProfile(v.profileId, session);
    const books = await DigitalBook.find({ _id: { $in: v.ids.map(oid) } }).session(session);
    if (books.length !== v.ids.length || books.some(b => action === 'issue' ? !['Available','Returned'].includes(b.status) : b.status !== 'Issued' || String(b.holderId) !== v.profileId)) fail(409, 'Digital book is no longer available to move');
    if (action === 'issue') {
      const held = await DigitalBook.countDocuments({ holderId: profile._id, status: 'Issued' }).session(session);
      if (profile.digitalBookLimit == null && held === 0) { profile.digitalBookLimit = v.ids.length; await profile.save({ session }); }
      else if (profile.digitalBookLimit == null || held + v.ids.length > profile.digitalBookLimit) fail(409, 'Office digital book limit exceeded; ask admin to raise it');
    }
    for (const b of books) { b.status = action === 'issue' ? 'Issued' : 'Returned'; b.holderId = action === 'issue' ? profile._id : null; await b.save({ session }); }
    await DigitalBookMovement.insertMany(books.map(b => ({ bookId: b._id, profileId: profile._id, action: action === 'issue' ? 'Issue' : 'Return', date: v.date, actorId: oid(req.user!.id) })), { session });
    return books;
  }); ok(res, result);
}));
app.get('/api/v1/digital/receipts', wrap(async (req, res) => {
  const id = String(req.query.profileId || req.user?.profileId || '');
  if (id) officeAccess(req, id);
  ok(res, await DigitalReceipt.find(id ? { profileId: oid(id) } : {}).sort({ date: -1, createdAt: -1 }).limit(500).lean());
}));
app.post('/api/v1/digital/receipts', edit, wrap(async (req, res) => {
  const v = z.object({ profileId: z.string(), bookId: z.string(), leaf: z.number().int().positive().safe(), date, name: z.string().trim().min(1).max(150), place: z.string().max(150).default(''), cashPaise: z.number().int().min(0).safe(), bankPaise: z.number().int().min(0).safe() }).refine(x => x.cashPaise + x.bankPaise > 0, 'Enter cash or bank amount').parse(req.body);
  officeAccess(req, v.profileId);
  const result = await transactional(req, async session => {
    await officeProfile(v.profileId, session);
    await Counter.findOneAndUpdate({ _id: `digital-finance:${v.profileId}` }, { $inc: { value: 1 } }, { upsert: true, session });
    const book = await DigitalBook.findOne({ _id: oid(v.bookId), holderId: oid(v.profileId), status: 'Issued' }).session(session);
    if (!book || v.leaf < book.leafStart! || v.leaf > book.leafEnd!) fail(422, 'Leaf is outside an issued digital book');
    return (await DigitalReceipt.create([{ ...v, bookId: book._id, profileId: book.holderId, bookNoSnapshot: book.bookNo, typeSnapshot: book.type, actorId: oid(req.user!.id) }], { session }))[0];
  }); ok(res, result);
}));
app.get('/api/v1/digital/handovers', wrap(async (req, res) => {
  const id = String(req.query.profileId || req.user?.profileId || '');
  if (id) officeAccess(req, id);
  ok(res, await DigitalHandover.find(id ? { profileId: oid(id) } : {}).sort({ date: -1 }).limit(500).lean());
}));
app.get('/api/v1/digital/balances', wrap(async (req, res) => {
  const id = String(req.query.profileId || req.user?.profileId || '');
  if (!id) fail(400, 'Select an Office profile');
  officeAccess(req, id);
  const [receipts, handovers] = await Promise.all([DigitalReceipt.find({ profileId: oid(id) }).lean(), DigitalHandover.find({ profileId: oid(id) }).lean()]);
  const totalCash = receipts.reduce((s,r) => s + (r.cashPaise || 0), 0);
  const totalBank = receipts.reduce((s,r) => s + (r.bankPaise || 0), 0);
  const done = handovers.filter(h => h.status !== 'Pending');
  const pending = handovers.filter(h => h.status === 'Pending');
  const doneCash = done.reduce((s,h) => s + (h.cashPaise || 0), 0);
  const doneBank = done.reduce((s,h) => s + (h.bankPaise || 0), 0);
  const pendingCash = pending.reduce((s,h) => s + (h.cashPaise || 0), 0);
  const pendingBank = pending.reduce((s,h) => s + (h.bankPaise || 0), 0);
  ok(res, {
    cashPaise: totalCash - doneCash,
    bankPaise: totalBank - doneBank,
    settledCashPaise: doneCash,
    settledBankPaise: doneBank,
    pendingCashPaise: pendingCash,
    pendingBankPaise: pendingBank,
    availableCashPaise: totalCash - doneCash - pendingCash,
    availableBankPaise: totalBank - doneBank - pendingBank,
  });
}));
app.post('/api/v1/digital/handovers', edit, wrap(async (req, res) => {
  const v = z.object({ profileId: z.string(), date, to: z.string().trim().min(1).max(150), cashPaise: z.number().int().min(0).safe(), bankPaise: z.number().int().min(0).safe() }).refine(x => x.cashPaise + x.bankPaise > 0, 'Enter an amount').parse(req.body);
  officeAccess(req, v.profileId);
  const result = await transactional(req, async session => {
    const profile = await officeProfile(v.profileId, session);
    await Counter.findOneAndUpdate({ _id: `digital-finance:${v.profileId}` }, { $inc: { value: 1 } }, { upsert: true, session });
    const [receipts, handovers] = await Promise.all([DigitalReceipt.find({ profileId: profile._id }).session(session).lean(), DigitalHandover.find({ profileId: profile._id }).session(session).lean()]);
    const reservedCash = handovers.reduce((s,h) => s + (h.cashPaise || 0), 0);
    const reservedBank = handovers.reduce((s,h) => s + (h.bankPaise || 0), 0);
    const availableCash = receipts.reduce((s,r) => s + (r.cashPaise || 0), 0) - reservedCash;
    const availableBank = receipts.reduce((s,r) => s + (r.bankPaise || 0), 0) - reservedBank;
    if (v.cashPaise > availableCash || v.bankPaise > availableBank) fail(409, 'Digital receipt balance is insufficient');
    return (await DigitalHandover.create([{ ...v, profileId: profile._id, status: 'Pending', actorId: oid(req.user!.id) }], { session }))[0];
  }); ok(res, result);
}));
app.post('/api/v1/digital/handovers/:id/done', admin, wrap(async (req, res) => {
  const result = await transactional(req, async session => {
    const handover = await DigitalHandover.findOne({ _id: oid(req.params.id) }).session(session);
    if (!handover) fail(404, 'Handover not found');
    officeAccess(req, String(handover.profileId));
    if (handover.status !== 'Pending') fail(409, 'Handover is already marked Done');
    const profile = await officeProfile(String(handover.profileId), session);
    const [receipts, otherDone] = await Promise.all([
      DigitalReceipt.find({ profileId: handover.profileId }).session(session).lean(),
      DigitalHandover.find({ profileId: handover.profileId, status: { $ne: 'Pending' }, _id: { $ne: handover._id } }).session(session).lean(),
    ]);
    const settledCash = otherDone.reduce((s,h) => s + (h.cashPaise || 0), 0);
    const settledBank = otherDone.reduce((s,h) => s + (h.bankPaise || 0), 0);
    if (settledCash + (handover.cashPaise || 0) > receipts.reduce((s,r) => s + (r.cashPaise || 0), 0) || settledBank + (handover.bankPaise || 0) > receipts.reduce((s,r) => s + (r.bankPaise || 0), 0)) fail(409, 'Digital receipt balance is insufficient');
    handover.status = 'Done';
    handover.doneAt = new Date();
    handover.doneBy = oid(req.user!.id);
    handover.postedAt = new Date();
    await handover.save({ session });
    if (handover.cashPaise) {
      await Payment.create([{ date: handover.date, party: `Digital handover from ${profile.name}`, profileId: profile._id, category: 'Profile', direction: 'Receive', cashPaise: handover.cashPaise, voucherPaise: 0, amountPaise: handover.cashPaise, description: 'Digital receipt cash handover' }], { session });
    }
    return handover;
  }); ok(res, result);
}));
app.get('/api/v1/digital/movements', wrap(async (req, res) => { const id = String(req.query.profileId || req.user?.profileId || ''); if (id) officeAccess(req, id); ok(res, await DigitalBookMovement.find(id ? { profileId: oid(id) } : {}).populate('bookId','bookNo type leafStart leafEnd').sort({ createdAt: -1 }).limit(500).lean()); }));

const resourceKind = z.enum(['Office Assets', 'Documents & Registers', 'Printable Files']);
const uploadResource = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
const resourceBucket = () => new GridFSBucket(mongoose.connection.db!, { bucketName: 'resources' });
async function putResourceFile(file: Express.Multer.File) {
  if (file.mimetype !== 'application/pdf' || file.buffer.subarray(0, 5).toString() !== '%PDF-') fail(422, 'Upload a PDF file');
  const name = file.originalname.replace(/[\\/\r\n]/g, '_').slice(0, 150) || 'document.pdf';
  const stream = resourceBucket().openUploadStream(name, { metadata: { contentType: 'application/pdf' } });
  await new Promise<void>((resolve, reject) => { stream.once('finish', resolve); stream.once('error', reject); stream.end(file.buffer); });
  return { fileId: stream.id, fileName: name, fileSize: file.size };
}
app.get('/api/v1/resources', wrap(async (_req, res) => ok(res, await Resource.find().select('-__v').sort({ kind: 1, name: 1 }).lean())));
app.post('/api/v1/resources', edit, uploadResource.single('file'), wrap(async (req, res) => {
  const v = z.object({ kind: resourceKind, name: z.string().trim().min(1).max(150), qty: z.coerce.number().int().min(0).max(1_000_000).default(0) }).parse(req.body);
  if (v.kind === 'Printable Files' && !req.file) fail(422, 'Attach a PDF');
  if (v.kind !== 'Printable Files' && req.file) fail(422, 'PDF files belong under Printable Files');
  const data = req.file ? await putResourceFile(req.file) : {};
  try { ok(res, await Resource.create({ ...v, ...data, actorId: oid(req.user!.id) })); }
  catch (error) { if ('fileId' in data && data.fileId) await resourceBucket().delete(data.fileId as ObjectId); throw error; }
}));
app.patch('/api/v1/resources/:id', edit, wrap(async (req, res) => {
  const v = z.object({ name: z.string().trim().min(1).max(150).optional(), qty: z.number().int().min(0).max(1_000_000).optional() }).parse(req.body);
  const item = await Resource.findById(oid(req.params.id));
  if (!item) fail(404, 'Resource not found');
  if (item.kind === 'Printable Files' && v.qty !== undefined) fail(422, 'Printable files do not have a quantity');
  item.set(v); await item.save(); ok(res, item);
}));
app.post('/api/v1/resources/:id/file', edit, uploadResource.single('file'), wrap(async (req, res) => {
  const item = await Resource.findById(oid(req.params.id));
  if (!item || item.kind !== 'Printable Files') fail(404, 'Printable resource not found');
  if (!req.file) fail(422, 'Attach a replacement PDF');
  const name = z.string().trim().min(1).max(150).parse(req.body.name);
  const old = item.fileId;
  const file = await putResourceFile(req.file);
  try { item.set({ name, ...file }); await item.save(); }
  catch (error) { await resourceBucket().delete(file.fileId as ObjectId); throw error; }
  if (old) try { await resourceBucket().delete(old); } catch (error) { console.error('Could not remove replaced resource file', error); }
  ok(res, item);
}));
app.get('/api/v1/resources/:id/file', wrap(async (req, res) => {
  const item = await Resource.findById(oid(req.params.id));
  if (!item?.fileId) fail(404, 'Resource PDF not found');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(item.fileName || 'document.pdf')}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const stream = resourceBucket().openDownloadStream(item.fileId);
  stream.on('error', () => { if (!res.headersSent) res.status(404).end(); else res.destroy(); });
  stream.pipe(res);
}));
app.delete('/api/v1/resources/:id', edit, wrap(async (req, res) => {
  const item = await Resource.findByIdAndDelete(oid(req.params.id));
  if (!item) fail(404, 'Resource not found');
  if (item.fileId) await resourceBucket().delete(item.fileId);
  await audit(req, 'Resource', item._id, 'delete'); ok(res, true);
}));

const billInput = z.object({ profileId: z.string(), date, mode: z.enum(['Commission','Non-Commission']), bankNote: z.string().max(500).default(''), items: z.array(z.object({ bookId: z.string(), collectionMode: z.enum(['Skip','Collected','Partial']), amountPaise: z.number().int().min(0) })).min(1) });
async function billDraft(req: AuthRequest, payload: z.infer<typeof billInput>, session?: ClientSession) {
  const profile = await Profile.findById(oid(payload.profileId)).session(session || null).lean(); if (!profile) fail(404, 'Profile not found');
  if (payload.mode === 'Commission' && (profile.work?.department !== 'Field Executive' || !canSalary(req))) fail(403, 'Commission mode requires authorized Field Executive access');
  if (new Set(payload.items.map(i => i.bookId)).size !== payload.items.length) fail(422, 'Book appears more than once');
  const books = await Book.find({ _id: { $in: payload.items.map(i => oid(i.bookId)) }, holderId: profile._id, status: 'Issued' }).session(session || null).lean();
  if (books.length !== payload.items.length) fail(409, 'An assigned book changed');
  const items = payload.items.map(i => {
    const b = books.find(b => String(b._id) === i.bookId)!;
    if (i.collectionMode === 'Skip' && i.amountPaise !== 0 || i.collectionMode !== 'Skip' && i.amountPaise <= 0) fail(422, 'Use zero for skipped and positive amount for collected books');
    return { bookId: b._id, bookNo: b.bookNo, type: b.type as Category, leafStart: b.leafStart, leafEnd: b.leafEnd, collectionMode: i.collectionMode, amountPaise: i.amountPaise };
  });
  if (items.every(i => i.collectionMode === 'Skip')) fail(422, 'Bill must have a collected item');
  return { profile, items, ...calculateBill(items, (profile.salary || {}) as Record<string, number>, payload.mode) };
}
app.post('/api/v1/bills/preview', edit, wrap(async (req, res) => { const v = billInput.parse(req.body); const { profile: _profile, ...result } = await billDraft(req, v); ok(res, result); }));
app.post('/api/v1/bills', edit, wrap(async (req, res) => {
  const v = billInput.parse(req.body);
  const result = await transactional(req, async session => {
    const draft = await billDraft(req, v, session);
    const bookSnapshot = await Book.find({ holderId: draft.profile._id, status: 'Issued' }).select('bookNo type leafStart leafEnd lastDate').session(session).lean();
    const boxes = await BoxMovement.find({ profileId: draft.profile._id }).session(session).lean();
    const boxSnapshot = { lastDate: boxes.at(-1)?.date || '', issued: boxes.filter(e => e.action === 'Issue').reduce((s, e) => s + e.qty!, 0), returned: boxes.filter(e => e.action === 'Return').reduce((s, e) => s + e.qty!, 0), paid: boxes.filter(e => e.action === 'Paid').reduce((s, e) => s + e.qty!, 0) };
    const billNo = await nextNumber('bill', session);
    return (await Bill.create([{ billNo, profileId: draft.profile._id, personNameSnapshot: draft.profile.name, date: v.date, mode: v.mode, bankNote: v.bankNote, items: draft.items, categoryRows: draft.categoryRows, collectedPaise: draft.collectedPaise, netAmountPaise: draft.netAmountPaise, bookSnapshot, boxSnapshot, actorId: oid(req.user!.id) }], { session }))[0];
  }); ok(res, result);
}));
app.get('/api/v1/bills', edit, wrap(async (req, res) => { const result = await list(Bill, {}, req); ok(res, result.records, { total: result.total }); }));
app.get('/api/v1/bills/:id', edit, wrap(async (req, res) => { const item = await Bill.findById(oid(req.params.id)).lean(); if (!item) fail(404, 'Bill not found'); ok(res, item); }));
app.post('/api/v1/bills/:id/void', admin, wrap(async (req, res) => { const reason = z.string().min(3).max(500).parse(req.body.reason); const item = await Bill.findOneAndUpdate({ _id: oid(req.params.id), voidedAt: { $exists: false } }, { voidedAt: new Date(), voidReason: reason }, { new: true }); if (!item) fail(409, 'Bill not found or already voided'); await audit(req, 'Bill', item._id, 'void', reason); ok(res, item); }));
app.post('/api/v1/bills/:id/archive', edit, wrap(async (req, res) => {
  const { mode, note } = z.object({ mode: z.enum(['Complete','Summary Only']).default('Complete'), note: z.string().max(500).default('') }).parse(req.body);
  const bill = await Bill.findOneAndUpdate({ _id: oid(req.params.id), archivedAt: { $exists: false } }, { archivedAt: new Date(), archiveMode: mode, archiveNote: note }, { new: true });
  if (!bill) fail(409, 'Bill not found or already archived');
  await audit(req, 'Bill', bill._id, 'archive', note); ok(res, bill);
}));
app.post('/api/v1/bills/:id/restore', edit, wrap(async (req, res) => {
  const bill = await Bill.findOneAndUpdate({ _id: oid(req.params.id), archivedAt: { $exists: true } }, { $unset: { archivedAt: 1, archiveMode: 1, archiveNote: 1 } }, { new: true });
  if (!bill) fail(409, 'Bill not found or not archived');
  await audit(req, 'Bill', bill._id, 'restore'); ok(res, bill);
}));

async function financialBalance(session?: ClientSession) {
  const [payments, vouchers, handovers] = await Promise.all([
    Payment.find({ reversedAt: { $exists: false } }).session(session || null).lean(),
    Voucher.find({ reversedAt: { $exists: false } }).session(session || null).lean(),
    Handover.find().session(session || null).lean(),
  ]);
  return balances(payments, vouchers, handovers);
}
async function lockFinancial(session: ClientSession) {
  await Counter.findOneAndUpdate({ _id: 'finance-lock' }, { $inc: { value: 1 } }, { upsert: true, session });
}
const personInput = z.object({ name: z.string().trim().min(1).max(150), mobile: z.string().trim().min(1).max(30), place: z.string().max(150).default('') });
app.get('/api/v1/people', wrap(async (req, res) => { const q = String(req.query.q || '').trim().slice(0, 100); const records = await Person.find().sort({ name: 1 }).limit(1000).lean(); ok(res, records.filter(p => !q || `${p.name} ${p.mobile} ${p.place}`.toLowerCase().includes(q.toLowerCase()))); }));
app.post('/api/v1/people', edit, wrap(async (req, res) => { const value = personInput.parse(req.body); if (await Person.exists({ mobile: value.mobile })) fail(409, 'Mobile already exists'); ok(res, await Person.create(value)); }));
app.patch('/api/v1/people/:id', edit, wrap(async (req, res) => { const value = personInput.partial().extend({ status: z.enum(['Active', 'Trash']).optional() }).parse(req.body); const item = await Person.findByIdAndUpdate(oid(req.params.id), { $set: value }, { new: true, runValidators: true }); if (!item) fail(404, 'Person not found'); ok(res, item); }));
app.get('/api/v1/people/:id/payments', wrap(async (req, res) => { const person = await Person.findById(oid(req.params.id)); if (!person) fail(404, 'Person not found'); ok(res, await Payment.find({ personId: person._id }).sort({ date: -1, createdAt: -1 }).limit(500).lean()); }));
app.get('/api/v1/payments', wrap(async (req, res) => { const result = await list(Payment, {}, req); ok(res, result.records, { total: result.total }); }));
const paymentInput = z.object({ date, party: z.string().trim().min(1).max(200), profileId: z.string().optional(), personId: z.string().optional(), category: z.enum(['Profile','People']), direction: z.enum(['Receive','Pay']), cashPaise: z.number().int().min(0), voucherPaise: z.number().int().min(0), description: z.string().max(500).default(''), note: z.string().max(500).default('') }).refine(v => v.cashPaise + v.voucherPaise > 0, 'Enter a positive amount');
app.post('/api/v1/payments', edit, wrap(async (req, res) => {
  const value = paymentInput.parse(req.body);
  if (value.category === 'Profile') { if (!value.profileId || !await Profile.exists({ _id: oid(value.profileId) })) fail(422, 'Select an existing profile'); }
  else { if (!value.personId || !await Person.exists({ _id: oid(value.personId), name: value.party })) fail(422, 'Select a saved person'); }
  const result = await transactional(req, async session => {
    await lockFinancial(session);
    const available = await financialBalance(session);
    if (value.direction === 'Pay' && (value.cashPaise > available.cashPaise || value.voucherPaise > available.voucherPaise)) fail(409, 'Insufficient in-hand cash or voucher');
    const payment = (await Payment.create([{ ...value, amountPaise: value.cashPaise + value.voucherPaise }], { session }))[0];
    if (value.category === 'Profile') await PartnerLedger.create([{ profileId: oid(value.profileId!), paymentId: payment._id, date: value.date, type: value.direction === 'Receive' ? 'Given' : 'Recovered', amountPaise: value.cashPaise + value.voucherPaise, note: value.note || value.description }], { session });
    return payment;
  }); ok(res, result);
}));
app.get('/api/v1/vouchers', wrap(async (req, res) => { const result = await list(Voucher, {}, req); ok(res, result.records, { total: result.total }); }));
app.post('/api/v1/vouchers', edit, wrap(async (req, res) => {
  const value = z.object({ date, party: z.string().max(200).default(''), description: z.string().max(500).default(''), amountPaise: amount, type: z.literal('Conversion') }).parse(req.body);
  const result = await transactional(req, async session => {
    await lockFinancial(session);
    if (value.amountPaise > (await financialBalance(session)).cashPaise) fail(409, 'Insufficient in-hand cash');
    return (await Voucher.create([value], { session }))[0];
  }); ok(res, result);
}));
for (const [path, model] of [['payments', Payment], ['vouchers', Voucher]] as const) {
  const selectedModel: mongoose.Model<any> = model;
  app.post(`/api/v1/${path}/:id/reverse`, admin, wrap(async (req, res) => { const reason = z.string().min(3).max(500).parse(req.body.reason); const result = await transactional(req, async session => { await lockFinancial(session); const item = await selectedModel.findOneAndUpdate({ _id: oid(req.params.id), reversedAt: { $exists: false } }, { reversedAt: new Date(), reverseReason: reason }, { new: true, session }); if (!item) fail(409, 'Entry not found or already reversed'); const next = await financialBalance(session); if (next.cashPaise < 0 || next.voucherPaise < 0) fail(409, 'Reversing this entry would leave a negative balance'); if (path === 'payments' && item.profileId) { const linked = await PartnerLedger.findOne({ paymentId: item._id }).session(session); if (linked) await PartnerLedger.create([{ profileId: item.profileId, paymentId: item._id, date: item.date, type: linked.type === 'Given' ? 'Recovered' : 'Given', amountPaise: linked.amountPaise, note: `Reversal: ${reason}` }], { session }); } return item; }); ok(res, result); }));
}
app.get('/api/v1/handovers', wrap(async (req, res) => { const result = await list(Handover, {}, req); ok(res, result.records, { total: result.total }); }));
app.post('/api/v1/handovers', edit, wrap(async (req, res) => {
  const value = z.object({ date, by: z.string().trim().min(1).max(150), to: z.string().trim().min(1).max(150), cashPaise: z.number().int().min(0), voucherPaise: z.number().int().min(0), bankOnePaise: z.number().int().min(0).default(0), bankTwoPaise: z.number().int().min(0).default(0) }).refine(v => v.cashPaise + v.voucherPaise > 0, 'Enter a handover amount').parse(req.body);
  const result = await transactional(req, async session => {
    await lockFinancial(session);
    const before = await financialBalance(session);
    if (value.cashPaise > before.cashPaise || value.voucherPaise > before.voucherPaise) fail(409, 'Insufficient in-hand cash or voucher');
    return (await Handover.create([{ ...value, balanceCashPaise: before.cashPaise - value.cashPaise, balanceVoucherPaise: before.voucherPaise - value.voucherPaise, actorId: oid(req.user!.id) }], { session }))[0];
  }); ok(res, result);
}));
app.get('/api/v1/overview', wrap(async (_req, res) => {
  const [profiles, archivedProfiles, reactiveProfiles, people, allPeople, books, bookStock, boxStock, boxesInHand, bills, money, digitalHandovers] = await Promise.all([Profile.countDocuments({ status: 'Active' }), Profile.countDocuments({ status: 'Archive' }), Profile.countDocuments({ reactivatedFrom: true }), Person.countDocuments({ status: 'Active' }), Person.countDocuments(), Book.countDocuments({ status: 'Issued' }), Book.countDocuments({ status: { $ne: 'Issued' } }), Box.countDocuments({ status: 'Fresh' }), Box.countDocuments({ status: 'Issued' }), Bill.countDocuments({ voidedAt: { $exists: false } }), financialBalance(), DigitalHandover.find({ status: { $ne: 'Pending' } }).lean()]);
  ok(res, { ...money, bankPaise: digitalHandovers.reduce((sum, h) => sum + (h.bankPaise || 0), 0), activeProfiles: profiles, archivedProfiles, reactiveProfiles, totalProfiles: profiles + archivedProfiles + await Profile.countDocuments({ status: 'Closed' }), activePeople: people, totalPeople: allPeople, bookStock, boxStock, booksInHand: books, boxesInHand, pendingBillsEstimate: Math.max(0, books - bills) });
}));
app.get('/api/v1/reports/bill-summary', wrap(async (_req, res) => { const bills = await Bill.find({ voidedAt: { $exists: false } }).lean(); ok(res, ['Commission','Non-Commission'].map(mode => ({ mode, count: bills.filter(b => b.mode === mode).length, netPaise: bills.filter(b => b.mode === mode).reduce((s, b) => s + (b.netAmountPaise || 0), 0) }))); }));
app.get('/api/v1/day-book', wrap(async (req, res) => {
  const from = String(req.query.from || ''), to = String(req.query.to || '');
  const within = (day: string) => (!from || day >= from) && (!to || day <= to);
  const [payments, vouchers, handovers, bills, digitalHandovers] = await Promise.all([Payment.find().lean(), Voucher.find().lean(), Handover.find().lean(), Bill.find({ voidedAt: { $exists: false } }).lean(), DigitalHandover.find({ status: { $ne: 'Pending' } }).lean()]);
  const rows = [
    ...payments.filter(p => !p.reversedAt).map(p => ({ _id: String(p._id), date: p.date, type: 'Payment', party: p.party, cashPaise: (p.direction === 'Pay' ? -1 : 1) * (p.cashPaise == null ? (p.method === 'Cash' ? p.amountPaise || 0 : 0) : p.cashPaise), voucherPaise: (p.direction === 'Pay' ? -1 : 1) * (p.voucherPaise || 0) })),
    ...vouchers.filter(v => !v.reversedAt).map(v => ({ _id: String(v._id), date: v.date, type: 'Voucher', party: v.description || v.party, cashPaise: v.type === 'Conversion' ? -(v.amountPaise || 0) : 0, voucherPaise: v.type === 'Conversion' || v.type === 'Receipt' ? v.amountPaise || 0 : -(v.amountPaise || 0) })),
    ...handovers.map(h => ({ _id: String(h._id), date: h.date, type: 'Handover', party: `${h.by} → ${h.to}`, cashPaise: -(h.cashPaise || 0), voucherPaise: -(h.voucherPaise || 0) })),
    ...digitalHandovers.filter(h => h.bankPaise).map(h => ({ _id: String(h._id), date: h.date, type: 'Digital bank handover', party: h.to, cashPaise: 0, voucherPaise: 0, bankPaise: h.bankPaise || 0 })),
    ...bills.map(b => ({ _id: String(b._id), date: b.date, type: 'Bill', party: b.personNameSnapshot, cashPaise: 0, voucherPaise: 0, billPaise: b.netAmountPaise || 0 })),
  ].filter(row => within(row.date || '')).sort((a, b) => (a.date || '').localeCompare(b.date || '') || a.type.localeCompare(b.type));
  ok(res, rows);
}));
app.get('/api/v1/cash-book', wrap(async (req, res) => {
  const from = String(req.query.from || ''), to = String(req.query.to || '');
  const [payments, vouchers, handovers] = await Promise.all([Payment.find().lean(), Voucher.find().lean(), Handover.find().lean()]);
  const all = [...payments.filter(p => !p.reversedAt).map(p => ({ _id: String(p._id), date: p.date || '', particulars: p.party || '', cashPaise: (p.direction === 'Pay' ? -1 : 1) * (p.cashPaise == null ? (p.method === 'Cash' ? p.amountPaise || 0 : 0) : p.cashPaise), voucherPaise: (p.direction === 'Pay' ? -1 : 1) * (p.voucherPaise || 0) })), ...vouchers.filter(v => !v.reversedAt).map(v => ({ _id: String(v._id), date: v.date || '', particulars: v.description || v.party || 'Voucher', cashPaise: v.type === 'Conversion' ? -(v.amountPaise || 0) : 0, voucherPaise: v.type === 'Payment' ? -(v.amountPaise || 0) : v.amountPaise || 0 })), ...handovers.map(h => ({ _id: String(h._id), date: h.date || '', particulars: `Handover to ${h.to}`, cashPaise: -(h.cashPaise || 0), voucherPaise: -(h.voucherPaise || 0) }))].sort((a, b) => a.date.localeCompare(b.date) || a._id.localeCompare(b._id));
  let cashPaise = 0, voucherPaise = 0;
  const rows = all.map(row => { cashPaise += row.cashPaise; voucherPaise += row.voucherPaise; return { ...row, balanceCashPaise: cashPaise, balanceVoucherPaise: voucherPaise }; }).filter(row => (!from || row.date >= from) && (!to || row.date <= to));
  ok(res, { opening: balances(all.filter(r => from && r.date < from).map(r => ({ cashPaise: r.cashPaise, voucherPaise: r.voucherPaise })), []), rows });
}));
app.get('/api/v1/status', wrap(async (req, res) => { const q = String(req.query.q || '').toLowerCase(); const profiles = await Profile.find().sort({ name: 1 }).lean(); ok(res, profiles.filter(p => `${p.name} ${p.mobile}`.toLowerCase().includes(q)).map(p => redact(p as Record<string, unknown>, req))); }));
app.get('/api/v1/categories', wrap(async (_req, res) => { const bills = await Bill.find({ voidedAt: { $exists: false } }).sort({ date: -1 }).lean(); ok(res, bills.map(b => ({ _id: b._id, date: b.date, profileId: b.profileId, name: b.personNameSnapshot, billNo: b.billNo, totalPaise: b.collectedPaise || 0, category: 'Uncategorized', reason: 'V212 category facts (group, issue date and returns) are not recorded on this bill' }))); }));
app.get('/api/v1/reports/v212', wrap(async (req, res) => {
  const type = String(req.query.type || 'Profile with Mobile');
  const q = String(req.query.q || '').trim().toLowerCase().slice(0, 100);
  const from = String(req.query.from || ''), to = String(req.query.to || '');
  if (from) date.parse(from); if (to) date.parse(to);
  const match = (name: string) => name.toLowerCase().includes(q);
  const within = (d: string) => (!from || d >= from) && (!to || d <= to);
  const money = (amount: number) => `₹${((amount || 0) / 100).toFixed(2)}`;
  let headers: string[] = [], rows: (string | number)[][] = [];
  if (['Profile with Mobile','Active Profile','Archive Profile','Reactive Profile','Profile with Address'].includes(type)) {
    const profiles = (await Profile.find().sort({ name: 1 }).lean()).filter(p => match(p.name) && (type === 'Active Profile' ? p.status === 'Active' : type === 'Archive Profile' ? p.status === 'Archive' : type === 'Reactive Profile' ? !!p.reactivatedFrom : true));
    headers = type === 'Profile with Address' ? ['Code','Profile','Mobile','House','Place','District','State'] : ['Code','Profile','Mobile','Status'];
    rows = profiles.map(p => type === 'Profile with Address' ? [p.code,p.name,p.mobile || '',p.houseName || '',p.place || '',p.district || '',p.state || ''] : [p.code,p.name,p.mobile || '',p.status || 'Active']);
  } else if (['People with Mobile','People','Trash'].includes(type)) {
    headers = ['Name','Mobile','Place','Status'];
    rows = (await Person.find().sort({ name: 1 }).lean()).filter(p => match(p.name) && (type !== 'Trash' || p.status === 'Trash')).map(p => [p.name,p.mobile,p.place || '',p.status || 'Active']);
  } else if (type === 'Profile Advance & Balance') {
    headers = ['Profile','Advance','Balance'];
    const [profiles, entries] = await Promise.all([Profile.find().lean(), PartnerLedger.find().lean()]);
    rows = profiles.filter(p => match(p.name)).map(p => { const net = entries.filter(e => String(e.profileId) === String(p._id)).reduce((s,e) => s + (e.type === 'Given' ? e.amountPaise || 0 : -(e.amountPaise || 0)), 0); return [p.name,money(Math.max(0,net)),money(Math.max(0,-net))]; });
  } else if (type === 'People Advance & Balance') {
    headers = ['Person','Advance','Balance'];
    const [people, payments] = await Promise.all([Person.find().lean(), Payment.find({ reversedAt: { $exists: false } }).lean()]);
    rows = people.filter(p => match(p.name)).map(p => { const net = payments.filter(x => String(x.personId) === String(p._id)).reduce((s,x) => s + (x.direction === 'Pay' ? -1 : 1) * (x.amountPaise || 0), 0); return [p.name,money(Math.max(0,net)),money(Math.max(0,-net))]; });
  } else if (['Books with Type','Books with Type and Stock','Books with Serial, Type & Number','Books'].includes(type)) {
    const books = await Book.find().sort({ bookNo: 1 }).lean();
    if (type === 'Books with Type' || type === 'Books with Type and Stock') {
      headers = ['Type','Total','Available','Issued'];
      rows = [...new Set(books.map(b => b.type))].map(t => [t,books.filter(b => b.type === t).length,books.filter(b => b.type === t && b.status !== 'Issued').length,books.filter(b => b.type === t && b.status === 'Issued').length]);
    } else { headers = ['Book No.','Type','Leaf Start','Leaf End','Status']; rows = books.map(b => [b.bookNo,b.type,b.leafStart || 0,b.leafEnd || 0,b.status || 'Fresh']); }
  } else if (['Box with Type','Boxes with Type and Stock'].includes(type)) {
    headers = ['Type','Total','Available','Issued'];
    const boxes = await Box.find().lean();
    rows = [...new Set(boxes.map(b => b.type))].map(t => [t,boxes.filter(b => b.type === t).length,boxes.filter(b => b.type === t && b.status === 'Fresh').length,boxes.filter(b => b.type === t && b.status === 'Issued').length]);
  } else if (type === 'Handover Report') {
    headers = ['Date','Handover By','Handover To','Cash','Voucher','Cash Balance','Voucher Balance'];
    rows = (await Handover.find().sort({ date: -1 }).lean()).filter(h => within(h.date || '') && match(h.by || '')).map(h => [h.date || '',h.by || '',h.to || '',money(h.cashPaise || 0),money(h.voucherPaise || 0),money(h.balanceCashPaise || 0),money(h.balanceVoucherPaise || 0)]);
  } else if (type === 'Archive Bill' || type === 'Book Collection') {
    headers = ['Date','Bill No.','Profile','Collected','Net'];
    rows = (await Bill.find({ voidedAt: { $exists: false } }).sort({ date: -1 }).lean()).filter(b => (type !== 'Archive Bill' || !!b.archivedAt) && within(b.date || '') && match(b.personNameSnapshot || '')).map(b => [b.date || '',b.billNo || 0,b.personNameSnapshot || '',money(b.collectedPaise || 0),money(b.netAmountPaise || 0)]);
  } else fail(400, 'Unknown report type');
  ok(res, { type, headers, rows: rows.slice(0, 1000), total: rows.length });
}));
app.get('/api/v1/reports/geography', wrap(async (req, res) => {
  const terms = (key: string) => String(req.query[key] || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean);
  const [district, living, worked] = [terms('district'), terms('living'), terms('worked')];
  const profiles = await Profile.find().lean();
  const match = (words: string[], values: (string | null | undefined)[]) => !words.length || words.some(word => values.some(value => value?.toLowerCase().includes(word)));
  const found = profiles.filter(p => match(district, [p.district, p.work?.district]) && match(living, [p.place, p.pin, p.localBodyName, p.district]) && match(worked, [p.work?.district, p.work?.localBodyName, ...(p.work?.areas || []), ...(p.work?.pins || [])]));
  ok(res, found.slice(skip(req), skip(req) + page(req)).map(p => redact(p as Record<string, unknown>, req)), { total: found.length });
}));
app.get('/api/v1/reports/last-bill', wrap(async (req, res) => {
  const cutoff = date.parse(req.query.cutoff);
  const profiles = await Profile.find().sort({ name: 1 }).skip(skip(req)).limit(page(req)).lean();
  const data = await Promise.all(profiles.map(async p => { const latest = await Bill.findOne({ profileId: p._id, voidedAt: { $exists: false } }).sort({ date: -1, billNo: -1 }).lean(); return { profile: redact(p as Record<string, unknown>, req), lastDate: latest?.date || null, billNo: latest?.billNo || null, generated: !!latest && latest.date! >= cutoff }; }));
  ok(res, data, { total: await Profile.countDocuments() });
}));
app.get('/api/v1/search/locations', wrap(async (req, res) => {
  const profiles = await Profile.find().lean(); const labels = new Map<string, { label: string; count: number }>();
  for (const p of profiles) { const unique = new Set([p.place, p.pin, p.localBodyName, p.district, p.state, p.work?.district, p.work?.localBodyName, ...(p.work?.areas || []), ...(p.work?.pins || [])].filter(Boolean).map(v => String(v).trim().toLowerCase())); for (const label of unique) labels.set(label, { label, count: (labels.get(label)?.count || 0) + 1 }); }
  ok(res, [...labels.values()].filter(v => v.label.includes(String(req.query.q || '').toLowerCase())).sort((a, b) => a.label.localeCompare(b.label)).slice(0, 100));
}));
app.get('/api/v1/search/books', wrap(async (req, res) => { const q = String(req.query.q || '').toLowerCase(); const all = await Book.find().populate('holderId', 'name code').lean(); ok(res, all.filter(b => b.bookNo.toLowerCase().includes(q)).slice(0, 100)); }));
app.get('/api/v1/search/leaves', wrap(async (req, res) => {
  const q = String(req.query.q || '').trim(); if (!/^\d+(\s*-\s*\d+)?$/.test(q)) fail(400, 'Enter a leaf number or range');
  const [a, b = a] = q.split('-').map(v => Number(v.trim())); const low = Math.min(a, b), high = Math.max(a, b);
  ok(res, await Book.find({ leafStart: { $lte: high }, leafEnd: { $gte: low } }).populate('holderId', 'name code').limit(100).lean());
}));
app.get('/api/v1/special-notes', wrap(async (req, res) => { const profileId = String(req.query.profileId || ''); const filter = profileId ? { profileId: oid(profileId) } : { profileId: { $exists: false } }; const result = await list(SpecialNote, filter, req, { date: -1, createdAt: -1 }); ok(res, result.records, { total: result.total }); }));
app.post('/api/v1/special-notes', edit, wrap(async (req, res) => { const v = z.object({ date, text: z.string().max(5000).default(''), profileId: z.string().optional() }).parse(req.body); if (v.profileId && !await Profile.exists({ _id: oid(v.profileId) })) fail(404, 'Profile not found'); ok(res, await SpecialNote.create({ ...v, authorId: req.user!.id })); }));
app.patch('/api/v1/special-notes/:id', edit, wrap(async (req, res) => { const v = z.object({ text: z.string().max(5000) }).parse(req.body); const note = await SpecialNote.findByIdAndUpdate(oid(req.params.id), v, { new: true }); if (!note) fail(404, 'Note not found'); ok(res, note); }));
app.delete('/api/v1/special-notes/:id', edit, wrap(async (req, res) => { const note = await SpecialNote.findByIdAndDelete(oid(req.params.id)); if (!note) fail(404, 'Note not found'); await audit(req, 'SpecialNote', note._id, 'delete'); ok(res, true); }));
app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof multer.MulterError) return res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 422).json({ error: { code: 'UPLOAD', message: error.message } });
  if (error instanceof z.ZodError) return res.status(422).json({ error: { code: 'VALIDATION', message: 'Invalid input', fieldErrors: error.flatten().fieldErrors } });
  if (error instanceof ApiError) return res.status(error.status).json({ error: { code: error.code, message: error.message } });
  if ((error as { code?: number }).code === 11000) return res.status(409).json({ error: { code: 'CONFLICT', message: 'Duplicate value' } });
  console.error(error); return res.status(500).json({ error: { code: 'INTERNAL', message: 'Unexpected server error' } });
});
export default app;
