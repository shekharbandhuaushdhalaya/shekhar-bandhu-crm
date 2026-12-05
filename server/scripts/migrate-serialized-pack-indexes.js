require('dotenv').config();
const mongoose = require('mongoose');
const config = require('../src/config');
const SerializedPack = require('../models/SerializedPack');

async function run() {
  await mongoose.connect(config.mongoUri);
  try {
    await SerializedPack.createIndexes();
    const indexes = await SerializedPack.collection.indexes();
    const required = indexes.filter(index =>
      Object.prototype.hasOwnProperty.call(index.key || {}, 'tokenHash') ||
      Object.prototype.hasOwnProperty.call(index.key || {}, 'inventoryEntryId')
    );
    console.log('Serialized-pack indexes created/verified:', JSON.stringify(required));
  } finally {
    await mongoose.disconnect();
  }
}

run().catch(error => {
  console.error('Serialized-pack index migration failed:', error.message);
  process.exitCode = 1;
});
