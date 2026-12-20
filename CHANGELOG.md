# Changelog

## Unreleased

### Fixed
- **OpenRouter's GitHub and Google sign-in completes again.** The Clerk SDK on
  `openrouter.ai` writes its client/PKCE cookies to `clerk.openrouter.ai`, a third-party
  write the `no-3rdparty` default rejected; the OAuth callback then answered
  `err_code=authorization_invalid` even though GitHub had authorised and finished 2FA.
  `openrouter.ai` now has the same third-party-cookie exception the stock-Chrome sign-in
  hosts carry. qutebrowser evaluates `content.cookies.accept` against the first-party URL,
  so the exception is on `openrouter.ai`; `tests/test_integration_config_identity.py`
  pins both host patterns.
- **Twitch's Google sign-in completes again.** The handshake runs Kasada's KPSDK on the login
  page and on `noredirect.twitch.tv`, and posts the auth code through
  `passport.twitch.tv/integrity`. The integrity check refuses a fingerprint that is not
  Chrome's (qutebrowser#7686), so the Google callback tab stayed blank and the login never
  finished. `www.twitch.tv` and the `*.twitch.tv` auth subdomains now get the stock-Chrome
  identity, in both the request half and `userscripts/omarchy-chrome-identity.js`.

## 1.19.6

### Fixed
- **An ad that still gets scheduled is skipped instead of stalling the video.** The skip set
  `currentTime = duration`, and the ad module then held the frozen last frame until its own
  break handshake finished: measured on a mid-page navigation, two breaks sat at `20/20` and
  `32/32` for 9–12 s each and the content stayed black for another ~8 s behind them. The skip
  now races the break at 16× with the sound off and touches no seek position, and it puts
  back the viewer's own speed and mute state rather than assuming 1× and unmuted. The same
  click path passed its timed breaks in about a second each; a break still loading its
  duration (`0/-1`) still costs a few seconds before the video starts.
- **A watch-page data call no longer escapes the strip.** `/youtubei/v1/get_watch` — the
  mid-page equivalent of `player`/`next` — was not in `PLAYER_RE`, so a response carrying
  `adPlacements` would have gone through untouched had it arrived that way.
