const { getDefaultConfig } = require("expo/metro-config");

// --- MONOREPO HACK: Force NativeWind to use local tailwindcss v3 ---
const Module = require('module');
const originalRequire = Module.prototype.require;
const path = require('path');
Module.prototype.require = function(request) {
  
  if (request === 'tailwindcss/package.json') {
    return originalRequire.call(this, path.resolve(__dirname, 'node_modules/tailwindcss/package.json'));
  }
  if (request === 'tailwindcss') {
    return originalRequire.call(this, path.resolve(__dirname, 'node_modules/tailwindcss'));
  }
  if (typeof request === 'string' && request.startsWith('tailwindcss/')) {
    return originalRequire.call(this, path.resolve(__dirname, 'node_modules', request));
  }
  return originalRequire.call(this, request);
};
// -------------------------------------------------------------------

const { withNativeWind } = require("nativewind/metro");

const config = getDefaultConfig(__dirname);

// Monorepo: allow Metro to resolve packages from the workspace root
const workspaceRoot = path.resolve(__dirname, '..');
config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(__dirname, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

module.exports = withNativeWind(config, { input: "./global.css" });
