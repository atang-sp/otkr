import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

// Exercise the actual source-rewrite program against isolated DEB822 files.
// A wrong distribution here can replace a host's package repositories.
const script = readFileSync(new URL('../scripts/ubuntu-android-docker.sh', import.meta.url), 'utf8');
const rewrite = script.split("<<'PY_APT_WRITE'\n")[1].split('\nPY_APT_WRITE')[0];
function runRewrite(suite, contents) {
  const directory = mkdtempSync(join(tmpdir(), 'otkr-apt-test-'));
  try {
    const file = join(directory, 'ubuntu.sources');
    writeFileSync(file, contents);
    const program = rewrite.replace("'/etc/apt/sources.list.d/ubuntu.sources'", JSON.stringify(file));
    const result = spawnSync('python3', ['-', 'https://mirror.invalid/ubuntu'], {
      input: program, encoding: 'utf8', env: { ...process.env, UBUNTU_ANDROID_SUITE: suite },
    });
    return { status: result.status, output: readFileSync(file, 'utf8'), error: result.stderr };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
function sources(suite) {
  return `# preserve comments\nTypes: deb deb-src\nURIs: http://archive.ubuntu.com/ubuntu\nSuites: ${suite} ${suite}-updates ${suite}-backports\nComponents: main universe\nArchitectures: amd64\nSigned-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg\n\nTypes: deb\nURIs: http://security.ubuntu.com/ubuntu\nSuites: ${suite}-security\nComponents: main universe\nSigned-By: /usr/share/keyrings/ubuntu-archive-keyring.gpg\n`;
}
describe('Android build host repository safety', () => {
  for (const suite of ['noble', 'resolute']) {
    test(`${suite} keeps suites, components, signatures and metadata`, () => {
      const original = sources(suite);
      const result = runRewrite(suite, original);
      expect(result.status).toBe(0);
      expect(result.output).toBe(original.replaceAll(/http:\/\/(archive|security)\.ubuntu\.com\/ubuntu/g, 'https://mirror.invalid/ubuntu'));
    });
  }
  test('mixed distribution sources fail before changing any file', () => {
    const original = sources('resolute') + '\nTypes: deb\nURIs: https://old.invalid/ubuntu\nSuites: noble\n';
    const result = runRewrite('resolute', original);
    expect(result.status).not.toBe(0);
    expect(result.output).toBe(original);
    expect(result.error).toContain('非 resolute');
  });
});

const apkVerification = script.split("<<'PY_VERIFY'\n")[1].split('\nPY_VERIFY')[0];
const certificateDigest = 'fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c';
const certificateDn = 'CN=Android Debug, OU=Android, O=Unknown, L=Unknown, ST=Unknown, C=US';
for (const label of ['Signer #1', 'V2 Signer:']) {
  test(`APK verifier accepts apksigner certificate labels: ${label}`, () => {
    const fixture = `${label} certificate DN: ${certificateDn}\n${label} certificate SHA-256 digest: ${certificateDigest}\n`;
    const result = spawnSync('python3', ['-c', `
import ast,json,re,sys
patterns={}
for node in ast.walk(ast.parse(sys.argv[1])):
    if isinstance(node,ast.Call) and isinstance(node.func,ast.Attribute) and node.func.attr=='search' and node.args and isinstance(node.args[0],ast.Constant):
        pattern=node.args[0].value
        if isinstance(pattern,str):
            for key,phrase in [('dn','certificate DN:'),('digest','certificate SHA-256 digest:')]:
                if phrase in pattern:patterns[key]=pattern
print(json.dumps({key:re.search(pattern,sys.argv[2],re.M).group(1) for key,pattern in patterns.items()}))
`, apkVerification, fixture], { encoding: 'utf8' });
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({ dn: certificateDn, digest: certificateDigest });
  });
}

test('debug signing classification requires one signer and matching certificates across schemes', () => {
  const result = spawnSync('python3', ['-c', `
import ast,json,re,sys
tree=ast.parse(sys.argv[1])
fn=next(node for node in tree.body if isinstance(node,ast.FunctionDef) and node.name=='is_debug_signature')
exec(compile(ast.Module(body=[fn],type_ignores=[]),'<verifier>','exec'))
d=sys.argv[2]
one='Number of signers: 1\\nV2 Signer: certificate SHA-256 digest: '+d+'\\n'
print(json.dumps([is_debug_signature(one,d), is_debug_signature(one.replace('signers: 1','signers: 2'),d), is_debug_signature(one.split('\\n',1)[1],d), is_debug_signature(one+'V3 Signer: certificate SHA-256 digest: '+('a'*64)+'\\n',d)]))
`, apkVerification, certificateDigest], { encoding: 'utf8' });
  expect(result.status).toBe(0);
  expect(JSON.parse(result.stdout)).toEqual([true, false, false, false]);
});
