const fs = require('fs');
const path = require('path');
const file = path.resolve(__dirname, '../../node_modules/nativewind/dist/metro/tailwind/v3/child.js');

if (!fs.existsSync(file)) {
  console.log('child.js not found, skipping patch');
  process.exit(0);
}

let content = fs.readFileSync(file, 'utf8');

// Skip if already patched
if (content.includes('const originalRequire = Module.prototype.require;')) {
  process.exit(0);
}

content = `const Module = require('module');
const originalRequire = Module.prototype.require;
const path = require('path');
Module.prototype.require = function(request) {
  const root = process.env.NATIVEWIND_INPUT ? path.resolve(process.env.NATIVEWIND_INPUT, '..') : process.cwd();
  
  if (request === 'tailwindcss/package.json') {
    return originalRequire.call(this, path.resolve(root, 'node_modules/tailwindcss/package.json'));
  }
  if (request === 'tailwindcss') {
    return originalRequire.call(this, path.resolve(root, 'node_modules/tailwindcss'));
  }
  if (typeof request === 'string' && request.startsWith('tailwindcss/')) {
    return originalRequire.call(this, path.resolve(root, 'node_modules', request));
  }
  return originalRequire.call(this, request);
};
` + content;

fs.writeFileSync(file, content);
