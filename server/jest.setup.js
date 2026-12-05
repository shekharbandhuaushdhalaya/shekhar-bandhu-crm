process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_key_for_unit_tests';

// MongoDB Node Driver 7.6+ cannot resolve its OS runtime adapter in Jest's
// CommonJS VM unless the adapter is supplied explicitly. Without it, the
// driver sends empty client metadata and MongoDB rejects the handshake.
// Keep this workaround in test setup only; production connection behavior is
// unchanged.
const mongoose = require('mongoose');
const os = require('os');

const withRuntimeAdapters = (options = {}) => ({
  ...options,
  runtimeAdapters: {
    ...options.runtimeAdapters,
    os: options.runtimeAdapters?.os || os,
  },
});

const originalConnect = mongoose.connect.bind(mongoose);
mongoose.connect = (uri, options) => originalConnect(uri, withRuntimeAdapters(options));

const originalCreateConnection = mongoose.createConnection.bind(mongoose);
mongoose.createConnection = (uri, options) =>
  originalCreateConnection(uri, withRuntimeAdapters(options));
