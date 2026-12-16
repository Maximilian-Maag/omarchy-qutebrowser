# Ad and tracker blocking

qutebrowser does the blocking; this plugin chooses the lists and ships two of its own.
Everything lives in `config/config.py` under the *Ad blocking* section and in
`config/blocking/`.

## How a request is blocked

`content.blocking.method = "both"` turns on two independent blockers:

- **hosts** — `content.blocking.hosts.lists`, a DNS-style list of blocked hostnames;
- **adblock** — `content.blocking.adblock.lists`, ABP/filter-list syntax, parsed and
  evaluated by **Brave's adblock-rust** (the `adblock` python binding qutebrowser uses
  since 3.x).

The engine is asked one question per request — *block or not*. qutebrowser does **not**
wire `$removeparam` (or any URL-rewriting action), so a rule whose only action is to strip
query parameters never runs. Tracker blocking here is therefore **domain blocking**, not
URL rewriting.

## The list set

Our own lists come **first**, so they apply even when nothing upstream is reachable:

| List | What it covers |
| --- | --- |
| `config/blocking/youtube-ads.txt` | YouTube pre-roll/mid-roll ad endpoints, DoubleClick, AdSense, GTM. `googlevideo.com` is deliberately *not* blocked — that is the video CDN. |
| `config/blocking/trackers.txt` | ~90 unambiguous tracker/telemetry domains: analytics, session replay, fingerprinting / identity resolution, ad exchanges, social pixels, tag managers. |

Then the upstream lists add breadth:

- **Ads / general** — EasyList, AdGuard Base (without the EasyList overlap), uBlock
  Origin `filters`, `quick-fixes`, `general`, `badware`, `resource-abuse`.
- **Tracking / privacy** — EasyPrivacy, AdGuard Tracking Protection, uBlock `privacy`.
- **Regional** — EasyList Germany.
- **Annoyances** — Fanboy Annoyance, uBlock `annoyances-cookies`, AdGuard Annoyances.
- **Crypto-mining** — NoCoin.
- **Safety net** — uBlock `unbreak` (re-allows what a site needs to work).

### Lists that were dropped as subsets

Fanboy's Annoyance list is the union of the social and cookie lists, so three
subscriptions were redundant (measured 2026-11-25 against the live files, comparing
non-comment rule lines by exact text):

| Dropped list | Why | Download |
| --- | --- | --- |
| `fanboy-social.txt` | all 13,949 rules occur verbatim in `fanboy-annoyance.txt` | 408 kB |
| `fanboy-cookiemonster.txt` | 25,373 of 25,416 rules are in `fanboy-annoyance.txt`; the other 43 are cosmetic (`##`/`#@#`), which qutebrowser never applies — its adblock wrapper only calls the engine's `check_network_urls` | 908 kB |
| `uAssets/filters/annoyances.txt` | 417 bytes of header plus `!#include annoyances-others.txt`; nothing expands `!#include`, so the list contributed 0 rules | 0.4 kB |

Everything else stays. The obvious "bigger" trims do not hold up: `uAssets/filters.txt`
shares 225 of AdGuard Base's 56,638 rules, `uAssets/privacy.txt` has 1,799 rules of which
12 occur in EasyPrivacy's 56,831, and the 16 MB AdGuard Tracking list is 436k rules no
kept list contains. Dropping any of those loses coverage rather than duplicates.

Note that `uAssets/filters.txt` and `privacy.txt` themselves end in `!#include` lines;
qutebrowser does not expand them, which is why `filters-general.txt` and
`resource-abuse.txt` are also listed explicitly.


Hosts-level blocking adds StevenBlack, **haGeZi Pro** (its `wildcard/*-onlydomains.txt`
list — haGeZi no longer ships a `hosts/` directory, and qutebrowser's hosts parser accepts
the one-domain-per-line form directly), **Frogeye's first-party-tracker** list, Peter Lowe
and Dan Pollock.

## Why ship our own lists

The same reason as for `youtube-ads.txt`: blocking the well-known trackers should not
depend on an upstream list being current, reachable, or cached at all. The two shipped
lists are versioned with the plugin and are the first entries in the list set, so a fresh
install or an offline machine still blocks Google Analytics, the Facebook pixel, Criteo
and friends.

They are deliberately limited to **unambiguous** trackers. Anything that is also
site-functionality is left to the upstream lists (which carry per-site exceptions and are
paired with `unbreak.txt`), and any single site that still needs one can be handled with a
per-site `content.blocking` override.

## Diagnosing over-blocking: `,af` (qute-ai-fix)

Blocking has a failure mode the list set cannot see from the inside: it drops a resource the
page actually needs, and you get a blank or half-dead page with no cookie banner to explain it.
The `,af` AI-fix userscript now checks for exactly that. Alongside its cosmetic analysis it runs
`bin/ai-fix-overblocking`, which:

- collects the page's own subresources (script / link / iframe `src`, and `fetch()` / `import()` /
  XHR URLs inside inline scripts) from the live DOM qutebrowser
  serialises for a userscript;
- asks the **real** adblock engine about our two shipped lists and matches the hostnames in
  qutebrowser's parsed `blocked-hosts` (the union of the configured hosts lists);
- reads the on-page signatures of an **anti-adblock wall** and of a **bot-detection interstitial**
  (Cloudflare / DataDome) — a bot challenge is *not* over-blocking, and saying so is half the
  value, because a fingerprint refusal and a blocked page look identical.

It returns a verdict (`over-blocking likely` / `some page resources blocked` / `anti-adblock wall
detected` / `bot-challenge` / `clean`), which the userscript records in the fix file under
`js_overblocking` and reports in the message bar. The evidence is also handed to the model, which
is told not to attribute a bot challenge or a blocked network request to a CSS defect.

