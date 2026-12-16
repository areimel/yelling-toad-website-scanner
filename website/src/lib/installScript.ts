/**
 * Text of the install.sh served at <base>/install.sh. Built from the product
 * config and the install command, so rebranding needs no edits here.
 * Shell variables are written with String.raw; a literal "${" in the shell
 * is written as ${D}{ because String.raw cannot escape it.
 */
import { product } from "../config/product";

const D = "$";

export function installScript(command: string): string {
  const { name, repo, packageName } = product;
  return String.raw`#!/usr/bin/env bash
# ${name} installer for Debian, Ubuntu and Pop!_OS on x86_64.
#
#   ${command}
#
# Downloads the .deb of the latest release (not a pre-release or draft) from GitHub
# Releases, checks it against the release's SHA256SUMS and installs it with apt.
# It stops without installing if the checksum is missing, unlisted or different.
# Everything runs inside main(), so a download cut off mid-way never runs half a script.

set -euo pipefail

REPO="${repo}"
PACKAGE="${packageName}"
TMP_DIR=""  # global: the EXIT trap runs after main() has returned

cleanup() { if [ -n "$TMP_DIR" ]; then rm -rf "$TMP_DIR"; fi; }

say() { printf '\033[1;36m==>\033[0m %s\n' "$*"; }
die() { printf '\033[1;31merror:\033[0m %s\n' "$*" >&2; exit 1; }

main() {
  [ "$(uname -s)" = "Linux" ] || die "this installer is for Linux. Windows and macOS builds are not available yet."
  case "$(uname -m)" in
    x86_64 | amd64) ;;
    *) die "only x86_64 builds are published (this machine is $(uname -m))." ;;
  esac
  command -v apt-get >/dev/null 2>&1 && command -v dpkg >/dev/null 2>&1 \
    || die "apt and dpkg are required (Debian, Ubuntu, Pop!_OS, Mint...)."
  command -v curl >/dev/null 2>&1 || die "curl is required."
  command -v sha256sum >/dev/null 2>&1 || die "sha256sum is required."
  command -v awk >/dev/null 2>&1 || die "awk is required."

  local sudo=""
  if [ "$(id -u)" -ne 0 ]; then
    command -v sudo >/dev/null 2>&1 || die "run as root or install sudo."
    sudo="sudo"
  fi

  local tmp
  TMP_DIR="$(mktemp -d)"
  tmp="$TMP_DIR"
  trap cleanup EXIT

  say "Looking up the latest release of $REPO"
  local status
  status="$(curl -sSL -o "$tmp/release.json" -w '%{http_code}' --proto '=https' \
    -H 'Accept: application/vnd.github+json' "https://api.github.com/repos/$REPO/releases/latest")" \
    || die "could not reach GitHub. Check your connection."
  case "$status" in
    200) ;;
    404) die "no release has been published yet at https://github.com/$REPO/releases" ;;
    403 | 429) die "GitHub is limiting requests from this address. Try again later, or download the .deb from https://github.com/$REPO/releases/latest" ;;
    *) die "GitHub answered with HTTP $status." ;;
  esac

  local base="https://github.com/$REPO/releases/download/" deb_url sums_url deb
  deb_url="$(grep -o "\"browser_download_url\": *\"${D}{base}[A-Za-z0-9._+~-]*/${D}{PACKAGE}_[A-Za-z0-9._+~-]*_amd64\.deb\"" "$tmp/release.json" | head -n1 | sed 's/.*"\(https[^"]*\)"$/\1/')" || true
  sums_url="$(grep -o "\"browser_download_url\": *\"${D}{base}[A-Za-z0-9._+~-]*/SHA256SUMS\"" "$tmp/release.json" | head -n1 | sed 's/.*"\(https[^"]*\)"$/\1/')" || true
  [ -n "$deb_url" ] || die "the latest release has no $PACKAGE .deb for x86_64."
  [ -n "$sums_url" ] || die "the latest release has no SHA256SUMS file, so the download cannot be verified; nothing was installed."
  deb="${D}{deb_url##*/}"

  say "Downloading $deb"
  curl -fL --proto '=https' --progress-bar -o "$tmp/$deb" "$deb_url" || die "could not download $deb."
  curl -fsSL --proto '=https' -o "$tmp/SHA256SUMS" "$sums_url" || die "could not download SHA256SUMS."

  say "Verifying checksum"
  local entry
  entry="$(awk -v f="$deb" '$2 == f || $2 == "*" f { print $1 "  " f }' "$tmp/SHA256SUMS")"
  [ -n "$entry" ] && [ "$(printf '%s\n' "$entry" | wc -l)" -eq 1 ] \
    || die "SHA256SUMS does not list $deb exactly once; nothing was installed."
  (cd "$tmp" && printf '%s\n' "$entry" | sha256sum -c --status -) \
    || die "checksum mismatch for $deb; nothing was installed."

  # apt runs as _apt and must be able to read the file.
  chmod 755 "$tmp"
  chmod 644 "$tmp/$deb"

  say "Installing (you may be asked for your password)"
  $sudo apt-get update -qq || true
  $sudo apt-get install -y "$tmp/$deb"

  local version
  version="$(dpkg-query -W -f='${D}{Version}' "$PACKAGE" 2>/dev/null || echo "?")"
  say "Installed ${name} $version"
  echo "    Open it from your app launcher, or run: $PACKAGE"
  echo "    Uninstall with: sudo apt remove $PACKAGE"
}

main "$@"
`;
}
