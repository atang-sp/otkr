#!/usr/bin/env bash
# Keep the existing entry point while using the isolated Docker APK builder.
set -Eeuo pipefail
exec bash "$(dirname -- "${BASH_SOURCE[0]}")/build-android-apk.sh" "$@"
