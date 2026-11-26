const { getDefaultConfig } = require("expo/metro-config");

// Resolve NativeWind's Tailwind from the app, including hoisted installs.
const Module = require('module');
const originalRequire = Module.prototype.require;
const path = require('path');
const tailwindRoot = path.dirname(require.resolve('tailwindcss/package.json', { paths: [__dirname] }));
Module.prototype.require = function(request) {
  if (request === 'tailwindcss') {
    return originalRequire.call(this, tailwindRoot);
  }
  if (typeof request === 'string' && request.startsWith('tailwindcss/')) {
    return originalRequire.call(this, path.join(tailwindRoot, request.slice('tailwindcss/'.length)));
  }
  return originalRequire.call(this, request);
};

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
