#!/bin/bash
# install.sh in a session whose link handlers live in a desktop-specific list.
#
# Omarchy keeps x-scheme-handler/http and /https in $XDG_CURRENT_DESKTOP-mimeapps.list
# (Hyprland -> ~/.config/hyprland-mimeapps.list) pointing at omarchy-browser.desktop, the
# dispatcher that focuses the running default browser; the browser itself stays in
# mimeapps.list. xdg-settings verifies a `set` by reading the handler back, and that read
# goes through the desktop list first — so in a Hyprland session it reads
# omarchy-browser.desktop, decides its own write was lost, and exits 4. install.sh ran that
# with `set -e`, so the install ended inside step 6a: the MIME registrations and the theme
# state never happened, and the run still looked like an install.
#
# This test drives the real install.sh against a sandbox with exactly that shape, with
# stubs that reproduce the real tools' desktop-list behaviour (xdg-mime resolves
# $XDG_CURRENT_DESKTOP-lowercased-mimeapps.list before mimeapps.list; xdg-settings fails
# its read-back when the lists disagree). Nothing touches the real HOME or the real files.
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fails=0
ok()  { printf 'ok   %s\n' "$1"; }
bad() { printf 'FAIL %s\n' "$1"; fails=$((fails + 1)); }
is()  { if [[ $2 == "$3" ]]; then ok "$1"; else bad "$1 (got '$2', want '$3')"; fi; }

export HOME="$TMP/home"
export XDG_CONFIG_HOME="$TMP/config"
export XDG_DATA_HOME="$TMP/data"
export XDG_STATE_HOME="$TMP/state"
STUBS="$TMP/stubs"
mkdir -p "$HOME" "$XDG_CONFIG_HOME" "$XDG_DATA_HOME" "$XDG_STATE_HOME" "$STUBS"
export PATH="$STUBS:$PATH"

STATE="$XDG_STATE_HOME/omarchy-qutebrowser"
MIMEAPPS="$XDG_CONFIG_HOME/mimeapps.list"
DESKTOP_LIST="$XDG_CONFIG_HOME/hyprland-mimeapps.list"
QUTE_DESKTOP="org.qutebrowser.qutebrowser.desktop"
BROWSER_MIMES=(
  x-scheme-handler/http x-scheme-handler/https x-scheme-handler/qute
  text/html text/xml application/xhtml+xml application/xml
)

# ── stubs ─────────────────────────────────────────────────────────────────────
cat > "$STUBS/omarchy" <<'STUB'
#!/bin/bash
case "${1:-} ${2:-}" in
  "pkg add") exit 0 ;;
  "theme current") echo "Catppuccin" ;;
  "hook install")
    dir="${XDG_CONFIG_HOME:-$HOME/.config}/omarchy/hooks/theme-set.d"
    mkdir -p "$dir"
    ln -sfn "$4" "$dir/$(basename "$4")"
    ;;
esac
exit 0
STUB

# Never run the real system-default script: it writes /etc.
printf '#!/bin/bash\nexit 0\n' > "$STUBS/sudo"
cp "$STUBS/sudo" "$STUBS/pkexec"

# xdg-mime: handlers live in mimeapps.list, and a query is answered from the
# desktop-specific list first — that is the trap install.sh has to survive.
cat > "$STUBS/xdg-mime" <<'STUB'
#!/bin/bash
list="${XDG_CONFIG_HOME:?}/mimeapps.list"
desktop="${XDG_CURRENT_DESKTOP,,}"
desktop_list="${XDG_CONFIG_HOME:?}/${desktop}-mimeapps.list"
lookup() { # lookup <mime>
  local mime="$1" line
  if [[ -n $desktop && -f $desktop_list ]]; then
    line="$(grep -F -- "$mime=" "$desktop_list" | tail -1)"
    if [[ -n $line ]]; then printf '%s\n' "${line#*=}"; return 0; fi
  fi
  [[ -f $list ]] || return 0
  line="$(grep -F -- "$mime=" "$list" | tail -1)"
  printf '%s\n' "${line#*=}"
}
case "${1:-}" in
  query) lookup "$3" ;;
  default)
    app="$2" mime="$3"
    { [[ -f $list ]] || printf '[Default Applications]\n'
      grep -vF -- "$mime=" "$list" || true
      printf '%s=%s\n' "$mime" "$app"
    } > "$list.new"
    mv "$list.new" "$list"
    ;;
esac
exit 0
STUB

# xdg-settings: `set` writes through xdg-mime, then reads the handler back and fails when
# the two disagree — the real tool's own check, and what the desktop list breaks.
cat > "$STUBS/xdg-settings" <<'STUB'
#!/bin/bash
case "${1:-}" in
  get)
    case "${2:-}" in
      default-web-browser) xdg-mime query default x-scheme-handler/http ;;
    esac
    ;;
  set)
    [[ ${2:-} == default-web-browser ]] || exit 0
    app="$3"
    declare -A before=()
    for mime in x-scheme-handler/http x-scheme-handler/https; do
      before[$mime]="$(xdg-mime query default "$mime")"
      xdg-mime default "$app" "$mime"
    done
    for mime in x-scheme-handler/http x-scheme-handler/https; do
      if [[ "$(xdg-mime query default "$mime")" != "$app" ]]; then
        for m in "${!before[@]}"; do xdg-mime default "${before[$m]}" "$m"; done
        echo "xdg-settings: change of default-web-browser failed to take effect" >&2
        exit 4
      fi
    done
    ;;
