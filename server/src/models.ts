import mongoose, { Schema } from "mongoose";

const opts = { timestamps: true, optimisticConcurrency: true } as const;
const money = { type: Number, min: 0, default: 0 };
const addressSchema = new Schema({ country: String, state: String, district: String, localBodyType: String, localBodyName: String, ward: String, pin: String, area: String }, { _id: false });
const profileSchema = new Schema(
  {
    code: { type: String, unique: true, required: true },
    name: { type: String, required: true, trim: true },
    mobile: String,
    houseName: String,
    place: String,
    localBodyType: String,
    localBodyName: String,
    ward: String,
    area: String,
    landmark: String,
    pin: String,
    district: String,
    state: String,
    country: String,
    fatherName: String,
    fatherMobile: String,
    fatherPlace: String,
    fatherAddress: addressSchema,
    education: String,
    joiningDate: String,
    archiveDate: String,
    endingDate: String,
    reactivatedFrom: Boolean,
    reactivatedFromId: { type: Schema.Types.ObjectId, ref: 'Profile' },
    reactivatedToId: { type: Schema.Types.ObjectId, ref: 'Profile' },
    digitalBookLimit: Number,
    work: {
      country: String,
      state: String,
      district: String,
      localBodyType: String,
      localBodyName: String,
      department: String,
      ward: String,
      pins: [String],
      areas: [String],
    },
    salary: {
      general: Number,
      nercha: Number,
      yatheem: Number,
      box: Number,
      allowancePaise: Number,
      generalCommissionTwo: Number,
      generalAllowanceTwoPaise: Number,
    },
    referral: String,
    status: {
      type: String,
      enum: ["Active", "Archive", "Closed"],
      default: "Active",
    },
  },
  opts,
);
profileSchema.index({ name: 1 });
export const Profile = mongoose.model("Profile", profileSchema);
export const User = mongoose.model(
  "User",
  new Schema(
    {
      email: { type: String, required: true, unique: true, lowercase: true },
      passwordHash: String,
      role: { type: String, enum: ["Admin", "Accountant", "Viewer"] },
      active: { type: Boolean, default: true },
      cashier: { type: Boolean, default: false },
      refreshHash: String,
      authVersion: { type: Number, default: 0 },
      profileId: { type: Schema.Types.ObjectId, ref: 'Profile' },
    },
    opts,
  ),
);
export const Counter = mongoose.model(
  "Counter",
  new Schema({ _id: String, value: { type: Number, default: 0 } }),
);
export const Department = mongoose.model(
  "Department",
  new Schema(
    {
      name: { type: String, required: true },
      normalizedName: { type: String, unique: true },
    },
    opts,
  ),
);
const bookSchema = new Schema(
  {
    type: {
      type: String,
      enum: ["General", "Nercha", "Yatheem", "Box"],
      required: true,
    },
    prefix: String,
    bookNo: { type: String, required: true },
    leafStart: Number,
    leafEnd: Number,
    status: {
      type: String,
      enum: ["Fresh", "Issued", "Returned", "Partial", "Collected", "Lost"],
      default: "Fresh",
    },
    holderId: { type: Schema.Types.ObjectId, ref: "Profile", default: null },
    lastDate: String,
    collectedLeaves: [Number],
    remainingLeaves: [Number],
    lostLeaves: [Number],
  },
  opts,
);
bookSchema.index({ type: 1, bookNo: 1 }, { unique: true });
bookSchema.index({ holderId: 1, status: 1 });
bookSchema.index({ leafStart: 1, leafEnd: 1 });
export const Book = mongoose.model("Book", bookSchema);
export const BookMovement = mongoose.model(
  "BookMovement",
  new Schema(
    {
      bookId: { type: Schema.Types.ObjectId, ref: "Book" },
      action: String,
      fromHolderId: Schema.Types.ObjectId,
      toHolderId: Schema.Types.ObjectId,
      date: String,
      actorId: Schema.Types.ObjectId,
      batchId: String,
      billId: Schema.Types.ObjectId,
    },
    opts,
  ),
);
const boxSchema = new Schema(
  {
    boxNo: { type: String, unique: true, required: true },
    type: { type: String, default: "Box" },
    status: {
      type: String,
      enum: ["Fresh", "Issued", "Damaged"],
      default: "Fresh",
    },
    holderId: { type: Schema.Types.ObjectId, ref: "Profile", default: null },
    officeNumber: String,
    transferPending: { type: Boolean, default: false },
    transferFromProfileId: Schema.Types.ObjectId,
    numberHistory: [{ number: String, officeId: Schema.Types.ObjectId, date: String }],
    customerId: { type: Schema.Types.ObjectId, ref: "OfficeCustomer", default: null },
    collectionProfileId: { type: Schema.Types.ObjectId, ref: 'Profile', default: null },
    condition: { type: String, enum: ['Fresh', 'Medium', 'Used', 'Damaged'], default: 'Fresh' },
  },
  opts,
);
boxSchema.index({ officeNumber: 1 }, { unique: true, partialFilterExpression: { officeNumber: { $type: 'string' } } });
export const Box = mongoose.model("Box", boxSchema);
export const BoxMovement = mongoose.model(
  "BoxMovement",
  new Schema(
    {
      profileId: { type: Schema.Types.ObjectId, ref: "Profile" },
      action: { type: String, enum: ["Issue", "Return", "Paid", "TransferOut", "TransferIn"] },
      boxType: String,
      qty: Number,
      date: String,
      unitIds: [{ type: Schema.Types.ObjectId, ref: "Box" }],
      actorId: Schema.Types.ObjectId,
    },
    opts,
  ),
);
export const Bill = mongoose.model(
  "Bill",
  new Schema(
    {
      billNo: { type: Number, unique: true },
      profileId: { type: Schema.Types.ObjectId, ref: "Profile" },
      personNameSnapshot: String,
      date: String,
      mode: String,
      bankNote: String,
      extensionDays: Number,
      categoryFacts: Schema.Types.Mixed,
      items: [Schema.Types.Mixed],
      categoryRows: [Schema.Types.Mixed],
      collectedPaise: Number,
      netAmountPaise: Number,
      bankPaise: Number,
      paidCashPaise: Number,
      advanceAppliedPaise: Number,
      currentDebtPaise: Number,
      allowanceCutPaise: Number,
      categoryCode: String,
      bankVerifiedAt: Date,
      bookVerifiedAt: Date,
      debtPermissionFileId: Schema.Types.ObjectId,
      debtPermissionFileName: String,
      debtPermissionAttachedAt: Date,
      debtPermissionConfirmedAt: Date,
      debtPermissionConfirmedBy: Schema.Types.ObjectId,
      bookSnapshot: [Schema.Types.Mixed],
      boxSnapshot: Schema.Types.Mixed,
      voidedAt: Date,
      voidReason: String,
      archivedAt: Date,
      archiveMode: String,
      archiveNote: String,
      actorId: Schema.Types.ObjectId,
    },
    opts,
  ),
);
export const PendingBill = mongoose.model('PendingBill', new Schema({
  profileId: { type: Schema.Types.ObjectId, ref: 'Profile', required: true },
  date: { type: String, required: true },
  payload: Schema.Types.Mixed,
  actorId: Schema.Types.ObjectId,
}, opts));
export const Payment = mongoose.model(
  "Payment",
  new Schema(
    {
      date: String,
      party: String,
      profileId: Schema.Types.ObjectId,
      personId: Schema.Types.ObjectId,
      method: { type: String, enum: ["Cash", "Bank", "UPI"] },
      category: { type: String, enum: ["Profile", "People"], default: "Profile" },
      direction: { type: String, enum: ["Receive", "Pay"], default: "Receive" },
      cashPaise: { type: Number, min: 0, default: 0 },
      voucherPaise: { type: Number, min: 0, default: 0 },
      description: String,
      note: String,
      sourceBillId: { type: Schema.Types.ObjectId, ref: 'Bill' },
      amountPaise: money,
      reversedAt: Date,
      reverseReason: String,
    },
    opts,
  ),
);
Payment.schema.index({ sourceBillId: 1 }, { unique: true, partialFilterExpression: { sourceBillId: { $type: 'objectId' } } });
export const Voucher = mongoose.model(
  "Voucher",
  new Schema(
    {
      date: String,
      type: { type: String, enum: ["Receipt", "Payment", "Conversion"] },
      party: String,
      description: String,
      amountPaise: money,
      reversedAt: Date,
      reverseReason: String,
    },
    opts,
  ),
);
export const PartnerLedger = mongoose.model(
  "PartnerLedger",
  new Schema(
    {
      profileId: Schema.Types.ObjectId,
      paymentId: Schema.Types.ObjectId,
      billId: { type: Schema.Types.ObjectId, ref: 'Bill' },
      date: String,
      type: { type: String, enum: ["Given", "Recovered"] },
      amountPaise: money,
      note: String,
    },
    opts,
  ),
);
export const Relief = mongoose.model(
  "Relief",
  new Schema(
    {
      profileId: Schema.Types.ObjectId,
      date: String,
      note: String,
      amountPaise: money,
      product: String,
    },
    opts,
  ),
);
export const Asset = mongoose.model(
  "Asset",
  new Schema(
    {
      profileId: Schema.Types.ObjectId,
      name: String,
      code: String,
      valuePaise: money,
      givenDate: String,
      returnedAt: Date,
      returnDate: String,
      returnReason: String,
    },
    opts,
  ),
);
export const SpecialNote = mongoose.model(
  "SpecialNote",
  new Schema(
    {
      date: String,
      text: { type: String, default: "" },
      authorId: Schema.Types.ObjectId,
      profileId: Schema.Types.ObjectId,
    },
    opts,
  ),
);
export const Idempotency = mongoose.model(
  "Idempotency",
  new Schema(
    {
      key: { type: String, unique: true },
      response: Schema.Types.Mixed,
      actorId: Schema.Types.ObjectId,
      path: String,
    },
    opts,
  ),
);
export const Audit = mongoose.model(
  "Audit",
  new Schema({
    actorId: Schema.Types.ObjectId,
    entity: String,
    entityId: Schema.Types.ObjectId,
    action: String,
    reason: String,
    at: { type: Date, default: Date.now },
  }),
);

