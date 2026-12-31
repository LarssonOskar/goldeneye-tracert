#!/bin/sh
# Installer for goldeneye-tracert.
#
# Usage:
#   curl -fsSL https://github.com/LarssonOskar/goldeneye-tracert/releases/latest/download/install.sh | sh
#   curl ... | sh -s -- --version v0.8.1 --dir "$HOME/.local/bin"
set -eu

REPO="LarssonOskar/goldeneye-tracert"
RELEASES_URL="${GOLDENEYE_RELEASES_URL:-https://github.com/$REPO/releases}"
RELEASES_URL=${RELEASES_URL%/}

usage() {
  cat <<'EOF'
Install goldeneye-tracert.

Usage:
  install.sh [--version VERSION] [--dir DIR] [--help]

Options:
  --version VERSION   Release tag to install (default: latest), e.g. v0.8.2
  --dir DIR           Directory for the goldeneye-tracert executable
                      (default: $HOME/.local/bin)
  -h, --help          Show this help

Environment:
  GOLDENEYE_VERSION       Same as --version
  GOLDENEYE_INSTALL_DIR   Same as --dir
  GOLDENEYE_DATA_DIR      Directory for the TypeScript fallback build
                          (default: $HOME/.local/share/goldeneye-tracert)

On macOS (Apple Silicon and Intel) and Linux (x86-64 and arm64) this installs
the self-contained native Blood binary. On other architectures it falls back
to the TypeScript reference build when Node.js 22.18 or newer is available.
Every download is verified against the release's SHA256SUMS.txt.
EOF
}

err() {
  printf 'install.sh: %s\n' "$*" >&2
  exit 1
}

version="${GOLDENEYE_VERSION:-}"
install_dir="${GOLDENEYE_INSTALL_DIR:-}"
data_dir="${GOLDENEYE_DATA_DIR:-}"

while [ "$#" -gt 0 ]; do
  case "$1" in
    --version)
      [ "$#" -ge 2 ] || err "--version requires a value"
      version=$2
      shift 2
      ;;
    --version=*)
      version=${1#--version=}
      shift
      ;;
    --dir|--prefix)
      [ "$#" -ge 2 ] || err "$1 requires a value"
      install_dir=$2
      shift 2
      ;;
    --dir=*|--prefix=*)
      install_dir=${1#*=}
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      usage >&2
      err "unknown option: $1"
      ;;
  esac
done

[ -n "${HOME:-}" ] || err "HOME is not set"
install_dir=${install_dir:-"$HOME/.local/bin"}
data_dir=${data_dir:-"$HOME/.local/share/goldeneye-tracert"}

case "$install_dir" in
  /*) ;;
  *) install_dir="$PWD/$install_dir" ;;
esac
case "$data_dir" in
  /*) ;;
  *) data_dir="$PWD/$data_dir" ;;
esac

command -v curl >/dev/null 2>&1 || err "curl is required"
command -v tar >/dev/null 2>&1 || err "tar is required"

if [ -z "$version" ]; then
  effective=$(curl -fsSLI -o /dev/null -w '%{url_effective}' "$RELEASES_URL/latest" 2>/dev/null || true)
  case "$effective" in
    */tag/*) version=${effective##*/tag/} ;;
    *) err "could not resolve the latest release; pass --version" ;;
  esac
fi

case "$version" in
  v*) tag=$version; ver=${version#v} ;;
  *) tag="v$version"; ver=$version ;;
esac
case "$ver" in
  ''|*..*|*[!0-9A-Za-z._-]*) err "invalid release version: $version" ;;
esac

os=$(uname -s 2>/dev/null || true)
arch=$(uname -m 2>/dev/null || true)
platform=""
case "$os" in
  Darwin)
    case "$arch" in
      arm64) platform=macos-arm64 ;;
      x86_64) platform=macos-x64 ;;
    esac
    ;;
  Linux)
    case "$arch" in
      x86_64|amd64) platform=linux-x64 ;;
      aarch64|arm64) platform=linux-arm64 ;;
    esac
    ;;
  *) err "unsupported operating system: ${os:-unknown} (macOS and Linux only)" ;;
esac

kind=node
node_bin=""
node_ver=""
if [ -n "$platform" ]; then
  kind=native
  asset="goldeneye-tracert-$ver-$platform.tar.gz"
else
  command -v node >/dev/null 2>&1 || err "no native build for ${os} ${arch}; install Node.js 22.18 or newer to use the TypeScript reference build"
  node_bin=$(command -v node)
  node_ver=$(node -p 'process.versions.node' 2>/dev/null || true)
  if ! awk -v v="$node_ver" 'BEGIN {
    n = split(v, p, ".")
    exit !(n >= 2 && (p[1] + 0 > 22 || (p[1] + 0 == 22 && p[2] + 0 >= 18)))
  }'; then
    err "Node.js 22.18 or newer is required (found ${node_ver:-unknown})"
  fi
  asset="goldeneye-tracert-$ver.tar.gz"
fi

if command -v sha256sum >/dev/null 2>&1; then
  sha_tool=sha256sum
