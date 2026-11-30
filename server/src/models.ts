import mongoose, { Schema } from "mongoose";

const opts = { timestamps: true, optimisticConcurrency: true } as const;
const money = { type: Number, min: 0, default: 0 };
const profileSchema = new Schema(
  {
    code: { type: String, unique: true, required: true },
    name: { type: String, required: true, trim: true },
    mobile: String,
    houseName: String,
    place: String,
    localBodyType: String,
    localBodyName: String,
    landmark: String,
    pin: String,
    district: String,
    state: String,
    work: {
      country: String,
      state: String,
      district: String,
      localBodyType: String,
      localBodyName: String,
      department: String,
      pins: [String],
      areas: [String],
    },
    salary: {
      general: Number,
      nercha: Number,
      yatheem: Number,
      box: Number,
      allowancePaise: Number,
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
      refreshHash: String,
      authVersion: { type: Number, default: 0 },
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
      enum: ["Fresh", "Issued", "Returned"],
      default: "Fresh",
    },
    holderId: { type: Schema.Types.ObjectId, ref: "Profile", default: null },
    lastDate: String,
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
  },
  opts,
);
export const Box = mongoose.model("Box", boxSchema);
export const BoxMovement = mongoose.model(
  "BoxMovement",
  new Schema(
    {
      profileId: { type: Schema.Types.ObjectId, ref: "Profile" },
      action: { type: String, enum: ["Issue", "Return", "Paid"] },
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
      items: [Schema.Types.Mixed],
      categoryRows: [Schema.Types.Mixed],
      collectedPaise: Number,
      netAmountPaise: Number,
      bookSnapshot: [Schema.Types.Mixed],
      boxSnapshot: Schema.Types.Mixed,
      voidedAt: Date,
      voidReason: String,
      actorId: Schema.Types.ObjectId,
    },
    opts,
  ),
);
export const Payment = mongoose.model(
  "Payment",
  new Schema(
    {
      date: String,
      party: String,
      profileId: Schema.Types.ObjectId,
      method: { type: String, enum: ["Cash", "Bank", "UPI"] },
      amountPaise: money,
      reversedAt: Date,
      reverseReason: String,
    },
    opts,
  ),
);
export const Voucher = mongoose.model(
  "Voucher",
  new Schema(
    {
      date: String,
      type: { type: String, enum: ["Receipt", "Payment"] },
      party: String,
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