esac
exit 0
STUB
chmod +x "$STUBS"/*

# ── the user's session: handlers in mimeapps.list, Omarchy's dispatcher in the desktop list ──
printf '[Default Applications]\ntext/html=firefox.desktop\nx-scheme-handler/http=firefox.desktop\nx-scheme-handler/https=firefox.desktop\napplication/pdf=org.pwmt.zathura.desktop\n' \
  > "$MIMEAPPS"
printf '# Omarchy: apps open links through omarchy-launch-browser\n[Default Applications]\nx-scheme-handler/http=omarchy-browser.desktop\nx-scheme-handler/https=omarchy-browser.desktop\n' \
  > "$DESKTOP_LIST"
desktop_list_sha="$(sha256sum "$DESKTOP_LIST" | cut -d' ' -f1)"
export XDG_CURRENT_DESKTOP=Hyprland

is "the stub reproduces the session: a query answers from the desktop list" \
   "$(xdg-mime query default x-scheme-handler/http)" "omarchy-browser.desktop"

# Guard the guard: the plain call the installer used to make must fail HERE, or the test would
# pass on any code at all. It runs against a scratch copy of the two lists: the real tool
# restores the desktop list's value on its way out (that is the half-state
# `x-scheme-handler/http=omarchy-browser.desktop` a failed run leaves in mimeapps.list), and
# that pollution must not leak into the assertions below.
scratch="$TMP/scratch"
mkdir -p "$scratch"
cp "$MIMEAPPS" "$scratch/mimeapps.list"
cp "$DESKTOP_LIST" "$scratch/hyprland-mimeapps.list"
XDG_CONFIG_HOME="$scratch" xdg-settings set default-web-browser "$QUTE_DESKTOP"
is "a plain xdg-settings set fails in this session" "$?" "4"
is "and it leaves the desktop list's value behind in mimeapps.list" \
   "$(grep -F 'x-scheme-handler/http=' "$scratch/mimeapps.list")" \
   "x-scheme-handler/http=omarchy-browser.desktop"

# ── install ───────────────────────────────────────────────────────────────────
out="$(bash "$ROOT/install.sh" 2>&1)"
rc=$?
is "install exits 0 with a desktop-specific handler list in the way" "$rc" "0"
if grep -qF "=omarchy-browser.desktop" "$MIMEAPPS"; then
  bad "the install must not write the desktop list's dispatch entry into mimeapps.list"
else
  ok "the install left no omarchy-browser.desktop assignment in mimeapps.list"
fi

# The registrations are what makes a link land in qutebrowser, and they are written after the
# `set` that used to abort the run — so these are the assertions that fail on the old code.
for mime in "${BROWSER_MIMES[@]}"; do
  is "$mime is registered to qutebrowser in mimeapps.list" \
     "$(grep -F -- "$mime=" "$MIMEAPPS" | tail -1)" "$mime=$QUTE_DESKTOP"
done
is "the install reached its theme state (step 7)" \
   "$([[ -f $STATE/active-theme ]] && echo written || echo missing)" "written"

# What was recorded is what --uninstall hands back, so it must come from mimeapps.list and
# not from the desktop list — recording omarchy-browser.desktop would hand the user's links
# to the dispatcher as if it were their browser.
is "the previous browser is recorded from mimeapps.list" \
   "$(grep -F 'web-browser=' "$STATE/mime-defaults")" "web-browser=firefox.desktop"
is "the previous text/html handler is recorded from mimeapps.list" \
   "$(grep -F 'text/html=' "$STATE/mime-defaults")" "text/html=firefox.desktop"

is "Omarchy's desktop-specific list is left byte-identical" \
   "$(sha256sum "$DESKTOP_LIST" | cut -d' ' -f1)" "$desktop_list_sha"

# ── uninstall -- the same tools, in reverse ───────────────────────────────────
uout="$(bash "$ROOT/install.sh" --uninstall 2>&1)"
is "uninstall exits 0 with the desktop list in the way" "$?" "0"
# The handler is held in mimeapps.list; the desktop list keeps routing to Omarchy's dispatcher
# whatever is in it, so the value to check is the one that list does not answer for.
is "the browser is handed back in mimeapps.list" \
   "$(env XDG_CURRENT_DESKTOP= xdg-mime query default x-scheme-handler/http)" "firefox.desktop"
if grep -qF "=$QUTE_DESKTOP" "$MIMEAPPS"; then
  bad "no qutebrowser assignment may survive the uninstall"
else
  ok "no qutebrowser assignment survives the uninstall"
fi
is "an unrelated handler survives the uninstall" \
   "$(grep -F 'application/pdf=' "$MIMEAPPS")" "application/pdf=org.pwmt.zathura.desktop"

echo
if (( fails == 0 )); then echo "install.sh in a Hyprland session: all shell assertions passed"; exit 0; fi
echo "install.sh in a Hyprland session: $fails assertion(s) failed"; exit 1
