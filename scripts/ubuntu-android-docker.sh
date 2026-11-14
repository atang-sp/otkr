#!/usr/bin/env bash
# Ubuntu 24.04/26.04: domestic APT/Docker mirrors + optional HTTP proxy + Expo APK.
set -Eeuo pipefail

die() { printf '错误：%s\n' "$*" >&2; exit 1; }
mode="${1:---all}"
case "$mode" in
  --all|--setup-only|--build-only) ;;
  --help|-h)
    cat <<'HELP'
用法：sudo --preserve-env=HTTP_PROXY,HTTPS_PROXY,NO_PROXY,APP_DIR bash scripts/ubuntu-android-docker.sh [--all|--setup-only|--build-only]
默认 --all：配置系统后构建 APK。--setup-only 仅配置；--build-only 仅构建。
在项目根目录运行。APP_DIR 默认为 .；monorepo 可设置 APP_DIR=mobile。
可选：APT_MIRROR=https://mirrors.aliyun.com/ubuntu
      DOCKER_MIRRORS=https://docker.m.daocloud.io,https://你的加速器
      ANDROID_IMAGE=reactnativecommunity/react-native-android:v21.0
      NPM_REGISTRY=https://registry.npmmirror.com
      PACKAGE_MANAGER=bun（默认为 npm；Bun 模式使用本机 bun 二进制）
      ANDROID_ABIS=arm64-v8a（可选；未设置时使用项目默认架构）
详见 docs/ubuntu-android-docker.md。脚本会备份系统配置并重启 Docker。
HELP
    exit 0 ;;
  *) die "未知参数：$mode（使用 --help 查看用法）" ;;
