#!/usr/bin/env bash
# Build the latest master in an isolated worktree; keep the working copy intact.
set -Eeuo pipefail
repo="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cache="${OTKR_ANDROID_BUILD_CACHE:-$HOME/.cache/otkr-android-local}"
output="$repo/build/android"
abis="${ANDROID_ABIS:-arm64-v8a,x86_64}"
case "$abis" in
  arm64-v8a|x86_64|arm64-v8a,x86_64) ;;
  *) printf 'ANDROID_ABIS 仅支持 arm64-v8a、x86_64 或 arm64-v8a,x86_64。\n' >&2; exit 1 ;;
esac
export ANDROID_ABIS="$abis"
mkdir -p "$cache" "$output"
cache="$(realpath -e -- "$cache")"
resume=''
case "${1:-}" in
  '') [[ $# -eq 0 ]] || exit 1 ;;
  --resume) [[ $# -eq 2 ]] || { printf '用法：build-android-apk.sh --resume <构建目录>\n' >&2; exit 1; }; resume="$2" ;;
  *) printf '用法：build-android-apk.sh [--resume <构建目录>]\n' >&2; exit 1 ;;
esac
exec 9>"$cache/build.lock"
flock -n 9 || { printf '已有本地 APK 构建正在运行。\n' >&2; exit 1; }
command -v bun >/dev/null || { printf '请先安装 Bun 1.3.14。\n' >&2; exit 1; }
[[ "$(bun --version)" == 1.3.14 ]] || { printf '请使用仓库指定的 Bun 1.3.14。\n' >&2; exit 1; }
docker -H unix:///var/run/docker.sock info >/dev/null
git -C "$repo" fetch origin master
commit="$(git -C "$repo" rev-parse origin/master)"
# A native app cannot use relative /api URLs. Validate before creating a job.
EXPO_PUBLIC_API_URL="$(python3 - "$repo" <<'PY'
import json, os, subprocess, sys
from urllib.parse import urlsplit
profile = json.loads(subprocess.check_output(
    ['git', '-C', sys.argv[1], 'show', 'origin/master:mobile/eas.json'], text=True
))['build']['preview'].get('env', {})
value = os.environ.get('EXPO_PUBLIC_API_URL') or profile.get('EXPO_PUBLIC_API_URL', '')
url = urlsplit(value)
host = (url.hostname or '').lower()
if (url.scheme != 'https' or not host or url.username or url.password
        or any(ord(character) <= 32 for character in value)
        or url.query or url.fragment or url.path not in ('', '/')
        or host in ('localhost', '127.0.0.1', '::1')
        or host.endswith(('.invalid', '.example'))
        or any(marker in host for marker in ('placeholder', 'your_', 'your-'))):
    sys.exit('缺少有效的 EXPO_PUBLIC_API_URL。请设置应用实际使用的 HTTPS Web/API origin 后重新构建。')
try:
    url.port
except ValueError:
    sys.exit('EXPO_PUBLIC_API_URL 的端口无效。')
print(value.rstrip('/'))
PY
)"
export EXPO_PUBLIC_API_URL
if [[ -n "$resume" ]]; then
  run="$(realpath -e -- "$resume")"
  [[ "$run" == "$cache/"* && -d "$run/source" ]] || { printf '只能恢复本工具缓存目录内的构建。\n' >&2; exit 1; }
  [[ "$(git -C "$run/source" rev-parse HEAD)" == "$commit" ]] || { printf '构建源码与最新 master 不一致，请运行新构建。\n' >&2; exit 1; }
  git -C "$run/source" diff --quiet
  git -C "$run/source" diff --cached --quiet
  # Keep the previous attempt's evidence before replacing the worker and log.
  previous="$(mktemp -d "$run/previous-$(date +%Y%m%d-%H%M%S).XXXX")"
  for record in build.log build-info.json worker.sh; do
    if [[ -f "$run/$record" ]]; then cp -p -- "$run/$record" "$previous/$record"; fi
  done
else
  run="$(mktemp -d "$cache/$(date +%Y%m%d-%H%M%S)-${commit:0:8}.XXXX")"
  git -C "$repo" worktree add --detach "$run/source" "$commit"
fi
chmod 700 "$run"
printf '%s\n' "$run" >"$cache/latest-run"
python3 - "$run" "$commit" <<'PY'
import datetime, json, os, pathlib, sys
run = pathlib.Path(sys.argv[1])
source = run / 'source'
version = json.loads((source / 'mobile/app.json').read_text())['expo']['version']
env = json.loads((source / 'mobile/eas.json').read_text())['build']['preview'].get('env', {})
env['EXPO_PUBLIC_API_URL'] = os.environ['EXPO_PUBLIC_API_URL']
path = source / 'mobile/.env.local'
path.touch(mode=0o600)
path.write_text(''.join(f'{key}={value}\n' for key, value in env.items()))
(run / 'build-info.json').write_text(json.dumps({
    'status': 'running', 'source_commit': sys.argv[2], 'source_branch': 'master',
    'version': version, 'architecture': os.environ['ANDROID_ABIS'],
    'api_origin': env['EXPO_PUBLIC_API_URL'],
    'started_at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'log': str(run / 'build.log'),
    'previous_attempts': [str(path) for path in sorted(run.glob('previous-*')) if path.is_dir()],
}, indent=2) + '\n')
PY
finish() {
  result=$?
  trap - EXIT
  python3 - "$run/build-info.json" "$result" <<'PY'
import datetime, json, pathlib, sys
path = pathlib.Path(sys.argv[1])
data = json.loads(path.read_text())
data.update(status='succeeded' if sys.argv[2] == '0' else 'failed',
            exit_code=int(sys.argv[2]),
            finished_at=datetime.datetime.now(datetime.timezone.utc).isoformat())
path.write_text(json.dumps(data, indent=2) + '\n')
if sys.argv[2] == '0' and data.get('apk'):
    sidecar = pathlib.Path(data['apk']).with_suffix('.json')
    temporary = sidecar.with_suffix('.json.tmp')
    temporary.write_text(json.dumps(data, indent=2) + '\n')
    temporary.replace(sidecar)
PY
  if (( result != 0 )); then
    printf '构建失败。完整日志：%s/build.log\n' "$run" >&2
    tail -n 40 "$run/build.log" >&2
  fi
  exit "$result"
}
trap finish EXIT
printf '本地构建 master %s；日志：%s/build.log\n' "${commit:0:8}" "$run"
# Execute an immutable per-job copy so edits to the source script cannot alter
# a running Bash parser's file offset or change its cleanup instructions.
worker_temporary="$(mktemp "$run/.worker.XXXXXXXX")"
cp "$repo/scripts/ubuntu-android-docker.sh" "$worker_temporary"
chmod 400 "$worker_temporary"
mv -f "$worker_temporary" "$run/worker.sh"
PROJECT_DIR="$run/source" APP_DIR=mobile PACKAGE_MANAGER=bun ANDROID_ABIS="$abis" \
  ANDROID_CACHE_DIR="$cache/download-cache" \
  bash "$run/worker.sh" --build-only >"$run/build.log" 2>&1
python3 - "$run" "$output" <<'PY'
import hashlib, json, pathlib, shutil, sys, zipfile
run, output = map(pathlib.Path, sys.argv[1:])
metadata = run / 'build-info.json'
data = json.loads(metadata.read_text())
apks = list((run / 'source/mobile/android/app/build/outputs/apk').rglob('*.apk'))
if len(apks) != 1:
    sys.exit(f'预期一个 APK，实际找到 {len(apks)} 个。请查看构建目录。')
with zipfile.ZipFile(apks[0]) as archive:
    names = set(archive.namelist())
    if 'AndroidManifest.xml' not in names or not any(name.endswith('.dex') for name in names):
        sys.exit('APK 缺少 AndroidManifest.xml 或 DEX。')
verification = json.loads(pathlib.Path(str(apks[0]) + '.verification.json').read_text())
expected = json.loads((run / 'source/mobile/app.json').read_text())['expo']
if (verification['package_name'] != expected['android']['package'] or
        verification['version_name'] != expected['version'] or
        verification['version_code'] != expected['android'].get('versionCode', 1)):
    sys.exit('APK 包名或版本与源码 app.json 不一致。')
data.update(verification)
data['worker_sha256'] = hashlib.sha256((run / 'worker.sh').read_bytes()).hexdigest()
target = output / f"OTKr-{data['version']}-local-{data['source_commit'][:8]}.apk"
temporary = target.with_suffix('.apk.tmp')
shutil.copyfile(apks[0], temporary)
temporary.replace(target)
data.update(apk=str(target), apk_bytes=target.stat().st_size,
            apk_sha256=hashlib.sha256(target.read_bytes()).hexdigest())
for suffix in ('.signing.txt', '.badging.txt'):
    shutil.copyfile(str(apks[0]) + suffix, str(target) + suffix)
metadata.write_text(json.dumps(data, indent=2) + '\n')
print(f'APK：{target}')
print(f"SHA-256：{data['apk_sha256']}")
PY
git -C "$repo" worktree remove --force "$run/source"
