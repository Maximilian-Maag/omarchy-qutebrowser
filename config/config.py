"""
omarchy-qutebrowser: main configuration
- Omarchy theme integration (all 22 stock themes + user themes)
- KeePassXC password fill (Alt+Shift+u in insert mode, pw in normal mode)
- Built-in ad blocker (hosts + Brave/uBlock lists + our YouTube video-ad list)
- YouTube ad-free via Greasemonkey script (strips adParams from the player request and
  response so no ad is ever scheduled, and skips any ad that still plays; ad requests are
  never answered locally, because that makes the player stop the video)
- yt-dlp video/MP3 download with live progress terminal
- Per-domain zoom persistence
"""

import sys
import os
import time

# ---------------------------------------------------------------------------
# Path: make the config dir importable so we can import themes.py
# ---------------------------------------------------------------------------
# qutebrowser execs config.py without __file__; use config.configdir instead.
try:
    config_dir = str(config.configdir)  # noqa: F821
except Exception:
    import pathlib
    config_dir = str(pathlib.Path.home() / ".config" / "qutebrowser")
if config_dir not in sys.path:
    sys.path.insert(0, config_dir)

from themes import apply_theme

# ---------------------------------------------------------------------------
# WebAuthn / passkeys — the WebAuthn UX the engine asks the browser to show
# ---------------------------------------------------------------------------
# QtWebEngine drives a FIDO2 token (it discovers the key and reads its GetInfo) and then emits
# QWebEnginePage.webAuthUxRequested so the browser can prompt: choose an account, enter the PIN,
# touch the token. qutebrowser never connects that signal, so every ceremony waits forever with no
# prompt and no result — which is why a passkey sign-in simply hangs. omarchy_webauthn installs the
# missing handler. It shows Qt dialogs and touches no page JavaScript, so no site can see it, and
# it is the reason a passkey works here WITHOUT overriding the WebAuthn API — which sign-in pages
# refuse as a tampered browser.
try:
    import omarchy_webauthn

    omarchy_webauthn.install()
except Exception:  # never let this stop the browser from starting
    pass

# ---------------------------------------------------------------------------
# Theme
# ---------------------------------------------------------------------------
apply_theme(c)  # noqa: F821  (c is injected by qutebrowser)

# ---------------------------------------------------------------------------
# Fonts — pick up the system monospace font; falls back to a sane default
# ---------------------------------------------------------------------------
import re
import shutil
import subprocess

def _system_monofont(fallback: str = "monospace") -> str:
    try:
        out = subprocess.check_output(
            ["gsettings", "get", "org.gnome.desktop.interface", "monospace-font-name"],
            stderr=subprocess.DEVNULL, text=True,
        ).strip().strip("'\"")
    except Exception:
        return fallback
    if not out:
        return fallback
    # gsettings returns e.g. "Adwaita Mono 11" — the trailing point size is not
    # part of the family name, and Qt would treat the whole string as the family
    # (falling back to a default font), so strip it.
    out = re.sub(r"\s+\d+(?:\.\d+)?$", "", out).strip()
    return out or fallback

mono = _system_monofont()

c.fonts.default_family = mono           # noqa
c.fonts.completion.entry = f"12pt {mono}"
c.fonts.completion.category = f"bold 12pt {mono}"
c.fonts.statusbar = f"12pt {mono}"
c.fonts.hints = f"bold 12pt {mono}"
c.fonts.keyhint = f"12pt {mono}"
c.fonts.messages.error = f"12pt {mono}"
c.fonts.messages.warning = f"12pt {mono}"
c.fonts.messages.info = f"12pt {mono}"
c.fonts.prompts = f"12pt {mono}"
c.fonts.tabs.selected = f"12pt {mono}"
c.fonts.tabs.unselected = f"12pt {mono}"

config.load_autoconfig(False)  # noqa

# Per-site AI fixes — populated by :spawn --userscript qute-ai-fix
# Reads ~/.local/state/omarchy-qutebrowser/site-fixes/<domain>.json and emits
# per-domain Greasemonkey scripts (see config/site-overrides.py).
try:
    config.source("site-overrides.py")  # noqa
except Exception as _exc:
    print(f"omarchy-qutebrowser: could not source site-overrides.py: {_exc}", file=sys.stderr)

# ---------------------------------------------------------------------------
# General behaviour
# ---------------------------------------------------------------------------
c.auto_save.session = True
c.session.lazy_restore = True
c.content.autoplay = False
c.content.notifications.enabled = False   # sites must ask
c.downloads.location.prompt = True
c.scrolling.smooth = True
c.tabs.show = "multiple"
c.tabs.last_close = "close"
c.input.insert_mode.auto_enter = True
c.input.insert_mode.auto_leave = True