esac
[[ $# -le 1 ]] || die '只接受一个模式参数；其余选项通过环境变量传入。'

# Export affects this process and its children, never the calling shell.
export HTTP_PROXY="${HTTP_PROXY:-${http_proxy:-}}"
export HTTPS_PROXY="${HTTPS_PROXY:-${https_proxy:-$HTTP_PROXY}}"
domestic_no_proxy='localhost,127.0.0.1,::1,mirrors.aliyun.com,mirrors.tuna.tsinghua.edu.cn,mirrors.ustc.edu.cn,docker.m.daocloud.io,m.daocloud.io,mirror.ccs.tencentyun.com'
export NO_PROXY="${NO_PROXY:-${no_proxy:-$domestic_no_proxy}}"
export http_proxy="$HTTP_PROXY" https_proxy="$HTTPS_PROXY" no_proxy="$NO_PROXY"
export APT_MIRROR="${APT_MIRROR:-}" DOCKER_MIRRORS="${DOCKER_MIRRORS:-https://docker.m.daocloud.io}"

if [[ "$mode" != --setup-only ]]; then
  project_dir="$(realpath -e -- "${PROJECT_DIR:-$PWD}")"
  app_path="$(realpath -e -- "$project_dir/${APP_DIR:-.}")"
  [[ "$app_path" == "$project_dir" || "$app_path" == "$project_dir/"* ]] || die 'APP_DIR 必须位于项目目录内。'
  [[ -f "$project_dir/package.json" && -f "$app_path/package.json" ]] || die '项目根目录和 APP_DIR 都必须含 package.json。'
  app_relative="$(realpath --relative-to="$project_dir" -- "$app_path")"
fi

setup() (
  [[ $EUID -eq 0 ]] || die '配置系统需要 sudo；也可先 --setup-only，再以普通用户 --build-only。'
  # shellcheck disable=SC1091
  source /etc/os-release
  [[ "$ID" == ubuntu ]] || die '本脚本的系统配置仅支持 Ubuntu。'
  case "$VERSION_ID:${VERSION_CODENAME:-}" in
    24.04:noble|26.04:resolute) ;;
    *) die '本脚本的系统配置仅支持 Ubuntu 24.04 (noble) / 26.04 (resolute)。' ;;
  esac
  export UBUNTU_ANDROID_SUITE="$VERSION_CODENAME"
  command -v python3 >/dev/null || die '请先安装 python3。'
  [[ -f /etc/apt/sources.list.d/ubuntu.sources ]] || die '缺少 DEB822 ubuntu.sources。'
  [[ -f /usr/share/keyrings/ubuntu-archive-keyring.gpg ]] || die '缺少 Ubuntu 官方签名密钥环。'
  [[ -z "${DOCKER_HOST:-}" ]] || die '请取消 DOCKER_HOST；本脚本只配置本机 Docker。'

  backup="$(mktemp -d /var/backups/ubuntu-android.XXXXXXXX)"
  chmod 700 "$backup"
  cp -a /etc/apt/sources.list.d/ubuntu.sources "$backup/ubuntu.sources"
  if [[ -e /etc/docker/daemon.json ]]; then
    cp -a /etc/docker/daemon.json "$backup/daemon.json"
  fi
  docker_changed=0
  rollback() {
    result=$?
    trap - EXIT
    if (( result != 0 )); then
      cp -a "$backup/ubuntu.sources" /etc/apt/sources.list.d/ubuntu.sources
      if (( docker_changed )); then
        if [[ -e "$backup/daemon.json" ]]; then
          cp -a "$backup/daemon.json" /etc/docker/daemon.json
        else
          rm -f /etc/docker/daemon.json
        fi
        systemctl restart docker >/dev/null 2>&1 || printf '旧 Docker 配置已恢复，但服务仍未启动，请检查 systemctl status docker。\n' >&2
      fi
      printf '配置失败，已恢复备份的配置文件。备份：%s（安装的软件包会保留）\n' "$backup" >&2
    fi
    exit "$result"
  }
  trap rollback EXIT

  printf '备份：%s\n正在实测 APT 候选源（国内源直连）……\n' "$backup"
  apt_url="$(python3 - "$(dpkg --print-architecture)" <<'PY_APT_SELECT'
import concurrent.futures, os, sys, time, urllib.request
arch = sys.argv[1]
suite = os.environ['UBUNTU_ANDROID_SUITE']
repo = 'ubuntu' if arch in ('amd64', 'i386') else 'ubuntu-ports'
candidates = [os.environ['APT_MIRROR'].rstrip('/')] if os.environ['APT_MIRROR'] else [
    f'https://mirrors.aliyun.com/{repo}',
    f'https://mirrors.tuna.tsinghua.edu.cn/{repo}',
    f'https://mirrors.ustc.edu.cn/{repo}',
]

def measure(base):
    if not base.startswith('https://'):
        return None
    # Bypass the foreign-network proxy when benchmarking domestic mirrors.
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    start = time.monotonic()
    try:
        for distribution in (suite, suite + '-security'):
            with opener.open(f'{base}/dists/{distribution}/InRelease', timeout=8) as response:
                if not response.read(64).startswith(b'-----BEGIN PGP SIGNED MESSAGE-----'):
                    return None
        request = urllib.request.Request(
            f'{base}/dists/{suite}/main/binary-{arch}/Packages.xz',
            headers={'Range': 'bytes=0-1048575'})
        with opener.open(request, timeout=8) as response:
            data = response.read(1048576)
        if len(data) < 1024 or not data.startswith(b'\xfd7zXZ\x00'):
            return None
        elapsed = time.monotonic() - start
        print(f'{base}: {len(data) / elapsed / 1024:.0f} KiB/s（含连接和元数据耗时）', file=sys.stderr)
        return elapsed / len(data), base
    except Exception:
        print(f'{base}: 不可用或超时', file=sys.stderr)
        return None

with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
    results = [result for result in pool.map(measure, candidates) if result]
if not results:
    sys.exit('没有可用 APT 候选源，请检查网络，或设置 APT_MIRROR。')
print(min(results)[1])
PY_APT_SELECT
  )"
  printf '选择 APT 源：%s\n' "$apt_url"
  python3 - "$apt_url" <<'PY_APT_WRITE'
import os, pathlib, re, sys
suite = os.environ['UBUNTU_ANDROID_SUITE']
path = pathlib.Path('/etc/apt/sources.list.d/ubuntu.sources')
parts = re.split(r'(\n[ \t]*\n)', path.read_text())
count = 0
for i in range(0, len(parts), 2):
    stanza = parts[i]
    suites = re.search(r'^Suites:[ \t]*(.*(?:\n[ \t]+[^\n]*)*)', stanza, re.M)
    if not suites:
        continue
    if not all(re.fullmatch(re.escape(suite) + r'(?:-(updates|security|backports|proposed))?', s) for s in suites[1].split()):
        sys.exit(f'ubuntu.sources 含非 {suite} 条目，停止修改。')
    stanza, replaced = re.subn(r'^URIs:[^\n]*(?:\n[ \t]+[^\n]*)*',
                              'URIs: ' + sys.argv[1], stanza, flags=re.M)
    if replaced != 1:
        sys.exit('每个 Ubuntu 条目必须恰有一个 URIs 字段。')
    parts[i] = stanza
    count += replaced