elif command -v shasum >/dev/null 2>&1; then
  sha_tool=shasum
else
  err "neither sha256sum nor shasum is available for checksum verification"
fi

tmp_root=${TMPDIR:-/tmp}
while [ "${tmp_root%/}" != "$tmp_root" ]; do
  tmp_root=${tmp_root%/}
done
[ -n "$tmp_root" ] || tmp_root=/
tmp=$(mktemp -d "$tmp_root/goldeneye-tracert.XXXXXX") || err "could not create a temporary directory"

cleanup() {
  if [ -n "${tmp:-}" ]; then
    rm -rf "$tmp"
  fi
}
trap cleanup EXIT
trap 'cleanup; exit 1' HUP INT TERM

download() {
  curl -fsSL --retry 3 --retry-delay 2 -o "$2" "$1"
}

if [ "$kind" = "native" ]; then
  printf 'Installing goldeneye-tracert %s (native %s build)...\n' "$tag" "$platform"
else
  printf 'Installing goldeneye-tracert %s (TypeScript reference build, Node.js %s)...\n' "$tag" "$node_ver"
fi

checksums="$tmp/SHA256SUMS.txt"
download "$RELEASES_URL/download/$tag/SHA256SUMS.txt" "$checksums" || err "could not download release checksums for $tag"

asset_path="$tmp/$asset"
download "$RELEASES_URL/download/$tag/$asset" "$asset_path" || err "could not download $asset"

expected=$(awk -v name="$asset" '$2 == name { print tolower($1); exit }' "$checksums")
[ -n "$expected" ] || err "release checksums do not list $asset"
if [ "$sha_tool" = "sha256sum" ]; then
  actual=$(sha256sum "$asset_path" | awk '{ print tolower($1) }')
else
  actual=$(shasum -a 256 "$asset_path" | awk '{ print tolower($1) }')
fi
[ "$actual" = "$expected" ] || err "checksum mismatch for $asset"

mkdir -p "$install_dir" || err "could not create $install_dir"
[ -w "$install_dir" ] || err "$install_dir is not writable; choose another directory with --dir"

quote_arg() {
  printf "'"
  printf '%s' "$1" | sed "s/'/'\\\\''/g"
  printf "'"
}

target="$install_dir/goldeneye-tracert"
tmp_target="$install_dir/.goldeneye-tracert.$$"

if [ "$kind" = "native" ]; then
  mkdir -p "$tmp/unpack"
  tar -xzf "$asset_path" -C "$tmp/unpack" || err "could not unpack $asset"
  [ -f "$tmp/unpack/goldeneye-tracert" ] || err "archive did not contain goldeneye-tracert"
  cp "$tmp/unpack/goldeneye-tracert" "$tmp_target"
  chmod 0755 "$tmp_target"
  mv -f "$tmp_target" "$target"
else
  prefix="goldeneye-tracert-$ver"
  mkdir -p "$tmp/unpack"
  tar -xzf "$asset_path" -C "$tmp/unpack" "$prefix/src" "$prefix/package.json" || err "could not unpack $asset"
  [ -f "$tmp/unpack/$prefix/src/cli.ts" ] || err "archive did not contain the TypeScript reference sources"

  data_parent=$(dirname "$data_dir")
  mkdir -p "$data_parent" || err "could not create $data_parent"
  [ -w "$data_parent" ] || err "$data_parent is not writable; choose another directory with GOLDENEYE_DATA_DIR"
  tmp_data="$data_dir.tmp.$$"
  rm -rf "$tmp_data"
  mkdir -p "$tmp_data"
  cp -R "$tmp/unpack/$prefix/src" "$tmp_data/src"
  cp "$tmp/unpack/$prefix/package.json" "$tmp_data/package.json"
  rm -rf "$data_dir"
  mv "$tmp_data" "$data_dir"

  {
    printf '#!/bin/sh\n'
    printf 'exec '
    quote_arg "$node_bin"
    printf ' '
    quote_arg "$data_dir/src/cli.ts"
    printf ' "$@"\n'
  } > "$tmp_target"
  chmod 0755 "$tmp_target"
  mv -f "$tmp_target" "$target"
fi

if [ "$kind" = "native" ]; then
  printf 'Installed goldeneye-tracert %s to %s\n' "$tag" "$target"
else
  printf 'Installed goldeneye-tracert %s (TypeScript reference) to %s\n' "$tag" "$target"
  printf 'Note: the reference build requires traceroute on your PATH.\n'
fi

case ":${PATH:-}:" in
  *":$install_dir:"*) ;;
  *)
    printf '\n%s is not in your PATH. Add it with:\n' "$install_dir"
    printf '  export PATH="%s:$PATH"\n' "$install_dir"
    ;;
esac

if ! installed_version=$("$target" --version 2>/dev/null); then
  err "installed $target but it failed to run on this system (native builds need macOS 15+ or Linux glibc 2.35+)"
fi
printf '%s\n' "$installed_version"
printf 'Run: goldeneye-tracert --demo\n'