# ---------------------------------------------------------------------------
# Privacy
# ---------------------------------------------------------------------------
# No cookies survive the session: with storing off they live in memory only, so
# quitting the browser clears every one of them (nothing is written to
# cookies.sqlite either). Logins therefore do not persist across restarts — that is
# the point — and the password manager fills them again on demand.
#
# Sites that keep state in HTML5 local storage are unaffected (content.local_storage).
# Set that to False too if you want *everything* wiped at exit, at the cost of
# losing per-site preferences.
c.content.cookies.store = False
c.content.cookies.accept = "no-3rdparty"
c.content.geolocation = False
c.content.webrtc_ip_handling_policy = "default-public-interface-only"
c.content.canvas_reading = False
c.content.headers.do_not_track = True
# content.headers.referer is left at qutebrowser's default ("same-domain"):
# it is a global-only setting and does not accept URL patterns.

# ---------------------------------------------------------------------------
# Ad blocking — built-in host blocker + Brave/uBlock filter lists
# ---------------------------------------------------------------------------
# Our own lists come first: youtube-ads.txt targets the video-ad endpoints and
# trackers.txt targets the common tracker/telemetry domains, so both block from the
# repo alone — without depending on an upstream list being reachable or current.
# Resolved relative to this file, so it works from the repo, from an install, and
# through the ~/.config/qutebrowser symlink.
def _blocking_list(name):
    """Absolute path to one of our own filter lists under config/blocking/, else None.

    Tried relative to THIS file first: config.py lives in <plugin>/config/ next to
    blocking/, which holds from a repo checkout, from the installed copy and through the
    ~/.config/qutebrowser symlink alike. The symlink-only resolution this replaces silently
    returned None whenever config.py was executed without that symlink — which is exactly
    how CI runs it — so our lists dropped behind the upstream ones and
    `test_our_own_lists_come_first` failed with 'easylist.txt' != 'youtube-ads.txt'.
    """
    candidates = []
    try:
        candidates.append(os.path.join(os.path.dirname(os.path.realpath(__file__)),
                                       "blocking", name))
    except NameError:
        pass
    try:
        cfg_real = os.path.realpath(os.path.join(config_dir, "config.py"))
        candidates.append(os.path.join(os.path.dirname(os.path.dirname(cfg_real)),
                                       "config", "blocking", name))
    except Exception:
        pass
    for candidate in candidates:
        if os.path.isfile(candidate):
            return candidate
    return None


_video_ads_list = _blocking_list("youtube-ads.txt")
_tracker_list = _blocking_list("trackers.txt")

c.content.blocking.enabled = True
c.content.blocking.method = "both"      # hosts + adblock filter lists
c.content.blocking.hosts.block_subdomains = True
# Google's account menu and product consoles live on hosts the lists block on sight: the hosts
# list carries `ads.google.com` verbatim (it is the Ads *console*, not an ad server), and
# EasyPrivacy blocks the account widget's `/widget/callout` and the GSI `/gsi/log` endpoints.
# The result was ERR_ACCESS_DENIED on the Ads console and an account chip that gave up with
# "Something went wrong. Refresh to try again or choose another account." — no way to switch
# account or sign out. These are the user's own first-party Google surfaces; ad delivery on
# every other site is untouched, so each entry names a host rather than a wildcard.
c.content.blocking.whitelist = [
    # The ad consoles have to stay reachable from the browser that runs the campaigns:
    # the blockers treat the advertisers' own UI as ad traffic and the page dies on a
    # subresource (Google Ads' preview/diagnostics hosts, Microsoft's legacy bingads
    # redirect and its UET collector). Pi-hole carries the same allows.
    "*://ads.google.com/*",
    "*://adwords.google.com/*",
    "*://ads.microsoft.com/*",
    "*://ui.ads.microsoft.com/*",
    "*://bingads.microsoft.com/*",
    "*://ads.bing.com/*",
    "*://bat.bing.com/*",
    "*://analytics.google.com/*",
    "*://myaccount.google.com/*",
    "*://accounts.google.com/*",
    "*://ogs.google.com/*",
]
# The upstream set is one list per purpose, not a pile of overlapping "complete" lists.
# Measured on 2026-11-25 against the live files, comparing non-comment rule lines by exact
# text; the three lists that were dropped and why:
#
#   * fanboy-social.txt — all 13,949 of its rules occur verbatim in fanboy-annoyance.txt
#     (Fanboy's Annoyance list is the union of the social and cookie lists), so it blocked
#     nothing the kept list does not. 408 kB off every download.
#   * fanboy-cookiemonster.txt — 25,373 of its 25,416 rules are in fanboy-annoyance.txt and
#     the other 43 are cosmetic (`##` / `#@#`) rules. qutebrowser never applies those:
#     BraveAdBlocker only calls the engine's check_network_urls, and element hiding is not
#     wired at all, so not one network rule of this list is missing without it. Another
#     908 kB.
#   * uAssets/filters/annoyances.txt — an empty file in practice: 417 bytes of header plus
#     `!#include annoyances-others.txt`, and nothing expands `!#include` (qutebrowser hands
#     the raw text to adblock-rust), so it contributed 0 rules.
#
# Everything else stays. The issue expected uAssets/filters.txt to absorb the AdGuard and
# fanboy lists and uAssets/privacy.txt to cover easyprivacy.txt; the same measurement says
# it does not (filters.txt shares 225 of AdGuard Base's 56,638 rules, privacy.txt has
# 1,799 rules of which 12 occur in EasyPrivacy's 56,831). The 16 MB AdGuard Tracking list
# is 436k rules that no kept list contains. Dropping any of those would trade coverage for
# size, which is not what this list set is for.
c.content.blocking.adblock.lists = [
    *([_video_ads_list] if _video_ads_list else []),
    *([_tracker_list] if _tracker_list else []),
    "https://easylist.to/easylist/easylist.txt",
    "https://easylist.to/easylist/easyprivacy.txt",
    "https://easylist.to/easylistgermany/easylistgermany.txt",
    # Fanboy's Annoyance list already contains the social and cookie lists below it —
    # fanboy-social entirely, fanboy-cookiemonster for every network rule.
    "https://secure.fanboy.co.nz/fanboy-annoyance.txt",
    "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/filters.txt",
    "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/privacy.txt",
    "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/badware.txt",
    "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/resource-abuse.txt",
    "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/quick-fixes.txt",
    "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/filters-general.txt",
    "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/unbreak.txt",
    # Cookie consent banners
    "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/annoyances-cookies.txt",
    # AdGuard: base (minus EasyList overlap), tracking protection, annoyances
    "https://filters.adtidy.org/extension/ublock/filters/2_without_easylist.txt",
    "https://filters.adtidy.org/extension/ublock/filters/3.txt",
    "https://filters.adtidy.org/extension/ublock/filters/18.txt",
    # Cryptojacking / crypto-miner scripts
    "https://raw.githubusercontent.com/hoshsadiq/adblock-nocoin-list/master/nocoin.txt",
]
c.content.blocking.hosts.lists = [
    "https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts",
    # haGeZi Pro. haGeZi no longer ships a hosts/ directory; this is its
    # 'one host per line' list, which qutebrowser's hosts parser accepts directly.
    "https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/pro-onlydomains.txt",
    # first-party trackers, which host lists usually miss
    "https://hostfiles.frogeye.fr/firstparty-trackers-hosts.txt",
    "https://pgl.yoyo.org/adservers/serverlist.php?hostformat=hosts&showintro=0&mimetype=text/plain",
    "https://someonewhocares.org/hosts/zero/hosts",
]

