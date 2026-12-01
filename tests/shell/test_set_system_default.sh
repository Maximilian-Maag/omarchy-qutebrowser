#!/bin/bash
# The system-wide browser registrations, driven through the real install.sh.
#
# install.sh performs these writes itself with fixed argv. It must never hand root
# a pathname from this checkout: the checkout is user-writable, so a same-user
# process could replace such a file while the sudo/pkexec authorization is pending
# and have root run its code. The assertions here are therefore (a) the writes
# themselves, against a throwaway tree with sudo stubbed to run in place, and (b)
# that no privileged invocation executes an interpreter or a checkout path.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
INSTALL="$REPO/install.sh"
TMP="$(mktemp -d)"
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
    install|tee|cp|ln|mkdir|rm|chmod|chown|update-desktop-database) ;;
    *) bad "install.sh:$line runs a privileged command that is not a fixed system utility: [$cmd]"; unexpected=1 ;;
  esac
done < <(as_root_calls)
(( unexpected )) || ok "every as_root call runs a fixed system utility, wherever it appears on the line"

# ── the throwaway world ───────────────────────────────────────────────────────
printf 'system-wide registrations\n'
export HOME="$TMP/home"
mkdir -p "$HOME"
ETC_MIMEAPPS="$TMP/etc-xdg/mimeapps.list"
SYS_MIMEAPPS="$TMP/usr-share-applications/mimeapps.list"
XWWW_LINK="$TMP/usr-bin/x-www-browser"
XDGOPEN_LINK="$TMP/usr-bin/xdg-open-browser"
QUTE_BIN_FILE="$TMP/qutebrowser-bin"
mkdir -p "$(dirname "$ETC_MIMEAPPS")" "$(dirname "$SYS_MIMEAPPS")" "$(dirname "$XWWW_LINK")"
printf '#!/bin/bash\nexit 0\n' >"$QUTE_BIN_FILE"; chmod +x "$QUTE_BIN_FILE"

export OMARCHY_QUTE_ETC_XDG_MIMEAPPS="$ETC_MIMEAPPS"
export OMARCHY_QUTE_SYS_MIMEAPPS="$SYS_MIMEAPPS"
export OMARCHY_QUTE_XWWW_LINK="$XWWW_LINK"
export OMARCHY_QUTE_XDGOPEN_LINK="$XDGOPEN_LINK"
export OMARCHY_QUTE_BIN="$QUTE_BIN_FILE"

# sudo/pkexec run in place: every overridden target is under $TMP, so "root"
# writes land in the throwaway tree and the real /etc, /usr are never touched.
FAKEBIN="$TMP/fakebin"; mkdir -p "$FAKEBIN"
printf '#!/bin/bash\nexec "$@"\n' >"$FAKEBIN/sudo"
printf '#!/bin/bash\nexec "$@"\n' >"$FAKEBIN/pkexec"
printf '#!/bin/bash\nexit 0\n' >"$FAKEBIN/update-desktop-database"
chmod +x "$FAKEBIN"/*
export PATH="$FAKEBIN:$PATH"

# A failed run is a failed test, not a silent no-op: without this the hash
# comparisons below would still pass on files the installer never touched.
run() {  # run <label>
  local label="$1" out
  if ! out="$(bash "$INSTALL" --system-default 2>&1)"; then
    bad "$label exited non-zero"
    printf '%s\n' "$out" | sed 's/^/        /'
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

# ── the read completes before anything truncates the file ─────────────────────
# `awk < list | tee list` looks correct and loses entries: tee truncates its
# target, and if that lands before awk has read it, the file's own entries are
# gone. A stub that empties the tee target first reproduces that deterministically,
# so the fix (compute the whole list, then write) is what this asserts.
printf 'text/plain=org.gnome.TextEditor.desktop\n[Default Applications]\nimage/png=foo.desktop\n' >"$ETC_MIMEAPPS"
cat >"$FAKEBIN/sudo" <<STUB
#!/bin/bash
if [[ \${1:-} == tee ]]; then : >"\${3:-/dev/null}"; fi
exec "\$@"
STUB
chmod +x "$FAKEBIN/sudo"
run "the run with a truncating tee"
check 'the entries that were in the file survive a truncating writer' '1' \
  "$(grep -c '^text/plain=org.gnome.TextEditor.desktop$' "$ETC_MIMEAPPS")"
check 'and the other entry survives too' '1' "$(grep -c '^image/png=foo.desktop$' "$ETC_MIMEAPPS")"

printf '\ninstaller system-default contract: %d passed, %d failed\n' "$pass" "$fail"
(( fail == 0 ))
