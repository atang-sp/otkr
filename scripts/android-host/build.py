#!/usr/bin/env python3
"""Host-only OTKr build. All mutable build state stays outside the checkout."""
import argparse
import base64
import datetime as dt
import fcntl
import hashlib
import json
import os
import platform
from pathlib import Path
import re
import secrets
import shutil
import stat
import struct
import subprocess
import sys
import time
from urllib.parse import urlsplit
import zipfile

REPO = Path(__file__).resolve().parents[2]
ENV = dict(os.environ, CI='1', EXPO_NO_DOTENV='1', EXPO_NO_TELEMETRY='1')
REDACT = []
LOG = None
INFO = {'status': 'running', 'started_at': dt.datetime.now(dt.timezone.utc).isoformat(), 'commands': []}


def sanitized(value):
    for secret in sorted(set(REDACT), key=len, reverse=True):
        if secret:
            value = value.replace(secret, '[REDACTED]')
    value = re.sub(r'eyJ[\w-]+\.[\w-]+\.[\w-]+', '[REDACTED_JWT]', value)
    return re.sub(r'(https?://)[^\s/@]+:[^\s/@]+@', r'\1[REDACTED]@', value)


def emit(value):
    value = sanitized(str(value))
    if LOG:
        LOG.write(value + '\n')
        LOG.flush()
    print(value, flush=True)


