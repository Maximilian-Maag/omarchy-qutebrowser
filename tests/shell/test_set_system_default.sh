#!/bin/bash
# The system-wide browser registrations, driven through the real install.sh.
#
# install.sh performs these writes itself with fixed argv. It must never hand root
# a pathname from this checkout: the checkout is user-writable, so a same-user
# process could replace such a file while the sudo/pkexec authorization is pending
# and have root run its code. The assertions here are therefore (a) the writes
# themselves, against a throwaway tree with sudo stubbed to run in place, (b) that
# no privileged invocation executes an interpreter or a checkout path, and (c) that
# a failed write leaves the live file alone instead of truncating it.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
INSTALL="$REPO/install.sh"
TMP="$(mktemp -d)" || { echo "cannot create a temporary directory" >&2; exit 1; }
[[ -d $TMP ]] || { echo "temporary directory is not usable: $TMP" >&2; exit 1; }
trap 'rm -rf "$TMP"' EXIT

pass=0; fail=0
ok()  { pass=$((pass + 1)); printf '  ok    %s\n' "$1"; }
bad() { fail=$((fail + 1)); printf '  FAIL  %s\n' "$1"; }
check() {  # check <name> <expected> <actual>
  if [[ $2 == "$3" ]]; then ok "$1"; else bad "$1 (want [$2] got [$3])"; fi
}

QUTE_DESKTOP="org.qutebrowser.qutebrowser.desktop"
BROWSER_MIMES=(
  x-scheme-handler/http
  x-scheme-handler/https
  x-scheme-handler/qute
  text/html
  text/xml
  application/xhtml+xml
  application/xml
)

# ── the static contract: nothing in this checkout is executed as root ─────────
printf 'privilege boundary\n'
if [[ -e $REPO/bin/set-system-default ]]; then
  bad "bin/set-system-default still exists — a root-run script inside a user-writable checkout"
else
  ok "there is no root-run helper script in the checkout"
fi

# Every privileged call, wherever it sits on its line. A scan anchored at the
# start of the line would miss `printf '' | as_root bash -c …`, which is exactly
# the shape this repository must not ship.
as_root_calls() {
  awk '
    /^[[:space:]]*#/ { next }
    {
      rest = $0
      while ((i = index(rest, "as_root")) > 0) {
        rest = substr(rest, i + 7)
        if (rest ~ /^[[:space:]]*\(/) continue          # the function definition
        sub(/^[[:space:]]+/, "", rest)
        split(rest, w, /[[:space:]]+/)
        print NR "\t" w[1]
      }
    }
  ' "$INSTALL"
}

unexpected=0
while IFS=$'\t' read -r line cmd; do
  case $cmd in
    install|tee|cp|ln|mv|mkdir|rm|chmod|chown|update-desktop-database) ;;
    *) bad "install.sh:$line runs a privileged command that is not a fixed system utility: [$cmd]"; unexpected=1 ;;
  esac
done < <(as_root_calls)
(( unexpected )) || ok "every as_root call runs a fixed system utility, wherever it appears on the line"

# ── the throwaway world ───────────────────────────────────────────────────────
printf 'system-wide registrations\n'
export HOME="$TMP/home"
mkdir -p "$HOME" || exit 1
ETC_MIMEAPPS="$TMP/etc-xdg/mimeapps.list"
SYS_MIMEAPPS="$TMP/usr-share-applications/mimeapps.list"
XWWW_LINK="$TMP/usr-bin/x-www-browser"
XDGOPEN_LINK="$TMP/usr-bin/xdg-open-browser"
QUTE_BIN_FILE="$TMP/qutebrowser-bin"
mkdir -p "$(dirname "$ETC_MIMEAPPS")" "$(dirname "$SYS_MIMEAPPS")" "$(dirname "$XWWW_LINK")" || exit 1
printf '#!/bin/bash\nexit 0\n' >"$QUTE_BIN_FILE" || exit 1
chmod +x "$QUTE_BIN_FILE" || exit 1
[[ -x $QUTE_BIN_FILE ]] || { echo "cannot make the stub browser executable" >&2; exit 1; }

export OMARCHY_QUTE_ETC_XDG_MIMEAPPS="$ETC_MIMEAPPS"
export OMARCHY_QUTE_SYS_MIMEAPPS="$SYS_MIMEAPPS"
export OMARCHY_QUTE_XWWW_LINK="$XWWW_LINK"
export OMARCHY_QUTE_XDGOPEN_LINK="$XDGOPEN_LINK"
export OMARCHY_QUTE_BIN="$QUTE_BIN_FILE"