export const Person = mongoose.model('Person', new Schema({
  name: { type: String, required: true, trim: true },
  mobile: { type: String, required: true, trim: true, unique: true },
  place: String,
  status: { type: String, enum: ['Active', 'Trash'], default: 'Active' },
}, opts));
export const Handover = mongoose.model('Handover', new Schema({
  date: { type: String, required: true },
  by: { type: String, required: true },
  to: { type: String, required: true },
  cashPaise: { type: Number, required: true, min: 0 },
  voucherPaise: { type: Number, required: true, min: 0 },
  bankOnePaise: { type: Number, min: 0, default: 0 },
  bankTwoPaise: { type: Number, min: 0, default: 0 },
  balanceCashPaise: Number,
  balanceVoucherPaise: Number,
  status: { type: String, enum: ['Pending', 'Done'], default: 'Done' },
  toUserId: { type: Schema.Types.ObjectId, ref: 'User' },
  doneAt: Date,
  doneBy: Schema.Types.ObjectId,
  actorId: Schema.Types.ObjectId,
}, opts));
export const Reactivation = mongoose.model('Reactivation', new Schema({
  fromProfileId: { type: Schema.Types.ObjectId, ref: 'Profile', required: true, unique: true },
  toProfileId: { type: Schema.Types.ObjectId, ref: 'Profile', required: true },
  date: { type: String, required: true },
  bookIds: [Schema.Types.ObjectId],
  boxIds: [Schema.Types.ObjectId],
  customerIds: [Schema.Types.ObjectId],
  balancePaise: Number,
  actorId: Schema.Types.ObjectId,
}, opts));
export const PressOrder = mongoose.model('PressOrder', new Schema({
  date: { type: String, required: true },
  pressName: { type: String, required: true },
  mode: { type: String, enum: ['Book','Box'], required: true },
  type: { type: String, required: true },
  prefix: { type: String, default: '' },
  start: { type: Number, required: true },
  count: { type: Number, required: true },
  numbering: { type: String, enum: ['Single','PairedAB'], required: true },
  leavesPerBook: Number,
  amountPerBookPaise: { type: Number, min: 0, default: 0 },
  receivedAt: Date,
  receiveDate: String,
  actorId: Schema.Types.ObjectId,
}, opts));
export const BoxType = mongoose.model('BoxType', new Schema({
  name: { type: String, required: true, trim: true, unique: true },
}, opts));

