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
import { User, Profile, Counter, Department, Book, BookMovement, Box, BoxMovement, Bill, Payment, Voucher, PartnerLedger, Relief, Asset, SpecialNote, Audit, Idempotency } from './models.js';
import { serials, calculateBill, categories, type Category } from './logic.js';

const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173', credentials: true }));
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
type AuthRequest = Request & { user?: { id: string; role: string } };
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
  req.user = { id: claims.sub, role: user.role || 'Viewer' }; next();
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
    if ((e as { code?: number }).code === 11000) {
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
  ok(res, { token: jwt.sign({ role: user.role, v: user.authVersion ?? 0 }, secret(), { subject: user.id, expiresIn: '15m' }), user: { id: user.id, email: user.email, role: user.role } });
}));
app.post('/api/v1/auth/refresh', wrap(async (req, res) => {
  const [id, token] = String(req.cookies.refresh || '').split('.');
  if (!mongoose.isValidObjectId(id) || !token) fail(401, 'Session expired');
  const user = await User.findById(id);
  const hash = createHash('sha256').update(token).digest('hex');
  if (!user?.active || !user.refreshHash || user.refreshHash !== hash) fail(401, 'Session expired');
  const fresh = randomBytes(48).toString('hex'); user.refreshHash = createHash('sha256').update(fresh).digest('hex'); await user.save();
  res.cookie('refresh', `${id}.${fresh}`, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/api/v1/auth', maxAge: 7 * 86400000 });
  ok(res, { token: jwt.sign({ role: user.role, v: user.authVersion ?? 0 }, secret(), { subject: id, expiresIn: '15m' }), user: { id, email: user.email, role: user.role } });
}));
app.post('/api/v1/auth/logout', wrap(async (req, res) => { const [id] = String(req.cookies.refresh || '').split('.'); if (mongoose.isValidObjectId(id)) await User.updateOne({ _id: id }, { $unset: { refreshHash: 1 } }); res.clearCookie('refresh', { path: '/api/v1/auth' }); ok(res, true); }));
app.use('/api/v1', auth);
app.get('/api/v1/auth/me', wrap(async (req, res) => ok(res, req.user)));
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

const profileInput = z.object({ name: z.string().trim().min(1).max(150), mobile: z.string().max(30).optional(), houseName: z.string().max(150).optional(), place: z.string().max(150).optional(), localBodyType: z.string().max(50).optional(), localBodyName: z.string().max(150).optional(), landmark: z.string().max(150).optional(), pin: z.string().max(20).optional(), district: z.string().max(100).optional(), state: z.string().max(100).optional(), referral: z.string().max(1000).optional(), work: z.object({ country: z.string().optional(), state: z.string().optional(), district: z.string().optional(), localBodyType: z.string().optional(), localBodyName: z.string().optional(), department: z.string().optional(), pins: z.array(z.string()).optional(), areas: z.array(z.string()).optional() }).optional(), salary: z.object({ general: z.number().int().min(0).max(10000).optional(), nercha: z.number().int().min(0).max(10000).optional(), yatheem: z.number().int().min(0).max(10000).optional(), box: z.number().int().min(0).max(10000).optional(), allowancePaise: z.number().int().min(0).optional() }).optional() });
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
app.patch('/api/v1/profiles/:id/status', edit, wrap(async (req, res) => { const { status } = z.object({ status: z.enum(['Active','Archive','Closed']) }).parse(req.body); const item = await Profile.findByIdAndUpdate(oid(req.params.id), { status }, { new: true, runValidators: true }); if (!item) fail(404, 'Profile not found'); await audit(req, 'Profile', item._id, `status:${status}`); ok(res, item); }));
app.get('/api/v1/departments', wrap(async (_req, res) => ok(res, await Department.find().sort({ name: 1 }).lean())));
app.post('/api/v1/departments', admin, wrap(async (req, res) => { const name = z.string().trim().min(1).max(100).parse(req.body.name); ok(res, await Department.create({ name, normalizedName: name.toLowerCase() })); }));
for (const [path, selectedModel] of [['partner-ledger', PartnerLedger], ['reliefs', Relief], ['assets', Asset]] as const) {
  const model: mongoose.Model<any> = selectedModel;
  app.get(`/api/v1/profiles/:id/${path}`, wrap(async (req, res) => { oid(req.params.id); ok(res, await model.find({ profileId: req.params.id }).sort({ date: -1, createdAt: -1 }).limit(100).lean()); }));
  app.post(`/api/v1/profiles/:id/${path}`, edit, wrap(async (req, res) => {
    const schema = path === 'partner-ledger' ? z.object({ date, type: z.enum(['Given','Recovered']), amountPaise: amount, note: z.string().max(500).default('') }) : path === 'reliefs' ? z.object({ date, note: z.string().max(500).default(''), product: z.string().max(100).default(''), amountPaise: amount }) : z.object({ name: z.string().min(1).max(100), code: z.string().max(100).default(''), valuePaise: z.number().int().min(0) });
    if (!await Profile.exists({ _id: oid(req.params.id) })) fail(404, 'Profile not found');
    ok(res, await model.create({ ...schema.parse(req.body), profileId: req.params.id }));
  }));
}
app.get('/api/v1/profiles/:id/book-history', wrap(async (req, res) => ok(res, await BookMovement.find({ $or: [{ fromHolderId: oid(req.params.id) }, { toHolderId: oid(req.params.id) }] }).populate('bookId').sort({ createdAt: -1 }).limit(100).lean())));
app.get('/api/v1/profiles/:id/box-history', wrap(async (req, res) => ok(res, await BoxMovement.find({ profileId: oid(req.params.id) }).sort({ createdAt: -1 }).limit(100).lean())));
app.get('/api/v1/profiles/:id/box-summary', wrap(async (req, res) => { const id = oid(req.params.id); const events = await BoxMovement.find({ profileId: id }).lean(); const totals = { issued: 0, returned: 0, paid: 0 }; for (const e of events) { if (e.action === 'Issue') totals.issued += e.qty || 0; if (e.action === 'Return') totals.returned += e.qty || 0; if (e.action === 'Paid') totals.paid += e.qty || 0; } ok(res, { ...totals, balance: totals.issued - totals.returned - totals.paid, physicalInHand: await Box.countDocuments({ holderId: id, status: 'Issued' }) }); }));

const generator = z.object({ type: z.enum(categories).default('General'), prefix: z.string().max(20).default(''), start: z.number().int().min(0), count: z.number().int().min(1).max(500), numbering: z.enum(['PairedAB','Single']), leavesPerBook: z.number().int().min(1).max(10000).optional() });
for (const entity of ['books','boxes'] as const) {
  const model = entity === 'books' ? Book : Box;
  app.get(`/api/v1/${entity}`, wrap(async (req, res) => { const result = await list(model, {}, req); ok(res, result.records, { total: result.total }); }));
  app.post(`/api/v1/${entity}/generate/preview`, wrap((req, res) => { const v = generator.parse(req.body); ok(res, serials(entity === 'books' && v.type === 'Box' ? 'Q' : v.prefix, v.start, v.count, v.numbering)); }));
  app.post(`/api/v1/${entity}/generate`, edit, wrap(async (req, res) => {
    const v = generator.parse(req.body); if (entity === 'books' && !v.leavesPerBook) fail(422, 'Leaves per book required');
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
  const result = await transactional(req, async session => {
    const profile = await Profile.findById(holder).session(session); if (!profile) fail(404, 'Profile not found');
    if (action === 'issue' && profile.status !== 'Active') fail(422, 'Only active profiles can receive boxes');
    const events = await BoxMovement.find({ profileId: holder }).session(session);
    const balance = events.reduce((s, e) => s + (e.action === 'Issue' ? e.qty! : -e.qty!), 0);
    if (action !== 'issue' && balance < v.qty) fail(409, 'Insufficient collection balance');
    const filter = action === 'issue' ? { status: 'Fresh', type: v.boxType } : { status: 'Issued', holderId: holder, type: v.boxType };
    const units = action === 'paid' ? [] : await Box.find(filter).sort({ boxNo: 1 }).limit(v.qty).session(session);
    if (action !== 'paid' && units.length !== v.qty) fail(409, 'Insufficient physical stock');
    for (const unit of units) { unit.status = action === 'issue' ? 'Issued' : 'Fresh'; unit.holderId = action === 'issue' ? holder : null; await unit.save({ session }); }
    return (await BoxMovement.create([{ profileId: holder, action: action === 'issue' ? 'Issue' : action === 'return' ? 'Return' : 'Paid', boxType: v.boxType, qty: v.qty, date: v.date, unitIds: units.map(u => u._id), actorId: oid(req.user!.id) }], { session }))[0];
  }); ok(res, result);
}));
app.get('/api/v1/boxes/movements', wrap(async (req, res) => ok(res, await BoxMovement.find().sort({ createdAt: -1 }).skip(skip(req)).limit(page(req)).lean())));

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

const paymentInput = z.object({ date, party: z.string().trim().min(1).max(200), profileId: z.string().optional(), method: z.enum(['Cash','Bank','UPI']), amountPaise: amount });
const voucherInput = z.object({ date, party: z.string().trim().min(1).max(200), type: z.enum(['Receipt','Payment']), amountPaise: amount });
for (const [path, selectedModel, schema] of [['payments', Payment, paymentInput], ['vouchers', Voucher, voucherInput]] as const) {
  const model: mongoose.Model<any> = selectedModel;
  app.get(`/api/v1/${path}`, wrap(async (req, res) => { const result = await list(model, {}, req); ok(res, result.records, { total: result.total }); }));
  app.post(`/api/v1/${path}`, edit, wrap(async (req, res) => { const value = schema.parse(req.body); const result = await transactional(req, async session => (await model.create([value], { session }))[0]); ok(res, result); }));
  app.post(`/api/v1/${path}/:id/reverse`, admin, wrap(async (req, res) => { const reason = z.string().min(3).max(500).parse(req.body.reason); const item = await model.findOneAndUpdate({ _id: oid(req.params.id), reversedAt: { $exists: false } }, { reversedAt: new Date(), reverseReason: reason }, { new: true }); if (!item) fail(409, 'Entry not found or already reversed'); await audit(req, path, item._id, 'reverse', reason); ok(res, item); }));
}
app.get('/api/v1/overview', wrap(async (_req, res) => {
  const [profiles, books, boxes, bills, payments, vouchers] = await Promise.all([Profile.countDocuments({ status: 'Active' }), Book.countDocuments({ status: 'Issued' }), BoxMovement.find().lean(), Bill.countDocuments({ voidedAt: { $exists: false } }), Payment.find({ reversedAt: { $exists: false } }).lean(), Voucher.find({ reversedAt: { $exists: false } }).lean()]);
  const cashPaise = payments.filter(p => p.method === 'Cash').reduce((s, p) => s + p.amountPaise!, 0);
  const voucherPaise = vouchers.reduce((s, v) => s + (v.type === 'Receipt' ? v.amountPaise! : -v.amountPaise!), 0);
  ok(res, { cashPaise, voucherPaise, handOverPaise: cashPaise + voucherPaise, activeProfiles: profiles, booksInHand: books, boxesInHand: boxes.reduce((s, b) => s + (b.action === 'Issue' ? b.qty! : -b.qty!), 0), pendingBillsEstimate: Math.max(0, books - bills) });
}));
app.get('/api/v1/reports/bill-summary', wrap(async (_req, res) => { const bills = await Bill.find({ voidedAt: { $exists: false } }).lean(); ok(res, ['Commission','Non-Commission'].map(mode => ({ mode, count: bills.filter(b => b.mode === mode).length, netPaise: bills.filter(b => b.mode === mode).reduce((s, b) => s + (b.netAmountPaise || 0), 0) }))); }));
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
app.get('/api/v1/special-notes', wrap(async (req, res) => { const result = await list(SpecialNote, {}, req, { date: -1, createdAt: -1 }); ok(res, result.records, { total: result.total }); }));
app.post('/api/v1/special-notes', edit, wrap(async (req, res) => { const v = z.object({ date, text: z.string().max(5000).default('') }).parse(req.body); ok(res, await SpecialNote.create({ ...v, authorId: req.user!.id })); }));
app.patch('/api/v1/special-notes/:id', edit, wrap(async (req, res) => { const v = z.object({ text: z.string().max(5000) }).parse(req.body); const note = await SpecialNote.findByIdAndUpdate(oid(req.params.id), v, { new: true }); if (!note) fail(404, 'Note not found'); ok(res, note); }));
app.delete('/api/v1/special-notes/:id', edit, wrap(async (req, res) => { const note = await SpecialNote.findByIdAndDelete(oid(req.params.id)); if (!note) fail(404, 'Note not found'); await audit(req, 'SpecialNote', note._id, 'delete'); ok(res, true); }));
app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof z.ZodError) return res.status(422).json({ error: { code: 'VALIDATION', message: 'Invalid input', fieldErrors: error.flatten().fieldErrors } });
  if (error instanceof ApiError) return res.status(error.status).json({ error: { code: error.code, message: error.message } });
  if ((error as { code?: number }).code === 11000) return res.status(409).json({ error: { code: 'CONFLICT', message: 'Duplicate value' } });
  console.error(error); return res.status(500).json({ error: { code: 'INTERNAL', message: 'Unexpected server error' } });
});
export default app;
