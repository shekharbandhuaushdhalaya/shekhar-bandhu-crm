// An integration switched on by one key must be complete. A half-configured
// integration turns into a 500 at the moment a user needs it.
const INTEGRATIONS = {
  Cloudinary: ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'],
  Twilio: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN'],
  Razorpay: ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET'],
  Meta: ['META_APP_ID', 'META_APP_SECRET'],
  Resend: ['RESEND_API_KEY'],
  Gemini: ['GEMINI_API_KEY'],
};

function findPartialIntegrations(env = process.env) {
  const problems = [];
  for (const [name, keys] of Object.entries(INTEGRATIONS)) {
    const present = keys.filter(key => String(env[key] || '').trim());
    if (present.length === 0 || present.length === keys.length) continue;
    const missing = keys.filter(key => !present.includes(key));
    problems.push({ name, missing });
  }
  return problems;
}

module.exports = { INTEGRATIONS, findPartialIntegrations };
