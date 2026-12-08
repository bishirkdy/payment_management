import { config } from "dotenv";
import { resolve } from "node:path";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { Department, User } from "./models.js";
config({ path: resolve(process.cwd(), "../.env") });
async function seed() {
const email = process.env.INITIAL_ADMIN_EMAIL;
const password = process.env.INITIAL_ADMIN_PASSWORD;
if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is missing from the root .env');
if (!email) throw new Error('INITIAL_ADMIN_EMAIL is missing from the root .env');
try {
  try { await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 }); }
  catch (error) { throw new Error('Cannot connect to local MongoDB. Start mongod with --replSet rs0 on port 27017, then run npm run db:init. See README.md.', { cause: error }); }
  const existing = await User.exists({ email: email.toLowerCase() });
  if (!existing) {
    if (!password || password.length < 8) throw new Error('INITIAL_ADMIN_PASSWORD in the root .env must be at least 8 characters long to create the first admin. Existing admins keep their current password.');
    await User.updateOne(
      { email: email.toLowerCase() },
      { $setOnInsert: { email: email.toLowerCase(), passwordHash: await bcrypt.hash(password, 12), role: 'Admin', active: true } },
      { upsert: true },
    );
  }
  for (const name of ["Field Executive", "Office", "Admin", "Management"]) {
    await Department.updateOne(
      { normalizedName: name.toLowerCase() },
      { $setOnInsert: { name, normalizedName: name.toLowerCase() } },
      { upsert: true },
    );
  }
  console.log(
    "Initial admin and Field Executive, Office, Admin, Management departments ready. Existing admin password was not modified.",
  );
} finally {
  await mongoose.disconnect();
}
}
seed().catch(error => { console.error(`Seed failed: ${(error as Error).message}`); process.exitCode = 1; });