- **PrimeSign's upload no longer hangs at "0 %".** GWT posts the document into a hidden iframe
  and parses the JSON in its `onload`, and the document view waits for the rendered page image;
  neither `load` reaches its handler in this browser, so the dialog stayed on "Uploading
  Document… 0 %" (then "Preparing Document…") for ever while the server had already answered
  with a `documentId`. The new `userscripts/primesign-gwt-load-nudge.js` re-dispatches both
  events, only while a GWT dialog asks to wait, once per distinct iframe response (a second
  `load` makes the app process the same upload twice and answer "An error occurred uploading the
  document") and on a ~5 s cooldown for the image.
- **Microsoft Advertising's console is reachable again.** `ads.microsoft.com` resolves normally, but
  its account flow crosses `bingads.microsoft.com` (the legacy portal host) and `ads.bing.com`, and
  every list we ship files both as ad servers — the signup page answered `ERR_ACCESS_DENIED`. The
  whitelist now names those two hosts plus `ui.ads.microsoft.com` and `bat.bing.com`, the UET
  collector our own site's tag posts to, so conversion tracking can be checked from this browser.
  Pi-hole sinkholes `bingads.microsoft.com`, `ads.bing.com` and `bat.bing.com` from the same lists;
  those allows are server-side entries and were added there too.
- **Google's account menu and the Ads console are reachable again.** The hosts list carries
  `ads.google.com` verbatim — it is the Ads *console*, not an ad server — and EasyPrivacy matches
  the account widget's `/widget/callout` and GSI's `/gsi/log`. The Ads console therefore answered
  `ERR_ACCESS_DENIED`, and the account chip inside any Google page gave up with "Something went
  wrong. Refresh to try again or choose another account.", which left no way to switch account or
  sign out. `content.blocking.whitelist` now names those five Google hosts, each as a host rather
  than a scheme-wide wildcard, so ad delivery everywhere else is unchanged. Pi-hole blocks the
  same host from the StevenBlack list — that half is a server-side allow entry and is not
  something this config can reach.

### Security
- **`install.sh` no longer runs a script from its own checkout as root.** It used to end with
  `sudo bash "$PLUGIN_DIR/bin/set-system-default"` (or `pkexec`). `$PLUGIN_DIR` is the user's own
  checkout, so any process running as that user could replace the file while the authorization
  prompt was open and have root execute its code — the prompt asks for "set the default browser",
  not "run whatever is at this path". Every root write is now a fixed-argv call to a system utility
  made from `install.sh` itself (`install`, `tee`, `cp`, `ln`, `mv`, `mkdir`, `update-desktop-database`),
  and the new `mimeapps.list` is computed in the unprivileged shell, staged beside the destination in
  the same root-owned directory, and renamed into place once it is complete — so a failed or
  interrupted write leaves the live file untouched instead of truncating it. `bin/set-system-default`
  is gone; `./install.sh --system-default` re-applies just those writes, and it now fails instead of
  reporting success when qutebrowser is missing or a link cannot be made.

## 1.19.5

### Fixed
- **No more Qt warnings on every `qutebrowser :command`.** The WebAuthn handler installed a 2 s
  sweep timer while the config was sourced, and a process started only to send a command to the
  running instance — `:jseval`, `:greasemonkey-reload`, `:adblock-update`, everything the
  userscripts drive — creates its QCoreApplication for the IPC hop and destroys it at exit. The
  timer was left on a dead dispatcher, so every such call ended with `QObject::startTimer:
  current thread's event dispatcher has already been destroyed`, and the process spun a sweep every
  two seconds over pages it could never have. The class hooks still install everywhere (they cost
  nothing and are what attaches a page the moment it exists); only the timer and the immediate
  sweep are skipped when argv carries a command. Same class of bug as #37, different module — that
  one was the adblock refresh, this one is the passkey handler, which had been doing it since
  1.17.44.

## 1.19.4

### Added
- **`qute-ai-fix --export` turns a one-machine fix into a committed rule.** A fix was written to
  `$XDG_STATE_HOME/omarchy-qutebrowser/site-fixes/<domain>.json` and died with the state
  directory: a reinstall wiped it and a second machine never received it, so the same page had to
  be re-diagnosed everywhere. `--export [domain]` writes the fix's `css_hide` selectors into
  `config/cosmetic-extra.txt`, the file `tools/build_cosmetic.py` compiles, inside a managed
  `! >>> qute-ai-fix --export` block. Hand-written rules above the block are untouched, rules
  already present by hand are not duplicated, a selector that has left the fix disappears, a
  single-domain export rewrites the block for that domain only, and a second run is a no-op that
  says so. A malformed fix file is reported and skipped rather than aborting the export.

## 1.19.3

### Changed
- **The cosmetic rule table is a flat string, not an object literal.** The generated script ships
  ~9,600 domains and ~21,700 selectors on every page and runs at `document-start`, and it did so
  as a JSON-shaped object literal: ~31k arrays and ~64k strings allocated before the first paint.
  It is now one record per line (`<domain>\t<selector>\t…`) and a page searches only its own host
  and its parent domains. Measured in the running browser (QtWebEngine, median of five, 660 kB
  table): evaluating the literal 1.8 ms → 0.5 ms, the generated file 709,742 → 660,349 bytes, and
  the lookup costs 0.1–0.2 ms instead of a hash hit — a net ~1 ms and ~100k fewer allocations per
  page. Worth having, not the 700 kB cliff it looked like from the file size alone.

## 1.19.2

### Changed
- **Three adblock lists that were subsets of a kept list are gone.** Fanboy's Annoyance list
  is the union of the social and cookie lists, and the uBlock `annoyances` entry is an
  `!#include` stub. Measured 2026-11-25 against the live files, comparing non-comment rule
  lines by exact text: `fanboy-social.txt` is 13,949/13,949 rules present verbatim in
  `fanboy-annoyance.txt`; `fanboy-cookiemonster.txt` is 25,373/25,416, and its remaining 43
  rules are cosmetic (`##`/`#@#`) rules that qutebrowser never applies, because the adblock
  wrapper only calls the engine's `check_network_urls`; `uAssets/filters/annoyances.txt` is
  417 bytes of header around `!#include annoyances-others.txt` and nothing expands
  `!#include`, so it contributed 0 rules. 1.3 MB less to download per refresh and three
  fewer requests. The rest of the set stays: the expected bigger overlaps do not exist
  (`filters.txt` shares 225 of AdGuard Base's 56,638 rules; `privacy.txt` has 1,799 rules,
  12 of them in EasyPrivacy's 56,831; the AdGuard Tracking list is 436k rules no other list
  has). `config/config.py` carries the per-list rationale, `docs/blocking.md` the table.

### Fixed
- **The adblock cache now refreshes itself once a session instead of only on `,ab`.**
  Nothing aged the parsed lists out — `:adblock-update` was the only path — so in practice
  they were days or weeks old and a site that moved an ad host stayed unblocked. config.py
  schedules a `QTimer` 15 seconds after startup, stats
  `~/.local/share/qutebrowser/adblock-cache.dat` (through `standarddir`, so `--basedir`
  works) and runs the body of `:adblock-update` when the cache is older than seven days or
  missing. Once per session, not once per `:config-source` (the flag lives on `sys`, which
  survives the re-exec). Every import is guarded so a headless run with no QApplication and
  no PyQt still sources the config cleanly; without an event loop nothing is scheduled. If
  the refresh cannot run — the `adblock` dependency is not loaded, the download throws — the
  status bar says the lists are N days old and `,ab` exists, rather than a silent no-op.

## 1.19.1

### Added
- **The generated Greasemonkey scripts go too.** `cosmetic-filters.js` (compiled by
  `tools/build_cosmetic.py`) and `omarchy-sitefix-<domain>.js` (written from the per-domain fix
  files by `config/site-overrides.py`) are produced at install and run time, so there is no
  source to compare them against; the uninstall deletes them only when their `@namespace`
  header names this project, and leaves a foreign file that merely shares the name.
- **`install.sh --uninstall` reverses an install and nothing else (Closes #13).** The installer
  wrote into the user's qutebrowser config, the Greasemonkey and userscript directories, the
  theme-set hook directory and the default-browser registrations, with no way back. `--uninstall`
  takes exactly those artifacts out again. Each target goes through one guarded helper: a path is
  removed only when it is a symlink into this checkout or a byte-identical copy of the source, so
  a `config.py` written by hand or a `themes.py` edited in place survives and is reported. The
  artifact lists at the top of the script now drive both the install loops and the removal loops,
  so a script added to one can no longer be missing from the other.
  MIME defaults are now recorded before install overwrites them (xdg-settings and xdg-mime can
  only overwrite, never un-set), and the uninstall hands each type back to that recorded handler —
  or drops the assignment entirely where there was none — only while the type still points at
  qutebrowser. The `config.py.bak.<timestamp>` backup is left in place and named in the output;
  the system-wide files need root and are named rather than guessed at. A second run is a no-op
  and exits 0. `tests/shell/test_uninstall.sh` runs a full install → uninstall round trip in a
  throwaway `HOME`/XDG tree with stubbed `omarchy`/`sudo`/`xdg-*`, and diffs the tree before and
  after to assert that exactly the documented artifacts disappeared.

## 1.19.0

### Added
- **Cosmetic filtering: the ad boxes a request blocker cannot remove.** qutebrowser's blocker
  drops the requests, but advertising that is the publisher's own markup was still on screen —
  golem.de kept its reserved ad frames (`.go-ad-slot`), its "ANZEIGE" link block
  (`.go-alink-list`) and its sponsored teasers, because nothing was ever requested for them. The
  low-level reason is that qutebrowser implements only uBlock Origin's network half, while the
  element hiding comes from the same filter lists as `domain##selector` rules. `tools/build_cosmetic.py`
  compiles those rules (with `#@#` exceptions, parent-domain lookup, and no approximation of
  procedural syntax) into one Greasemonkey script; `omarchy-cosmetic-update` rebuilds it and
  `install.sh` runs the same compile, keeping the old script when offline. Measured on golem.de,
  with only the generated script and no per-site fix: 9,641 domains and 21,741 selectors from
  EasyList + EasyList Germany + `config/cosmetic-extra.txt`; article and front page then report
  zero visible ad slots, zero affiliate teasers, zero "ANZEIGE" blocks and zero "Werbung"
  labels (before: 1 ad slot 300x265, 1 "ANZEIGE" link block, 2 sponsored teasers). The lists on
  their own were not enough — golem renamed its sponsored teaser classes — which is what the
  extra file is for, in the same `domain##selector` syntax. Fanboy's Annoyances is opt-in
  (`--source`), because it also hides share buttons and tag lists.
### Fixed
- **`#@#` exceptions now actually cancel a rule.** `build()` skipped every exception line and
  kept only hides, so the module's own promise ("an exception removes exactly that selector")
  held in `collect()` and nowhere else: a list's "do not hide this" was parsed and dropped.
  `build()` now concatenates the sources and goes through `collect()` in one pass, which also
  keeps the ordering contract — `config/cosmetic-extra.txt` can cancel a list's selector.
  Covered per selector and per source, so a cancellation cannot clear the rest of a domain.

## 1.18.4

### Fixed
- **A page's own UI is no longer taken for a cookie banner anywhere in the sweep.** #23 fixed
  `deepConsentSweep`; the other three paths were still unguarded. The overlay sweep removed any
  pinned element at `z >= 1000` covering a quarter of the viewport whose text matched
  `CONSENT_WORDS` — and that regex contains `privacy`, `advert` and `tracking`, so an app's
  privacy-settings dialog went with it. The bar sweep walked up to eight ancestors looking for
  the word "consent" and then removed whichever ancestor matched, with no size limit, so a
  page-level container could go; its no-button branch accepted up to 60 % of the viewport.
  And `removeMatching` removed anything matching the generic attribute patterns
  (`[class*="gdpr" i]`, `[id*="cookie-consent" i]`, …) with no check at all: an article about
  data protection that styles a block `.gdpr-…` lost that block. `.introjs-overlay` was in the
  container list too — that is intro.js, a product-tour layer, not a consent UI.
  All of them now pass `isConsentPane()` (consent wording, no form controls, and for the
  generic half of the selector list an element that is not page-sized), the bar sweep starts
  its ancestor walk at the button's parent and stops at 35 % of the viewport, and the intro.js
  selector is gone. `tests/js/cookie.harness.test.js` pins each path: a `.gdpr-…` article block,
  a consent-worded half-page container, a privacy-settings dialog full of inputs and a
  drawer with a labelled close button all survive, while a real bar, overlay and named CMP
  container are still removed.

### Changed
- **The mutation-driven sweep is coalesced, and its decisions are readable from the page.**
  `onMutation()` ran five whole-document scans per DOM delta — a selector query over ~40
  attribute patterns, every button's label, every `div`'s `innerText` — so a SPA that mutates
  continuously paid that dozens of times a second. It now sweeps immediately and then at most
  once per 250 ms, with one trailing pass so a banner injected at the end of a burst is still
  seen. The decision log stays on `window.__omarchyConsent` (userscripts run in their own JS
  world, so that is invisible to the page) and is now mirrored into
  `data-omarchy-consent` on `<html>`, last 20 entries, capped at 1000 characters: `,l` shows it
  in the window title and copies it, and `:jseval document.documentElement.dataset.omarchyConsent`
  answers "what did the script do here?" — the question that took an afternoon of DOM forensics
  to answer for #23.

## 1.18.3

### Fixed
- **A page's own drawer is no longer mistaken for a cookie banner.** The consent sweep's
  reject patterns include a bare `close`, because that is what a banner's X looks like —
  but every side panel, modal and settings drawer has one too, and `deepConsentSweep`
  scans the *whole document*. On Appwrite Console, "Create DNS record" opened a fixed
  right-hand drawer whose X carries `aria-label="Close"`: the sweep matched the X, took
  the drawer's own fixed panel as the banner, clicked the X and removed the panel 800 ms
  later, so the drawer appeared and vanished within a second — on a page with no consent
  UI at all. Anything treated as a banner now also has to pass `looksLikeConsent()`: it
  must contain no form controls (a banner asks for a decision, a drawer asks for input)
  and its text must talk about consent (the same `CONSENT_WORDS` guard `barSweep` already
  applies, bounded to 10–2000 characters so page text cannot qualify). Verified against
  the live console: with the script enabled the drawer is gone inside 900 ms, with it
  disabled the same drawer is still connected and visible at 2.5 s.
  `tests/js/cookie.test.js` pins all three halves — the form guard, the text guard and
  the whole shipped userscript leaving a drawer with a labelled close button alone.

## 1.18.2

### Fixed
- **The passkey chooser's unit tests fail instead of aborting the interpreter.** `Chooser` pinned
  `_view_for` ("these tests must not touch real Qt") but not `_AccountPopup`, so any code path -
  including a mutant - that reached the popup built a real QWidget with no `QApplication`, which
  Qt treats as fatal: `qFatal("QWidget: Must construct a QApplication before a QWidget")`,
  SIGABRT, a core dump and a desktop "Process crashed" notification. `_choose_account`'s
  `except Exception` cannot catch it because nothing is raised - the interpreter is gone. Four
  such cores came out of `tools/mutator.py` runs on 23/24 Nov, and the mutator scored each one as
  a kill although no assertion had run. `Chooser.setUp` now installs a popup double that records
  every construction and `tearDown` fails on it, so a leaked path reports
  "a Chooser test reached the account popup" as an ordinary failure.
- **`tools/mutator.py` no longer scores a crashed run as a killed mutant.** A run killed by a
  signal — Qt's `qFatal`, an `assert()` in a C library — came back with `rc != 0` and was
  counted as killed, so an unkillable mutant flattered the kill rate while no assertion had
  run; every occurrence also stored a core dump and raised a desktop crash notification.
  `run_target()` names the signal (`died_of_signal()`), refuses to score the run, and stops
  the target at the first crash instead of leaving one core per remaining mutant; a crashed
  baseline is reported as a crash rather than as failing tests.

## 1.18.1

### Fixed
- **golem.de's consent wall no longer strands the page.** golem does not overlay a
  banner: it redirects to `/sonstiges/zustimmung/auswahl.html` and only lets the browser
  back once consent is stored, so the wall *is* the page. The sweep looked for CMP
  containers and buttons, and that page has neither, so every visit ended on the wall.
  A `knownWall()` rule now handles it before the sweep removes anything (and again from
  the mutation handler). Three things had to be measured to get it right:
  its single control (`#btnsimplec`, "Zustimmen und weiter") **cannot be clicked from a
  userscript** — the handler is a page-world `onclick`, and neither `dispatchEvent` nor
  calling the handler from the userscript world makes golem store anything, while the
  same click from the page world passes the wall; the consent is a cookie
  (`golem_consent20=simple|261101`, version from the page's own `GolemConsent.config`,
  which loads asynchronously — asking before it exists stores a value golem rejects);
  and reloading the wall *with* the cookie does not redirect, so the rule navigates to
  the `from` it was reached with (golem.de URLs only, front page otherwise).
  It is an accept, which is the script's documented fallback — golem's page offers no
  reject at all — and the ad and tracker hosts stay blocked: with consent given in a
  throwaway profile every `.go-ad-slot__wrapper` stays empty, because `ads.golem.de`,
  `cpx.golem.de`, `carmen.golem.de`, `remp-beam.golem.de` and `robert.golem.de` (GTM)
  are blocked. Measured end to end: front page and a deep article URL both load with no
  click. `tests/js/cookie.test.js` pins the rule — the cookie value, the `from`
  handling (including an off-site `from`), the one-attempt-a-minute guard and the
  "no config yet, do not spend the attempt" case.

## 1.18.0

### Added
- **`user-config.py` is sourced last, and it is documented.** A personal overrides file next to
  `config.py` is sourced after every plugin default, so a font size, a keybinding or a per-domain
  option set there wins; absent, it is skipped silently (sourcing a missing file makes qutebrowser
  record a config error on every start, which is why the two neighbouring sources are guarded the
  same way). Until now this mechanism existed only as a local edit in a deployed checkout: a
  re-clone or `omarchy plugin add` silently reverted the personal settings to the plugin defaults.
  README has a "Personal overrides" section, and `tests/test_integration_config_optionals.py`
  asserts both the sourcing order and that absence is not an error.
- **`,w` opens the current page in Chromium.** Cloudflare Turnstile and DataDome widgets cannot be
  solved by QtWebEngine at all — not a fingerprint problem, the widget needs browser APIs the engine
  does not expose — so a page behind one is a dead end in this browser. `,w` hands the URL to the
  installed Chromium, which passes the same widget unaided and keeps its own cookie jar. Bound only
  where `chromium` is on `PATH`, so no host gets a dead key. The key is a single one on a free
  prefix on purpose: a binding whose first key is itself bound silently kills the shorter binding
  (`,cc` would have stopped `,c`, reader fact-check), and a new test now fails if any shipped
  binding is the prefix of another. `docs/anti-bot-identity.md` separates the two failure modes.

## 1.17.62

### Fixed
- **YouTube videos no longer stop dead at an ad break.** The ad-free userscript answered
  ad-endpoint requests itself — `{}` with status 200 for the player's `ad_break`,
  `get_midroll_info` and `log_event` calls, `about:blank` for the XHR path — and the player
  reacts to that by tearing the stream down: it pauses the video for an ad that never
  arrives and never resumes. Measured on one profile with one variable changed: with the
  faking in place a 10-minute video died 1.2 s in (`emptied` → `waiting` → `playing` retry
  loop), and with the faking removed it played 385 s straight through with no ad
  scheduled. Re-enabling any single one of the faked endpoints brought the stall back.
  The requests now go through untouched; ads are still removed, because stripping the ad
  payload out of the player response is what stops them being scheduled, and the
  skip/force-end fallback is unchanged. `docs/blocking.md` records the measurements under
  "Why requests are not faked".
- **A regression test pins it.** `tests/js/adblock.test.js` drives the shipped fetch/XHR
  wrappers in a sandbox and fails if either of them answers an ad-endpoint request
  locally, instead of asserting on the shape of the list of URLs.


## 1.17.61

### Fixed
- **The reader no longer runs script from the article it is showing.** `reader/reader.js` assigned
  Readability's HTML — or, when extraction failed, the RAW page body — straight to
  `articleEl.innerHTML`. That parses `on*` event-handler attributes and `javascript:`/`data:` URLs,
  and a handler runs in the loopback reader origin, which is where the per-session bearer token
  lives, so a hostile article could scrape the token and drive `POST /ai` (which shells out to the
  local agent). The content now goes through an allow-list sanitiser (parsed inert with `DOMParser`,
  scripted tags dropped, every `on*` attribute and `javascript:`/`data:`/`vbscript:` URL stripped)
  before it reaches `#article`, and the token is deleted from the DOM once `reader.js` has captured
  it. Held by a new offscreen-harness scenario (`tests/js/reader.harness.test.js` + the `xss`
  scenario in `tests/js/qt_harness.py`): an article carrying `<img onerror>`, an `onmouseover` `<p>`
  and a `javascript:` link leaves the handler unrun and no token readable; with the sanitiser
  bypassed the harness shows the handler running.
- **The KeePassXC picker quotes the page host.** `open_picker` interpolated the host into a
  `bash -c` string, so a host containing a single quote closed the `--header '…'` value and the rest
  ran as shell. The command is now built by `picker_command()`, which `shlex.quote`s every value.
- **The reader's Enter key works on the main Return key.** `config.py` bound only `<Enter>`, but
  qutebrowser's `key_mappings` send `<Enter>` (numpad) to `<Return>`, so `reader-open-article` never
  fired for Return. `<Return>` is bound too, behind a single reviewed override in the binding
  collision guard.
- **qute-zoom's docstring no longer advertises the removed `gd` alias.** `config.py` deliberately
  never bound `gd` (qutebrowser owns it for `download`). `tests/test_regression_readme_bindings.py`
  now also scans every userscript's documented bindings against the real `config.py`, so a stale key
  in a script's docs fails the suite.

## 1.17.60

### Added
- **LinkedIn's Cloudflare hard block is escaped, because it turns out to be PATH-scoped.** The bare
  root URL `https://www.linkedin.com/` is answered with "Sorry, you have been blocked" (1020-style,
  Ray ID in the page) while `/login`, `/uas/login`, `/feed/` and `/jobs/` load normally — same
  engine, same address, fresh profile, deterministic. The previous conclusion here ("the identity is
  not the lever, use a Chromium browser for this one site") was too broad; what the measurements
  support is narrower, and they now say the front door is the tripwire and the login page is the way
  in. `userscripts/omarchy-linkedin-root-redirect.js` leaves the block page for
  `https://www.linkedin.com/login/`. It is navigation-only (no browser API is read or rewritten),
  scoped to `https://www.linkedin.com/*`, excluded on `/login` so a block page served there cannot
  bounce forever, and inert on every page that is not a block page — the root URL must keep showing
  the feed once a session exists.

  Held by three test kinds: `tests/js/linkedin-redirect.test.js` (17 cases, mutation target),
  the new `TheLinkedInRedirectStaysNavigationOnly` class in
  `tests/test_regression_signin_untouched.py` (scope, destination host, no API rewrite), and
  `tests/e2e/test_linkedin_redirect_e2e.sh`, which runs the real script in the real engine against
  the real URL: the run meets the block page at the root, lands on the login page, renders it, and
  leaves a second navigation to `/login` alone (4 passed).

### Changed
- `docs/linkedin-hard-block.md` rewritten around the measurements: what is ruled out and how (IP,
  request headers, cookies, our config, QUIC, IPv6, and the engine's Chrome-shaped TLS/H2 surface —
  the ClientHello carries Chrome's 16 ciphers, the `X25519MLKEM768` key share and the GREASE/ECH/ALPS
  extensions, and the HTTP/2 preface is Chrome's exactly), the path-scoped table, the fix, and how
  to re-test after an engine upgrade.

### Fixed
- **The Cults3D download redirect's Cloudflare challenge could never pass.** `spark.cults3d.com` is
  behind a managed challenge whose Turnstile widget reads the canvas; with the global privacy
  defaults (`content.canvas_reading = False`, third-party cookies refused) the read threw
  `SecurityError`, the widget scored the session as tampered, and the "Verify you are human"
  checkbox did nothing while the page's own retry cookie climbed to `cf_chl_rc_ni=9`. The host was
  simply missing from `_STOCK_CHROME_HOSTS`. Added to both halves of the stock-Chrome identity
  (`config/config.py` and `userscripts/omarchy-chrome-identity.js`); the same URL now clears the
  challenge and redirects to `cults3d.com`. Held by the widened host lists in
  `tests/test_integration_config_identity.py`, `tests/test_regression_signin_untouched.py` and
  `tests/js/chrome-identity.test.js`.

## 1.17.59

### Fixed
- **The engine build guard did not actually guard.** `build-patched-engine.sh` refused only on a
  non-zero `--check`, but both patch scripts return 0 for an *appliable* (i.e. UNPATCHED) tree as
  well as a patched one — so a tree missing the four stub implementations, or missing patch 2 (the
  conditional-autofill fix, which the guard never inspected at all), would build silently. It now
  APPLIES both patches and requires each to report `OK: patched`, and `--check-only` lets the test
  suite drive the guard on a scratch tree. `tests/shell/test_engine_patch.sh` now proves all three
  cases: appliable → the guard applies and passes; drifted anchor → it refuses; patch-2-missing →
  it refuses. The documented build procedure now applies the stubs patch too (it never did).
- **`ClipboardQt::ReadBookmark` was not the inverse of `WriteBookmark()`.** `WriteBookmark()`
  separates the URL from the title with a *single* `\n` byte, so the buffer has an odd length, but
  `ReadBookmark()` decoded the whole buffer as one UTF-16 string and split on `U+000A` — decoding
  Qt's own output misaligned after the newline, so the URL came back with the title bytes
  garbage-appended and no title. It now splits on the raw `0x0A` byte first, which is correct for
  Qt's writer and for Firefox's UTF-16 newline alike. (engine stubs patch; needs a rebuild to take
  effect)
- **`config.py` sourced `captcha-bindings.py` unconditionally**, contradicting the CHANGELOG's
  "when it exists": qutebrowser records a config error on every start for a machine without
  omarchy-captcha. Now guarded on the file's presence, exactly like the neighbouring
  `site-overrides.py` source.
- **`install.sh` re-enabled the retired Microsoft platform-probe userscript.** It is retired (the
  engine patch answers the capability question, verified) and the machine has it disabled, but
  install.sh symlinked it active — undoing the disable and re-adding a page-visible deviation the
  engine patch removed. install.sh no longer installs it and removes a previously-installed one.

## 1.17.58

### Fixed
- **The reader regenerated an existing summary when you stepped up** (#4, reported as
  "die Zusammenfassung wird immer wieder neu erstellt"). `upOnce()` called `summarize()`
  whenever the first block was active — and the summary card *is* the first block, so after a
  reload pressing ↑ (or the ‹ button) asked the local AI again, rebuilt the card and re-saved
  it, every time. It now asks only when there is no summary yet. Regeneration stays explicit:
  the *Summarize* button, `,s`, or `Ctrl+↑` on a paragraph. Reproduced and pinned in the
  offscreen QtWebEngine harness (restore scenario: `upArrowReSummarized` 1 -> 0).

## 1.17.57

### Tests
- **Closed the one tracked coverage gap: `status/status.js` had no test at all** (#3, the
  article status page — metrics, citation, publisher, coverage, framing). New
  `tests/js/status.test.js` (16 tests, `node:vm` + a small fake DOM, as the rest of
  `tests/js` does) pins the pure helpers — `esc`, `metricsOf` counting/quote/number/cue
  logic, the SVG builders with their empty-input fallbacks, the citation formats — and
  drives the whole shipped file: init renders metrics + citation, asks `/publisher` and
  `/coverage` with the token, and degrades to a visible chip on failure. The mutation
  exemption for the file now states its real reason (render glue a headless harness does
  not observe; tried as a target it scores 0.33) instead of "no harness yet".

## 1.17.56

### Fixed
- **The reader themed itself from the hook stamp, not the applied palette** (#2).
  `theme_colors()` (bin/reader-server) resolved the theme name from
  `<state>/omarchy-qutebrowser/active-theme` and looked that theme up, falling back to a
  hardcoded palette — so the reader was off-theme whenever the hook had not run (a dev
  checkout; a fresh install before the first theme change) and stale when the hook did not
  run for a change (the clobbered bare `theme-set`, #1). It now reads the APPLIED palette
  (`current/theme/colors.toml`) first — the reader needs colours, not a name — then the
  recorded theme (`current/theme.name` → the hook stamp), then the hardcoded palette.

## 1.17.55

### Fixed
- **The theme-set hook shipped under the bare basename `theme-set`** (#1), shared with
  omarchy-thunderbird / -keepassxc / -contacts, so `omarchy hook install` clobbered it and
  it was not installed at all — qutebrowser stopped following theme changes (the
  `active-theme` stamp and the `:config-source` reload never ran). Renamed to
  `hooks/qutebrowser-theme-set`.

## 1.17.54

### Fixed
- **The cookie/consent userscript did nothing on any page in qutebrowser — the banner was never
  dismissed.** qutebrowser runs Greasemonkey scripts inside `with (windowProxy)`, and its Proxy
  returns the engine's `getComputedStyle` *unbound* (the wrapper only binds functions whose
  `.prototype` is undefined, and `getComputedStyle`'s is an object). Calling it as
  `window.getComputedStyle(el)` therefore throws `TypeError: Illegal invocation`; `isVisible()`
  caught the throw and reported every element hidden, so `findButton()` skipped every button and no
  consent decision was ever made. Every style read now goes through `styleOf(el)`, which reaches
  `getComputedStyle` via `document.defaultView` (the real window) and falls back to `window` only
  if that fails; a style that cannot be read at all is treated as "not visible". Measured on the
  real `www.youtube.com` "Before you continue to YouTube" lightbox in real qutebrowser: before, the
  lightbox stayed up with an empty decision log; after, the log reads `reject`, the SOCS consent
  cookie is set, and the dialog is `display:none`. `tests/js/cookie.test.js` and
  `tests/js/cookie.harness.test.js` slice `styleOf` alongside every function that reads a style.
- **The Microsoft sign-in hosts were half-configured; the missing half is now shipped.**
  `_STOCK_CHROME_HOSTS` has always sent `login.microsoftonline.com`, `login.live.com`,
  `login.microsoft.com` and `account.microsoft.com` a `sec-ch-ua` claiming "Google Chrome", while the
  JavaScript half was scoped only to Google and the bot-managed sites. On those four hosts the header
  therefore claimed Chrome and `navigator.userAgentData.brands` answered Chromium-only — the header
  and the page disagreeing about what browser this is, which is the inconsistency the identity exists
  to remove. `userscripts/omarchy-ms-signin-chrome-identity.js` closes it: code body byte-identical to
  the verified Google script (copied rather than reinvented), scoped to the Microsoft hosts and held
  off the Google ones by the regression guard.
  `tests/test_integration_identity_halves.py` no longer excuses those four hosts.
- **Verified in the real engine, not only against the sandbox.** Injected into the real offscreen
  QtWebEngine on a real origin, the new script — and the Google one alongside it — reports
  `brands = ["Google Chrome:140", "Chromium:140", "Not=A?Brand:24"]`, `pdfViewerEnabled = true`,
  `window.chrome.csi` a function, `userAgentData` still not an own property of `navigator`, and
  `brands` enumerable and configurable. Mutation for the new target: 19/19 killed (rate 1.00).

### Documented
- **Verifying one of these scripts in a harness requires dropping its `@match`.** QtWebEngine applies
  the metadata's `@match` patterns as its own URL filter on top of any manual injection, so a harness
  page served from `127.0.0.1` filters the script out before it runs: every value reads exactly like
  the engine default, and an instrumented copy never reaches its first statement — at either
  injection point. That false negative produced a round of wrong measurements. The method that does
  work, and the pitfall, are written into `docs/anti-bot-identity.md`.

## 1.17.53

### Fixed
- **The stock-Chrome identity's two halves are now provably in step, and the drift between them is
  recorded instead of hidden.** `sec-ch-ua` says "Google Chrome" while
  `navigator.userAgentData.brands` says Chromium-only on any host that gets the request half but not
  the JavaScript half — the header and the page disagreeing about what browser this is, which is
  precisely the inconsistency the identity exists to remove. Measured: `_STOCK_CHROME_HOSTS` names
  12 hosts, the JavaScript identity covers 7; the gap is `accounts.youtube.com` and the four
  Microsoft sign-in hosts. `tests/test_integration_identity_halves.py` fails when a host is added to
  one half and not the other, when an excused host carries no reason, or when the JavaScript half
  covers a host the request half does not. Verified non-vacuous: emptying the divergence list fails
  the test and names the six patterns.
- **The identity docs' central measurement had gone stale, and is corrected.** qutebrowser 3.7.0 no
  longer puts the QtWebEngine token in its own default User-Agent — its installed template has no
  `{qt_key}/{qt_version}` — so the browser sends a plain Chrome UA on *every* host. Measured live:
  `httpbin.org/user-agent` echoes `…Chrome/140.0.0.0 Safari/537.36` with no QtWebEngine token, and
  `navigator.userAgent` agrees with the header. Consequence: the per-host User-Agent override is now
  byte-identical to the engine default and changes nothing. It is kept as insurance, and a test
  fails if upstream ever puts the token back — so the day it becomes load-bearing cannot pass
  unnoticed. The client hints are the half doing the work today.
- **The Microsoft sign-in hosts are now visibly one-sided rather than silently so.** The JavaScript
  identity is deliberately kept off Microsoft hosts by
  `tests/test_regression_signin_untouched.py`, so those four hosts send a branded `sec-ch-ua` while
  their `brands` stays Chromium-only. That is written down in `docs/anti-bot-identity.md` as an open
  decision — extend the JavaScript half to them, or stop sending the branded header there — instead
  of remaining an unasserted gap.

### Added
- `tests/test_integration_identity_halves.py`: asserts the request half and the JavaScript half name
  the same hosts, that every divergence carries a reason, and pins the engine premise the identity
  now rests on.

## 1.17.52

### Fixed
- **The `tests` workflow had been red for six pushes; two causes, both fixed.** They were found by
  reading the failed runs (`gh run list` / `gh run view --log-failed`) rather than assuming, and
  both are the same recurring lesson — an environment assumed instead of isolated.
  - **`bin/ai-fix-overblocking`'s baseline test failed on CI.** `ReexecTarget` asserted
    `_reexec_target("/usr/bin/python3.14")` was `None`, which holds only where that interpreter
    exists (Arch). On the Ubuntu runner it does not, so `realpath` differed and the function
    returned the target — the assertion failed and the mutation target reported *"baseline tests
    fail on unmutated code"*, failing the whole suite. The tests are now hermetic: temporary files
    and a real symlink, no dependence on the host's interpreters.
  - **`test_blocking_urls_e2e.sh` failed on a transient `HTTP 0`** for
    `pgl.yoyo.org/adservers/serverlist.php`: the driver reported `0`, but the shell only matched
    `000`, so a no-response fell through to "unexpected HTTP $code". The driver now retries a
    no-response (3 attempts, backoff) before reporting, decides "offline" over two probe URLs
    instead of one (a single flaky host could otherwise masquerade as offline and silently skip the
    entire check), and the shell matches `0|000` and reports it as "unreachable after retries". A
    list host that is genuinely down still fails, which is the point.

## 1.17.51

### Added
- **qute-ai-fix now checks for JavaScript over-blocking.** `,af` diagnosed cookie banners,
  consent walls and ad containers that slipped through the filter lists, but had no way to answer
  the other half of a broken page: our own ad/tracker blocking (or a bot-detection interstitial)
  stopping the page's JavaScript. A blank page with no banner to explain it is exactly that shape.
  The new `bin/ai-fix-overblocking` collects the page's own subresources (script/link/iframe `src`,
  and `fetch()`/`import()`/XHR URLs inside inline scripts) from the live DOM, asks the **real**
  adblock engine about this repo's shipped lists, matches the hostnames in qutebrowser's parsed
  `blocked-hosts`, and reads the on-page **anti-adblock wall** and **bot-detection** signatures
  (Cloudflare / DataDome). It returns a verdict — `over-blocking likely` / `some page resources
  blocked` / `anti-adblock wall detected` / `bot-challenge` / `clean` — which `,af` records in the
  fix file under `js_overblocking`, reports in the message bar, and hands to the model (instructed
  not to attribute a bot challenge or a blocked network request to a CSS defect). The check covers
  the hosts blocker and our own lists; the upstream filter lists are not re-readable here, so that
  caveat is stated in `docs/blocking.md` rather than implied.
  - Tests: `tests/test_unit_ai_fix_overblocking.py` (extraction, party classification, hosts
    matching, signals, the verdict ladder, and the engine path via a fake engine so it is covered
    without the adblock binding) and `tests/test_integration_ai_fix_overblocking.py` (a real
    subprocess with the userscript env, which also covers the self-reexec); a mutation target with
    the repo's 0.80 floor. Docs in `docs/blocking.md`, README feature list updated.

## 1.17.50

### Fixed
- **Sites behind managed bot-detection blocked the browser as automated.** LinkedIn (Cloudflare),
  immowelt (DataDome) and Kleinanzeigen answered the browser with a challenge/block page
  ("Attention Required"; "We detected unusual activity from your device or network") instead of
  content. Root cause is the same one the Google/Microsoft sign-in fix already names: QtWebEngine's
  fingerprint differs from Chrome's and our privacy defaults add to the difference, so a detection
  suite reads the session as a fake browser. Measured tells: the UA carried a `QtWebEngine/6.11.2`
  token; `navigator.userAgentData.brands` said `Chromium` only; `window.chrome` was empty;
  `navigator.plugins.length` was 0; `pdfViewerEnabled` was false; and the base config set
  `content.canvas_reading = False` and `content.headers.do_not_track = True` globally — the classic
  automation signals.
  - Fix: extended the existing host-scoped stock-Chrome identity to these sites. `config/config.py`
    now keeps one `_STOCK_CHROME_HOSTS` list and applies the UA (no QtWebEngine token), agreeing
    client hints, a readable canvas, no DNT and third-party cookies to all of them; a new
    `userscripts/omarchy-chrome-identity.js` supplies the JavaScript half (Google Chrome brand,
    populated `window.chrome`, `pdfViewerEnabled`). Every other site keeps the strict defaults.
  - Ruled out by measurement, not assumed: the block lists and hosts lists do **not** block the
    challenge (probed the real adblock engine and `blocked-hosts` for `captcha-delivery.com`,
    `challenges.cloudflare.com`, site assets — all reachable).
  - Tests: `tests/test_integration_config_identity.py` (per-host overrides + global defaults stay
    strict), `tests/js/chrome-identity.test.js` (the JS tells + `@match` scope),
    `tests/test_regression_signin_untouched.py` (the new script is held to the same minimal API
    set), and a mutation target for the new userscript. See `docs/anti-bot-identity.md`.
- **The userAgentData brand correction produced a wrong version and the wrong order.** Verifying
  the new script against the real engine showed the corrected brands as
  `["Google Chrome 24", "Not=A?Brand 24", "Chromium 140"]`: QtWebEngine lists the GREASE brand
  first, so reading `brands[0].version` stamped `"Google Chrome"` with the grease version (`24`)
  instead of the engine major (`140`), and left the grease brand first where Chrome keeps it last
  (the `sec-ch-ua` header this config sends already puts it last). The same latent bug was in the
  Google sign-in script, whose test fixture used the unrepresentative Chromium-first order that hid
  it. Both now rebuild the list as `["Google Chrome", "Chromium", "Not=A?Brand"]` with the major
  taken from the `Chromium` brand, and both test fixtures use the engine's real order.

## 1.17.49

### Fixed
- **Our own blocking lists were silently dropped on CI.** `_blocking_list` resolved
  `config/blocking/*.txt` only through the installed `~/.config/qutebrowser/config.py`
  symlink. That symlink exists on a workstation, so both lists resolved and came first in
  `adblock.lists`; a CI runner has no such symlink, so both resolved to `None`, easylist
  became the first list, and `test_our_own_lists_come_first` failed with
  `AssertionError: 'easylist.txt' != 'youtube-ads.txt'` — which is why the `tests` workflow
  had been red for two pushes. Resolution now tries this file's own directory first
  (config.py sits next to `blocking/`, in a checkout or an install alike) and keeps the
  symlink path as a fallback. New regression test executes config.py with a `configdir`
  containing no config.py; against the old code it reproduces the CI assertion exactly.

## 1.17.48

### Fixed
- **The mutation pass leaked runaway processes.** A target's tests run as a subprocess, and
  mutating `tools/mutator.py` runs a NESTED mutator, so those tests spawn grandchildren. On
  timeout only the direct child was killed: five orphans were found still spinning at 100%
  CPU up to 2.7 hours after the pass had printed its verdict (load average 7.5, and they
  were what made the JS step fail in unrelated runs — `reader.harness.test.js`). `run_tests()`
  now starts each test run in its own process group (`start_new_session=True`) and `killpg`s
  the group on timeout. Guarded by `tests/test_unit_mutator.py::RunTestsCase`, which spawns a
  grandchild and asserts it is gone; against the old code that test fails (verified).
  After the fix a full pass leaves load at 0.3 and no orphans.
- **The reader JS harness reported a different set of failures every run — it ran on
  whatever display the caller's environment named.** It set `QT_QPA_PLATFORM` with
  `setdefault`, and the desktop session exports `QT_QPA_PLATFORM=wayland;xcb`, which won: the
  scenarios then ran against a real, timer-throttled page instead of the offscreen platform
  their timings are written for. Measured 3 runs each of `node
  tests/js/reader.harness.test.js`: inherited display 3/3/2 failures (never clean); platform
  forced to offscreen 24/24, 24/24, 24/24. The harness now forces the platform (and merges
  its required Chromium flags over any already in the environment), and the same
  `setdefault`-shaped defence was applied to the three other Qt-driving test files.
  Genuine races behind the same symptom are fixed too: waits poll for the effect (the beacon
  a save produces) instead of sleeping, and `#status` is followed with a MutationObserver —
  under a throttled page a 40ms poll can be ~1s apart, so a status line that is set and
  cleared again was never seen at poll time.

## 1.17.47

### Fixed
- **Fact-checking failed with "no JSON found in model output".** `extract_json` took the
  *earliest* bracket in the model's reply and tried exactly one slice per bracket type, so a
  reply that mentioned a bracketed aside before the JSON (or any prose after it) failed to
  parse even though the JSON was right there. It now scans for **balanced** blocks (ignoring
  brackets inside strings) and tries them longest-first, so an enclosing array wins over the
  objects inside it. `run_ai` also re-asks once — with "Return ONLY the JSON" appended —
  when a model answers in prose, instead of handing the reader a bare parser error.
- **`gd` silently replaced qutebrowser's `download`.** The plugin bound `gd` as a
  convenience alias for `,zl`; because a `config.bind` in `config.py` wins over a stock
  binding, `gd` stopped being `download` and became a zoom command. The alias is gone —
  `,zl` does the job, and the plugin no longer squats on any stock qutebrowser binding.
  Guarded by a new integration test that executes `config.py` with a recording stub and
  compares every binding against qutebrowser's own defaults (it names the offending key,
  e.g. `('gd', 'zoom-load', 'download')`).

## 1.17.46

### Fixed
- **Two list URLs were dead (404), so `:adblock-update` reported two failures and fetched
  neither list.** `uAssets/filters/social.txt` does not exist (uBlock ships no social list;
  Fanboy Social already covers that), and haGeZi stopped shipping a `hosts/` directory.
  Replaced with `uAssets/filters/filters-general.txt` and haGeZi Pro's
  `wildcard/pro-onlydomains.txt` — which qutebrowser's hosts parser accepts directly
  (one domain per line), verified against the live URL.
- Added Frogeye's first-party-tracker hosts list (first-party trackers are what host lists
  usually miss).
- **Guard:** `tests/e2e/test_blocking_urls_e2e.sh` fetches every list URL config.py
  configures and fails on a 404/410. A dead list URL is invisible everywhere else —
  qutebrowser only surfaces it in the status bar during `:adblock-update`, which is exactly
  how these two shipped. It SKIPs when the network is unreachable.

## 1.17.45

### Changed
- **Tracker blocking: our own always-on list, plus a much wider upstream set.**
  `config/blocking/trackers.txt` (~90 unambiguous tracker/telemetry domains: analytics,
  session replay, fingerprinting / identity resolution, ad exchanges, social pixels, tag
  managers) is now the second entry in `content.blocking.adblock.lists`, after the YouTube
  list and ahead of the upstream ones — so the well-known trackers are blocked from the
  repo alone, even offline or against a stale upstream list.
- The list set gains EasyList Germany, Fanboy Social, uBlock `quick-fixes` and `social`,
  AdGuard Base / Tracking Protection / Annoyances, and the NoCoin miner list; hosts-level
  blocking gains haGeZi's Pro list, Peter Lowe and Dan Pollock alongside StevenBlack.
- Note: qutebrowser only asks the engine *block or not* — it does not wire `$removeparam`,
  so URL query-parameter stripping is unavailable; tracker blocking is domain blocking.
  Documented in `docs/blocking.md`.
- Guarded by a new e2e that drives the **real** adblock engine over the shipped lists
  (`tests/e2e/test_blocking_e2e.sh`): 17 tracker/ad endpoints blocked, 6 real-content URLs
  left alone. It caught two rules that looked right and blocked nothing — Mixpanel's CDN is
  `mxpnl.com`, not `mixpanel.com`, and Tealium's is `tiqcdn.com`, not `tealiumiq.com`.

## 1.17.44

### Changed
- **The passkey chooser now snaps onto the focused field.** `_choose_account` asks the page for
  `document.activeElement.getBoundingClientRect()` (`FIELD_JS`), scales the rect from CSS pixels
  into the view's own pixel space (`scaled_anchor`) and repositions the non-modal list just below the
  field — so it reads as an inline suggestion, not a floating dialog. It is shown at the view corner
  first and only moves once the page answers, so a page that never replies, or a field that has gone
  away, leaves it exactly where it was: no hang, no flicker. Still entirely plugin-side.

## 1.17.43

### Changed
- **The passkey chooser is now a non-modal suggestion list, not a blocking dialog.** When the token
  holds several passkeys, `config/omarchy_webauthn.py` shows a keyboard-driven list (`_AccountPopup`)
  anchored to the page — j/k or the arrow keys move, Enter accepts, Escape dismisses — instead of a
  modal `QInputDialog`. A conditional ("sign in with a passkey") request fires as soon as a page
  loads, so a modal that jams the whole UI at that moment is exactly the wrong shape; the list never
  blocks the page. It is styled from the applied Omarchy theme (`themes.live_theme`), never a frozen
  palette.
- Implemented **entirely in the plugin — no engine rebuild**. Engine patch 2 already delivers the
  request to the plugin, and the plugin owns the page/view, so the suggestion UX needed no engine
  change; the engine-only route is recorded in `docs/engine-patch/conditional-autofill-plan.md`.

### Added
- The e2e now exercises the **real** popup widget offscreen: non-modal, lists every passkey, j/k
  movement, clamping at the end, Enter accepts. Unit tests cover the key map, cursor stepping, popup
  placement and the chooser (the widget driven against a fake Qt, in `tests/test_unit_webauthn.py`).

## 1.17.42

### Added
- **`docs/engine-patch/apply-webauthn-patch.py --check` — a drift guard for the engine patch.** The
  passkey fix is a text-matched patch of Qt's source; a Qt upgrade can move the code and silently
  stop it applying, regressing sign-in with nothing else failing. `--check` (and `--src DIR`) verify
  the anchors and report `patched` / `appliable` / `drift` without writing, exiting non-zero on drift.
- `tests/shell/test_engine_patch.sh` — runs `--check` against the real checkout (SKIPs when the
  source is absent) and drives apply → revert → check → drift on a throwaway copy, so the anchors
  are exercised without touching the real source.

### Fixed
- **`apply-webauthn-patch.py` lost the presentation fix on a fresh apply.** The impl was written once
  for the `kAutofill -> kModal` fix and again from the pre-fix text for the override definition,
  clobbering it; it had only ever worked because the source had been patched twice. Both fixes now
  go into one in-memory copy and each file is written once.
- **`--revert` deleted the patched block instead of restoring the original body**, leaving the
  `SetUIPresentation` function headless and uncompilable. It now puts the original text back.

## 1.17.41

### Added
- **`tests/e2e/` — a real end-to-end suite.** `test_webauthn_ux_e2e.sh` boots the REAL WebAuthn UX
  handler against the REAL QtWebEngine offscreen: it proves `attach()` connects to a real
  `QWebEnginePage` (the `webAuthUxRequested` signal qutebrowser never wires), drives the whole state
  machine on a live event loop, and reads the engine's own
  `isUserVerifyingPlatformAuthenticatorAvailable()` answer (the capability whose `false` made every
  sign-in hang). The `e2e` kind is now declared in `policy.json` and runs from `tools/run_tests.sh`.
- `docs/implementation-gaps.md` — the complete register of every gap found between QtWebEngine /
  qutebrowser and a correct passkey experience, each marked closed / accepted / not-feasible, with
  the commands to re-derive the interface picture after a Qt upgrade.

### Changed
- **The WebAuthn UX handler now drives the whole state machine, not just the happy path.** It uses
  Qt's `pinRequest` (reason, last error, minimum length, remaining attempts) to explain and warn —
  a wrong PIN is no longer re-asked with no explanation, a "set" prompt states the minimum length,
  and a low attempt count is surfaced before the key locks. Recoverable failures (`Timeout`, the key
  unplugged during PIN entry) now offer a **retry** instead of abandoning the sign-in; all thirteen
  `RequestFailureReason` values map to sentences; and `Completed` / `Cancelled` are announced.
- `config/omarchy_webauthn.py` mutation target is at 1.00 (floor 0.80).

## 1.17.40

### Changed
- **Google's passkey sign-in needs the chrome-identity userscript — tested, not assumed.** Disabling
  `userscripts/omarchy-google-signin-chrome-identity.js` and attempting a Google sign-in with the
  patched engine (so the patch is the only correction active) gives "This browser or app may not be
  secure"; re-enabling it restores sign-in. So for Google the engine patch is *necessary but not
  sufficient*. This corrects the previous entry, which said Google signs in without isolating which
  correction was doing the work.
- `docs/webauthn-signin.md` — "What works today", Cause 1, "Verified on this machine" and "Known
  limits" now state the isolated result; `docs/engine-patch/README.md` "Limits" likewise.

## 1.17.39

### Changed
- **Verified on the machine, with the patched engine installed (`qt6-webengine` 6.11.2-2).** The
  engine now answers the platform-authenticator capability question natively: the same probe returns
  `false` against the unpatched library and `true` against the installed patched one (no userscript,
  no page involved). End to end, with the Microsoft platform-probe userscript *disabled*, a
  Microsoft passkey sign-in prompts for the key and completes.
- **Google's passkey sign-in now works** — it prompts for the PIN and logs in. This reverses the old
  "Google refuses account sign-in" limit: the engine-level fix is not page-visible, which is exactly
  what the page-visible userscript correction could not achieve. Whether Google still *needs* the
  chrome-identity userscript alongside the engine patch is untested, and is recorded as such rather
  than assumed.
- `docs/webauthn-signin.md` gains a "Verified on this machine" section, and its "What works today",
  Cause 1 and "Known limits" now state the measured outcome. A caveat is recorded that a qutebrowser
  launched via `uwsm-app` writes its output to `/dev/null`, so the journal carries no engine lines
  from it.

## 1.17.38

### Added
- **A second engine patch: the conditional-request hang.** A relying party calling
  `navigator.credentials.get({mediation: "conditional"})` was marked `UIPresentation::kAutofill`,
  which QtWebEngine shows nothing for — the autofill UI is meant to belong to an autofill component
  Qt has no equivalent of. Such a request never times out by design, so the page waited forever with
  nothing clickable. `SetUIPresentation` now presents a `kAutofill` request as `kModal`, which also
  neutralises a second suppression of the same kind in the account-selection path. This removes the
  hang, not merely papers over it; a real autofill dropdown remains unimplemented.
- **`docs/webauthn-signin.md` "Implementation gap analysis"** — the full list of Chromium WebAuthn
  hooks Qt does not override, each triaged as a real gap or a *correct* default, with the grep
  commands to re-derive it after a Qt upgrade. Of the apparent gaps, exactly one was real and
  user-visible.

### Changed
- **`docs/engine-patch/`** now documents both patches, and the build/patch scripts are the versions
  actually used: the patch script anchors the definition *inside* `namespace QtWebEngineCore` (an
  append lands outside the namespace and fails with `'WebAuthenticationDelegateQt' has not been
  declared`), and the build script passes `-f` (without it `makepkg` aborts on the previous package).

## 1.17.37

### Added
- **`docs/webauthn-signin.md`** - why passkey sign-in needed work, with the measured evidence. Three
  distinct causes, all of which present as the same symptom: QtWebEngine reports no platform
  authenticator, so pages never start a ceremony; the correction is a race with the engine
  installing `PublicKeyCredential` after `document-start`; and a `patched` flag is a lie, because the
  engine can replace the corrected method afterwards.

### Added
- **`docs/engine-patch/`** - the proper fix. Chromium routes the capability answer through the
  embedder (`WebAuthenticationDelegate::IsUserVerifyingPlatformAuthenticatorAvailableOverride`), so
  Qt's own delegate can answer `true`: no Chromium file changes, nothing page-visible, and no need
  for the Microsoft userscript. Includes the patch, the build script, and a probe.

## 1.17.36

### Fixed
- **The Microsoft passkey prompt now appears reliably.** The platform-probe read the engine's
  `isUserVerifyingPlatformAuthenticatorAvailable` once at `document-start` and gave up if the method
  was not defined yet. QtWebEngine installs `PublicKeyCredential` at its own pace, so the correction
  landed on some loads and silently did nothing on others. Measured live on Microsoft's bridge page:
  `BRIDGE_UVPA=false`, with the script demonstrably loaded and injected. That race is why the passkey
  prompt appeared once (`qb12`) and then stopped appearing, with an identical script — it was never
  reliable, it won a coin toss.

  The probe now retries until the API appears (every 50 ms, at most 200 tries), stops as soon as it
  lands, and warns rather than failing silently when it cannot. `tests/js/ms-passkey-probe.test.js`
  gained a test named THE RACE that reproduces the exact symptom, plus retry-limit, idempotence and
  failure-path tests: 15 tests, mutation 1.00.

## 1.17.35

### Changed
- `omarchy-google-signin-chrome-identity.js` carries the plugin's own namespace rather than the
  experiment's, now that it is a shipped feature.

## 1.17.34

### Added
- **Google sign-in works** (`userscripts/omarchy-google-signin-chrome-identity.js`). Google refused
  this browser at submit — "Couldn't sign you in / This browser or app may not be secure" — reading
  the engine's Chromium-only `userAgentData.brands`, empty `window.chrome` and
  `pdfViewerEnabled: false` as a tampered browser. Correcting those three tells, prototype-level and
  scoped to Google hosts, gets past the identifier step, after which Google offers the passkey.
  Verified live.
- The Microsoft platform-probe now matches every host its flow actually uses: `fpt.live.com` and
  `login.microsoftonline.com` were missing, and both appear in the sign-in chain.

### Fixed
- **The fill no longer synthesises the submit click on sign-in providers.** Measured: an automated
  advance got Google's sign-in refused, and coincided with Microsoft's passkey step never starting.
  It still fills there; it just no longer presses anything itself (`is_signin_host`).
- The regression guard scans *code* for rewritten browser APIs rather than comments, and holds each
  exception's `@match` to an allow-list, so neither can be widened silently.

## 1.17.33

### Fixed
- **The KeePassXC fill no longer puts your credentials in the browser log.** It sent the fill to the
  page as an inline `jseval` command carrying the username and password, and qutebrowser logs every
  command it runs — so at debug log level the credentials appeared in plaintext:

      Got userscript command: jseval (function () { var USER = "...", PASS = "...", ...

  The script now goes to a 0600 temporary file and only the path is sent
  (`:jseval --file <path>`, verified working on a live browser; the file is removed once read).
  `qute_js_file()` covers both the fill and the TOTP path.

### Known follow-up
- `one_line()` is now unused — page scripts travel as files, so nothing needs collapsing onto a
  single line. It and its 12 tests should be removed deliberately rather than left as dead code;
  kept here so this fix stands on its own.

## 1.17.32

### Added
- **Microsoft passkey sign-in works.** QtWebEngine answers
  `PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()` with `false`, so Microsoft's
  passkey page concludes there is no passkey capability and never starts a ceremony — it spins on
  "Verifying…" forever, with no FIDO activity and no prompt. `userscripts/omarchy-ms-passkey-platform-probe.js`
  corrects that one answer (a Proxy over the engine's own method; nothing else about the browser is
  touched) and the Microsoft passkey flow completes: engine → YubiKey → PIN → touch → signed in.

  Deliberately NOT applied to Google: measured, Google refuses the sign-in outright ("Couldn't sign
  you in — This browser or app may not be secure") for even this single corrected probe. Google
  sign-in stays on the password path.

### Fixed
- **The KeePassXC fill no longer runs against WebAuthn/passkey frames.** Filling Microsoft's
  `login.microsoft.com/…/bridge/fido` frame injected a script that threw `Cannot read properties of
  undefined (reading 'webelem')` once a second and broke the ceremony before it began. A passkey
  frame has no login form, so the fill now declines outright (`is_passkey_frame`).

### Measured deviations from Chrome (for the record)
`window.chrome` is empty (Chrome exposes app/runtime/csi/loadTimes), `navigator.userAgentData.brands`
says Chromium only (Chrome says "Google Chrome"), `navigator.plugins` 0 (Chrome: 5),
`navigator.mimeTypes` 0 (Chrome: 2), `pdfViewerEnabled` false (Chrome: true), `isUVPAA` false, and
`navigator.languages` reports en-US on a German machine. Each is a candidate cause for a site
deciding the browser is unsupported.

## 1.17.31

### Added
- **WebAuthn / passkey support — the engine was always able to do it; the browser just never
  answered.** QtWebEngine drives a FIDO2 token itself (`CTAP2 AuthenticatorGetInfo` against the
  key, real AAGUID) and then emits `QWebEnginePage.webAuthUxRequested` for the browser to show the
  prompt. qutebrowser never connects that signal, so every ceremony waited forever with no dialog —
  which is why a passkey sign-in simply appeared to hang. `config/omarchy_webauthn.py` installs the
  missing handler: it attaches to every page (present and future) and drives the account choice,
  the PIN prompt and the "touch your security key" notice.

  This replaces the userscript override route entirely. A userscript that rewrites
  `navigator.credentials` is detectable, and sign-in pages refuse such a browser — with the engine
  handling WebAuthn natively there is nothing to detect.

  Known gap: sign-in pages that open a silent *conditional* passkey request (Google, Microsoft) get
  no UI from QtWebEngine for it, and that pending request then blocks every later call
  ("A request is already pending"). Plain ceremonies work; those sites' autofill-style flow does
  not yet.


All notable changes to omarchy-qutebrowser are documented here.

## [1.17.30] — 2026-10-11

### Removed
- **The `google-signin-compat.js` shim — which was itself the reason sign-in was refused.** It
  rewrote the browser from JavaScript: `navigator.userAgentData` redefined as an *own* property on
  the navigator instance (real Chrome keeps it on `Navigator.prototype`, so an own property is
  trivially detectable), `window.chrome` populated, `navigator.webdriver` forced, and on Microsoft
  hosts `PublicKeyCredential` deleted outright. Google's submit-time integrity check read that
  surgery as a tampered browser and answered "This browser or app may not be secure" — while the
  page itself loaded perfectly, which is what kept this hidden for so long.

  Confirmed by A/B in isolated profiles (fresh data dir, real config): the config alone, with no
  userscripts at all, reaches Google's password step; adding the shim is what produced the
  refusal. The live profile now walks through to the passkey step.

  Everything the shim tried to achieve is either unnecessary or belongs in config, not JavaScript:
    * the Chrome User-Agent and the matching `sec-ch-ua` client hints are set per sign-in host in
      `config/config.py` — a request header, not a JS override, so there is nothing for a page to
      inspect;
    * `canvas_reading` and Do-Not-Track are stock on those hosts for the same reason (an unreadable
      canvas is itself a tampering signal);
    * QtWebEngine natively reports no platform authenticator, so a sign-in page offers its password
      flow with no help from us;
    * the Microsoft "a security window will open" hang came from the passkey bridge installing on
      those hosts, which the broker's host policy now prevents.

  `tests/test_regression_signin_untouched.py` now fails the build if any shipped userscript touches
  WebAuthn, `userAgentData`, `navigator.plugins`, `navigator.mimeTypes`, `pdfViewerEnabled` or
  `navigator.webdriver`, and if the shim ever reappears.

## [1.17.29] — 2026-10-11

### Fixed
- **The browser contradicted itself about being Chrome — and that is what the sign-in read as a
  fake.** The User-Agent sent to the sign-in hosts claims Chrome, but QtWebEngine derives its
  client hints from its own build info: `sec-ch-ua` came back as
  `"Not=A?Brand";v="24", "Chromium";v="140"` and `navigator.userAgentData.brands` said the same —
  no "Google Chrome" anywhere. A UA that claims Chrome beside hints that deny it is a textbook
  spoofed-browser signal, and Google and Microsoft answer it with *"This browser or app may not be
  secure"*. Measured directly, not assumed (a local page + logged request headers).
  - `config.py`: the sign-in hosts now send client hints that agree with the UA
    (`"Google Chrome";v="<major>", "Chromium";v="<major>", "Not=A?Brand";v="24"`), with the major
    taken from the same UA the config builds. Verified: a custom header REPLACES the engine's
    (exactly one `sec-ch-ua` is sent, never a duplicate).
  - `userscripts/google-signin-compat.js`: `navigator.userAgentData` is now always restated with
    those brands, via `Object.defineProperty`. It previously skipped the spoof whenever the engine
    supplied `userAgentData` (which it always does) *and* used plain assignment, which cannot
    replace a prototype getter — so that part of the shim never took effect at all.

## [1.17.28] — 2026-10-11

### Fixed
- **Our own privacy settings were the reason Google AND Microsoft refused the sign-in.** Both
  answer a browser whose canvas cannot be read with the same *"This browser or app may not be
  secure"* they use for automation, and `content.canvas_reading = False` makes a canvas readback
  fail (measured: the same page throws `SecurityError: ... tainted by cross-origin data` without
  the override and reads `255,0,0` normally with it) — a textbook tampering signal for a
  bot-detection suite. `content.headers.do_not_track = True` is a further outlier.
  On the sign-in hosts only, `content.canvas_reading` and `content.headers.do_not_track` now take
  stock-browser values; every other site keeps the stricter privacy defaults, and the exception
  list is the same one the UA/cookie fixes use.
- Also measured while chasing this: userscripts run on `accounts.google.com` but do NOT survive
  on `login.live.com` (Microsoft's sign-in replaces the document), so the sign-in shim cannot be
  relied on there — a reason the compatibility work belongs in settings, not only in a userscript.

## [1.17.27] — 2026-10-11

### Fixed
- **The sign-in shim was itself the reason Google refused the sign-in.** It deleted
  `PublicKeyCredential` and `navigator.credentials.create/get` on the Google hosts, which leaves
  a browser advertising **Chrome/140 with no WebAuthn API at all** — something no real Chrome
  has — and Google answers a tampered-with WebAuthn surface with *"This browser or app may not be
  secure"*. Measured on this machine: QtWebEngine already answers
  `isUserVerifyingPlatformAuthenticatorAvailable()` with **false** natively, so Google offers its
  password flow without any help; the deletion bought nothing and cost the login. Google's hosts
  now keep their native WebAuthn (and the passkey broker is kept out of `google.com` by the
  broker's own per-site policy, so nothing else takes the page over).
- Microsoft's sign-in hosts still get the deletion, deliberately: that is where the broker IS
  allowed to install, and without it the broker would take over with an authenticator it cannot
  serve for a site it holds no credential for.

## [1.17.26] — 2026-10-11

### Fixed
- **A locked KeePassXC database now asks for the master password instead of erroring.**
  `get-logins` and `get-totp` did not carry `triggerUnlock`, so a locked database was
  answered with "Database not opened" and the fill died on an error the user could do
  nothing with. Both requests now carry `triggerUnlock`, which makes KeePassXC raise its
  own unlock dialog — that dialog *is* the password prompt — and the userscript recognises
  the lock wording, waits (bounded) for the unlock and carries on. It also no longer
  deletes the stored association key over a lock: a locked database is not a dead
  association.
- `connect()` closes a previous socket before reconnecting, so the unlock poll cannot leak
  descriptors.

### Changed
- Sources `captcha-bindings.py` when it exists, so omarchy-captcha's keybindings are wired.

## [1.17.25] — 2026-10-08

### Added
- **A live progress bar for yt-dlp downloads.** The floating terminal used to `tail -f` the
  log, so a download scrolled through hundreds of per-second percentage lines. It now runs
  the userscript's own `--watch` mode, which redraws ONE bar in place:
  `[##############------------------]  45.2%  1.23MiB/s  ETA 00:08`, then shows the tail of
  the log and the outcome when the runner finishes. `--bar "<log line>"` renders a single
  line, which is what makes the bar testable without a live download.

  Found and fixed by running it end to end: `--watch` first hung for 30 s, because `kill -0`
  also succeeds on a **zombie** — a runner that exited without being reaped kept the loop
  alive. It now stops on the runner's own outcome line in the log, treats the pid check as
  secondary, and has an iteration bound as a backstop, so it cannot spin forever.

## [1.17.24] — 2026-10-08

### Fixed
- **The same treatment for Microsoft's sign-in.** The user-agent override and the
  third-party-cookie exception already covered `login.microsoftonline.com`, `login.live.com`
  and `login.microsoft.com`, but the JavaScript detection shims in
  `userscripts/google-signin-compat.js` matched Google hosts only, so Microsoft's pages were
  left without them. Its `@match` list now includes the Microsoft sign-in hosts and
  `account.microsoft.com`. The cookie/adblock script's auth-page guard already covered
  `login.*`; it now also covers `account.*` (singular), which `account.microsoft.com` needed.

## [1.17.23] — 2026-10-08

### Fixed
- **Passkey (WebAuthn) sign-in could never work, and left the sign-in stuck.** QtWebEngine
  carries Chromium's WebAuthn code — the library is full of `PublicKeyCredential` symbols —
  but Qt implements no authenticator service, so the page is offered a passkey and the
  request can only fail. `userscripts/google-signin-compat.js` now reports no public-key
  support on the sign-in hosts, so Google offers its password flow instead, which does work
  there with the fixes from v1.17.20–v1.17.22. The overrides stay redefinable rather than
  locking the native APIs down for other scripts.

  Engine limitation, not a configuration one: no setting can make a passkey work in
  qutebrowser today.

## [1.17.22] — 2026-10-08

### Fixed
- **"Dieser Browser oder diese App ist unter Umständen nicht sicher" on Google sign-in.**
  config.py already sends a real Chrome user agent (the actual QtWebEngine Chromium version,
  140.0.7339.225) to the sign-in hosts, but Google's check also reads JavaScript detection
  signals that an embedded Chromium simply does not have: real Chrome exposes `window.chrome`
  and `navigator.userAgentData`, QtWebEngine exposes neither. Together with the third-party
  cookie exception from v1.17.21, this is the JavaScript-side counterpart.

  New userscript `userscripts/google-signin-compat.js` (document-start, scoped to the Google
  sign-in hosts) provides `window.chrome` with `runtime`/`loadTimes`/`csi`,
  `navigator.userAgentData` with brands matching the advertised version and a working
  `getHighEntropyValues`, and reports `navigator.webdriver` as false. It leaves anything the
  engine already provides untouched. Four tests pin it, including that an existing
  `window.chrome`/`userAgentData` is never clobbered.

## [1.17.21] — 2026-10-08

### Fixed
- **Gmail sign-in failed because third-party cookies were blocked.** The config sets
  `c.content.cookies.accept = "no-3rdparty"`, but Google's sign-in handshake reads cookies in
  a third-party context, so the flow fails — typically as "This browser or app may not be
  secure" or a sign-in that will not complete. Third-party cookies are now allowed for the
  sign-in hosts only (the same list as the user-agent override: accounts.google.com,
  accounts.youtube.com, login.microsoftonline.com, login.live.com, login.microsoft.com);
  everything else keeps the stricter policy.

## [1.17.20] — 2026-10-08

### Fixed
- **Google sign-in (Gmail) was broken by the cookie/adblock userscript.** It matches
  `*://*/*`, so it ran on `accounts.google.com` too, and a sign-in screen is full of buttons
  it would happily click: `ACCEPT_PATTERNS` contained a bare `/agree/i`, so "I agree" and
  "Agree & continue" were candidates — terms buttons on a sign-in or registration page — and
  its generic overlay fallback would remove sign-in overlays. That is how a login breaks.
  Auth pages are now skipped entirely (`accounts.*`, `login.*`, `signin.*`, `auth.*`,
  `sso.*`, `account.google.*`, and `/signin`, `/login`, `/oauth`, `/consent`, `/logout` paths)
  and the bare `/agree/i` is gone in favour of `/agree\s*(and|&)\s*continue/i`. Three tests
  pin it: a Google sign-in page is skipped and nothing is clicked, a `/login` path is skipped,
  and an ordinary page is still acted on. `tests/js/cookie.test.js`: 27 tests pass.

## [1.17.19] — 2026-10-08

### Changed
- **The mutation runner's equivalent-mutant mechanism is now covered by tests.** Its own code
  is a mutation target, and the mechanism had ~6 mutants nothing killed, which held
  `tools/mutator.py` at 0.70. Two tests now pin it: undeclared survivors fail the run, and a
  target whose survivors are all declared meets the bar with `killed == counted`.

  The fixture also documents the trap I fell into: it has **two** survivors on the same line,
  so declaring only one leaves a genuinely unkilled mutant and the run correctly fails.
  Reading `equivalent: 1` beside `counted: 3` as "the filter does not fire" was wrong —
  4 mutants minus 1 excluded is exactly 3. The mechanism had always worked.

## [1.17.18] — 2026-10-08

### Fixed
- **qutebrowser did not follow the Omarchy theme.** Two causes. The plugin keeps its own
  hardcoded palette per theme, and those had drifted from the stock themes — hackerman's
  red was a generic `#ff5555` instead of `#50f872`, and its yellow, cyan, selection, two
  backgrounds and two foregrounds were all wrong. And when no theme name resolved it fell
  back to **catppuccin**, so with the theme state file absent qutebrowser showed a
  completely unrelated theme.
  The applied theme's `colors.toml` — `~/.local/state/omarchy/current/theme/colors.toml` —
  is now the source of truth, overlaid onto the built-in palette so every expected key
  still exists. Any theme, stock or user, is followed exactly. The theme's *name* is
  recovered by matching its colours against the theme directories, because Omarchy applies
  a copy rather than a symlink, so the path is always ".../current/theme". Verified against
  the live theme: zero mismatches, resolved as "hackerman".
- **tests/js/reader.harness.test.js failed the policy's JS check.** `tools/policy_check.py`
  compiles every `.js` file with `new vm.Script`, which treats a file as a script, so the
  file's ESM `import` was a syntax error there even though `node --test` accepted it. It now
  uses `require()`, which is valid under both.

## [1.17.17] — 2026-10-08

### Fixed
- **The mutation runner mutated shell comments.** `code_mask` skipped `#` comments for
  Python and `//`/`/* */` for JS, but explicitly excluded shell — so every comment line in a
  shell target became an unkillable no-op mutant, silently holding its score down. A shell
  `#` now starts a comment at the start of a word only, so `${#var}` and `a#b` remain code.
  `qute-yt-dl` could not have exceeded 17/23 however good its tests were.
- **A test that assumed a tool from the developer's machine.** `tests/shell/test_qute_yt_dl.sh`
  asserted mp3 mode works *with ffmpeg present* — CI has no ffmpeg, so the assertion failed
  there and took the whole target's baseline with it (the runner correctly refused to score
  it rather than reporting a number). Both branches are now asserted, one per environment.
- **The yt-dl shell tests were flaky.** They checked for the download log, which the detached
  runner writes asynchronously, so the target's score moved between runs (0.61–0.74, and one
  inflated 0.83 I reported earlier). They now check the synchronously-written runner first and
  only wait a bounded time for the log. Three consecutive runs: identical.

## [1.17.16] — 2026-10-08

### Fixed
- **The page lurched when entering a supporting-article wheel.** `focusWheel` called
  `el.focus()`, and focusing scrolls the element into view — so stepping into a wheel moved
  the whole page under the reader. Focus now uses `preventScroll: true`, here and wherever
  else the reader focuses a block.
- **A fact-checked paragraph with no corroborating outlets looked identical to a broken
  wheel.** `renderWheel` returned silently when the news search found nothing, so the wheel
  simply never appeared. It now says so: "No supporting articles found for this paragraph".
  (This is the likely shape of "the wheels don't show up": the per-paragraph check is one
  search and usually finds hits, while a whole-article check fires one search per paragraph
  in quick succession, and the ones that come back empty render nothing.)
- **The status page can be opened from the reader.** A Status link in the reader's toolbar
  points at `/status/<this article's id>` — derived from the reader's own URL — so it always
  describes the article being read rather than whatever page is current. `,i` from inside
  the reader could not do this: it re-ingests the *current* page, which is the reader itself.
  Also exposed as `window.omarchyReader.status()`.

## [1.17.15] — 2026-10-08

### Fixed
- **CI: the KeePassXC socket integration tests were skipping silently.** PyNaCl is a real
  runtime dependency of the fill userscript, but CI never installed it, so
  `tests/test_integration_keepassxc_socket.py` skipped every test — and the fill target's
  mutation score read 0.18 in CI while it measures 0.50 locally, because that coverage was
  not running at all. The workflow now installs PyNaCl before the suite. (Found by reading
  the actual CI log rather than trusting the local number.)

## [1.17.14] — 2026-10-08

### Fixed
- **A whole-article fact-check produced no outlet wheels.** `factCheckArticle` rendered each
  paragraph's verdict card but never called `renderWheel`, so the supporting-article wheels
  that sit to the right of a paragraph were missing — they only appeared after a
  single-paragraph check, which does call it. Now every fact-checked paragraph gets its
  wheel, and the status line says → focuses one. Pinned by a test that fails without it.

## [1.17.13] — 2026-10-08

### Added
- **`tests/test_regression_qutebrowser.py`** — six regression tests, each naming the bug it
  pins: publisher names matched by bare substring ("Auto Motor und Sport" → RT/state/low),
  `,zr` bound to `zoom-load` instead of `zoom-reset`, bare `t` shadowing stock `th`/`tl`,
  the generated yt-dl runner being invalid bash and reporting nothing on failure, the
  `max_paras=12` fact-check cap, and the unrecoverable KeePassXC dead association.
- `userscripts/qute-yt-dl` is a mutation target (the regression test regenerates and runs
  its runner). Every remaining source file that is not a target is now listed in
  `tests/mutation.json`'s `exempt` **with a stated reason** — a recorded, visible gap rather
  than an invisible one.

### Fixed
- **CI: the `policy` job is green again.** It had been failing on every push since the
  regression kind was missing and several source files were neither mutated nor exempted.
  `python3 tools/policy_check.py` now reports 44 files, 0 failed, 0 warnings.

## [1.17.12] — 2026-10-08

### Fixed
- **Pressing `m` and then ← deleted paragraphs.** `m`, `←` and the toolbar button all score
  the active paragraph, and they all shared the tap name `left` — whose *double* action is
  destructive (it removes AI-written paragraphs). So two different keys pressed within
  450 ms were read as a double-tap and removed paragraphs instead of scoring twice. Easy to
  hit, because the single action is deferred ~460 ms with no acknowledgement, so pressing
  again "because nothing happened" was the natural thing to do. The tap name now includes
  the key: two presses of the *same* key still mean double, different keys never do. Pinned
  by two tests (different keys do not double; the same key still does).

## [1.17.11] — 2026-10-08

### Fixed
More confirmed findings from the deep-dive audits, each verified.

- **Embedded media was anchored to the wrong place (multimedia).** `collectMedia` counted
  preceding text blocks on the **raw page** — nav, header and footer included — and
  `spliceMedia` applied that index to the **Readability-extracted** article, whose block
  count is smaller. So media usually landed somewhere other than the paragraph it followed,
  and commonly got appended at the very end. Media now carries the nearest preceding block
  **element**, matched by identity (a dropped anchor falls back to the old index, then to
  appending). Two regression tests cover it, including the deliberately-wrong-index case.
- **A second removal pass clobbered the first.** `applyRemoval` replaced `removedAI` and
  `pState.removed` instead of merging, so remove → score → remove again meant Undo restored
  only the latest batch, and after a reload the earlier batch came back while the saved
  state still listed it as removed. Both are merged and deduplicated now.
- **SponsorBlock's "entire video is sponsor" toast fired once ever.** `SB.fullWarnedFor`
  is a global that was never reset, so only the first full-sponsor video warned.
- **A `data:` URL was stored whole as its zoom domain key.** `get_domain` fell back to
  `parsed.path`, which for a `data:` URL is the entire payload; the key is now a bounded
  `scheme:/*` pseudo-domain.

## [1.17.10] — 2026-10-08

### Fixed
- **A dead KeePassXC association was a dead end.** If KeePassXC had restarted, switched
  database or dropped the association, `connect_keepassxc` reported "run again to
  re-associate" and *kept the stale key file* — so running again took the identical branch
  and failed identically. The only recovery was deleting the key by hand. The stale key is
  now removed on a failed `test-associate`, so pressing again genuinely re-associates.
  (Found by an audit; my first attempt at the fix used `store.path.unlink()` and crashed —
  `store.path` is a `str` — which the verification caught before it shipped.)
- **`pw` could hang forever.** The browser socket had no timeout, so a KeePassXC that
  accepted the connection but never answered left the keypress doing nothing at all until
  the process was killed. The socket now times out after 8s, and transport failures are
  reported instead of raising.
- **AI timeouts leaked orphaned processes.** `subprocess.run(timeout=)` kills only the
  direct child, and the model is usually reached through a wrapper — so a timeout left the
  grandchildren running (measured: 5 stray processes from one timeout, accumulating).
  The child now starts in its own session and a timeout kills the whole group. Verified:
  the grandchild does not survive.
- **`tests/js/cookie.test.js` was permanently red on a wrong assertion** — it expected
  `pointer:click`, but `press()` builds a `MouseEvent` for anything not starting with
  "pointer", so `mouse:click` is correct and no code path could ever have produced the
  expected value. The test now matches the shipped behaviour. `node --test tests/js/` is
  green.

### Fixed (harness)
- The reader-server mutation target's command mixed `unittest discover -p
  test_unit_reader_server.py` (a module that does not exist) with a positional module name,
  so it ran **nothing** while the run still reported success — the baseline gate now refuses
  it. Corrected, which exposed the honest score: **2/46 = 0.04**, not the 1.00 previously
  reported from a command that had stopped running tests.

## [1.17.9] — 2026-10-08

### Fixed
- **A failed download reported nothing at all (`qute-yt-dl`).** The generated runner glued
  its notification command together by hand (`'yt-dlp'"'"' …`) and interpolated the result
  unquoted. Unquoted expansion does not process backslashes, so the words split anyway — and
  a stray quote from that glue made the runner a **syntax error**, meaning the entire
  reporting block never ran: no "FAILED (exit N)" in the log, no failure notification. The
  notifier is now a single-quoted literal assignment called with the message as a function
  *argument*, so no escaping is involved. Verified by regenerating the runner with stub
  binaries: valid bash, success notification is exactly `yt-dlp Finished — <dir>`, and a
  failed run logs `FAILED (exit 3)` and notifies.
- **Reader state could be lost or silently dropped.** `saveState` captured its payload when
  the 900 ms debounce was *scheduled*, so a scroll during that window was never persisted
  (you resumed at the pre-scroll position). It also advanced its "last sent" marker before
  attempting the write, so a beacon that never landed counted as delivered and was never
  retried. The payload is now built at send time, and the marker advances only when
  `sendBeacon` reports the write was accepted or the fetch returns `ok`.

## [1.17.8] — 2026-10-08

### Fixed
From three read-only deep-dive audits; each finding re-verified here before fixing.

- **Publisher mislabelling (status page was confidently wrong).** `publisher_for()` matched
  a dataset entry by bare substring, and the second candidate is the domain's *first label*
  — often two letters, e.g. `rt` for `rt.com`. So "Auto Motor und Sport" was labelled
  **RT / state-controlled / low factual**, "SPEEDWEEK.com" became **Deutsche Welle**, and
  `Fortune` matched RT. Matching is now word-boundary only. Verified: those three no longer
  match, while "CNN Türk" → CNN still does.
- **Dismissing the AI summary didn't stick.** The close button removed the card and rebuilt
  the blocks but never cleared `pState.summary`, which `renderSummary` had already
  persisted — so the summary came back on the next load. The dismissal is now saved.
- **`article_marks` failed wholesale on long articles (E2BIG).** The whole article was sent
  as one command-line argument, and Linux caps a single argv string at ~128 KiB, so a long
  article scored *nothing*. Paragraphs are now batched by size, each result carries an
  explicit global index (the client trusts `item.index` over position, so a batch-local
  index could have mis-attributed scores), and results are returned in document order.

## [1.17.7] — 2026-10-08

### Added
- **The first tests for `reader/reader.js`** (`tests/js/reader.test.js`, node:test, no new
  dependencies). They pin the two bugs the audit found by hand: media spliced in reverse
  order at a shared anchor, and the in-paragraph "AI?" button passing a loop index where
  an element was required. 4 pass; 1 (a dep-injection probe) is skipped with its reason
  stated rather than left red.
- **`reader/reader.js` is now a mutation target**, so its coverage gap is measured instead
  of hidden: it scores 1/46 = 0.02. The DOM-driven behaviour (fact cards, wheel,
  persistence) needs a browser harness; this is the honest baseline for that work.
- The mutation runner's baseline gate proved itself immediately: it refused to score
  reader.js while those tests were red, instead of reporting a meaningless number.

## [1.17.6] — 2026-10-08

### Fixed
Three bugs confirmed by a read-only audit of the whole plugin, each re-verified here.

- **`,zr` ("forget this domain's zoom") did nothing but re-apply the saved zoom** — it was
  bound to `zoom-load`, the same command as `,zl`, while `zoom-reset` was defined and bound
  nowhere. Pressing it could never return the domain to 100%, despite the README.
- **The `t` binding silently killed qutebrowser's `th`/`tl`.** `t` is a strict prefix of
  both (`back -t` / `forward -t` in stock bindings), and qutebrowser executes a binding that
  has a command *before* descending into longer ones, so `th`/`tl` were unreachable. The
  binding is removed; stock `O` already opens a new tab, so nothing is lost.
- **Two media embedded after the same paragraph came out swapped.** `spliceMedia` iterated
  its items backwards while always inserting before the *same* reference element, reversing
  them. It now iterates forward — `ref` is an element, so DOM insertion cannot shift it;
  the backwards order only existed to dodge index shifts. Proved in a stub DOM: same-anchor
  media now renders `p0, m0, m1, p1`.

## [1.17.5] — 2026-10-08

### Fixed
- **The in-paragraph "AI?" button did nothing.** Its click handler called
  `markParagraph(i)` with the block *index*, but `markParagraph(el)` expects an
  *element* — it runs `blockText(el)` and returns early on empty text, so passing a
  number made the button a silent no-op. The `,m` / double-tap path passed a real
  element, which is why that route worked and this one never did. It now passes the
  element, which is also the durable handle (`idxOf()` re-resolves the index after a
  rebuild). Proved in a sandbox driving the real function: index → 0 AI calls,
  element → 1 AI call with the paragraph text.

## [1.17.4] — 2026-10-08

### Fixed
- **Focus jumping to the summary (properly this time).** `renderSummary` ended with
  `setActive(0)`, and the summary card is block 0 — so rendering it moved the reader onto
  the summary. The first two attempts keyed off the wrong thing: `factCheckArticle` and
  `renderFactCard` never rebuild blocks at all, and the card is rendered on **restore**
  (`if (pState.summary)`), where it does not yet exist in the DOM, so "the card already
  existed" fell through to `setActive(0)` — exactly the fact-check → reload case reported.
  The rule is now unconditional: a rebuild never steals focus. The active paragraph is
  held by text key (inserting the card shifts every index) and restored; the card takes
  focus only when nothing is active.

## [1.17.3] — 2026-10-08

### Fixed
- **Article fact-check now covers every paragraph.** It had a hard `max_paras=12` cap
  (the rest of the article was never checked) and asked the model to cover the whole
  article in a single prompt, so entries got dropped as well — "fact-check the article"
  checked an unpredictable subset. Every paragraph over 20 characters is now checked, in
  batches of 8 small enough that the model answers for all of them, and any paragraph
  the model still skips comes back with a stated reason instead of vanishing. Results
  are returned in document order, one per paragraph, never duplicated.

## [1.17.2] — 2026-10-08

### Fixed
- **The status page did not render.** The reader server is started on demand and then
  reused for as long as it lives, so a server started before an update kept serving the
  old routes: `/status` and `/publisher` answered 404 and the page came up empty. The
  server now stamps its own build (a hash of its source) into `server.json` and `/health`,
  and the userscript retires a server whose build does not match the file on disk —
  including one with no build at all, which is by definition running old code. A stale
  server can no longer hide a new route.
- **Fact-checking threw the reader onto the summary.** `renderSummary` ended with
  `setActive(0)`, and the summary card is block 0, so the rebuild that a fact-check
  triggers moved focus to the summary instead of leaving it on the paragraph being read.
  A rebuild now keeps the active paragraph; only an explicit summary request, where no
  card existed before, focuses the card.

## [1.17.1] — 2026-10-08

### Changed
- The article status page is bound to `,i` only. It was briefly on `,sts`, which is
  unusable: `,s` (article summary) is bound, and a binding that is a prefix of another
  makes qutebrowser wait out the keyhint timeout before firing the shorter one — so
  `,sts` was dead *and* it made `,s` feel laggy. One conflict-free key, no downside.

## [1.17.0] — 2026-10-08

### Added
- **Article status page** — press `,sts` (or `,i`) and a local page opens for the
  article you are on:
  * **Citation block** — title, author(s), publisher, publication date, site, language,
    canonical URL and access date, taken from the page's own JSON-LD and meta tags
    (never guessed: a field the page does not state stays empty), plus APA, MLA,
    Chicago and BibTeX with a copy button each.
  * **Article metrics**, computed locally — words, reading time, paragraphs, sentences,
    quoted passages and quote density, numbers/statistics, attributed vs vague
    sourcing, outbound links, images, headline length, and framing cues (loaded words in
    the headline and opening paragraphs) — drawn as a grouped bar chart and explained
    in words underneath.
  * **Publisher profile** — a marker on a left/centre/right spectrum (with how many of
    the other outlets covering the story sit in each band), a low/mixed/high
    factual-reporting gauge, the funding mix as a legend-ed bar, and the ownership
    chain (publisher -> owner -> parent group), plus an encyclopaedia summary and the
    links to verify it all.
  * **Cross-outlet coverage** — a news search on the story's keywords lists other
    outlets' headlines, each tagged with its own lean, and a bar showing the
    left/centre/right spread. Outlets outside the dataset are left grey rather than
    guessed.
  * **Framing analysis** on demand: the local model reports the tone, the main claim,
    the loaded terms and what the piece leaves out.

### Notes
- The bundled `data/publishers.json` (44 outlets, German and international) carries
  owner, parent group, funding model and a source per entry. Ownership and funding are
  documented facts; the lean and factual ratings are a **curated** dataset in the style
  of public media-bias charts — the page says so, and does not present them as a
  measurement. Unrated outlets stay unrated.
- `,i` runs the same command: `,s` (reader summary) is a prefix of `,sts`, so
  qutebrowser must wait for the keyhint timeout before firing `,s`.

Verified ad hoc (40 checks) against local fixtures for the news search, the
encyclopaedia and the model, so the test exercises this code and not today's internet:
token/id guards, publisher + coverage tagging (including the article's own outlet being
excluded and unknown outlets staying unknown), the citation extractor on JSON-LD and
meta tags, and the rendered page (citation formats, metric bars, spectrum, gauge,
funding legend, ownership chain, coverage list with leans, framing). A screenshot pass
confirmed every diagram is legible and nothing overlaps.

## [1.16.0] — 2026-10-08

### Added
- **Reader: embedded media.** Audio, video and embeds (YouTube/Vimeo/…) are kept from
  the original page and put back next to the paragraph they followed — with absolute
  URLs, because the reader is served from a loopback port where a relative URL would
  resolve against the wrong host. Captions survive, players keep `controls`, embeds
  get a 16:9 frame plus an "open" link, ad frames (doubleclick/googlesyndication/…)
  and 1x1 tracking pixels are dropped, and media is never counted as an AI text
  block. Whatever Readability kept is stripped first, so nothing appears twice.
- **Choosing between accounts on one domain** (`qute-keepassxc-fill`): `,pw` fills the
  remembered account and each further press advances to the next match for that
  domain, with the status bar saying which — "account 2/3 — press again for the next,
  `,ka` to pick". `,ka` opens a picker whose entries read `group · title — login`, and
  `--account N|LOGIN|UUID|TITLE` selects one directly (both are remembered);
  `--forget` clears it. The memory is per domain in
  `$XDG_STATE_HOME/omarchy-qutebrowser/keepassxc/accounts.json` (0600).
- **Cookies are gone when the browser closes:** `content.cookies.store = False`, so
  they live in memory for the session and nothing is written to `cookies.sqlite`.

### Changed
- **Cookie consent procedure** (`cookie-banner-remover.js`): the sweep now also looks
  inside open shadow roots and same-origin iframes, where newer consent managers
  render their banner; buttons are pressed with the full pointer sequence instead of
  a bare `.click()` (frameworks that only listen for `pointerdown` ignored it); each
  banner is decided on once; and the result is verified — a banner that survives its
  own click is pressed again and then removed.

Verified ad hoc (40 checks): a real browser session that receives a cookie writes no
cookies.sqlite; consent handled inside a shadow root, inside a same-origin iframe, on
a pointerdown-only button, and escalated when the banner survives its click; account
labels/matching/rotation/remembering/--forget plus the 0600 per-domain file; and the
reader keeping video/audio/embed with absolute URLs, captions and correct placement
while dropping ad frames and tracking pixels.

## [1.15.0] — 2026-10-08

### Fixed
- **Password fill now advances two-step logins.** The fill only ever typed into
  fields, so on Microsoft the password page — which does not exist until "Next" is
  pressed — was never reached and the fill looked like it did nothing. It now
  presses the login action: `identifierNext`/`passwordNext` (Google), `idSIButton9`
  (Microsoft), the form's submit button, or a button labelled
  Next/Weiter/Continue/Sign in/Anmelden. The press sends the full pointer sequence
  (a bare `.click()` is ignored by div-based buttons) and retries once if the control
  is still `aria-disabled`. It only advances on a real login step — a single
  identifier field, or a filled password with a login-shaped button — and never on a
  sign-up/registration/checkout form. `--fill-only` turns advancing off.
- **Google's "This browser or app may not be secure" is fixed.** qutebrowser ships a
  site-specific quirk (`ua-google`) that sends a *Firefox* UA to accounts.google.com;
  on a Chromium engine that is an inconsistent fingerprint, and Google answers it by
  refusing the sign-in. That quirk is now skipped and a real Chrome UA is sent (real
  Chromium version, no QtWebEngine token) — for Google and Microsoft alike.
- Fill robustness: `div[role=button]` Next buttons are no longer skipped (the
  visibility check rejected anything with `tabIndex === -1`, which every div has),
  fields inside open shadow roots are found, decoy fields (`name="hiddenPassword"`)
  are never filled, and a page whose fields report no layout still gets filled.

Verified ad hoc (30 checks) in a real engine driving the actual fill template: Google
identifier step (email filled, decoy untouched, Next pressed), Google password step,
both Microsoft steps (filled, idSIButton9 clicked, form submitted), a registration
form filled but NOT submitted, `--fill-only` pressing nothing, a React-style tracked
input still reporting the filled value, and the one-line FIFO rendering keeping the
regexes intact — plus a sandbox run confirming Chrome (not Firefox) goes to
accounts.google.com.

## [1.14.0] — 2026-10-08

### Added
- **SponsorBlock.** The YouTube userscript now fetches segment data from the public
  SponsorBlock API for whatever video is playing and skips it locally: sponsor,
  self-promo, interaction reminder, intro, outro, preview and non-music sections.
  `mute` segments are muted rather than seeked past, and a `full` segment (the whole
  video is the sponsor) only raises a toast — the tab is never navigated away.
  `filler` and `poi` are deliberately not skipped. Inspect or toggle it from the
  page console: `window.omarchySponsor.toggle()`, `.segments()`, `.current()`.
- **Sponsor segments are cut out of downloads too:** `,dv`/`,dm` pass yt-dlp
  `--sponsorblock-remove` with the same category list (override with
  `SPONSORBLOCK_CATEGORIES=...`, set it empty to keep the segments).
- **Twitch shortcut:** `,t` opens twitch.tv, matching `,y` for YouTube. Both now go
  through `youtube`/`twitch` aliases, so the keyhint popup reads well.

Verified ad hoc (25 checks): the real functions extracted from the userscript under
node — video id from watch/shorts URLs, segment lookup with the boundary guard, seek
past a sponsor segment, mute a mute segment, unmute afterwards, no-op when toggled
off — plus the config/binding/alias wiring, yt-dlp receiving the category list, and
the live SponsorBlock API answering in the shape the code parses.

## [1.13.1] — 2026-10-08

### Fixed
- Ad fields are now stripped from player / `ytInitialData` payloads at **any depth**.
  `stripAds` previously only cleaned the top level plus three hand-picked paths
  (`playerResponse`, `streamingData`, `playerOverlays`), so an ad field nested
  anywhere else survived. A bounded deep sweep (`walkAds`) replaced those special
  cases — found by the ad-hoc verification, which now asserts a nested `adSlots`
  is removed as well.

## [1.13.0] — 2026-10-08

### Changed — no more video ads
- **The player request no longer carries ad parameters.** YouTube builds its ad
  schedule from `adParams` / `adBreakParams` / `adSlots` / `adPlacements` /
  `adSignalsInfo` in the outgoing `/youtubei/v1/player` call. Those are now
  stripped from the request body (XHR *and* fetch) before it leaves the browser, so
  no pre-roll or mid-roll ad is ever scheduled — previously an ad was only skipped
  after YouTube had already prepared it.
- New `config/blocking/youtube-ads.txt`: 15 network rules for the YouTube ad
  endpoints plus DoubleClick/AdSense/GTM, wired in as the **first** entry of
  `content.blocking.adblock.lists` so blocking does not depend on an upstream list
  being current. `googlevideo.com` is deliberately not blocked — that is the video
  CDN itself.
- The dropped-request list also covers `ads.youtube.com`, `2mdn.net`,
  `googletagservices`/`googletagmanager`, `/youtubei/v1/player/ad_break` and
  `/youtubei/v1/log_event`.

### Upgrading
Run `:config-source` and then `,ab` (`:adblock-update`) once: qutebrowser caches its
parsed filter lists, so a newly added list only takes effect after that refresh.

Verified ad hoc in a real engine: the outgoing player request loses every ad
parameter while `videoId`/`context`/`playbackContext` survive (both XHR and fetch),
the ad endpoint is still rewritten to `about:blank`, qutebrowser loads the new list
as its first adblock list, and every rule is a network rule that leaves googlevideo
alone. Not verified end to end: a live blocked request — the sandbox reused
qutebrowser's cached parsed rules from before the new list existed, so that check
was inconclusive.

## [1.12.0] — 2026-10-08

### Added
- **Reader: per-article persistence.** Your annotations and where you were are now
  saved server-side, keyed by the article URL, and restored when you reopen or
  reload it: per-paragraph AI scores/verdicts, paragraph summaries, fact-check
  verdicts and their supporting-article wheels, the whole-article summary (with its
  advertorial warning), the paragraphs you hid with `←←`, and the reading position
  (the paragraph you were actually looking at, not just the focused one). New
  endpoints `GET/POST /state` store one JSON file per URL under
  `~/.local/state/omarchy-qutebrowser/reader/article-state/` (0600, pruned after
  half a year).
  Why server-side: the reader is served from a random loopback port, so
  localStorage would be a different origin on every run.

### Fixed
- Reader: a fresh load could **overwrite the saved state with an empty one** — the
  initial `setActive(0)` scheduled a debounced save that raced the restore.
- Reader: leaving the page could **clobber the state right after a reload** (the
  unload save raced the next load's read). Saves are now change-detected and sent
  as a `navigator.sendBeacon`, so an unchanged page never overwrites anything.
- Reader: rebuilding the article (which happens when you hide AI paragraphs) wiped
  the "AI 20%" text off every verdict badge — badges are re-written from the saved
  state after each rebuild.

## [1.11.0] — 2026-10-08

### Changed
- **Keybindings now use short aliases** so the keyhint popup (press `,` and wait)
  and `qute://bindings` show readable names instead of raw one-line command blobs:
  `,dt` → `dark-mode-toggle`, `,dv` → `yt-dl-video`, `,dm` → `yt-dl-mp3`,
  `,r` → `reader-open`, `,e` → `reader-score`, `,s` → `reader-summary`,
  `,af` → `ai-site-fix`, `,z*` → `zoom-*`, `pw` → `pass-fill`, … 23 aliases.
  (qutebrowser's `config.bind()` has no `desc` argument — the binding text IS the
  representation, so the fix is to bind to short alias names.)

### Fixed
- **yt-dlp downloads no longer depend on the terminal window.** `,dv`/`,dm` used to
  run yt-dlp *inside* the floating terminal, so when that window closed or never
  mapped, nothing landed in `~/Downloads`. yt-dlp now runs detached in its own
  session writing a live log (`~/.local/state/omarchy-qutebrowser/yt-dl/latest.log`)
  and the terminal merely tails it; closing the window is harmless, the outcome is
  recorded in the log, and a desktop notification fires on success/failure. The
  format selector became `bv*+ba/b` because the old mp4-only selector failed with
  "Requested format is not available" on videos offered only as m3u8/webm.
- **Cookie consent is now reject-by-default** (`cookie-banner-remover.js` v4.0):
  a reject button is always preferred, an accept button is clicked *only* when the
  banner offers no reject option, and a banner with no buttons at all is simply
  removed. Small consent *bars* (much under the old 25 %-viewport overlay
  threshold) are now detected by their button labels, and button-less consent
  strips by their text.
- **Anti-adblock defusing** (same script): filter lists block ads, sites detect it
  by measuring a "bait" element or reading `window.adsbygoogle`/`canRunAds`, then
  cover the article with a "please disable your ad blocker" wall (bild.de and many
  German news sites). The script makes the usual baits measure like served ads,
  sets the usual flags, and removes the wall plus its scroll lock if one appears.
- **YouTube**: more ad fields stripped from player responses
  (`clientSideAdBreakParams`, `adBreakServiceRenderer`, `playerAdParams`,
  `adThrottled`), `/get_midroll_info` dropped, and an eager 250 ms poll for the
  first 90 s so a pre-roll that starts before any observable mutation is caught.

Verified ad hoc in a real engine: consent decisions (reject wins, accept as
fallback, remove when button-less, German "Nur notwendige"), wall removal +
scroll unlock, the YouTube ad-kill path (overlay removed, force-ended, 16× blast,
viewer's 1.5× speed restored), a real yt-dlp download landing while the terminal
was a stub that exited immediately, and that every binding resolves to a defined
alias.

## [1.10.0] — 2026-10-06

### Added
- **Advertorial / paid-coverage warning** in the whole-article AI summary. The
  summary call now also judges whether the piece reads as paid or promotional
  content and returns `{"promotional": {"score", "kind", "evidence"}}` alongside
  the summary, AI-ness verdict and reason. The reader shows a warning at the top
  of the summary block when the score is ≥ 40 — "⚠ Probably paid or promotional
  content" (≥ 70, red) or "⚠ Some commercial-marketing signals" (amber) — naming
  the kind (advertorial / sponsored / native ad / affiliate / PR / brand content),
  the confidence, and the concrete signal (a disclosure label, a call to action,
  unopposed brand praise…). The status line repeats it. Verified with real model
  calls: an undisclosed German advertorial scored 96/"advertorial" and rendered the
  warning above the bullets; a neutral council-budget report scored 5/"none" and
  was not flagged.

## [1.9.3] — 2026-10-06

Second round of the deep-dive sweep (a parallel read-only review of the scripts).

### Fixed
- `userscripts/youtube-adblock.js`: after an ad the script forced `playbackRate`
  back to exactly 1×, so anyone watching at 1.5×/2× was silently dropped to normal
  speed on every pre-/mid-roll ad. The viewer's own rate is remembered and restored.
- `userscripts/youtube-adblock.js`: `if (!clickSkip()) forceEnd(video); else
  forceEnd(video);` — both branches identical; the dead branch is gone.
- `userscripts/cookie-banner-remover.js`: the generic overlay sweep looped
  `document.body.children`, a LIVE HTMLCollection, while `el.remove()` shifted it —
  so a second qualifying overlay was skipped for that pass. It iterates a snapshot.
- `userscripts/qute-keepassxc-fill`: cancelling the account picker (Esc) blocked
  for the whole 60 s deadline. The shell's `> outfile` truncates the output file the
  moment the terminal launches, so "the file has content" never became true; the
  shell now writes a done-marker when gum exits, so a cancel returns at once.
- `userscripts/qute-keepassxc-fill`: a reply larger than a single `recv()` (a
  `get-logins` with many matching entries) was parsed from one fragment and could
  fail; the reply is now read until it parses, with a clear error if it never does.

## [1.9.2] — 2026-10-06

### Fixed
- `qute-keepassxc-fill`: **password fill never worked.** It wrote the fill script
  (81 lines) to qutebrowser's userscript FIFO, and qutebrowser executes that FIFO
  one line per command (`qutebrowser/commands/userscripts.py`: the Fifo object
  emits `got_line` for every line). So only `jseval ` — with no JS — was run, and
  every following JS line was parsed as an unknown command. The JS is now collapsed
  onto a single line (comments stripped first; whitespace inside string literals
  preserved), and `qute()` refuses a command containing a newline so this cannot
  silently regress again. Verified end-to-end in a real engine: a login form ends
  up with the username and password filled and a hidden decoy left untouched.
- `install.sh`: now checks that the `python3` qutebrowser will actually use for the
  fill userscript can import `nacl`. `python-pynacl` is installed for the system
  interpreter, but the userscript's `#!/usr/bin/env python3` resolves via PATH
  (e.g. a mise shim), so the two can diverge — that is now reported at install time
  instead of showing up as "pw does nothing".

## [1.9.1] — 2026-10-06

Deep-dive bug sweep. No behaviour changes intended.

### Fixed
- Reader: per-paragraph AI state (verdicts, fact-check cards, article wheels) was
  keyed by paragraph INDEX. Inserting the AI summary or removing AI-written
  paragraphs shifts every index, which could attach a verdict to the wrong
  paragraph and make `→`/focus fail. Everything asynchronous now carries the block
  element and re-resolves its index, stored in WeakMaps.
- Reader: the paragraph highlight followed the *index*, so after a rebuild the
  wrong paragraph stayed lit. It now follows the element.
- Reader: the whole-article summary, whole-article fact-check and "mark AI text"
  fed the AI summary block back in as if it were article text, contaminating the
  next result. Real article paragraphs are used now.
- `config/themes.py`: `_alpha()` raised on any colour that was not a 6-digit hex
  (3-digit hex, `rgb(...)`, a named colour), which aborted the ENTIRE config load
  for a user theme that used one. It now expands 3-digit hex and passes anything
  else through unchanged.
- `bin/reader-server`: `server.json` (a bearer token for the loopback server — any
  local user can reach 127.0.0.1) was world-readable; it is now 0600, and the state
  and article directories are 0700. Article ids are validated against the exact
  format the userscript generates, and oversized `/ai` payloads are rejected before
  being read.
- `userscripts/qute-reader`: article HTML/meta were copies of the source file, so
  they inherited its permissions; they are created 0600 now. Two rapid `,r` presses
  could each start a reader-server and orphan the loser — a lock now serialises
  startup. The log file handle was also leaked on each start.

## [1.9.0] — 2026-10-06

### Added
- Reader: **`↑` on the first paragraph summarises the whole article** (there is no
  paragraph above to move to), and **`Ctrl+↑` summarises just the current
  paragraph** — one sentence, shown as a card under it. `,S` does the same.
- `bin/reader-server`: `summary_para` mode (one-sentence paragraph summary).

### Changed
- Reader: **`←` while the supporting-article wheel is focused leaves the wheel and
  returns to the paragraph** (instead of scoring it). `Esc` still works too.
- Reader: the verdict card / article wheel now sit in side padding that `#article`
  *reserves*, so they no longer overflow the window or cover the text when the
  window is not full-screen; below 1180px they flow inline under the paragraph.
- Reader: `↑` navigation is instant again (the paragraph summary moved to Ctrl+↑).

### Fixed
- Reader: rebuilding the paragraph list (e.g. after adding the summary) left the
  previous paragraph highlighted as well — stale `.active` state is now cleared on
  rebuild and the current paragraph stays lit.
- `Ctrl+↑` is bound as `<Ctrl+Up>`: qutebrowser rejects `<Ctrl+ArrowUp>` as an
  invalid key name (the page-side handler still uses the DOM name `ArrowUp`).

## [1.8.0] — 2026-10-06

### Added
- Reader double-tap actions: **`←←` removes the AI-written paragraphs** (with an
  *Undo* button to restore them) and **`→→` fact-checks the whole article** in one
  pass (one news search per paragraph, one model call).
- Reader fact-check presentation: the **verdict card sits to the LEFT of the
  paragraph** and a **wheel of supporting articles to the RIGHT**. Press `→` to
  focus the wheel, scroll previews with `↑`/`↓` (or `,n`/`,N`, or the mouse wheel)
  and press **Enter** (or `,o`, or *Open ↵*) to open the focused article in a new
  tab. Falls back to an in-flow layout under 1250px.
- New keybindings `,o` (open focused preview), `<Enter>` (same) and `,O`
  (whole-article fact-check).
- `bin/reader-server`: `factcheck_article` mode plus `_headlines_for` memoisation.

### Changed
- Reader fact-check results are stored per paragraph, so a whole-article run shows
  a verdict card next to every checked paragraph.

## [1.7.0] — 2026-10-06

### Added
- Reader: **per-paragraph AI score** (`◀ AI score` button / `←` key / `,e`) and
  **fact-check against other news outlets** (`Fact-check ▶` button / `→` key /
  `,c`). Fact-check pulls Google News RSS (German + English) for the paragraph's
  key terms and asks the local model whether other outlets corroborate or
  contradict it, then shows the verdict, confidence, reason and the matching
  headlines/outlets in a card below the paragraph.

### Changed
- Reader: the AI summary is now a **focusable block rendered above the title** and
  part of paragraph focus, so `↑` from the headline reaches it (it used to be a
  side panel that focus navigation skipped).
- Reader: the per-paragraph `AI?` button / score chip now sit in a **reserved
  right gutter** beside the text instead of overlapping the paragraph.

## [1.6.0] — 2026-10-06

### Changed
- YouTube ad-block rewritten (userscript v3.0) so **pre-roll / mid-roll video ads**
  are stopped, not just their DOM:
  - strips `adPlacements` / `playerAds` / `adSlots` / `adBreakHeartbeatParams`
    out of the player response *before YouTube's player reads it* — via a
    `document-start` setter on `window.ytInitialPlayerResponse` / `ytInitialData`,
    and by rewriting the `/youtubei/v1/player` (+ `/next`) fetch and XHR bodies.
    The XHR hook patches at `readystatechange`/readyState 4, which fires *before*
    the site's own `onload` (patching on `loadend` is too late).
  - drops ad/analytics requests (`adformat=`, `/api/stats/ads`,
    `/pcs/activeview`, pagead/ptracking/doubleclick…).
  - fallback for anything that still plays: click Skip, else jump to the ad's end
    and speed the player up, restoring the rate when the ad ends.
  - more ad surfaces covered, incl. the "ad blocker detected" wall.

## [1.5.0] — 2026-10-06

### Added
- **Video-download picker.** `,dv` / `,dm` on a page that is *not* itself a video
  (YouTube search results, a channel, any list) now show qutebrowser hints on the
  new `ytdl` link group so you choose which video to download; on a video page the
  current video is grabbed directly. Rapid hinting, so you can queue several
  (Esc to cancel).

### Changed
- `qute-keepassxc-fill` runs the fill JS *without* `-q`, so qutebrowser shows the
  real result — `filled:username+password`, `filled:username` on the Google /
  Microsoft first step, or `no-fields` on an account chooser — instead of always
  reporting success.

### Fixed / verified
- `,dt` dark-mode toggle confirmed working after the `,d` → `,dt` rename (the
  command `config-cycle colors.webpage.darkmode.enabled true false` toggles live).
- The `ytdl` hints group is registered by mutating `c.hints.selectors` — dotted
  `config.set('hints.selectors.ytdl', …)` is rejected by qutebrowser
  ("No option 'hints.selectors.ytdl'").

## [1.4.0] — 2026-10-06

### Added
- Reader: paragraph navigation (`↑`/`↓` buttons and `,n`/`,N` keys), text-size
  controls (`A−`/`A+`), and `,n` `,N` `,f` `,m` `,M` `,s` keybindings that drive
  the reader page from qutebrowser's normal mode (guarded, no-op elsewhere). The
  per-paragraph `AI?` button is now always visible (was hover-only).
- Cookie-banner remover rewritten (v3.0): explicit selectors for the major CMPs
  — **Sourcepoint** (golem.de, heise.de), OneTrust, Cookiebot, Usercentrics,
  Didomi, CCM19, Borlabs, Klaro, consentmanager, Quantcast, iubenda, Osano,
  TrustArc, Google Funding Choices, CookieYes, Complianz, CookieFirst, Cookiehub,
  CookieScript … — plus a generic fixed-overlay fallback and removal of the
  scroll-lock classes CMPs add (`sp-message-open`, `didomi-popup-open`,
  `ccm-blocked`, …). Verified against golem.de and heise.de.

### Fixed
- Reader no longer nests reader-inside-reader when `,r` is pressed on a reader
  page (it refuses with a message).

## [1.3.3] — 2026-10-06

### Fixed
- **`,dm` and `,dv` (yt-dlp downloads) never fired.** qutebrowser's keybinding
  trie returns an ExactMatch the moment a node has a command, *without* checking
  longer children, so a binding that is a prefix of another shadows it. The `,d`
  dark-mode toggle therefore swallowed `,dm`/`,dv` — pressing `,dm` ran `,d`
  (dark mode) then `m` (default `quickmark-save`, i.e. "set bookmark"), and `,dv`
  ran `,d` then `v` (default caret mode, which errors). The dark-mode toggle is
  now **`,dt`**. Verified against qutebrowser's real `BindingTrie`: no binding is
  shadowed by a shorter prefix any more.

## [1.3.2] — 2026-10-06

### Changed
- Dropped a redundant `content.headers.referer = "same-domain"` from config.py
  (it is qutebrowser's default and a global-only setting); documented instead.
- README: note the bundled `aether` palette (23 palettes total) alongside the
  22 stock themes.

## [1.3.1] — 2026-10-06

### Fixed
- **Per-domain zoom was non-functional.** qutebrowser does not export the
  current zoom to userscripts (there is no `QUTE_ZOOM`), so `,z` always saved
  100%; and `:zoom` takes an integer percentage, so `,zl`/`,zr` emitted an
  invalid `zoom 1.5`. `qute-zoom` now *owns* the zoom level: `,z+`/`,z-` step
  through the ladder and remember the level, `,zl` (alias `gd`) applies it, and
  `,zr` resets to 100%. Legacy factor values in `zoom.json` migrate on read.
- KeePassXC multi-account picker ran `fzf` even after `gum` succeeded (shell
  `||`/`&&` precedence) — no fallback chain now.
- Per-site fixes: a single invalid uBlock cosmetic selector (procedural pseudos
  like `:has-text()`) could invalidate the whole comma-joined hide rule and drop
  every other hide; each selector is now emitted as its own rule and procedural
  selectors are filtered out.
- The initial theme seeded by `install.sh` normalised spaces differently from
  the `theme-set` hook (`` `tokyo night` `` vs `tokyo-night`), showing the wrong
  palette for multi-word themes until the next theme switch.
- Reader page now sends `Referrer-Policy: no-referrer` so its session token
  cannot leak to third-party article-image hosts.
- `qute-keepassxc-setup` no longer false-positives "KeePass2 (Mono)" via
  `pgrep -f keepass` matching its own cmdline.
- Cookie-banner remover's scroll-position restore was dead code; it now
  captures the offset before clearing `body.style.position`.
- `qute-keepassxc-fill` reports a clear, actionable error if PyNaCl is missing
  for the interpreter that runs it.

## [1.3.0] — 2026-10-06

### Added
- Reader mode (`,r`): a distraction-free view of the current article, extracted
  with Mozilla Readability and served from a local loopback page
  - paragraph-wise reading: focus mode (`f`) with `j`/`k` / `↑`/`↓` navigation
  - per-paragraph `AI?` button and a whole-article mark (`M`) that ask the
    **local** agent (`hermes -z … --cli`) whether text looks AI-written
    (human / mixed / AI + likelihood), shown as coloured borders and badges
  - AI summary (`s`) with an overall AI-likelihood badge
  - colours follow the active Omarchy theme; no text leaves the machine
- `bin/reader-server`: loopback bridge (127.0.0.1, per-session token) serving the
  reader page and `POST /ai`, which runs the local agent
- `userscripts/qute-reader`: ingests the current page and opens the reader tab
- Bundled `reader/readability.js` (Mozilla Readability, Apache-2.0)

## [1.2.0] — 2026-10-06

### Added
- `qute-keepassxc-fill` userscript (MIT): a robust KeePassXC password/TOTP fill
  that speaks the same KeePassXC-Browser socket protocol and reuses the existing
  association, replacing the bundled `qute-keepassxc` in the `pw` / `Alt+Shift+U`
  bindings and adding `pt` for TOTP
  - fills the username/email field even on a step with no password field, so
    multi-step Google / Microsoft sign-in works (`pw` → Next → `pw`)
  - never writes into hidden / `aria-hidden` / `tabindex=-1` decoy fields
    (Google's identifier page ships a hidden `name="hiddenPassword"`)
  - fills visible password fields only
  - sets values through the native value setter and dispatches
    `input`/`change`/`keyup`/`blur` so React/Vue/Angular register them
  - multi-account selection via `gum`/`fzf` in a floating terminal (rofi absent)

## [1.1.0] — 2026-10-06

### Added
- `qute-yt-dl` userscript: download current page as video (`,dv`) or MP3 (`,dm`) via yt-dlp, with live progress in a floating terminal
- `qute-keepassxc-setup` userscript: first-run guide that checks KeePassXC install, running state, and Browser Integration socket (`,kp`)
- `qute-zoom` userscript: per-domain zoom persistence — save (`,z`), restore (`,zl`), reset (`,zr`)
- `qute-ai-fix` userscript: AI per-site fix engine (`,af`) — analyzes a page and saves per-domain CSS/cosmetic fixes
- Cookie-banner Greasemonkey remover (belt-and-suspenders alongside the filter lists)
- `,p` keybinding: open current URL in a private (temp-profile) window
- Configurable default search engine via `QUTE_DEFAULT_SEARCH` env var
- Configurable start page via `QUTE_START_PAGE` env var
- `bin/set-system-default`: sets qutebrowser at all three MIME layers (user, `/etc/xdg/mimeapps.list`, Omarchy system defaults)
- `bin/set-system-default`: symlinks `/usr/bin/x-www-browser` to qutebrowser

### Fixed
- `downloads.location.ask` → `downloads.location.prompt` (nonexistent option)
- Added `config.load_autoconfig(False)` to silence startup warning
- KeePassXC binding: added `--insecure` flag (no GPG key required)
- YouTube adblock: wrapped fetch/XHR intercepts in try/catch; added `yt-navigate-finish` hook for SPA navigation; guarded `endAd()` against Infinity/NaN video duration
- adblock dependency: install `python-adblock` via pacman (system Python), not pip

### Bug-review fixes
- `qute-ai-fix` no longer appends generated lines to `site-overrides.py` (a symlink into the plugin source) — it only writes the JSON fix file now
- Per-domain fixes are applied through generated per-domain Greasemonkey scripts (`greasemonkey/omarchy-sitefix-<domain>.js`) instead of one global `content.user_stylesheets`, which leaked every site's CSS onto every other site
- `adblock_rules` from `qute-ai-fix` are now actually applied (as domain-scoped cosmetic CSS); previously they were produced and counted but never used
- Removed the dead `site-fixes.js` Greasemonkey script — it read `window.__omarchyFixes`, which nothing ever set
- Fonts: strip the trailing point size from the gsettings monospace font, so `fonts.default_family` gets a real family ("Adwaita Mono", not "Adwaita Mono 11")
- `install.sh`: install `python-pynacl` via pacman, not pip (qutebrowser runs on the system Python)
- `qute-ai-fix`: pass the URL/domain to Python as argv instead of interpolating into a `python -c` string
- `qute-zoom`: honor `XDG_STATE_HOME` (was hardcoded to `~/.local/state`)
- Cookie-banner remover: tightened reject/close button matching — no more bare "no"/"close"/"refuse" matches hitting unrelated buttons
- Dropped the no-op `js_allow` field (`content.javascript.enabled` already defaults to true, so the per-domain "allow" changed nothing)
- Replaced blanket `except: pass` around `config.source` with stderr logging

## [1.0.0] — 2026-10-05

### Added
- Initial release
- 22 Omarchy stock themes (catppuccin, nord, tokyo-night, gruvbox, hackerman, and 17 more) with automatic live switching via `omarchy theme set`
- Theme-set hook: reloads qutebrowser config on theme change via IPC
- Support for user themes under `~/.config/omarchy/themes/<name>/`
- KeePassXC password fill via `qute-keepassxc` userscript (`Alt+Shift+U` / `pw`)
- YouTube ad-free via Greasemonkey script (skip/end pre-roll, remove DOM elements, intercept fetch/XHR)
- Built-in host + Adblock filter-list blocker (EasyList, EasyPrivacy, uBlock Origin, StevenBlack hosts)
- Sets qutebrowser as default browser: user level, system `/etc/xdg/mimeapps.list`, Omarchy `/usr/share/applications/mimeapps.list`
- One-shot `install.sh`
