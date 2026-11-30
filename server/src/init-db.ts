import { config } from 'dotenv';
import { resolve } from 'node:path';
import mongoose from 'mongoose';
config({ path: resolve(process.cwd(), '../.env') });
const uri = process.env.MONGODB_URI;
if (!uri) throw new Error('Set MONGODB_URI in .env');
const url = new URL(uri);
url.searchParams.delete('replicaSet');
url.searchParams.set('directConnection', 'true');
try { await mongoose.connect(url.toString(), { serverSelectionTimeoutMS: 5000 }); }
catch { throw new Error('Cannot reach local MongoDB at 127.0.0.1:27017. Install MongoDB Community Server and start mongod --replSet rs0 before running npm run db:init. See README.md.'); }
try {
  try {
    const status = await mongoose.connection.db!.admin().command({ replSetGetStatus: 1 });
    console.log(`Replica set ${status.set} already initialized`);
  } catch (error) {
    if ((error as { code?: number }).code !== 94) throw error;
    await mongoose.connection.db!.admin().command({ replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host: '127.0.0.1:27017' }] } });
    console.log('Initialized local replica set rs0');
  }
} finally { await mongoose.disconnect(); }