# ---------------------------------------------------------------------------
# Refresh the parsed lists once a session, when the cache has gone stale
# ---------------------------------------------------------------------------
# Nothing ages the cache out on its own: only `:adblock-update` (bound to ,ab above)
# re-downloads and re-parses the lists, so on a machine that is merely used they quietly
# become weeks old and a site that moved its ad host stays unblocked for that long. The
# check is cheap — one stat() of the cache qutebrowser already loads at startup — and it
# runs at most once per session, so a systemd timer and a headless browser start are not
# needed to keep ~47 MB of parsed lists current.
#
# Deferred, not run while config.py is sourced: the lists are downloaded over a
# QNetworkAccessManager, and at source time there is no window and no running event loop
# yet. The timer waits 15 s so the first page load goes first.
_ADBLOCK_MAX_AGE_DAYS = 7
_ADBLOCK_REFRESH_DELAY_MS = 15_000
# Set on the `sys` module rather than in a global: qutebrowser re-execs config.py in a
# fresh module for every :config-source, so a module global would start a second timer in
# the same session. `sys` outlives the re-exec.
_ADBLOCK_SESSION_FLAG = "_omarchy_qutebrowser_adblock_scheduled"


def adblock_cache_path():
    """Absolute path to qutebrowser's parsed-list cache (adblock-cache.dat).

    standarddir knows the real data dir, including --basedir; the XDG default is the
    fallback for a run where qutebrowser's modules are absent (the tests, a plain Python).
    """
    try:
        from qutebrowser.utils import standarddir

        return os.path.join(standarddir.data(), "adblock-cache.dat")
    except Exception:
        base = os.environ.get("XDG_DATA_HOME") or os.path.join(
            os.path.expanduser("~"), ".local", "share")
        return os.path.join(base, "qutebrowser", "adblock-cache.dat")


def adblock_cache_state(mtime, now, max_age_days=_ADBLOCK_MAX_AGE_DAYS):
    """'missing', 'fresh' or 'stale' for a cache whose mtime is `mtime`.

    Pure: both timestamps are arguments, so a test can assert a week, a month or a future
    mtime without touching the filesystem, sleeping or running a browser.
    """
    if mtime is None:
        return "missing"
    return "stale" if (now - mtime) > max_age_days * 86400 else "fresh"