if not count:
    sys.exit('没有可修改的 Ubuntu 条目。')
# Preserve Suites, Components, Signed-By, Architectures, comments and deb-src.
path.write_text(''.join(parts))
PY_APT_WRITE

  apt_host="${apt_url#https://}"
  apt_host="${apt_host%%/*}"
  apt_options=(-o APT::Update::Error-Mode=any -o Acquire::Retries=2
    -o Acquire::http::Timeout=20 -o Acquire::https::Timeout=20
    -o "Acquire::http::Proxy::$apt_host=DIRECT"
    -o "Acquire::https::Proxy::$apt_host=DIRECT")
  apt-get "${apt_options[@]}" update
  if ! command -v dockerd >/dev/null; then
    # Use Ubuntu's package; don't replace an existing Docker CE installation.
    DEBIAN_FRONTEND=noninteractive apt-get "${apt_options[@]}" install -y docker.io ca-certificates
  fi
  systemctl cat docker >/dev/null || die '缺少 docker systemd 服务；不支持 Snap/Rootless/Docker Desktop。'
  mkdir -p /etc/docker
  python3 - /etc/docker/daemon.json "$backup/daemon.new.json" <<'PY_DOCKER'
import json, os, pathlib, sys, urllib.parse
source, target = map(pathlib.Path, sys.argv[1:])
config = json.loads(source.read_text()) if source.exists() else {}
if not isinstance(config, dict):
    sys.exit('daemon.json 必须是 JSON 对象。')
mirrors = [s.strip().rstrip('/') for s in os.environ['DOCKER_MIRRORS'].split(',') if s.strip()]
if not mirrors or any(not s.startswith('https://') for s in mirrors):
    sys.exit('DOCKER_MIRRORS 必须是逗号分隔的 HTTPS Docker Hub 加速器地址。')
previous = config.get('registry-mirrors', [])
if not isinstance(previous, list):
    sys.exit('原 registry-mirrors 不是数组。')
config['registry-mirrors'] = list(dict.fromkeys(mirrors + previous))
if os.environ['HTTP_PROXY'] or os.environ['HTTPS_PROXY']:
    for name in ('HTTP_PROXY', 'HTTPS_PROXY'):
        value = os.environ[name]
        if value:
            parsed = urllib.parse.urlsplit(value)
            if parsed.scheme != 'http' or not parsed.hostname:
                sys.exit(f'{name} 必须使用 http://host:port 格式的 HTTP CONNECT 代理。')
    config['proxies'] = {
        'http-proxy': os.environ['HTTP_PROXY'],
        'https-proxy': os.environ['HTTPS_PROXY'],
        'no-proxy': os.environ['NO_PROXY'],
    }
target.write_text(json.dumps(config, indent=2) + '\n')
target.chmod(0o600)
PY_DOCKER
  # Validate before touching live daemon config. Proxy keys require Engine >=23.
  if ! dockerd --validate --config-file "$backup/daemon.new.json" >"$backup/validate.log" 2>&1; then
    die "Docker 配置校验失败；代理 JSON 配置需要 Engine 23+。诊断保存在 $backup/validate.log"
  fi
  docker_changed=1
  install -m 600 "$backup/daemon.new.json" /etc/docker/daemon.json
  systemctl daemon-reload
  systemctl restart docker
  systemctl is-active --quiet docker
  docker -H unix:///var/run/docker.sock info --format '已加载 Docker 镜像源：{{json .RegistryConfig.Mirrors}}'
  printf '系统配置完成。备份：%s\n' "$backup"
)

