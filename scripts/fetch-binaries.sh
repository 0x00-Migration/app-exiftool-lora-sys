#!/bin/sh
# Fetch the pinned runtime for the bundled ExifTool engine into public/runtime.
#
# Two components:
#   1. A relocatable Perl built for Linux x86_64 (skaji/relocatable-perl).
#   2. The upstream ExifTool CLI, taken from the pinned submodule when present,
#      otherwise from the pinned release archive.
#
# Both are pinned by version and SHA-256. Re-running keeps components whose
# version already matches, so builds stay repeatable and fast.
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
RUNTIME="$ROOT/public/runtime"
PERL_DIR="$RUNTIME/perl"
ET_DIR="$RUNTIME/exiftool"
LIC_DIR="$ROOT/public/licenses"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT HUP INT TERM

PERL_VERSION="5.42.2"
PERL_TAG="5.42.2.0"
PERL_URL="https://github.com/skaji/relocatable-perl/releases/download/${PERL_TAG}/perl-linux-amd64.tar.gz"
PERL_SHA256="18d9dc642abbf94bfb9871ae4dbddd8477984557c627a9ffcf83c834935f681f"

EXIFTOOL_VERSION="13.65"
EXIFTOOL_SHA256="540b8f51ab3ac610742b19229cafc3e2bf264ad8b7b99333b0a3947b5e30f22a"
EXIFTOOL_URL="https://github.com/exiftool/exiftool/archive/refs/tags/${EXIFTOOL_VERSION}.tar.gz"

sha256() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1
  else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

verify() {
  file=$1 want=$2 label=$3
  got=$(sha256 "$file")
  if [ "$got" != "$want" ]; then
    echo "SHA-256 mismatch for $label: got $got, want $want" >&2
    exit 1
  fi
  echo "verified $label ($got)"
}

fetch_perl() {
  if [ -x "$PERL_DIR/bin/perl" ] && "$PERL_DIR/bin/perl" -e 'exit($] >= 5.042 ? 0 : 1)' 2>/dev/null; then
    echo "perl $PERL_VERSION already present"
    return
  fi
  echo "fetching relocatable perl $PERL_VERSION"
  curl -fL --retry 3 -m 300 -o "$TMP/perl.tgz" "$PERL_URL"
  verify "$TMP/perl.tgz" "$PERL_SHA256" "perl-linux-amd64-$PERL_VERSION"
  rm -rf "$PERL_DIR"; mkdir -p "$PERL_DIR"
  tar -xzf "$TMP/perl.tgz" -C "$PERL_DIR" --strip-components=1
  chmod +x "$PERL_DIR/bin/perl"
}

fetch_exiftool() {
  if [ -f "$ET_DIR/exiftool" ] && [ -d "$ET_DIR/lib/Image/ExifTool" ] &&
     grep -q "my \$version = '$EXIFTOOL_VERSION'" "$ET_DIR/exiftool" 2>/dev/null; then
    echo "exiftool $EXIFTOOL_VERSION already present"
    return
  fi
  rm -rf "$ET_DIR"; mkdir -p "$ET_DIR"
  if [ -d "$ROOT/upstream/exiftool/lib/Image" ] && [ -f "$ROOT/upstream/exiftool/exiftool" ]; then
    echo "copying exiftool $EXIFTOOL_VERSION from upstream/exiftool submodule"
    src="$ROOT/upstream/exiftool"
  else
    echo "fetching exiftool $EXIFTOOL_VERSION archive"
    curl -fL --retry 3 -m 300 -o "$TMP/exiftool.tgz" "$EXIFTOOL_URL"
    verify "$TMP/exiftool.tgz" "$EXIFTOOL_SHA256" "exiftool-$EXIFTOOL_VERSION"
    tar -xzf "$TMP/exiftool.tgz" -C "$TMP"
    src="$TMP/exiftool-$EXIFTOOL_VERSION"
  fi
  cp -R "$src/exiftool" "$src/lib" "$ET_DIR/"
  cp "$src/LICENSE" "$ET_DIR/LICENSE" 2>/dev/null || true
  cp "$src/README" "$ET_DIR/README" 2>/dev/null || true
  chmod +x "$ET_DIR/exiftool"
}

fetch_exiftool
fetch_perl

# The package builder rejects symlinks that leave the package root. These two
# aliases point at sibling binaries the engine never invokes, so drop them
# instead of packaging copies that nothing runs.
rm -f "$PERL_DIR/bin/perl5.42.2" "$PERL_DIR/bin/perlthanks"

mkdir -p "$LIC_DIR"
[ -f "$ET_DIR/LICENSE" ] && cp "$ET_DIR/LICENSE" "$LIC_DIR/exiftool-LICENSE"

cat > "$RUNTIME/VERSIONS.txt" <<EOF
Bundled runtime for the ExifTool app
perl        ${PERL_VERSION}  ${PERL_URL}  sha256=${PERL_SHA256}
exiftool    ${EXIFTOOL_VERSION}  https://github.com/exiftool/exiftool  sha256=${EXIFTOOL_SHA256}
EOF

if [ "$(uname -s)" = "Linux" ]; then
  echo "--- runtime self-check ---"
  "$PERL_DIR/bin/perl" -v | sed -n '2p'
  "$PERL_DIR/bin/perl" "$ET_DIR/exiftool" -ver
fi

echo "runtime ready in public/runtime"