export const OfficeSequence = mongoose.model('OfficeSequence', new Schema({
  profileId: { type: Schema.Types.ObjectId, ref: 'Profile', required: true, unique: true },
  prefix: { type: String, required: true, unique: true },
  separator: { type: String, enum: ['', '-'], default: '-' },
  next: { type: Number, required: true, min: 1 },
}, opts));
export const OfficeCustomer = mongoose.model('OfficeCustomer', new Schema({
  currentProfileId: { type: Schema.Types.ObjectId, ref: 'Profile', required: true },
  originalProfileId: { type: Schema.Types.ObjectId, ref: 'Profile', required: true },
  name: { type: String, required: true, trim: true },
  mobile: { type: String, default: '' },
  address: { type: String, default: '' },
  addressDetails: addressSchema,
  transferredFromId: Schema.Types.ObjectId,
  status: { type: String, enum: ['Active','Empty'], default: 'Active' },
}, opts));
OfficeCustomer.schema.index({ currentProfileId: 1, mobile: 1 }, { unique: true, partialFilterExpression: { mobile: { $gt: '' } } });
export const OfficeCollection = mongoose.model('OfficeCollection', new Schema({
  customerId: { type: Schema.Types.ObjectId, ref: 'OfficeCustomer', required: true },
  boxId: { type: Schema.Types.ObjectId, ref: 'Box', default: null },
  boxNumber: String,
  creditedProfileId: { type: Schema.Types.ObjectId, ref: 'Profile', required: true },
  collectedByProfileId: { type: Schema.Types.ObjectId, ref: 'Profile', required: true },
  amountPaise: { type: Number, required: true, min: 1 },
  date: { type: String, required: true },
  actorId: Schema.Types.ObjectId,
  transferEventId: Schema.Types.ObjectId,
}, opts));
export const OfficeBoxEvent = mongoose.model('OfficeBoxEvent', new Schema({
  boxId: { type: Schema.Types.ObjectId, ref: 'Box', required: true },
  customerId: Schema.Types.ObjectId,
  fromProfileId: Schema.Types.ObjectId,
  toProfileId: Schema.Types.ObjectId,
  officeNumberBefore: String,
  officeNumberAfter: String,
  action: { type: String, enum: ['OfficeIssue','CustomerIssue','CustomerReturn','CrossOfficeReturn','FieldExchange','TransferReturn','TransferNumber','TransferReplacement','FieldToOfficeExchange','OfficeToFieldReplacement','ReactivationTransfer'], required: true },
  condition: String,
  amountPaise: Number,
  replacementBoxId: Schema.Types.ObjectId,
  customerTransferred: Boolean,
  date: String,
  actorId: Schema.Types.ObjectId,
}, opts));

