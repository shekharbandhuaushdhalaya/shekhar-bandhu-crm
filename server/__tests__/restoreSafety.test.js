const { validateRestoreTarget } = require('../utils/restoreSafety');

describe('restore target safety', () => {
  const uri = 'mongodb+srv://user:secret@example.mongodb.net/crm_prod?retryWrites=true';

  test('requires an explicit matching database name and target acknowledgement', () => {
    expect(validateRestoreTarget(uri, {
      RESTORE_TARGET_DATABASE: 'crm_prod',
      RESTORE_TARGET_ACK: 'YES',
      RESTORE_CONFIRM: 'YES',
      NODE_ENV: 'production',
    })).toEqual({ database: 'crm_prod' });
  });

  test('rejects a URI without an explicit database', () => {
    expect(() => validateRestoreTarget('mongodb://localhost:27017', {
      RESTORE_TARGET_DATABASE: 'admin', RESTORE_TARGET_ACK: 'YES', RESTORE_CONFIRM: 'YES',
    })).toThrow('explicit database name');
  });

  test('rejects a database acknowledgement that does not match the URI', () => {
    expect(() => validateRestoreTarget(uri, {
      RESTORE_TARGET_DATABASE: 'crm_staging', RESTORE_TARGET_ACK: 'YES', RESTORE_CONFIRM: 'YES',
    })).toThrow('exactly match');
  });

  test('requires a separate target acknowledgement before restore', () => {
    expect(() => validateRestoreTarget(uri, {
      RESTORE_TARGET_DATABASE: 'crm_prod', RESTORE_CONFIRM: 'YES',
    })).toThrow('RESTORE_TARGET_ACK=YES');
  });

  test('requires the destructive-operation confirmation in every environment', () => {
    expect(() => validateRestoreTarget(uri, {
      RESTORE_TARGET_DATABASE: 'crm_prod', RESTORE_TARGET_ACK: 'YES',
    })).toThrow('RESTORE_CONFIRM=YES');
  });
});