build() {
  command -v docker >/dev/null || die '请先 --setup-only 安装并配置 Docker。'
  package_manager="${PACKAGE_MANAGER:-npm}"
  extra_mounts=()
  case "$package_manager" in
    npm) ;;
    bun)
      bun_binary="${BUN_BINARY:-$(command -v bun || true)}"
      [[ -n "$bun_binary" && -x "$bun_binary" ]] || die 'Bun 模式需要本机 bun；sudo 时可设置 BUN_BINARY 为绝对路径。'
      bun_binary="$(realpath -e -- "$bun_binary")"
      extra_mounts+=(--volume "$bun_binary:/usr/local/bin/bun:ro") ;;
    *) die 'PACKAGE_MANAGER 仅支持 npm 或 bun。' ;;
  esac
  if [[ -n "${ANDROID_CACHE_DIR:-}" ]]; then
    host_cache="$(realpath -m -- "$ANDROID_CACHE_DIR")"
    if [[ $EUID -eq 0 ]]; then
      install -d -m 755 -o "${SUDO_UID:-0}" -g "${SUDO_GID:-0}" "$host_cache"
    else
      mkdir -p "$host_cache"
    fi
    extra_mounts+=(--volume "$host_cache:/workspace/.android-docker-cache")
  fi
  image="${ANDROID_IMAGE:-reactnativecommunity/react-native-android:v21.0}"
  docker -H unix:///var/run/docker.sock info >/dev/null 2>&1 || die '无法访问本机 Docker；请使用 sudo 或已有 Docker 权限的账号。'
  printf '拉取构建镜像：%s\n' "$image"
  if ! docker -H unix:///var/run/docker.sock pull "$image"; then
    die '镜像拉取失败：检查 Docker daemon 代理或更换 DOCKER_MIRRORS。DaoCloud 可能限流或不收录此镜像。'
  fi
  image_id="$(docker -H unix:///var/run/docker.sock image inspect --format '{{.Id}}' "$image")"
  sdk_volume="otkr-android-sdk-${image_id:7:12}"
  # Host networking on Ubuntu lets containers reach a localhost HTTP proxy.
  # Use the invoking user's UID so host source, caches and APK aren't root-owned.
  docker -H unix:///var/run/docker.sock run --rm --init --interactive --network host \
    --cpus="${DOCKER_CPUS:-6}" \
    --user "${SUDO_UID:-$(id -u)}:${SUDO_GID:-$(id -g)}" \
    --volume "$project_dir:/workspace" --workdir /workspace \
    --volume "$sdk_volume:/opt/android" \
    "${extra_mounts[@]}" \
    --env CI=1 --env APP_DIR="$app_relative" \
    --env ANDROID_BUILD_IMAGE_ID="$image_id" --env ANDROID_BUILD_IMAGE="$image" \
    --env HTTP_PROXY --env HTTPS_PROXY --env NO_PROXY \
    --env http_proxy --env https_proxy --env no_proxy \
    --env NPM_REGISTRY="${NPM_REGISTRY:-https://registry.npmmirror.com}" \
    --env PACKAGE_MANAGER="$package_manager" \
    --env ANDROID_ABIS="${ANDROID_ABIS:-}" \
    --env GRADLE_WORKERS="${GRADLE_WORKERS:-4}" \
    --env CMAKE_BUILD_PARALLEL_LEVEL="${CMAKE_BUILD_PARALLEL_LEVEL:-4}" \
    --env JAVA_TOOL_OPTIONS='-Duser.home=/tmp/android-build-home -Dsun.net.client.defaultConnectTimeout=15000 -Dsun.net.client.defaultReadTimeout=60000' \
    --entrypoint bash "$image" -se <<'CONTAINER'
set -Eeuo pipefail
mkdir -p /tmp/android-build-home /workspace/.android-docker-cache/{npm,bun,gradle}
export HOME=/tmp/android-build-home
export GRADLE_USER_HOME=/workspace/.android-docker-cache/gradle
export npm_config_cache=/workspace/.android-docker-cache/npm
export npm_config_registry="$NPM_REGISTRY"
export BUN_INSTALL_CACHE_DIR=/workspace/.android-docker-cache/bun
export CMAKE_BUILD_PARALLEL_LEVEL="${CMAKE_BUILD_PARALLEL_LEVEL:-4}"
export MAKEFLAGS="-j${CMAKE_BUILD_PARALLEL_LEVEL:-4}"
printf 'Build image: %s (%s)\n' "$ANDROID_BUILD_IMAGE" "$ANDROID_BUILD_IMAGE_ID"
java -version
node --version
if [[ "$PACKAGE_MANAGER" == bun ]]; then bun --version; fi
# Create Java properties without printing credentials. HTTP_PROXY alone does
# not configure Java/Gradle. Keep properties outside source and clear on exit.
proxy_properties="$GRADLE_USER_HOME/gradle.properties"
trap 'rm -f "$proxy_properties"' EXIT
python3 - "$proxy_properties" <<'PY_GRADLE'
import os, pathlib, sys, urllib.parse
def escape(value):
    return str(value).replace('\\', '\\\\').replace('\n', '\\n').replace('\r', '\\r').replace(' ', '\\ ').replace('=', '\\=').replace(':', '\\:')
