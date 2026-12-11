const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
if (!config.resolver.assetExts.includes('woff2')) {
  config.resolver.assetExts.push('woff2');
}

// Preserve the existing named import API without loading every icon family.
// The app currently uses Ionicons only; other icon families are not bundled.
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === '@expo/vector-icons') {
    return context.resolveRequest(context, path.join(__dirname, 'utils', 'vectorIcons.ts'), platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