const digitalBookSchema = new Schema({
  type: { type: String, required: true },
  bookNo: { type: String, required: true },
  leafStart: { type: Number, required: true },
  leafEnd: { type: Number, required: true },
  status: { type: String, enum: ['Available', 'Issued', 'Returned'], default: 'Available' },
  holderId: { type: Schema.Types.ObjectId, ref: 'Profile', default: null },
}, opts);
digitalBookSchema.index({ type: 1, bookNo: 1 }, { unique: true });
digitalBookSchema.index({ leafStart: 1, leafEnd: 1 });
export const DigitalBook = mongoose.model('DigitalBook', digitalBookSchema);
export const DigitalBookMovement = mongoose.model('DigitalBookMovement', new Schema({
  bookId: { type: Schema.Types.ObjectId, ref: 'DigitalBook', required: true },
  profileId: { type: Schema.Types.ObjectId, ref: 'Profile', required: true },
  action: { type: String, enum: ['Issue', 'Return', 'ReactivationTransfer'], required: true },
  date: { type: String, required: true },
  actorId: Schema.Types.ObjectId,
}, opts));
const receiptSchema = new Schema({
  bookId: { type: Schema.Types.ObjectId, ref: 'DigitalBook', required: true },
  profileId: { type: Schema.Types.ObjectId, ref: 'Profile', required: true },
  leaf: { type: Number, required: true },
  date: { type: String, required: true },
  name: { type: String, required: true },
  place: String,
  cashPaise: { type: Number, min: 0, default: 0 },
  bankPaise: { type: Number, min: 0, default: 0 },
  bookNoSnapshot: String,
  typeSnapshot: String,
  actorId: Schema.Types.ObjectId,
}, opts);
receiptSchema.index({ bookId: 1, leaf: 1 }, { unique: true });
export const DigitalReceipt = mongoose.model('DigitalReceipt', receiptSchema);
export const DigitalHandover = mongoose.model('DigitalHandover', new Schema({
  profileId: { type: Schema.Types.ObjectId, ref: 'Profile', required: true },
  to: { type: String, required: true },
  date: { type: String, required: true },
  cashPaise: { type: Number, min: 0, default: 0 },
  bankPaise: { type: Number, min: 0, default: 0 },
  status: { type: String, enum: ['Pending', 'Done'], default: 'Done' },
  toUserId: { type: Schema.Types.ObjectId, ref: 'User' },
  doneAt: Date,
  doneBy: Schema.Types.ObjectId,
  postedAt: Date,
  actorId: Schema.Types.ObjectId,
}, opts));
export const DigitalBalanceTransfer = mongoose.model('DigitalBalanceTransfer', new Schema({
  fromProfileId: { type: Schema.Types.ObjectId, ref: 'Profile', required: true, unique: true },
  toProfileId: { type: Schema.Types.ObjectId, ref: 'Profile', required: true },
  date: { type: String, required: true },
  cashPaise: { type: Number, required: true, min: 0 },
  bankPaise: { type: Number, required: true, min: 0 },
  actorId: Schema.Types.ObjectId,
}, opts));

export const Resource = mongoose.model('Resource', new Schema({
  kind: { type: String, enum: ['Office Assets', 'Documents & Registers', 'Printable Files'], required: true },
  name: { type: String, required: true, trim: true },
  qty: { type: Number, min: 0, default: 0 },
  fileId: Schema.Types.ObjectId,
  fileName: String,
  fileSize: Number,
  actorId: Schema.Types.ObjectId,
}, opts));
