function validateRestoreTarget(uri, env = process.env) {
  if (!uri) throw new Error('MONGODB_URI is required');
  let parsed;
  try {
    parsed = new URL(uri);
  } catch (error) {
    throw new Error('MONGODB_URI must be a valid MongoDB URI', {
      cause: error
    });
  }
  if (!['mongodb:', 'mongodb+srv:'].includes(parsed.protocol)) throw new Error('MONGODB_URI must use mongodb:// or mongodb+srv://');
  const database = decodeURIComponent(parsed.pathname.slice(1).split('/')[0] || '');
  if (!database) throw new Error('Restore target URI must include an explicit database name');
  if (String(env.RESTORE_TARGET_DATABASE || '') !== database) {
    throw new Error('RESTORE_TARGET_DATABASE must exactly match the database name in MONGODB_URI');
  }
  if (env.RESTORE_TARGET_ACK !== 'YES') {
    throw new Error('Restore requires RESTORE_TARGET_ACK=YES after verifying the target cluster and database');
  }
  if (env.RESTORE_CONFIRM !== 'YES') {
    throw new Error('Restore requires RESTORE_CONFIRM=YES');
  }
  return { database };
}

module.exports = { validateRestoreTarget };
