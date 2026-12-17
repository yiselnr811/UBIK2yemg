// Secure administrative password reset utility.
// Requires explicit environment variables; never embeds or prints credentials.
// Usage: ADMIN_EMAIL=admin@example.com NEW_PASSWORD='...' node scripts/reset-admin-password.js

const { MongoClient } = require('mongodb');
const bcrypt = require('bcryptjs');

const MONGO_URL = process.env.MONGO_URL;
const DB_NAME = process.env.DB_NAME || 'ubik2_yemg';
const TARGET_EMAIL = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const NEW_PASSWORD = process.env.NEW_PASSWORD || '';

(async () => {
  if (!MONGO_URL || !TARGET_EMAIL || !NEW_PASSWORD) {
    console.error('Required environment variables: MONGO_URL, ADMIN_EMAIL, NEW_PASSWORD');
    process.exit(1);
  }
  if (NEW_PASSWORD.length < 14 || NEW_PASSWORD.length > 128) {
    console.error('NEW_PASSWORD must contain 14–128 characters.');
    process.exit(1);
  }

  const client = new MongoClient(MONGO_URL, { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const users = client.db(DB_NAME).collection('users');
    const admin = await users.findOne({ email: TARGET_EMAIL, role: 'admin' }, { projection: { id: 1 } });
    if (!admin) {
      console.error('No existing administrator found for ADMIN_EMAIL. No account was changed or created.');
      process.exitCode = 1;
      return;
    }

    const passwordHash = await bcrypt.hash(NEW_PASSWORD, 12);
    const result = await users.updateOne(
      { id: admin.id, email: TARGET_EMAIL, role: 'admin' },
      { $set: { password: passwordHash, updatedAt: new Date().toISOString() }, $unset: { resetToken: '', resetExpires: '' } }
    );
    if (result.modifiedCount !== 1) throw new Error('Admin password update was not confirmed.');
    console.log('Administrator password updated successfully. The password was not logged.');
  } catch (error) {
    console.error('Admin password reset failed:', error?.message || 'Unknown error');
    process.exitCode = 1;
  } finally {
    await client.close();
  }
})();
