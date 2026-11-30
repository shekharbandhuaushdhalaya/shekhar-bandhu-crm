require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const mongoose = require('mongoose');
if (process.env.CONFIRM_REMOVE_LEGACY_SETTINGS_SECRETS !== 'YES') {
  throw new Error('Set CONFIRM_REMOVE_LEGACY_SETTINGS_SECRETS=YES to remove legacy plaintext integration credentials.');
}
if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required');
(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  try {
    // Intentionally use the raw collection for this explicit cross-tenant security cleanup.
    const result = await mongoose.connection.collection('systemsettings').updateMany({}, {
      $unset: { razorpayKeySecret: '', razorpayWebhookSecret: '', geminiApiKey: '' },
    });
    console.log(`Removed legacy integration secrets from ${result.modifiedCount} settings document(s).`);
  } finally {
    await mongoose.disconnect();
  }
})().catch(error => {
  console.error('Legacy secret cleanup failed:', error.message);
  process.exit(1);
});
