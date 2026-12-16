const fs = require('fs');
const path = require('path');
const tailwindLink = path.resolve(__dirname, 'node_modules/tailwindcss');
const tailwindPackage = path.resolve(__dirname, '../node_modules/tailwindcss');
if (!fs.existsSync(tailwindLink) && fs.existsSync(tailwindPackage)) {
  fs.mkdirSync(path.dirname(tailwindLink), { recursive: true });
  fs.symlinkSync('../../node_modules/tailwindcss', tailwindLink, 'dir');
}
const file = path.resolve(__dirname, '../node_modules/nativewind/dist/metro/tailwind/v3/child.js');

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
const root = process.env.NATIVEWIND_INPUT ? path.dirname(process.env.NATIVEWIND_INPUT) : process.cwd();
const tailwindRoot = path.dirname(require.resolve('tailwindcss/package.json', { paths: [root] }));
Module.prototype.require = function(request) {
  if (request === 'tailwindcss') {
    return originalRequire.call(this, tailwindRoot);
  }
  if (typeof request === 'string' && request.startsWith('tailwindcss/')) {
    return originalRequire.call(this, path.join(tailwindRoot, request.slice('tailwindcss/'.length)));
  }
  return originalRequire.call(this, request);
};
` + content;

fs.writeFileSync(file, content);