properties = {}
for protocol, variable in [('http', 'HTTP_PROXY'), ('https', 'HTTPS_PROXY')]:
    value = os.environ.get(variable)
    if not value:
        continue
    proxy = urllib.parse.urlsplit(value)
    if proxy.scheme != 'http' or not proxy.hostname:
        sys.exit(f'{variable} 仅支持 http:// 格式的 HTTP CONNECT 代理。')
    properties[f'systemProp.{protocol}.proxyHost'] = proxy.hostname
    properties[f'systemProp.{protocol}.proxyPort'] = proxy.port or 80
    for attribute, suffix in [('username', 'proxyUser'), ('password', 'proxyPassword')]:
        credential = getattr(proxy, attribute)
        if credential is not None:
            properties[f'systemProp.{protocol}.{suffix}'] = urllib.parse.unquote(credential)
# Java expects | separators and wildcard hosts, not NO_PROXY's CIDR syntax.
hosts = ['localhost', '127.*', '[::1]']
for host in os.environ.get('NO_PROXY', '').split(','):
    host = host.strip()
    if not host or '/' in host or ':' in host:
        continue
    if host.startswith('.'):
        hosts.extend([host[1:], '*' + host])
    else:
        hosts.append(host)
properties['systemProp.http.nonProxyHosts'] = '|'.join(dict.fromkeys(hosts))
path = pathlib.Path(sys.argv[1])
path.touch(mode=0o600)
path.chmod(0o600)
path.write_text(''.join(f'{key}={escape(value)}\n' for key, value in properties.items()))
PY_GRADLE

if [[ "$PACKAGE_MANAGER" == bun ]]; then
  bun install --frozen-lockfile
else
  npm install --no-audit --no-fund
fi
export NODE_ENV=production
cd "/workspace/$APP_DIR"
# CI disables interaction. --no-install avoids a second package-manager run;
# keep dependency versions aligned with the npm install above.
if [[ "$PACKAGE_MANAGER" == bun ]]; then
  bun x --no-install expo prebuild --platform android --no-install --skip-dependency-update react-native,react
else
  npx --no-install expo prebuild --platform android --no-install --skip-dependency-update react-native,react
fi
cd android
# Avoid using a host-machine SDK path from a pre-existing local.properties.
sdk_properties="$(mktemp)"
had_sdk_properties=0
if [[ -f local.properties ]]; then
  cp local.properties "$sdk_properties"
  had_sdk_properties=1
fi
cleanup() {
  if (( had_sdk_properties )); then cp "$sdk_properties" local.properties; else rm -f local.properties; fi
  rm -f "$sdk_properties" "$proxy_properties"
}
trap cleanup EXIT
printf 'sdk.dir=%s\n' "$ANDROID_HOME" >local.properties
gradle_options=(--no-daemon --console=plain --build-cache "--max-workers=$GRADLE_WORKERS"
  '-Dorg.gradle.jvmargs=-Xmx4g -XX:MaxMetaspaceSize=1g')
if [[ -n "$ANDROID_ABIS" ]]; then
  gradle_options+=("-PreactNativeArchitectures=$ANDROID_ABIS")
