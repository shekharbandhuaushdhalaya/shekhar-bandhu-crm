#!/usr/bin/env node
/**
 * Prepares a database the end-to-end flow can sign in to and read a known number from.
 *
 *   MONGODB_URI=mongodb://127.0.0.1:27017/sb_crm_e2e node scripts/seed-e2e.js
 *   ... node scripts/seed-e2e.js --force   # replace an existing demo dataset
 *
 * It seeds the demo dataset (safe to re-run: `seedDemo` skips when its marks are present),
 * then creates the E2E user with a password the flow knows and `mustChangePassword: false`,
 * because a first-run password change would make the second run fail at the sign-in form.
 * The demo dataset's own admin password is never written to disk; this one is read from the
 * environment and defaults to a value that only a loopback database should ever hold.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const User = require('../models/User');
const Firm = require('../models/Firm');
const UserFirm = require('../models/UserFirm');
const { seedDemo } = require('../services/demoDataset');

const MONGODB_URI = process.env.MONGODB_URI;
const email = (process.env.E2E_ADMIN_EMAIL || 'admin@demo.example').trim().toLowerCase();
const password = process.env.E2E_ADMIN_PASSWORD || 'E2ePassw0rd-long';

(async () => {
  if (!MONGODB_URI) throw new Error('MONGODB_URI is required');
  if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(MONGODB_URI)) {
    throw new Error('Refusing: the E2E seed only writes to a loopback database');
  }
  if (password.length < 12) throw new Error('E2E_ADMIN_PASSWORD must be at least 12 characters');

  await mongoose.connect(MONGODB_URI);
  try {
    const argv = process.argv.slice(2);
    const seeded = await seedDemo({
      force: argv.includes('--force') || argv.includes('--reset'),
      log: (line) => console.log(line),
    });
    if (seeded.skipped) console.log(`demo data: ${seeded.reason}`);

    const firm = await Firm.findOne({}).sort({ createdAt: 1 });
    if (!firm) throw new Error('No firm after seeding; seed-demo should have created one');

    let user = await User.findOne({ email });
    const hashed = await bcrypt.hash(password, await bcrypt.genSalt(12));
    if (user) {
      user.password = hashed;
      user.mustChangePassword = false;
      user.canAccessCash = true;
      await user.save();
    } else {
      user = await User.create({
        name: 'E2E Admin',
        email,
        password: hashed,
        role: 'admin',
        canAccessCash: true,
        mustChangePassword: false,
      });
    }

    const membership = await UserFirm.findOne({ userId: user._id, firmId: firm._id });
    if (!membership) {
      await UserFirm.create({ userId: user._id, firmId: firm._id, role: 'admin', isDefault: true, active: true });
    } else if (!membership.active || membership.role !== 'admin') {
      membership.role = 'admin';
      membership.active = true;
      await membership.save();
    }

    console.log(`E2E user ready: ${email} on firm ${firm.name}`);
  } finally {
    await mongoose.disconnect();
  }
})().catch((err) => {
  console.error('E2E seed failed:', err.message);
  process.exit(1);
});
