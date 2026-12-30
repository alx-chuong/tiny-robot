#!/usr/bin/env bash
set -euo pipefail

dmg_dir=src-tauri/target/aarch64-apple-darwin/release/bundle/dmg
shopt -s nullglob
images=("$dmg_dir"/*.dmg)
if (( ${#images[@]} != 1 )); then
  printf 'Expected one Apple silicon DMG, found %s.\n' "${#images[@]}" >&2
  exit 1
fi

log_dir=output/macos-preview
test_dir="${RUNNER_TEMP:?}/tiny-robot-test"
mount_dir="$test_dir/mount"
app="$test_dir/Tiny Robot.app"
mkdir -p "$log_dir" "$mount_dir"
shasum -a 256 "${images[0]}" > "$log_dir/SHA256SUMS.txt"

hdiutil attach -readonly -nobrowse -mountpoint "$mount_dir" "${images[0]}"
trap 'hdiutil detach "$mount_dir"' EXIT
ditto "$mount_dir/Tiny Robot.app" "$app"
hdiutil detach "$mount_dir"
trap - EXIT

executable=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$app/Contents/Info.plist")
binary="$app/Contents/MacOS/$executable"
resources="$app/Contents/Resources"
runtime="$resources/runtime/macos"
for file in "$binary" "$runtime/llama-server" "$runtime"/*.dylib; do
  test "$(lipo -archs "$file")" = arm64
done
test -s "$resources/LICENSE.txt"
test -s "$resources/THIRD-PARTY-NOTICES.txt"
test -s "$runtime/LICENSE"
if find "$app" -iname '*.gguf' -print -quit | grep -q .; then
  printf 'The test bundle unexpectedly contains a model.\n' >&2
  exit 1
fi
codesign --verify --deep --strict "$app"
"$runtime/llama-server" --version 2>&1 | tee "$log_dir/runtime-version.txt"
grep -q 'build 11669' "$log_dir/runtime-version.txt"

"$binary" > "$log_dir/app-launch.txt" 2>&1 &
app_pid=$!
trap 'kill "$app_pid" 2>/dev/null || true; wait "$app_pid" 2>/dev/null || true' EXIT
sleep 5
if ! kill -0 "$app_pid"; then
  cat "$log_dir/app-launch.txt" >&2
  exit 1
fi
printf 'Copied app remained running for the five-second launch check.\n' | tee -a "$log_dir/app-launch.txt"