# sudo/pkexec run in place: every overridden target is under $TMP, so "root"
# writes land in the throwaway tree and the real /etc, /usr are never touched.
# If the stubs cannot be built the run would reach the real sudo, so stop here.
FAKEBIN="$TMP/fakebin"; mkdir -p "$FAKEBIN" || exit 1
stub() {  # stub <name> <body>
  printf '#!/bin/bash\n%s\n' "$2" >"$FAKEBIN/$1" || exit 1
  chmod +x "$FAKEBIN/$1" || exit 1
  [[ -x $FAKEBIN/$1 ]] || { echo "cannot make the $1 stub executable" >&2; exit 1; }
}
stub sudo 'exec "$@"'
stub pkexec 'exec "$@"'
stub update-desktop-database 'exit 0'
export PATH="$FAKEBIN:$PATH"

# A failed run is a failed test, not a silent no-op: without this the hash
# comparisons below would still pass on files the installer never touched.
run() {  # run <label> — must exit zero
  local label="$1" out
  if ! out="$(bash "$INSTALL" --system-default 2>&1)"; then
    bad "$label exited non-zero"
    printf '%s\n' "$out" | sed 's/^/        /'
  fi
}
run_fail() {  # run_fail <label> — must exit non-zero
  local label="$1" out
  if out="$(bash "$INSTALL" --system-default 2>&1)"; then
    bad "$label exited zero, and reported success"
  else
    ok "$label exits non-zero"
  fi
}

# A list of the user's own, with no [Default Applications] header.
printf 'text/plain=org.gnome.TextEditor.desktop\n[Removed Associations]\nimage/png=foo.desktop\n' >"$ETC_MIMEAPPS"
# The Omarchy system list, with a header and a handler we must replace.
printf '[Default Applications]\ntext/plain=org.gnome.TextEditor.desktop\nx-scheme-handler/https=firefox.desktop\n' >"$SYS_MIMEAPPS"
sys_before="$(sha256sum "$SYS_MIMEAPPS" | cut -d' ' -f1)"

run "install.sh --system-default"

check 'the /etc/xdg list gains one [Default Applications] header' '1' "$(grep -c '^\[Default Applications\]$' "$ETC_MIMEAPPS")"
check 'the /etc/xdg list carries all seven browser mimes' '7' "$(grep -c "=$QUTE_DESKTOP\$" "$ETC_MIMEAPPS")"
check 'the user entry in /etc/xdg survives' '1' "$(grep -c '^text/plain=org.gnome.TextEditor.desktop$' "$ETC_MIMEAPPS")"
check 'the other section in /etc/xdg survives' '1' "$(grep -c '^\[Removed Associations\]$' "$ETC_MIMEAPPS")"
for mime in "${BROWSER_MIMES[@]}"; do
  grep -qx "$mime=$QUTE_DESKTOP" "$ETC_MIMEAPPS" || bad "the /etc/xdg list is missing $mime"
done
ok "every browser mime is registered system-wide"
check 'no staging file is left behind' '0' "$(ls -A "$(dirname "$ETC_MIMEAPPS")" | grep -c 'omarchy-new' || true)"

check 'the Omarchy list is patched' '7' "$(grep -c "=$QUTE_DESKTOP\$" "$SYS_MIMEAPPS")"
check 'the handler we replaced is gone' '0' "$(grep -c '^x-scheme-handler/https=firefox.desktop$' "$SYS_MIMEAPPS")"
check 'the unrelated entry survives' '1' "$(grep -c '^text/plain=org.gnome.TextEditor.desktop$' "$SYS_MIMEAPPS")"
if [[ -f ${SYS_MIMEAPPS}.bak.qutebrowser ]]; then
  check 'the .bak is byte-identical to what the system shipped' "$sys_before" \
    "$(sha256sum "${SYS_MIMEAPPS}.bak.qutebrowser" | cut -d' ' -f1)"
else
  bad "no .bak was kept for the Omarchy list"
fi

if [[ -L $XWWW_LINK ]]; then
  check 'x-www-browser points at the qutebrowser binary' "$QUTE_BIN_FILE" "$(readlink "$XWWW_LINK")"
else
  bad "x-www-browser was not linked"