def run(args, cwd=None, capture=False):
    label = sanitized(' '.join(map(str, args)))
    record = {'command': label, 'cwd': str(cwd or REPO), 'started_at': dt.datetime.now(dt.timezone.utc).isoformat()}
    INFO['commands'].append(record)
    emit('$ ' + label)
    started = time.monotonic()
    process = subprocess.Popen(list(map(str, args)), cwd=cwd or REPO, env=ENV,
                               stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    lines = []
    for line in process.stdout:
        if capture:
            lines.append(line)
        emit(line.rstrip())
    code = process.wait()
    record.update(exit_code=code, seconds=round(time.monotonic() - started, 2))
    if code:
        raise RuntimeError(f'Command failed (exit {code}); see build.log')
    return ''.join(lines)


def git(*args):
    return subprocess.check_output(['git', '-C', str(REPO), *args])


def digest(path):
    h = hashlib.sha256()
    with open(path, 'rb') as stream:
        for data in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(data)
    return h.hexdigest()


def private_json(path):
    path = Path(path).expanduser().resolve()
    if not path.is_file() or path.stat().st_mode & 0o077:
        raise RuntimeError('Private configuration must be a mode-0600 file')
    return json.loads(path.read_text()), path


def origin(value):
    url = urlsplit(value)
    host = url.hostname or ''
    if (url.scheme != 'https' or not host or url.username or url.password or url.query or url.fragment
            or url.path not in ('', '/') or any(ord(c) <= 32 for c in value)
            or host in ('localhost', '127.0.0.1', '::1')
            or host.endswith(('.invalid', '.example'))
            or any(s in host for s in ('placeholder', 'your_', 'your-'))):
        raise RuntimeError('Configure a real HTTPS API/Supabase origin; see docs/android-host-build.md')
    url.port  # Validate port.
    return value.rstrip('/')


def snapshot(cache, job):
    commit = git('rev-parse', 'HEAD').decode().strip()
    names = sorted(set(git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split(b'\0')) - {b''})
    files = []
    for raw in names:
        name = os.fsdecode(raw)
        path = REPO / name
        if not path.exists() and not path.is_symlink():
            continue
        if path.is_symlink():
            raise RuntimeError('Source symlinks require review before host build: ' + name)
        files.append({'path': name, 'sha256': digest(path), 'mode': stat.S_IMODE(path.stat().st_mode)})
    manifest = json.dumps(files, sort_keys=True).encode()
    tree = hashlib.sha256(manifest).hexdigest()
    source = cache / 'sources' / tree
    source.mkdir(parents=True, exist_ok=True)
    # Always recopy the snapshot: prebuild may have modified its package files.
    for item in files:
        target = source / item['path']
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(REPO / item['path'], target)
        if digest(target) != item['sha256']:
            raise RuntimeError('Source changed while snapshotting; retry')
    (job / 'source-manifest.json').write_bytes(manifest + b'\n')
    patch = git('diff', '--binary', 'HEAD')
    # Patch is private; distributable evidence only includes its hash.
    (source.parent / (tree + '.patch')).write_bytes(patch)
    INFO.update(source_commit=commit, source_tree_sha256=tree,
                tracked_patch_sha256=hashlib.sha256(patch).hexdigest(),
                source_dirty=bool(git('status', '--porcelain').strip()), source_directory=str(source),
                source_policy='current tracked + non-ignored untracked files; no fetch')
    return source


def bun_binary(cache, version):
    current = shutil.which('bun')
    if current and subprocess.check_output([current, '--version'], text=True).strip() == version:
        return current
    prefix = cache / 'tools' / ('bun-' + version)
    if sys.platform != 'linux' or platform.machine() not in ('x86_64', 'aarch64'):
        raise RuntimeError('Install the pinned Bun yourself on this host platform')
    arch = 'x64' if platform.machine() == 'x86_64' else 'aarch64'
    package = '@oven/bun-linux-' + arch
    binary = prefix / 'node_modules' / package / 'bin/bun'
    if not binary.exists():
        run(['npm', 'install', '--prefix', prefix, '--no-audit', '--no-fund', package + '@' + version, '--ignore-scripts'])
    if subprocess.check_output([binary, '--version'], text=True).strip() != version:
        raise RuntimeError('Pinned Bun version unavailable')
    return str(binary)


def signing(config, cache):
    if config.get('credentialsPath'):
        credentials, credentials_path = private_json(config['credentialsPath'])
        entry = credentials['android']['keystore']
        entry['keystorePath'] = str((credentials_path.parent / entry['keystorePath']).resolve())
        if not Path(entry['keystorePath']).is_file():
            raise RuntimeError('Project keystore missing')
        kind = 'user-supplied OTKr credentials (compatibility must be checked against installed app)'
    else:
        folder = Path.home() / '.local/share/otkr/android-signing'
        folder.mkdir(parents=True, exist_ok=True, mode=0o700)
        path = folder / 'local-test.json'
        if path.exists():
            entry, _ = private_json(path)
        else:
            entry = {'keystorePath': str(folder / 'otkr-local-test.p12'), 'keyAlias': 'otkr-local-test',
                     'keystorePassword': secrets.token_urlsafe(32), 'keyPassword': ''}
            entry['keyPassword'] = entry['keystorePassword']
            if Path(entry['keystorePath']).exists():
                raise RuntimeError('Existing test keystore without credentials; refusing replacement')
            REDACT.extend([entry['keystorePassword']])
            ENV['OTKR_KEYSTORE_PASSWORD'] = entry['keystorePassword']
            run(['keytool', '-genkeypair', '-storetype', 'PKCS12', '-keystore', entry['keystorePath'],
                 '-alias', entry['keyAlias'], '-storepass:env', 'OTKR_KEYSTORE_PASSWORD',
                 '-keypass:env', 'OTKR_KEYSTORE_PASSWORD', '-keyalg', 'RSA', '-keysize', '3072',
                 '-validity', '10000', '-dname', 'CN=OTKr Local Test,OU=Local Validation'])
            Path(entry['keystorePath']).chmod(0o600)
            path.write_text(json.dumps(entry))
        kind = 'OTKr-specific local test key; NOT official release signing'
    REDACT.extend([entry['keystorePassword'], entry['keyPassword']])
    secure = cache / 'active-signing.json'
    secure.write_text(json.dumps(entry))
    ENV['OTKR_HOST_SIGNING_FILE'] = str(secure)
    INFO['signing_source'] = kind
    ENV['OTKR_KEYSTORE_PASSWORD'] = entry['keystorePassword']
    output = run(['keytool', '-list', '-v', '-keystore', entry['keystorePath'], '-alias', entry['keyAlias'],
                  '-storepass:env', 'OTKR_KEYSTORE_PASSWORD'], capture=True)
    expected = re.search(r'SHA256: ([A-Fa-f0-9:]+)', output)
    if not expected:
        raise RuntimeError('Cannot read signing certificate SHA256 (use English keytool locale)')
    INFO['expected_certificate_sha256'] = expected[1].replace(':', '').lower()


def verify(apk, sdk, app, abis, job):
    tools = sorted((sdk / 'build-tools').iterdir(), key=lambda p: tuple(map(int, p.name.split('.'))))[-1]
    with zipfile.ZipFile(apk) as archive:
        if archive.testzip():
            raise RuntimeError('APK ZIP CRC failed')
        names = archive.namelist()
        if not all(name in names for name in ['AndroidManifest.xml', 'resources.arsc', 'assets/index.android.bundle', 'classes.dex']):
            raise RuntimeError('APK missing required manifest/resources/JS/DEX')
        bundle = archive.read('assets/index.android.bundle')
        for key in ['EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY']:
            if ENV[key].encode() not in bundle:
                raise RuntimeError('Client configuration missing from embedded bundle: ' + key)
        libraries = [name for name in names if name.startswith('lib/') and name.endswith('.so')]
        actual_abis = sorted({name.split('/')[1] for name in libraries})
        for name in libraries:
            data = archive.read(name)
            if data[:6] != b'\x7fELF\x02\x01':
                raise RuntimeError('Expected a little-endian 64-bit native library: ' + name)
            machine = struct.unpack_from('<H', data, 18)[0]
            if machine != {'arm64-v8a': 183, 'x86_64': 62}[name.split('/')[1]]:
                raise RuntimeError('ELF machine differs from packaged ABI: ' + name)
            offset = struct.unpack_from('<Q', data, 32)[0]
            size, count = struct.unpack_from('<HH', data, 54)
            loads = [struct.unpack_from('<IIQQQQQQ', data, offset + i * size) for i in range(count)]
            loads = [header for header in loads if header[0] == 1]
            if not loads or any(h[7] < 16384 or (h[3] - h[2]) % 16384 for h in loads):
                raise RuntimeError('Native ELF LOAD segment fails 16KB alignment: ' + name)
        if actual_abis != sorted(abis.split(',')):
            raise RuntimeError('APK ABI mismatch')
    badging = run([tools / 'aapt', 'dump', 'badging', apk], capture=True)
    package = re.search(r"package: name='([^']+)' versionCode='([^']+)' versionName='([^']+)'", badging)
    expected = (app['android']['package'], str(app['android'].get('versionCode', 1)), app['version'])
    if not package or package.groups() != expected:
        raise RuntimeError('APK package/version differs from app.json')
    signature = run([tools / 'apksigner', 'verify', '--verbose', '--print-certs', apk], capture=True)
    certificate = re.search(
        r'(?:Signer #1 certificate SHA-256 digest|V2 Signer: certificate SHA-256 digest):\s*([a-fA-F0-9]+)',
        signature,
    )
    if not certificate or certificate[1].lower() != INFO['expected_certificate_sha256']:
        raise RuntimeError('APK certificate differs from selected project key')
    run([tools / 'zipalign', '-c', '-P', '16', '-v', '4', apk])
    target = job / f"OTKr-{app['version']}-host-local.apk"
    shutil.copy2(apk, target)
    INFO.update(apk=str(target), apk_bytes=target.stat().st_size, apk_sha256=digest(target),
                package=package[1], version_code=int(package[2]), version=package[3], abis=actual_abis,
                certificate_sha256=certificate[1].lower(),
                verification={'zip_crc': True, 'manifest_dex_resources_bundle': True, 'embedded_client_configuration': True,
                              'package_version_abis': True, 'signature_matches_selected_key': True, 'zipalign_16k': True,
                              'elf_load_16k': True, 'native_library_count': len(libraries)})
    (job / 'SHA256SUMS').write_text(f"{INFO['apk_sha256']}  {target.name}\n")


def main():
    global LOG
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--checks-only', action='store_true', help='Isolated frozen install + root/mobile lint and typecheck')
    parser.add_argument('--config', default=os.environ.get('OTKR_ANDROID_CONFIG', str(Path.home() / '.config/otkr/android-build.json')))
    args = parser.parse_args()
    os.umask(0o077)
    cache = Path(ENV.get('OTKR_ANDROID_BUILD_CACHE', str(Path.home() / '.cache/otkr-android-host'))).expanduser().resolve()
    cache.mkdir(parents=True, exist_ok=True)
    lock = open(cache / 'build.lock', 'w')
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        raise SystemExit('Another host build is running')
    output = REPO / 'build/android'
    output.mkdir(parents=True, exist_ok=True)
    job = output / (dt.datetime.now().strftime('%Y%m%d-%H%M%S') + '-' + secrets.token_hex(3))
    job.mkdir()
    LOG = open(job / 'build.log', 'w')
    emit('Host build evidence: ' + str(job))
    try:
        for tool in ['git', 'node', 'npm', 'java', 'keytool', 'bash']:
            if not shutil.which(tool):
                raise RuntimeError('Missing required tool: ' + tool)
        source = snapshot(cache, job)
        preview = json.loads((source / 'mobile/eas.json').read_text())['build']['preview']
        config = {}
        if Path(args.config).expanduser().exists():
            config, _ = private_json(args.config)
        if config.get('nodeBin'):
            ENV['PATH'] = str(Path(config['nodeBin']).expanduser()) + os.pathsep + ENV['PATH']
        ENV['JAVA_TOOL_OPTIONS'] = (config.get('javaToolOptions', ENV.get('JAVA_TOOL_OPTIONS', ''))
                                    + ' -Duser.language=en -Duser.country=US')
        public = dict(preview.get('env', {}))
        public.update(config.get('env', {}))
        if config.get('apiOrigin'):
            public['EXPO_PUBLIC_API_URL'] = config['apiOrigin']
        for key in ['EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_ANON_KEY']:
            if ENV.get(key):
                public[key] = ENV[key]
        REDACT.append(public.get('EXPO_PUBLIC_SUPABASE_ANON_KEY', ''))
        if not args.checks_only:
            for key in ['EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_SUPABASE_URL']:
                public[key] = origin(public.get(key, ''))
            key = public.get('EXPO_PUBLIC_SUPABASE_ANON_KEY', '')
            if key.startswith('sb_secret_') or not key:
                raise RuntimeError('A public Supabase anon key is required; service credentials forbidden')
            if key.count('.') == 2:
                payload = json.loads(base64.urlsafe_b64decode(key.split('.')[1] + '==='))
                if payload.get('role') != 'anon':
                    raise RuntimeError('Supabase client key must have anon role')
                ref = urlsplit(public['EXPO_PUBLIC_SUPABASE_URL']).hostname.split('.')[0]
                if payload.get('ref') and payload['ref'] != ref:
                    raise RuntimeError('Supabase URL/key project mismatch')
            INFO.update(api_origin=public['EXPO_PUBLIC_API_URL'], supabase_origin=public['EXPO_PUBLIC_SUPABASE_URL'])
            sdk = Path(ENV.get('ANDROID_HOME', ''))
            if not sdk.is_absolute() or not (sdk / 'platform-tools').is_dir() or not ENV.get('JAVA_HOME'):
                raise RuntimeError('Load host SDK/JDK via OTKR_ANDROID_ENV or explicit JAVA_HOME/ANDROID_HOME')
        # Only explicit public client settings enter the native build.
        ENV.update({k: v for k, v in public.items() if k.startswith('EXPO_PUBLIC_')})
        bun = bun_binary(cache, preview['bun'])
        ENV['PATH'] = str(Path(bun).resolve().parent) + os.pathsep + ENV['PATH']
        INFO['tools'] = {}
        for name, command in [('bun', [bun, '--version']), ('node', ['node', '--version']), ('jdk', ['java', '-version'])]:
            INFO['tools'][name] = run(command, capture=True).strip()
        run([bun, 'install', '--frozen-lockfile'], source)
        mobile = source / 'mobile'
        tailwind_link = mobile / 'node_modules/tailwindcss'
        if not tailwind_link.exists() and (source / 'node_modules/tailwindcss').exists():
            tailwind_link.parent.mkdir(parents=True, exist_ok=True)
            tailwind_link.symlink_to('../../node_modules/tailwindcss')
        run([bun, 'x', '--no-install', 'next', 'typegen'], source)
        run([bun, 'run', 'lint'], source)
        run([bun, 'run', 'typecheck'], source)
        run([bun, 'run', 'lint'], mobile)
        run([bun, 'x', '--no-install', 'tsc', '--noEmit'], mobile)
        INFO['checks'] = 'root lint/typecheck + mobile lint/typecheck passed'
        if args.checks_only:
            INFO['mode'] = 'checks-only (no APK)'
            return
        sdk = Path(ENV.get('ANDROID_HOME', ''))
        if not sdk.is_absolute() or not (sdk / 'platform-tools').is_dir() or not ENV.get('JAVA_HOME'):
            raise RuntimeError('Load host SDK/JDK via OTKR_ANDROID_ENV or explicit JAVA_HOME/ANDROID_HOME')
        abis = ENV.get('ANDROID_ABIS', 'arm64-v8a,x86_64')
        if abis not in ('arm64-v8a', 'x86_64', 'arm64-v8a,x86_64'):
            raise RuntimeError('ANDROID_ABIS must be arm64-v8a, x86_64, or arm64-v8a,x86_64')
        INFO.update(android_sdk=str(sdk), requested_abis=abis)
        signing(config, cache)
        ENV['NODE_ENV'] = 'production'
        run([bun, 'x', '--no-install', 'expo', 'prebuild', '--platform', 'android', '--no-install',
             '--skip-dependency-update', 'react-native,react'], mobile)
        ENV['OTKR_HOST_TOOL_INFO'] = str(job / 'android-tools.json')
        app = json.loads((mobile / 'app.json').read_text())['expo']
        android = mobile / 'android'
        run(['bash', './gradlew', ':app:assembleRelease', '--no-daemon', '--console=plain', '--build-cache',
             '--max-workers=' + ENV.get('GRADLE_WORKERS', '4'),
             '-Dorg.gradle.jvmargs=-Xmx6g -XX:MaxMetaspaceSize=1g', '-PreactNativeArchitectures=' + abis,
             '--init-script', source / 'scripts/android-host/signing.gradle'], android)
        INFO['tools']['android'] = json.loads((job / 'android-tools.json').read_text())
        apks = list((android / 'app/build/outputs/apk/release').glob('*.apk'))
        if len(apks) != 1:
            raise RuntimeError('Expected exactly one release APK')
        verify(apks[0], sdk, app, abis, job)
        INFO['device_validation'] = 'NOT_EXECUTED: install/launch requires an available authorized device; see manual steps'
    except BaseException as error:
        INFO.update(status='failed', exit_code=130 if isinstance(error, KeyboardInterrupt) else 1, error=sanitized(str(error)))
        emit('FAILED: ' + sanitized(str(error)))
    finally:
        INFO.setdefault('exit_code', 0)
        if INFO['status'] == 'running':
            INFO['status'] = 'succeeded'
        INFO['finished_at'] = dt.datetime.now(dt.timezone.utc).isoformat()
        (job / 'build-info.json').write_text(sanitized(json.dumps(INFO, indent=2)) + '\n')
        emit('Result: ' + INFO['status'] + '; ' + str(job / 'build-info.json'))
        LOG.close()
    if INFO['exit_code']:
        raise SystemExit(INFO['exit_code'])


if __name__ == '__main__':
    main()
