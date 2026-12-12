const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('the Metro root icon alias loads only the used Ionicons family', () => {
  const metro = read('metro.config.js');
  const adapter = read('utils/vectorIcons.ts');

  assert.match(metro, /moduleName === '@expo\/vector-icons'/);
  assert.match(metro, /utils', 'vectorIcons\.ts'/);
  assert.match(metro, /context\.resolveRequest\(context, moduleName, platform\)/);
  assert.match(adapter, /export \{ default as Ionicons \} from '@expo\/vector-icons\/Ionicons'/);
  assert.doesNotMatch(adapter, /MaterialCommunityIcons|MaterialIcons|FontAwesome|AntDesign|Feather/);
  assert.match(metro, /assetExts\.push\('woff2'\)/);
});