fi
bash ./gradlew assembleRelease "${gradle_options[@]}"
shopt -s nullglob globstar
apks=(app/build/outputs/apk/**/release/*.apk)
(( ${#apks[@]} )) || { printf 'Gradle 完成但未找到 release APK。\n' >&2; exit 1; }
signers=("$ANDROID_HOME"/build-tools/*/apksigner)
(( ${#signers[@]} )) || { printf '找不到 apksigner，无法验收 APK 签名。\n' >&2; exit 1; }
signer="${signers[${#signers[@]}-1]}"
for apk in "${apks[@]}"; do
  "$(dirname "$signer")/zipalign" -c -P 16 4 "$apk"
  "$signer" verify --verbose --print-certs "$apk" | tee "$apk.signing.txt"
  "$(dirname "$signer")/aapt" dump badging "$apk" >"$apk.badging.txt"
  python3 - "$apk" <<'PY_VERIFY'
import hashlib, json, os, pathlib, re, sys, zipfile
apk = pathlib.Path(sys.argv[1])
badging = pathlib.Path(str(apk) + '.badging.txt').read_text()
signing = pathlib.Path(str(apk) + '.signing.txt').read_text()
package = re.search(r"^package: name='([^']+)' versionCode='([^']+)' versionName='([^']+)'", badging, re.M)
if not package:
    sys.exit('无法从 APK 读取包名和版本。')
with zipfile.ZipFile(apk) as archive:
    libraries = [name for name in archive.namelist() if name.startswith('lib/') and name.endswith('.so')]
    abis = sorted({name.split('/')[1] for name in libraries})
    machines = {'arm64-v8a': 183, 'x86_64': 62, 'armeabi-v7a': 40, 'x86': 3}
    for name in libraries:
        with archive.open(name) as library:
            header = library.read(20)
        abi = name.split('/')[1]
        if (len(header) != 20 or header[:4] != b'\x7fELF' or header[5] not in (1, 2)
                or int.from_bytes(header[18:20], 'little' if header[5] == 1 else 'big') != machines.get(abi)):
            sys.exit(f'原生库 ELF 架构与 APK 目录不一致：{name}')
expected = sorted(filter(None, os.environ.get('ANDROID_ABIS', '').split(',')))
if expected and abis != expected:
    sys.exit(f'APK 架构不匹配：{abis} != {expected}')
certificate = re.search(r'^(?:Signer #1|V\d(?:\.\d+)? Signer):? certificate SHA-256 digest: (.+)$', signing, re.M)
if not certificate:
    sys.exit('无法读取 APK 签名证书摘要。')
def is_debug_signature(signing_output, debug_digest):
    count = re.search(r'^Number of signers: (\d+)\s*$', signing_output, re.M)
    digests = re.findall(r'^(?:Signer #\d+|V\d(?:\.\d+)? Signer):? certificate SHA-256 digest: (.+)$', signing_output, re.M)
    normalize = lambda value: value.strip().replace(':', '').lower()
    return bool(count and int(count[1]) == 1 and digests and
                all(normalize(value) == normalize(debug_digest) for value in digests))
info = {
    'package_name': package[1], 'version_code': int(package[2]), 'version_name': package[3],
    'abis': abis, 'native_elf_architectures_verified': True,
    'zip_alignment_16k_verified': True, 'signature_verified': True,
    'signer_certificate_sha256': certificate[1],
    'signer_certificate_dn': re.search(r'^(?:Signer #1|V\d(?:\.\d+)? Signer):? certificate DN: (.+)$', signing, re.M)[1],
    'image': os.environ['ANDROID_BUILD_IMAGE'], 'image_id': os.environ['ANDROID_BUILD_IMAGE_ID'],
    'apk_sha256': hashlib.sha256(apk.read_bytes()).hexdigest(),
}
# Compare with the public Android debug key generated by Expo; never infer
# release signing merely from a certificate's self-declared subject name.
import subprocess
result = subprocess.run(['keytool', '-exportcert', '-keystore', 'app/debug.keystore',
                         '-alias', 'androiddebugkey', '-storepass', 'android'], capture_output=True)
info['signing_type'] = ('debug/test' if result.returncode == 0 and
    is_debug_signature(signing, hashlib.sha256(result.stdout).hexdigest()) else 'custom or unknown (verify signing provenance separately)')
pathlib.Path(str(apk) + '.verification.json').write_text(json.dumps(info, indent=2) + '\n')
print(json.dumps(info, indent=2))
PY_VERIFY
done
printf 'APK 已保存在宿主机项目目录：\n'
printf '  %s\n' "${apks[@]}"
CONTAINER
  printf '宿主机 APK 目录：%s/android/app/build/outputs/apk/\n' "$app_path"
}

if [[ "$mode" != --build-only ]]; then
  setup
fi
if [[ "$mode" != --setup-only ]]; then
  build
fi
