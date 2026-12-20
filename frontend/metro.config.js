const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// Expo inlines the Firebase target. Keep emulator transforms out of release builds.
const target = process.env.EXPO_PUBLIC_USE_EMULATORS === '1' ? 'emulator' : 'release';
config.cacheVersion = `${config.cacheVersion || ''}-rufree-${target}`;
const defaultResolveRequest = config.resolver.resolveRequest;
const firebaseAppCjs = path.join(__dirname, 'node_modules', '@firebase', 'app', 'dist', 'index.cjs.js');

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform !== 'web' && moduleName === '@firebase/app') {
    return {
      filePath: firebaseAppCjs,
      type: 'sourceFile'
    };
  }

  if (defaultResolveRequest) {
    return defaultResolveRequest(context, moduleName, platform);
  }

  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