def adblock_refresh(path=None, now=None):
    """Re-download the lists unless the cache is fresh. Never raises.

    `path`/`now` are injectable so the decision can be tested without a real cache or a
    real clock; qutebrowser's timer calls it with neither.

    The command's own body is called instead of :adblock-update through a
    CommandRunner, because a runner is per-window (qutebrowser.misc.objects keeps none
    global) and `:config-source` can run before any window exists. If the adblock
    dependency is not loaded, the fallback is the honest one: a status-bar message telling
    the user the lists are old and ,ab exists — never a silent no-op dressed up as a
    refresh.
    """
    path = path or adblock_cache_path()
    now = time.time() if now is None else now
    try:
        mtime = os.path.getmtime(path)
    except OSError:
        mtime = None

    if adblock_cache_state(mtime, now) == "fresh":
        return

    try:
        from qutebrowser.components import adblockcommands, braveadblock

        if braveadblock.ad_blocker is None:
            raise RuntimeError("the 'adblock' dependency is not loaded")
        adblockcommands.adblock_update()        # exactly what :adblock-update runs
        return
    except Exception as exc:                    # never turn a stale cache into a config error
        reason = exc

    age = ("will be created" if mtime is None
           else "%d days old" % max(0, int((now - mtime) // 86400)))
    text = ("adblock lists are %s and the automatic refresh failed (%s) — press ,ab"
            % (age, reason))
    try:
        from qutebrowser.api import message

        message.info(text)
    except Exception:
        print("omarchy-qutebrowser: " + text, file=sys.stderr)


try:
    from qutebrowser.qt.core import QCoreApplication, QTimer
    from qutebrowser.utils import objreg as _qb_objreg

    # No QCoreApplication means no event loop — a headless run (the tests) or an early
    # --version/--help exit. Scheduling there would do nothing at best, and a timer no
    # loop ever services only earns a Qt warning, so require one.
    #
    # A QCoreApplication alone is not enough either: `qutebrowser :command` (what ,ab, the
    # greasemonkey reload and every jseval go through) creates one to talk to the running
    # instance and tears it down again, so a timer scheduled there is left on a destroyed
    # dispatcher and every CLI call ends with "QObject::startTimer: current thread's event
    # dispatcher has already been destroyed". A populated window registry means this really
    # is the browser, where the timer has somewhere to live.
    if (QCoreApplication.instance() is not None
            and _qb_objreg.window_registry
            and not getattr(sys, _ADBLOCK_SESSION_FLAG, False)):
        setattr(sys, _ADBLOCK_SESSION_FLAG, True)
        QTimer.singleShot(_ADBLOCK_REFRESH_DELAY_MS, adblock_refresh)
except Exception:
    # No Qt at all: there is no timer to set, and sourcing the config must still succeed.
    pass

# ---------------------------------------------------------------------------
# A coherent stock-Chrome identity for sites that refuse a non-Chrome client
# ---------------------------------------------------------------------------
# Two families of sites refuse QtWebEngine, and both refusals are the same problem: the
# engine's fingerprint differs from Chrome's and our privacy defaults add to the difference,
# so a managed bot-detection suite reads the browser as automated or tampered.
#
#   * Google's and Microsoft's sign-in answer "This browser or app may not be secure": the UA
#     advertised QtWebEngine (which Google classifies as an embedded browser), the client
#     hints contradicted that UA, the handshake needed a third-party cookie, and a canvas that
#     cannot be read plus a Do-Not-Track header are the classic automation tells.
#   * Sites behind managed bot-detection answer with an interstitial or a block page —
#     "We detected unusual activity from your device or network" / "Performing security
#     verification". Measured here: LinkedIn (Cloudflare interstitial, Ray ID in the page),
#     immowelt (DataDome: geo.captcha-delivery.com + a `dd` config script), Kleinanzeigen.
#
# On THESE hosts only we present a normal Chrome client: our UA without the QtWebEngine token
# (Chromium version kept, so the JS the site serves still matches the engine), client hints
# that agree with it, a readable canvas, no Do-Not-Track, and third-party cookies where a
# sign-in handshake needs them. Every other site keeps the stricter Privacy-section defaults
# above. The JavaScript half of the identity — window.chrome, navigator.userAgentData brands,
# pdfViewerEnabled — is a Greasemonkey script scoped to the same hosts:
# userscripts/omarchy-chrome-identity.js, installed by install.sh. Keep the two in step.
def _stock_chrome_user_agent():
    chromium = ""
    try:
        from qutebrowser.utils import version as _qb_version
        chromium = _qb_version.qtwebengine_versions().chromium or ""
    except Exception:
        chromium = ""
    return ("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) "
            "Chrome/%s Safari/537.36" % (chromium or "124.0.0.0"))


_stock_ua = _stock_chrome_user_agent()

# qutebrowser ships a "site-specific quirk" that sends a *Firefox* UA to
# accounts.google.com (qutebrowser#5182). On a Chromium engine that is an inconsistent
# fingerprint — the UA says Firefox while the JS/fonts/settings say Chrome — and Google
# answers it with "This browser or app may not be secure". Skip the quirk and send a real
# Chrome UA instead (the paths with /* are the same patterns the quirk uses, so ours replaces
# it either way).
try:
    _skips = list(c.content.site_specific_quirks.skip) or []            # noqa: F821
    if "ua-google" not in _skips:
        c.content.site_specific_quirks.skip = _skips + ["ua-google"]    # noqa: F821
except Exception:
    pass

# The hosts that get the stock-Chrome identity, as one list so the request overrides and the
# Greasemonkey script stay in step and adding a site is a single edit. `/*` covers every path
# on the host; the bare host covers the top-level document.
_STOCK_CHROME_HOSTS = (
    # Google / Microsoft sign-in
    "https://accounts.google.com", "https://accounts.google.com/*",
    "https://accounts.youtube.com", "https://accounts.youtube.com/*",
    "https://login.microsoftonline.com", "https://login.live.com",
    "https://login.microsoft.com", "https://account.microsoft.com",
    # Managed bot-detection (Cloudflare / DataDome)
    "https://www.linkedin.com", "https://www.linkedin.com/*",
    "https://*.linkedin.com/*",
    "https://www.kleinanzeigen.de", "https://www.kleinanzeigen.de/*",
    "https://*.kleinanzeigen.de/*",
    "https://www.immowelt.de", "https://www.immowelt.de/*",
    "https://*.immowelt.de/*",
    # Twitch sign-in. Kasada's KPSDK runs on the login page and on the noredirect callback, and
    # the auth handshake is posted through passport.twitch.tv/integrity. The integrity check
    # refuses a fingerprint that is not Chrome's (qutebrowser#7686), so the handshake never
    # finishes and the callback popup is left as a blank tab. The wildcard covers every auth
    # subdomain (noredirect, passport, auth, gql) so the request headers agree with the page.
    "https://www.twitch.tv", "https://www.twitch.tv/*",
    "https://*.twitch.tv/*",
    # Cloudflare managed challenge on the Cults3D download redirect. The bare host and every path:
    # the challenge page is served under /f/a/<token>, and the `?__cf_chl_rt_tk=` retry URL is the
    # same document.
    "https://spark.cults3d.com", "https://spark.cults3d.com/*",
)

# User-Agent: drop the QtWebEngine token, keep the real Chromium version so the JS the site
# serves still matches the engine.
for _host in _STOCK_CHROME_HOSTS:
    config.set("content.headers.user_agent", _stock_ua, _host)          # noqa: F821

# ...and the client hints have to agree with that User-Agent. QtWebEngine derives sec-ch-ua
# from its own build info, so it keeps saying "Chromium" (no "Google Chrome") while the UA
# claims Chrome — a contradiction a bot-detection suite reads as a spoofed browser. A custom
# header REPLACES the engine's (verified: exactly one sec-ch-ua is sent), so the hints can be
# made to match the UA. The grease brand and version mirror what the engine itself sends, and
# the major tracks the UA's Chromium version.
try:
    _stock_major = _stock_ua.split("Chrome/")[-1].split(".")[0]         # noqa: F821
    _stock_hints = {
        "sec-ch-ua": ('"Google Chrome";v="%s", "Chromium";v="%s", "Not=A?Brand";v="24"'
                      % (_stock_major, _stock_major)),
        "sec-ch-ua-mobile": "?0",
        "sec-ch-ua-platform": '"Linux"',
    }
    for _host in _STOCK_CHROME_HOSTS:
        config.set("content.headers.custom", _stock_hints, _host)       # noqa: F821
except Exception:
    pass

# Google's sign-in handshake reads and writes cookies in a THIRD-PARTY context, so the
# "no-3rdparty" policy set above makes it fail. Allow third-party cookies for these hosts
# only; everything else keeps the stricter policy.
for _host in _STOCK_CHROME_HOSTS:
    config.set("content.cookies.accept", "all", _host)                  # noqa: F821

# OpenRouter signs in through Clerk, whose FAPI lives on clerk.openrouter.ai. The Clerk
# SDK runs on openrouter.ai and writes its client/PKCE cookies to that other origin — a
# third-party cookie write the "no-3rdparty" default rejects. The OAuth callback then
# finds no attempt and answers err_code=authorization_invalid, even though GitHub/Google
# already authorised the user. qutebrowser evaluates this option against the FIRST-PARTY
# page URL (browser/webengine/cookies.py `_accept_cookie` uses request.firstPartyUrl), so
# the exception belongs on openrouter.ai, not on clerk.openrouter.ai.
for _host in ("https://openrouter.ai", "https://openrouter.ai/*"):
    config.set("content.cookies.accept", "all", _host)                  # noqa: F821

# Bot-detection ALSO probes canvas and reads detection headers: a canvas that cannot be read
# at all is the classic automation signal (a suite treats a blocked read as a fake or tampered
# browser, exactly as Google and Microsoft do), and send-Do-Not-Track is a further outlier. On
# these hosts only, look like a stock browser.
for _host in _STOCK_CHROME_HOSTS:
    config.set("content.canvas_reading", True, _host)                   # noqa: F821
    config.set("content.headers.do_not_track", False, _host)            # noqa: F821

# ---------------------------------------------------------------------------
# Search engines
# Override DEFAULT to change the search engine used when typing in the bar.
# ---------------------------------------------------------------------------
_default_search = os.environ.get(
    "QUTE_DEFAULT_SEARCH",
    "https://search.brave.com/search?q={}"
)

c.url.searchengines = {                                         # noqa
    "DEFAULT": _default_search,
    "g":       "https://google.com/search?q={}",
    "dd":      "https://duckduckgo.com/?q={}",
    "yt":      "https://youtube.com/search?q={}",
    "gh":      "https://github.com/search?q={}",
    "arch":    "https://archlinux.org/packages/?q={}",
    "aur":     "https://aur.archlinux.org/packages/?K={}",
    "mdn":     "https://developer.mozilla.org/en-US/search?q={}",
    "wp":      "https://en.wikipedia.org/w/index.php?search={}",
}

_start_page = os.environ.get("QUTE_START_PAGE", "https://search.brave.com")
c.url.start_pages = [_start_page]                               # noqa
c.url.default_page = _start_page                                # noqa

# ---------------------------------------------------------------------------
# KeePassXC password fill
# Uses our own qute-keepassxc-fill userscript (MIT): it speaks the same
# KeePassXC-Browser socket protocol and reuses the existing association, but
# fills forms robustly — visible-field-only (never a hidden decoy password
# field), works on multi-step username/password pages (Google, Microsoft,
# Apple), and sets values so React/Vue/Angular frameworks register them.
# First-time setup: run  :spawn --userscript qute-keepassxc-setup
# Enable Browser Integration in KeePassXC: Tools > Settings > Browser Integration
# ---------------------------------------------------------------------------
config.bind("<Alt-Shift-u>", "pass-fill", mode="insert")  # noqa
config.bind("pw", "pass-fill", mode="normal")  # noqa
config.bind("pt", "pass-totp", mode="normal")  # noqa  TOTP into focused field
config.bind(",kp", "pass-setup", mode="normal")  # noqa  KePassXC browser setup

# ---------------------------------------------------------------------------
# Keybindings
# ---------------------------------------------------------------------------
# ---------------------------------------------------------------------------
# Short aliases — what the keyhint popup (press "," and wait) and :bind show
# is the raw command string of the binding, so each plugin action gets a short
# readable alias instead of e.g. a whole jseval blob.
# ---------------------------------------------------------------------------
c.aliases.update({  # noqa: F821
    'youtube': 'open https://youtube.com',
    'twitch': 'open https://twitch.tv',
    'pass-accounts': 'spawn --userscript qute-keepassxc-fill --pick',
    'article-status': 'spawn --userscript qute-reader --status',
    'ai-site-fix': 'spawn --userscript qute-ai-fix',
    'dark-mode-toggle': 'config-cycle colors.webpage.darkmode.enabled true false',
    'pass-fill': 'spawn --userscript qute-keepassxc-fill',
    'pass-setup': 'spawn --userscript qute-keepassxc-setup',
    'pass-totp': 'spawn --userscript qute-keepassxc-fill --totp',
    # reader/reader.js loads as a page <script>, so window.omarchyReader lives in the MAIN
    # world. qutebrowser's jseval defaults to an isolated world, where that global is invisible
    # and every one of these `if(r)` guards is falsy — the binding silently does nothing. The
    # `--world=main` flag (the form the repo already documents for jseval) puts the call in the
    # same world as the script that defines the object.
    'reader-factcheck': 'jseval -q --world=main (function(){var r=window.omarchyReader;if(r){r.factcheck();}})()',
    'reader-factcheck-all': 'jseval -q --world=main (function(){var r=window.omarchyReader;if(r){r.factcheckall();}})()',
    'reader-focus': 'jseval -q --world=main (function(){var r=window.omarchyReader;if(r){r.focus();}})()',
    'reader-mark': 'jseval -q --world=main (function(){var r=window.omarchyReader;if(r){r.mark();}})()',
    'reader-mark-all': 'jseval -q --world=main (function(){var r=window.omarchyReader;if(r){r.markAll();}})()',
    'reader-next': 'jseval -q --world=main (function(){var r=window.omarchyReader;if(r){r.next();}})()',
    'reader-open': 'spawn --userscript qute-reader',
    'reader-open-article': 'jseval -q --world=main (function(){var r=window.omarchyReader;if(r){r.wheelopen();}})()',
    'reader-para-summary': 'jseval -q --world=main (function(){var r=window.omarchyReader;if(r){r.summarypara();}})()',
    'reader-prev': 'jseval -q --world=main (function(){var r=window.omarchyReader;if(r){r.prev();}})()',
    'reader-score': 'jseval -q --world=main (function(){var r=window.omarchyReader;if(r){r.score();}})()',
    'reader-summary': 'jseval -q --world=main (function(){var r=window.omarchyReader;if(r){r.summarize();}})()',
    'yt-dl-mp3': 'spawn --userscript qute-yt-dl mp3',
    'yt-dl-video': 'spawn --userscript qute-yt-dl video',
    'zoom-in': 'spawn --userscript qute-zoom in',
    'zoom-load': 'spawn --userscript qute-zoom load',
    'zoom-out': 'spawn --userscript qute-zoom out',
    'zoom-reset': 'spawn --userscript qute-zoom reset',
})

# Tabs
# `t` would be a strict prefix of stock `th` (back in new tab) / `tl` (forward in new
# tab), and qutebrowser runs a binding with a command before descending into longer
# ones — so binding it here permanently killed both. Stock `O` (open -t) covers what it
# did, so the binding is gone rather than shadowing. Same lesson as the ,d comment below.
config.bind("X", "tab-close", mode="normal")  # noqa

# Private window (opens current URL in a temp profile)
config.bind(",p", "open -p {url}", mode="normal")  # noqa

# Reload filter lists
config.bind(",ab", "adblock-update", mode="normal")  # noqa

# `,l` — what the cookie/consent userscript decided on this page.
# (Not `,cl`: `,c` is bound to the reader fact-check, and qutebrowser fires a binding as
# soon as its sequence completes, so a longer key under a bound prefix never runs.)
# The decision log is set in the userscript's own JS world, so the page cannot read it and a
# page whose banner (or drawer) was removed looks untouched — which is how a removed Appwrite
# drawer cost an afternoon. userscripts/cookie-banner-remover.js now mirrors the last 20
# decisions into a `data-omarchy-consent` attribute on <html>; this reads it back where the
# user can see it: the window title (readable with a magnifier, no extra tooling) and the
# clipboard (clipboard access is granted in user-config.py, so the page-world write succeeds).
config.bind(",l", (  # noqa
    "jseval (function(){"
    "var t=document.documentElement.dataset.omarchyConsent||'(no consent decisions on this page)';"
    "document.title='consent → '+t;"
    "try{navigator.clipboard.writeText(t)}catch(e){}"
    "})()"
), mode="normal")

# Toggle dark mode on current page.
# NB: this must NOT be bound to ",d" — qutebrowser's keybinding trie fires a
# binding the moment it has a command, even when longer bindings (",dm", ",dv")
# share the prefix, so ",d" would shadow the yt-dlp downloads. ",dt" avoids it.
config.bind(",dt", "dark-mode-toggle", mode="normal")  # noqa  toggle dark mode

# Hint mode: open in new tab
config.bind("F", "hint all tab", mode="normal")  # noqa

# Quick shortcuts: ,y YouTube, ,t Twitch
config.bind(",y", "youtube", mode="normal")  # noqa
config.bind(",t", "twitch", mode="normal")   # noqa
config.bind(",ka", "pass-accounts", mode="normal")  # noqa  choose among several accounts
config.bind(",i", "article-status", mode="normal")  # noqa  article status page (metrics, publisher, coverage, citation)

# yt-dlp download (floating terminal with live progress)
config.bind(",dv", "yt-dl-video", mode="normal")  # noqa  download video
config.bind(",dm", "yt-dl-mp3", mode="normal")  # noqa  download MP3

# Video picker: on a page that is NOT itself a video (search results, a channel,
# any list) ,dv/,dm ask qute-yt-dl to show qutebrowser hints on this `ytdl` link
# group, so you choose which video to download; on a video page the current video
# is used directly. NOTE: config.set('hints.selectors.ytdl', ...) is rejected
# ("No option 'hints.selectors.ytdl'") — the option dict must be mutated.
try:
    c.hints.selectors['ytdl'] = [  # type: ignore[index]
        'a[href*="watch?v="]',
        'a[href*="youtu.be/"]',
        'a[href*="/shorts/"]',
        'a[href*="youtube.com/live/"]',
        'a[href*="vimeo.com/"]',
        'a[href*="twitch.tv/videos"]',
        'a[href*="dailymotion.com/video"]',
    ]
except Exception:  # pragma: no cover - option shape differs between versions
    pass

# AI site fix — analyze current page and save per-domain CSS/JS/adblock fixes
config.bind(",af", "ai-site-fix", mode="normal")  # noqa  AI fix this site

# Reader mode — distraction-free article view (Readability) with local-AI
# per-paragraph / whole-article "possibly AI-written" marking and a summary.
config.bind(",r", "reader-open", mode="normal")  # noqa  reader mode

# Reader page actions (guarded: they no-op unless the current page is the reader).
# qutebrowser swallows page key events in normal mode, so the reader's own
# keyboard shortcuts only work in insert mode — these drive them from a keybinding.
config.bind(",n", "reader-next", mode="normal")  # noqa  reader: next
config.bind(",N", "reader-prev", mode="normal")  # noqa  reader: previous
config.bind(",f", "reader-focus", mode="normal")  # noqa  reader: focus
config.bind(",m", "reader-mark", mode="normal")  # noqa  reader: AI-score this paragraph
config.bind(",M", "reader-mark-all", mode="normal")  # noqa  reader: AI-score all paragraphs
config.bind(",s", "reader-summary", mode="normal")  # noqa  reader: summarize article
config.bind(",S", "reader-para-summary", mode="normal")  # noqa  reader: summarize paragraph
config.bind("<Ctrl+Up>", "reader-para-summary", mode="normal")  # noqa  summarise the current paragraph
config.bind(",e", "reader-score", mode="normal")  # noqa  reader: AI score
config.bind(",c", "reader-factcheck", mode="normal")  # noqa  reader: fact-check paragraph
config.bind(",o", "reader-open-article", mode="normal")  # noqa  reader: open focused article
config.bind(",O", "reader-factcheck-all", mode="normal")  # noqa  reader: fact-check whole article
# Enter opens the focused supporting-article preview (no-op off the reader).
# qutebrowser's default key_mappings map <Enter> (numpad) to <Return>, so a binding
# on <Enter> alone never fires for the main Return key — it must also be bound on
# <Return>. reader-open-article is guarded and no-ops off the reader; the stock
# <Return> binding (selection-follow) is caret-only and errors in normal mode, so
# this replaces a broken stock binding rather than a working one (see the collision
# guard in tests/test_integration_config_bindings.py).
config.bind("<Enter>", "reader-open-article", mode="normal")  # noqa
config.bind("<Return>", "reader-open-article", mode="normal")  # noqa

# Per-domain zoom persistence
# qutebrowser does not expose the current zoom to userscripts, so zoom is
# remembered by stepping with ,z+ / ,z- (which apply AND save the new level).
# ,z+ = zoom in one step (remembered)   ,z- = zoom out one step (remembered)
# ,zl = apply the saved level           ,zr = forget domain, back to 100%
# NB: there is deliberately NO `gd` alias for ,zl — qutebrowser binds `gd` to
# `download`, and an alias here silently took that away (the plugin's binding wins).
# Plugin shortcuts must not squat on a stock qutebrowser binding; use ,zl.
config.bind(",z+", "zoom-in", mode="normal")  # noqa
config.bind(",z-", "zoom-out", mode="normal")  # noqa
config.bind(",zl", "zoom-load", mode="normal")  # noqa
config.bind(",zr", "zoom-reset", mode="normal")  # noqa

# ---------------------------------------------------------------------------
# Per-domain tweaks
# ---------------------------------------------------------------------------
config.set("content.autoplay", True, "*.youtube.com")                    # noqa
config.set("content.autoplay", True, "*.twitch.tv")                       # noqa
config.set("content.notifications.enabled", True, "*.github.com")         # noqa

# omarchy-captcha writes captcha-bindings.py into the qutebrowser config dir. Source it only when
# it is there: qutebrowser records a config error for a missing sourced file, so an unconditional
# source would print "could not read captcha-bindings.py" on every start for anyone without the
# captcha plugin. Guarded exactly like the site-overrides.py source above.
if os.path.isfile(os.path.join(config_dir, "captcha-bindings.py")):  # noqa: F821
    config.source("captcha-bindings.py")

# ---------------------------------------------------------------------------
# Escape hatch: hand the current page to a real Chromium
# ---------------------------------------------------------------------------
# Cloudflare Turnstile and DataDome cannot be solved by QtWebEngine at all — the widget needs
# browser APIs the engine does not expose, so it stays unsolved and the form behind it never
# submits (a managed-challenge "verification failed" is the visible symptom). Presenting a Chrome
# identity (see the _STOCK_CHROME_HOSTS block above) changes how often that happens, never whether
# it can. A real Chromium solves the same widget unaided, so `,w` hands it the URL and keeps its
# own cookie jar on disk — the point is a browser that can pass the wall, so it must keep the
# logins it collects there. Guarded on the binary: no dead key on a host without Chromium.
#
# The key is a SINGLE one on a free prefix. A binding whose first key is itself bound kills the
# shorter one — qutebrowser has no timeout on a partial match, so `,cc` would stop `,c`
# (reader-factcheck) from ever firing, silently. `,c`, `,p`, `,t`, `,y`, `,z`, `,k`, `,a`, `,d`,
# `,i`, `,r`, `,n`, `,f`, `,m`, `,s`, `,e`, `,o`, `,v` and `,P` are all taken; `,w` is not.
if shutil.which("chromium"):
    config.bind(",w", "spawn chromium {url}", mode="normal")                    # noqa: F821

# ---------------------------------------------------------------------------
# Personal overrides
# ---------------------------------------------------------------------------
# user-config.py next to this file is sourced LAST, so whatever it sets wins over everything
# above — unlike autoconfig.yml (line 88), whose option values the font assignments above would
# overwrite again. Guarded like the two sources above, so its absence is not a config error.
if os.path.isfile(os.path.join(config_dir, "user-config.py")):  # noqa: F821
    config.source("user-config.py")