Caveat, stated so it is not mistaken for a guarantee: the check covers the **hosts** blocker and
our **own** lists. The large upstream filter lists are cached in a binary form
(`adblock-cache.dat`) that cannot be re-read here, so a rule from EasyList/uBlock that over-blocks
is not caught — the hosts lists are the aggressive ones that most often do.

```text
,af                    # on the broken page; the message bar shows the blocking verdict
```

The tool is testable on its own, too:

```text
QUTE_URL=https://www.example/ QUTE_HTML=/tmp/page.html bin/ai-fix-overblocking
```

## Why requests are not faked

The YouTube ad-free userscript used to answer ad-endpoint requests locally: `{}` with
status 200 for the player's `ad_break`, `get_midroll_info` and `log_event` calls, and
`about:blank` for the XHR path. That is what makes YouTube **stop the video**: the player
pauses the stream for an ad break, never gets a usable ad response, and never resumes —
one music video died 1.2 s in, and the endless `emptied` → `waiting` → `playing` retry loop
shows up in the console.

Measured on the same profile, same config, one variable changed:

| userscript state | result on a 10-minute video |
| --- | --- |
| unmodified (requests faked) | playback dies at 1.2 s, stream torn down, retry loop |
| request faking removed, payload stripping kept | played 385 s without an interruption and **zero** ads scheduled |
| one faked endpoint re-enabled (`ad_break`, `get_midroll_info`, `log_event` or `/pagead/`) | playback dies again |

So the ad is removed by **stripping the ad payload from the player response**, which stops
it being scheduled at all; faking the request only breaks playback. A pre-existing
`content.blocking` rule that drops an ad host is fine (those are host-level, and
`unbreak.txt` covers what playback needs) — the damage comes from answering on the
player's own API endpoints.

## An ad that still plays: race it, do not seek it

The strip covers a player response that carries the ad schedule. When an ad is scheduled
anyway — YouTube varies what it serves per session, and a break did appear on the same
video and the same config minutes apart — the fallback is skipping it. The old fallback
set `currentTime = duration`; that leaves the ad module holding the frozen last frame
until its own break handshake finishes. Measured on a mid-page navigation: two breaks sat
at `20/20` and `32/32` for 9–12 s each at 16×, and the content then stayed black for
another ~8 s before `readyState` recovered.

So the skip no longer seeks. It races the break at 16× with the sound off (`muted`, put
back to whatever the viewer had, as is the speed). Measured with the same click path: the
breaks that had a known duration passed in about a second each (`4/20 → 17/20`,
`9/48 → 40/48`) instead of sitting frozen at their end; a break that was still loading
(`duration` not yet known, `0/-1`) still held `ad-showing` for some seconds before the
video started. `video.duration` is never written, so nothing depends on the ad module
accepting a seek.

## Updating

qutebrowser caches the *parsed* lists (`~/.local/share/qutebrowser/adblock-cache.dat`) and
the hosts list (`blocked-hosts`). After a plugin change:

```
:config-source        # re-read config.py (adds the lists)
,ab                   # :adblock-update — re-download and re-parse
```

`:adblock-update` is also what refreshes the lists over time, and config.py now asks for it
itself: 15 seconds after startup it checks the cache's mtime, and if it is older than seven
days (or missing) it runs `:adblock-update`'s own implementation. The check happens at most
once per session — a `:config-source` does not schedule it again — and it never blocks
startup, because a `QTimer` defers it past the first page load. If the `adblock` dependency
is not loaded the refresh cannot run, and the status bar says so instead ("adblock lists are
N days old … — press ,ab"); the cache is never silently left stale.

`tests/test_integration_config_blocking.py` drives the decision and the callback with
injected qutebrowser modules: fresh cache → no download, stale or missing cache → exactly
one `adblock-update`, a failing update → one status-bar message and no exception.

## How it is tested

`tests/e2e/test_blocking_e2e.sh` (with `tests/e2e/blocking_driver.py`) loads the two
shipped lists into the **real** adblock engine and asserts:

- 17 known tracker/ad endpoints (Google Analytics, GTM, DoubleClick, the Facebook pixel,
  Criteo, Hotjar, Clarity, Taboola, comScore, Segment, fingerprinting, Mixpanel, the
  LinkedIn/TikTok pixels, a tag manager, and two YouTube ad endpoints) are blocked; and
- 6 real-content URLs (the page itself, YouTube watch, a YouTube image, the googlevideo
  CDN, Wikipedia, Google Docs) are **not** blocked.

That is what caught two real gaps while this list was written — Mixpanel's CDN is
`mxpnl.com`, not `mixpanel.com`, and Tealium's is `tiqcdn.com`, not `tealiumiq.com`; the
rules looked right and blocked nothing. A malformed rule in one of our lists is dropped
silently by the engine, so this check runs against the engine, not against a regex.

`tests/e2e/test_blocking_urls_e2e.sh` fetches **every list URL config.py configures** and
fails on a 404/410 — a dead list URL is invisible everywhere else, and qutebrowser reports
it only as a 404 in the status bar during `:adblock-update`. Two bad URLs (`uAssets/filters/
social.txt`, which does not exist, and haGeZi's removed `hosts/pro.txt`) shipped exactly
that way and this check is the guard. It SKIPs when the network itself is unreachable — but the
driver retries a no-response (3 attempts, backoff) before reporting it, and "offline" means *two*
probe URLs both fail, so a single flaky host shows up as a failure instead of silently skipping
the check.

`tests/test_regression_qutebrowser.py` pins the wiring (the shipped lists are in the list
set) and that every rule in our files is a `||domain^` rule.
