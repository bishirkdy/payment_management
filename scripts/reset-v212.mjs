// Run with --inspect to review counts. --reset makes a database-level backup
// before clearing all non-admin records. Admin users keep their password hashes.
import { config } from 'dotenv';
import { MongoClient } from 'mongodb';

config();
if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required');
const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
try {
  await client.connect();
  const db = client.db();
  console.log(`MongoDB host: ${new URL(process.env.MONGODB_URI).hostname}`);
  const names = (await db.listCollections().toArray()).map(c => c.name).filter(n => !n.startsWith('system.'));
  const admins = await db.collection('users').find({ role: 'Admin' }, { projection: { email: 1 } }).toArray();
  console.log(`Database: ${db.databaseName}; admins retained: ${admins.map(a => a.email).join(', ') || '(none)'}`);
  for (const name of names) console.log(`${name}: ${await db.collection(name).countDocuments()}`);
  if (!process.argv.includes('--reset')) process.exitCode = 0;
  else {
    if (!admins.length) throw new Error('No administrator exists. Aborting reset.');
    if (!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(process.env.MONGODB_URI).hostname) && !process.argv.includes('--allow-remote')) throw new Error('Remote MongoDB reset requires --allow-remote and a successful backup.');
    const backupName = `${db.databaseName}_backup_before_v212_${new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)}`;
    const backup = client.db(backupName);
    if ((await backup.listCollections().toArray()).length) throw new Error('Backup name exists; retry in a second.');
    for (const name of names) {
      const docs = await db.collection(name).find().toArray();
      if (docs.length) await backup.collection(name).insertMany(docs);
      if (await backup.collection(name).countDocuments() !== docs.length) throw new Error(`Backup of ${name} incomplete; nothing cleared.`);
    }
    // Back up empty collections too so the backup name exists for inspection.
    await backup.collection('_reset_manifest').insertOne({ source: db.databaseName, copiedCollections: names, at: new Date() });
    console.log(`Backup complete: ${backupName}`);
    for (const name of names) {
      if (name === 'users') await db.collection(name).deleteMany({ role: { $ne: 'Admin' } });
      else await db.collection(name).deleteMany({});
    }
    console.log('Business data and non-admin accounts cleared. Admin accounts retained.');
  }
} finally { await client.close(); }