fi
[[ -L $XDGOPEN_LINK ]] && ok "xdg-open-browser is linked" || bad "xdg-open-browser was not linked"

# A second run changes nothing and does not stack a second .bak.
etc_after="$(sha256sum "$ETC_MIMEAPPS" | cut -d' ' -f1)"
sys_after="$(sha256sum "$SYS_MIMEAPPS" | cut -d' ' -f1)"
run "the second run"
check 'a second run leaves the /etc/xdg list byte-identical' "$etc_after" "$(sha256sum "$ETC_MIMEAPPS" | cut -d' ' -f1)"
check 'a second run leaves the Omarchy list byte-identical' "$sys_after" "$(sha256sum "$SYS_MIMEAPPS" | cut -d' ' -f1)"
check 'the .bak is not overwritten by a second run' "$sys_before" \
  "$(sha256sum "${SYS_MIMEAPPS}.bak.qutebrowser" | cut -d' ' -f1)"

# A missing /etc/xdg list is created rather than failing.
rm -f "$ETC_MIMEAPPS"
run "the run that creates the /etc/xdg list"
check 'a missing /etc/xdg list is created' '7' "$(grep -c "=$QUTE_DESKTOP\$" "$ETC_MIMEAPPS")"

# ── a failed write must not touch the live file ───────────────────────────────
# `tee` into the destination truncates it before it writes a byte, so a failing or
# interrupted write leaves the file empty or half-written and the retry reads the
# damaged file. The write is staged and renamed instead; this asserts that a
# writer which cannot write leaves the live file exactly as it was.
printf 'text/plain=org.gnome.TextEditor.desktop\n[Default Applications]\nimage/png=foo.desktop\n' >"$ETC_MIMEAPPS"
etc_before_fail="$(sha256sum "$ETC_MIMEAPPS" | cut -d' ' -f1)"
# Truncate first, then fail: that is what a writer that runs out of space or is
# killed mid-write leaves behind, and it is the case the staging file exists for.
stub sudo 'if [[ ${1:-} == tee ]]; then : >"${3:-/dev/null}"; exit 1; fi; exec "$@"'
run_fail "the run whose writer fails"
check 'a failed write leaves the live list byte-identical' "$etc_before_fail" \
  "$(sha256sum "$ETC_MIMEAPPS" | cut -d' ' -f1)"
check 'a failed write leaves no staging file behind' '0' \
  "$(ls -A "$(dirname "$ETC_MIMEAPPS")" | grep -c 'omarchy-new' || true)"
stub sudo 'exec "$@"'

# ── no browser, no change ────────────────────────────────────────────────────
# Writing the lists for a binary that is not installed points the desktop at
# nothing, so it has to fail before the first write.
printf '[Default Applications]\ntext/plain=org.gnome.TextEditor.desktop\n' >"$ETC_MIMEAPPS"
etc_before_absent="$(sha256sum "$ETC_MIMEAPPS" | cut -d' ' -f1)"
OMARCHY_QUTE_BIN="$TMP/no-such-browser" run_fail "the run with no browser installed"
check 'a missing browser leaves the list byte-identical' "$etc_before_absent" \
  "$(sha256sum "$ETC_MIMEAPPS" | cut -d' ' -f1)"

# ── a failing primary link is not swallowed ──────────────────────────────────
stub sudo 'if [[ ${1:-} == ln ]]; then exit 1; fi; exec "$@"'
run_fail "the run whose link fails"
stub sudo 'exec "$@"'

# ── the truncating-writer case ───────────────────────────────────────────────
# The same guarantee from the other side: a writer that empties whatever path it is
# handed cannot lose the entries already in the file, because it is never handed
# the live file.
printf 'text/plain=org.gnome.TextEditor.desktop\n[Default Applications]\nimage/png=foo.desktop\n' >"$ETC_MIMEAPPS"
stub sudo 'if [[ ${1:-} == tee ]]; then : >"${3:-/dev/null}"; fi; exec "$@"'
run "the run with a truncating writer"
check 'the entries that were in the file survive a truncating writer' '1' \
  "$(grep -c '^text/plain=org.gnome.TextEditor.desktop$' "$ETC_MIMEAPPS")"
check 'and the other entry survives too' '1' "$(grep -c '^image/png=foo.desktop$' "$ETC_MIMEAPPS")"

printf '\ninstaller system-default contract: %d passed, %d failed\n' "$pass" "$fail"
(( fail == 0 ))
