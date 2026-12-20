# omarchy-qutebrowser

[Qutebrowser](https://qutebrowser.org/) configured for [Omarchy](https://omarchy.org/) — keyboard-driven, fully themed, privacy-first, and ad-free.

## Features

| Feature | Details |
|---------|---------|
| **22 Omarchy themes** | Every stock theme (catppuccin, nord, tokyo-night, gruvbox, …) plus automatic live switching when you run `omarchy theme set` |
| **KeePassXC** | Fill passwords with `Alt+Shift+U` (insert) or `pw` (normal) via the bundled `qute-keepassxc` userscript (`--insecure` mode, no GPG required) |
| **YouTube ad-free** | Removes pre-roll/mid-roll video ads by stripping the ad payload out of the player response before YouTube reads it, plus skip/force-end fallbacks (ad requests are never faked: that stops playback) |
| **Built-in ad + tracker blocking** | Brave's adblock engine over EasyList, EasyPrivacy, EasyList Germany, AdGuard, uBlock Origin and Fanboy lists, plus our own always-on tracker and YouTube-ad lists; hosts-level blocking (StevenBlack + haGeZi + Peter Lowe + Dan Pollock) |
| **yt-dlp download** | `,dv` downloads a video (best mp4), `,dm` extracts MP3. On a video page it grabs that video; on any list (YouTube search results, a channel, …) it shows hints so you pick which video — works on YouTube, Vimeo, and 1000+ other sites |
| **Default browser** | `install.sh` sets qutebrowser at all three levels: user `~/.config/mimeapps.list`, system `/etc/xdg/mimeapps.list`, and Omarchy `/usr/share/applications/mimeapps.list` |

## Installation

### Via `omarchy plugin add` (recommended)

```bash
omarchy plugin add https://github.com/Maximilian-Maag/omarchy-qutebrowser --yes
```

Then run the install script once to wire up symlinks and set the default browser:

```bash
bash ~/.config/omarchy/plugins/Maximilian-Maag.qutebrowser/install.sh
```

### Manual

```bash
git clone https://github.com/Maximilian-Maag/omarchy-qutebrowser \
    ~/.config/omarchy/plugins/Maximilian-Maag.qutebrowser
bash ~/.config/omarchy/plugins/Maximilian-Maag.qutebrowser/install.sh
```

The install script:
- Symlinks `config.py`, `themes.py`, `site-overrides.py` and `omarchy_webauthn.py` into `~/.config/qutebrowser/`
- Symlinks the seven Greasemonkey scripts (YouTube ad-block, cookie banners, the stock-Chrome identity halves, the LinkedIn root redirect and PrimeSign's GWT load nudge) into `~/.local/share/qutebrowser/greasemonkey/`
- Symlinks the six userscripts into both `~/.local/share/qutebrowser/userscripts/` and `~/.config/qutebrowser/userscripts/`
- Installs the `theme-set` hook into `~/.config/omarchy/hooks/theme-set.d/`
- Records your current browser handlers, then sets qutebrowser as the default browser via `xdg-settings`/`xdg-mime`
- Installs `python-pynacl` via pacman (required by `qute-keepassxc`)

### Uninstalling

`install.sh --uninstall` reverses exactly what an install added, and nothing else:

```bash
bash ~/.config/omarchy/plugins/Maximilian-Maag.qutebrowser/install.sh --uninstall
```

It removes the four config modules, the seven Greasemonkey scripts, the six userscripts (from both
directories), the `theme-set` hook, the active-theme state and the recorded browser defaults, and
hands every MIME type it changed back to the handler that was there before — dropping the
assignment instead where there was none. Runs twice, it does nothing the second time and still
exits 0.

A path that is not a symlink into this checkout (or a byte-identical copy of the file) is never
deleted: your own `config.py`, a `themes.py` you edited, anything else in `~/.config/qutebrowser`
is left alone and named in the output.

Two things are deliberately kept:

- `~/.config/qutebrowser/config.py.bak.<timestamp>` — the backup install made of your original
  `config.py`. Delete it, or move it back, yourself; the uninstall will not guess which of your
  own files to put in place.
- The system-wide default-browser files (`/etc/xdg/mimeapps.list`,
  `/usr/share/applications/mimeapps.list`, `/usr/bin/x-www-browser`), which need root. Re-apply them
  without a full install with `./install.sh --system-default`.

### Personal overrides

`~/.config/qutebrowser/user-config.py` is sourced **last**, after this plugin's `config.py`, so
whatever it sets wins — font sizes, extra bindings, per-domain options. It sits outside the plugin
checkout, so re-cloning or updating the plugin cannot overwrite it, and it is skipped silently when
absent:

```python
c.fonts.default_size = "28pt"
c.messages.timeout = 10000
```

Put personal settings here rather than in `autoconfig.yml` whenever the plugin also sets the same
option: `autoconfig.yml` is loaded early (`config.load_autoconfig`), and the plugin's own
assignments run after it — which is how a font size set there gets overwritten again.


## Themes

Themes switch automatically when you change the Omarchy theme:

```bash
omarchy theme set nord
# → qutebrowser reloads and picks up the nord palette immediately
```

All 22 stock themes are supported:

catppuccin · catppuccin-latte · ethereal · everforest · flexoki-light ·
gruvbox · hackerman · kanagawa · last-horizon · lumon · lupine · matte-black ·
miasma · nord · osaka-jade · retro-82 · ristretto · rose-pine · solitude ·
tokyo-night · vantablack · white

Custom user themes under `~/.config/omarchy/themes/<name>/` are loaded
automatically from their `colors.toml`. The plugin also bundles an extra
`aether` palette (23 palettes total) for when no stock theme matches.

## KeePassXC

1. Enable **Browser Integration** in KeePassXC (`Tools → Settings → Browser Integration`)
2. Open qutebrowser and navigate to a login page
3. Press `Alt+Shift+U` (insert mode) or type `pw` (normal mode)
4. KeePassXC will ask you to confirm the connection on first use

Password fill uses our own `qute-keepassxc-fill` userscript (MIT), which speaks
the KeePassXC-Browser socket protocol and reuses the association qutebrowser's
bundled `qute-keepassxc` already stored. It fills far more reliably than the
bundled script on modern sign-in pages:

- **Multi-step logins** (Google, Microsoft): fills the username/email field even
  on a page with no password field, so `pw` → *Next* → `pw` works
- **No hidden-field writes**: never fills an invisible/`aria-hidden` decoy
  password field (Google's identifier page ships one, `name="hiddenPassword"`)
- **Visible fields only**, and values are set via the native setter with
  `input`/`change`/`keyup`/`blur` events so React/Vue/Angular register them
- **TOTP**: press `pt` with the code field focused
- **Multiple accounts**: picked with `gum`/`fzf` in a floating terminal when
  `rofi` is not installed

Requires `python-pynacl` (`omarchy pkg add python-pynacl`) — the install script handles this automatically.

## Password fill on two-step logins

`pw` (and `<Alt+Shift+u>`) fill the password-manager match for the page and then
**press the login action**, because Microsoft's and Google's sign-in pages do not
have a password field at all until "Next" is pressed:

- Pressed: `identifierNext` / `passwordNext` (Google), `idSIButton9` (Microsoft),
  the form's submit button, else a button labelled Next / Weiter / Continue /
  Sign in / Anmelden.
- Only on a real login step: a single identifier field, or a filled password with a
  login-shaped button. A sign-up, registration or checkout form is filled but never
  submitted.
- `qute-keepassxc-fill --fill-only` fills without pressing anything.

Google's "This browser or app may not be secure" is handled too: qutebrowser's
built-in `ua-google` quirk sends a *Firefox* UA to accounts.google.com, which is an
inconsistent fingerprint on a Chromium engine. That quirk is skipped and a real
Chrome UA is sent (the real Chromium version, no QtWebEngine token), for Google and
Microsoft sign-in hosts only. Since qutebrowser 3.7 the engine's own default User-Agent is
already that Chrome UA — the token is gone upstream — so the per-host override is now
redundant insurance rather than the mechanism, and the client hints are what does the work;
see `docs/anti-bot-identity.md`.

Twitch sign-in uses the same identity: its Kasada KPSDK integrity check
(`passport.twitch.tv/integrity`) refuses a non-Chrome fingerprint, which left the Google
callback on `noredirect.twitch.tv` as a blank tab and the login never completed.

LinkedIn is a special case on top of that: its Cloudflare hard block is **path-scoped**. The bare
root URL `https://www.linkedin.com/` is answered with "Sorry, you have been blocked" while `/login`,
`/feed/` and `/jobs/` load normally in the same engine on the same address (measured; see
`docs/linkedin-hard-block.md`). A Greasemonkey script leaves that block page for the login page, so
`linkedin.com` from the URL bar still gets you in; it touches no browser API and does nothing on any
page that is not the block page.

### Several accounts on one domain

When more than one entry matches a site (personal + work, two shops, …):

| How | What happens |
|-----|--------------|
| `pw` (or `<Alt+Shift+u>`) | Fills the remembered account; **each further press advances** to the next match, and the status bar says which: `KeePassXC: account 2/3 — press again for the next, ,ka to pick` |
| `,ka` | Opens a picker (gum, floating terminal). Entries read `group · title — login`, so two accounts on one site are told apart by their group and title, not just the username |
| `--account 2` / `--account me@corp.example` / `--account bbbb` / `--account Shop` | Picks match #2, by login, by uuid prefix, or by a title substring — and remembers it |
| `--forget` | Forgets the remembered account for this domain |

The choice is remembered per domain in
`$XDG_STATE_HOME/omarchy-qutebrowser/keepassxc/accounts.json` (0600). An explicit choice (`--account` or the picker) is used again next time; a plain
`pw` rotates, which is what makes pressing the key twice switch accounts.

## Cookies and storage

`content.cookies.store = False`: cookies live in memory for the session only, so
quitting the browser clears every one of them and nothing is written to
`cookies.sqlite`. Site logins therefore do not survive a restart by design — the
password manager fills them again on demand. HTML5 local storage is unaffected; set
`content.local_storage = False` too if you want *everything* wiped at exit.

Cookies are also rejected out of the box (`content.cookies.accept = "no-3rdparty"`),
and consent banners are dismissed automatically with a reject-first policy (see
`userscripts/cookie-banner-remover.js`): reject is always preferred, accept only when
the banner offers no reject option, a banner with no buttons at all is removed, and
the sweep reaches inside shadow roots and same-origin iframes.

Two kinds of host are exempt from that rejection: the stock-Chrome identity hosts
(Google/Microsoft sign-in and the bot-managed sites, see `docs/anti-bot-identity.md`),
and `openrouter.ai`. OpenRouter signs in through Clerk, whose SDK runs on `openrouter.ai`
and writes its client/PKCE cookies on `clerk.openrouter.ai`; rejecting those third-party
writes leaves the OAuth callback with no attempt and answers
`err_code=authorization_invalid` after GitHub or Google has already authorised. qutebrowser
evaluates the option against the first-party page URL, so the exception names
`openrouter.ai` — a pattern on `clerk.openrouter.ai` alone would not reach the SDK call.

Before anything is clicked or removed, the candidate has to look like consent at all:
no form controls inside it, consent wording in its text, and — for the generic
`[class*="gdpr"]`-style selectors and the overlay/bar shape rules — an element that is
not page-sized. A site's own drawer or settings dialog therefore survives, which it did
not before (#23, #25). `,l` shows the last 20 decisions for the page you are on, and the
same string sits in `data-omarchy-consent` on `<html>` where `:jseval` can read it —
the log is written in the userscript's own JS world and is otherwise invisible.

## Reader: embedded media

Articles with audio, video or embeds keep their players in the reader: the media is
collected from the original page with **absolute URLs** (the reader runs on a loopback
port), placed back next to the paragraph it followed, keeps its caption and controls,
and embeds get a 16:9 frame plus an "open" link. Ad frames and 1x1 tracking pixels are
dropped, and players are not treated as article text, so the AI never scores them.

## Article status page

`,i` opens a status page for the article you are on — the kind of overview
Ground News gives every story, built from the page itself plus one news search:

- **Cite this article** — every field a citation needs (author, publisher, date,
  canonical URL, access date), read from the page's JSON-LD and meta tags and left
  empty rather than guessed when the page does not state it, in APA, MLA, Chicago and
  BibTeX with copy buttons.
- **What is in this article** — length, reading time, quotes and quote density,
  statistics, attributed vs vague sourcing, links, images, headline length and framing
  cues, as a grouped bar chart.
- **Publisher** — lean marker on a left/centre/right spectrum (plus where the other
  outlets covering the story sit), a factual-reporting gauge, the funding mix, and the
  ownership chain up to the parent group, with sources.
- **Who else ran this story** — other outlets' headlines tagged with their lean, and
  the left/centre/right spread.
- **How it is framed** — on demand, the local model on the tone, the claim, the loaded
  terms and the omissions.

Ownership and funding are documented facts with a source each. The lean and
factual-reporting ratings come from the bundled curated dataset
(`data/publishers.json`, 44 outlets) in the style of public media-bias charts: they are
a signpost, not a measurement, and the page says so. Outlets that are not in the
dataset are shown unrated — never guessed.

## Cosmetic filters: the ad boxes a request blocker cannot remove

qutebrowser's blocker answers what uBlock Origin's *network* half does — the request to the ad
server never leaves the browser. It has no *cosmetic* half, so advertising that is the
publisher's own markup stays on screen: golem.de keeps its reserved ad frames, its "ANZEIGE"
link block and its sponsored teasers, because nothing was ever requested for them.

`tools/build_cosmetic.py` compiles the hide rules of the same EasyList sources into one
Greasemonkey script. It is uBlock Origin's cosmetic filtering from the filter lists, not a
list of selectors maintained by hand:

- `domain##selector` rules are grouped by domain; `domain#@#selector` exceptions remove a
  selector again, and can never add one.
- Rules that need uBlock's matcher rather than CSS are dropped instead of approximated:
  network rules, generic `##selector` rules (they apply everywhere and are what breaks sites),
  negated domains (`~example.org`), wildcard domains, extended `#?#` syntax and the procedural
  filters (`:has-text`, `:style`, `-abp-`). `:has()` is real CSS and is kept — golem.de's own
  rules use it.
- A page gets its own rules plus its parents' (`www.golem.de` also gets `golem.de`'s), and
  nothing else.
- `config/cosmetic-extra.txt` carries rules for sites where the lists lag behind the markup,
  in the same `domain##selector` syntax — golem.de's sponsored teasers were renamed (`.go-teaser--variant-affiliate`
  in the list, `.go-teaser--item-variant-affiliate` on the page) and stayed visible until the
  extra file named them.

Rebuild after a qutebrowser upgrade or when a site starts showing ads again:

```bash
omarchy-cosmetic-update            # writes ~/.local/share/qutebrowser/greasemonkey/cosmetic-filters.js
```

Then `:greasemonkey-reload` in a running browser; a restart is not needed. `install.sh` runs the
same compile and keeps the previous script when the download fails.

The defaults are the two ad lists; Fanboy's Annoyances is deliberately *not* one of them — it
also hides share buttons, tag lists and newsletter boxes (`golem.de`: `.tags`,
`.subscribe-newsletter`), which is a different decision from hiding advertising. Add it when
that is what you want:

```bash
omarchy-cosmetic-update --source https://secure.fanboy.co.nz/fanboy-annoyance.txt
```

The script is under a megabyte (9,641 domains, 21,741 selectors with the two lists plus the
extra file) and is parsed on each page load, so the cost is real but bounded (tens of
milliseconds on this machine).

## Ad-free YouTube

Two layers, so an ad is normally never scheduled in the first place:

**In the page** — a Greasemonkey content script runs on every `*.youtube.com` page:

- **Strips the ad parameters out of the outgoing player request** (`adParams`,
  `adBreakParams`, `adSlots`, `adPlacements`, `adSignalsInfo`, …) before it leaves
  the browser. YouTube builds its ad schedule from those, so with them gone there is
  no pre-roll or mid-roll ad to play at all — not merely one that gets skipped.
- Removes the same fields from player/`ytInitialData` responses as a second line.
- Removes ad DOM elements (banners, overlays, sidebar ads, the "ad blocker detected" wall).
- Still skips/force-ends any ad that does manage to play, and restores your own
  playback speed afterwards.

Ad **requests** are deliberately *not* answered locally. A fabricated response for an ad
endpoint (`{}` for the player's `ad_break` / `get_midroll_info` / `log_event` calls, or
`about:blank` for the XHR path) makes YouTube's player stop the video at the first ad
break instead of playing it — measured, see `docs/blocking.md`, "Why requests are not
faked". Stripping the payload is what removes the ad; faking the response only breaks
playback.

**At the network layer** — two lists we ship come **first** in
`content.blocking.adblock.lists`, ahead of the upstream ones:

- `config/blocking/youtube-ads.txt` — the YouTube ad endpoints, DoubleClick/AdSense/GTM.
  `googlevideo.com` is deliberately left alone: that is the video CDN itself.
- `config/blocking/trackers.txt` — ~90 common tracker/telemetry domains (analytics,
  session replay, fingerprinting/identity resolution, ad exchanges, social pixels, tag
  managers). It is versioned with the plugin, so the well-known trackers are blocked
  from the repo alone — even when an upstream list is unreachable or stale.

Around those sit EasyList, EasyPrivacy, EasyList Germany, Fanboy (annoyance/social/
cookie), the uBlock Origin lists (filters, privacy, badware, resource-abuse, quick-fixes,
general, unbreak, annoyances) and AdGuard (base, tracking protection, annoyances), plus a
crypto-miner list; hosts-level blocking adds StevenBlack, haGeZi Pro, Frogeye's
first-party-tracker list, Peter Lowe and Dan Pollock. See `docs/blocking.md`.

`content.blocking.method = "both"` uses those lists, and qutebrowser blocks with Brave's
adblock-rust engine. Note that the engine is asked only whether to **block** a request:
`$removeparam` style URL rewriting is not wired by qutebrowser, so a rule that only
strips query parameters never runs — blocking domains, not rewriting URLs, is the lever
here.

After a plugin update run `:config-source`, then `,ab` (`:adblock-update`) once:
qutebrowser caches parsed filter lists, so a newly added list only takes effect
after that refresh.

## SponsorBlock

Segment data comes from the public [SponsorBlock](https://sponsor.ajay.app/) API for
the video that is playing, and is skipped locally by seeking past it:

- Skipped: `sponsor`, `selfpromo`, `interaction`, `intro`, `outro`, `preview`,
  `music_offtopic`.
- Not skipped: `filler` (removes tangents plenty of people want) and `poi` (marks
  highlights, not skip-bait).
- `mute` segments are muted instead of seeked past; a `full` segment (the whole
  video is the sponsor) only shows a toast — the tab is never navigated away.
- Every skip shows a brief toast naming the category and its length.

Downloads get the same treatment: `,dv` / `,dm` pass yt-dlp `--sponsorblock-remove`
with those categories, so downloaded files have the segments cut out.
Override with `SPONSORBLOCK_CATEGORIES=sponsor,selfpromo` (or `""` to keep them).

Toggle it from the page console (`window.omarchySponsor.toggle()`) or bind your own
key to it if you want one.

## Quick shortcuts

| Key | Action |
|-----|--------|
| `,y` | Open YouTube |
| `,t` | Open Twitch |

## Key bindings

| Key | Mode | Action |
|-----|------|--------|
| `Alt+Shift+U` | insert | Fill password from KeePassXC |
| `pw` | normal | Fill password from KeePassXC |
| `pt` | normal | Fill TOTP code into the focused field |
| `X` | normal | Close tab |
| `F` | normal | Open link in new tab (hint mode) |
| `,ab` | normal | Update ad block filter lists |
| `,l` | normal | Show what the consent userscript decided on this page (title + clipboard) |
| `,dt` | normal | Toggle dark mode on the current page |
| `,y` | normal | Open YouTube |
| `,dv` | normal | Download a video (yt-dlp). On a video page → that video; on any list → hints to pick |
| `,dm` | normal | Download as MP3 (yt-dlp + ffmpeg). Same picking behaviour |
| `,af` | normal | AI site fix — analyze page and save per-domain fixes |
| `,r` | normal | Open the current page in reader mode |
| `,n` / `,N` | normal | Reader: next / previous paragraph |
| `,f` | normal | Reader: toggle paragraph focus |
| `,m` / `,M` | normal | Reader: mark current paragraph / whole article as AI |
| `,s` | normal | Reader: AI summary of the article |
| `,S` | normal | Reader: AI summary of the current paragraph (also `Ctrl+↑`) |
| `,e` | normal | Reader: AI score the current paragraph (also `◀` / `←`) |
| `,c` | normal | Reader: fact-check the current paragraph against other outlets (also `▶` / `→`; again = focus the wheel, double = whole article) |
| `,o` | normal | Reader: open the focused supporting-article preview (also `Enter`) |
| `,O` | normal | Reader: fact-check the whole article |
| `,z+` / `,z-` | normal | Zoom in / out (remembered per domain) |
| `,zl` | normal | Apply the saved zoom for this domain (no `gd` alias: `gd` is qutebrowser's `download`) |
| `,zr` | normal | Forget this domain's zoom (back to 100%) |
| `,p` | normal | Open current URL in a private window |
| `,w` | normal | Open current URL in Chromium — for a Cloudflare/DataDome wall QtWebEngine cannot pass (only bound where Chromium is installed) |
| `,kp` | normal | Check KeePassXC setup status |

## AI site fixes

`,af` sends the current page to an LLM (`hermes`), which returns CSS hides,
CSS overrides and cosmetic filter selectors for that domain. Fixes are saved to
`~/.local/state/omarchy-qutebrowser/site-fixes/<domain>.json` and applied on the
next load through a **generated per-domain Greasemonkey script**
(`greasemonkey/omarchy-sitefix-<domain>.js`). Because each script is `@match`'d
to its own domain, a fix for one site can never leak onto another.

> qutebrowser's `content.user_stylesheets` is global (no per-domain patterns),
> which is why fixes go through Greasemonkey instead of a shared stylesheet.

It also checks for **JavaScript over-blocking**: `bin/ai-fix-overblocking` asks the real
adblock engine whether this page's own scripts/assets are being dropped, and reads the
on-page bot / anti-adblock signatures. The verdict is saved under `js_overblocking` and
reported, so a page left blank by our blocking — or by a bot-detection interstitial — is
not mistaken for a CSS defect. See `docs/blocking.md`.

### Making a fix permanent

A fix lives in `~/.local/state`, so a reinstall loses it and a second machine never has
it. `qute-ai-fix --export [domain]` writes the fix's selectors into
`config/cosmetic-extra.txt` — the repository file `tools/build_cosmetic.py` compiles — as a
managed `! >>> qute-ai-fix --export` block, leaving your hand-written rules above it alone.
Exporting is a no-op when nothing changed, and running it again for one domain rewrites the
block with that domain only, so a second machine's fixes cannot silently displace the
committed ones. Then run `omarchy-cosmetic-update` (the export prints the hint) and commit
the file:

    ~/.local/share/qutebrowser/userscripts/qute-ai-fix --export golem.de

## GWT sites: PrimeSign

PrimeSign (`prime-sign.com/primesign`) is a GWT app, and two of its steps wait for a `load`
event the engine never delivers: the upload form posts into a hidden iframe and parses the
JSON in its `onload`, and the document view waits for the rendered page image. Both handlers
are attached and both events have already happened — the iframe body holds
`{"name":…,"documentId":…}`, the image is `complete` — so the app sits on "Please wait…
Uploading Document… 0 %" (or "Preparing Document…") for ever while the upload itself
succeeded.

`userscripts/primesign-gwt-load-nudge.js` re-dispatches those two events, and only while a
GWT dialog asking to wait is on screen. The iframe is nudged once per distinct response: a
second `load` on the upload frame makes the app process the same upload twice and answer "An
error occurred uploading the document". The page image is re-dispatched on a ~5 s cooldown,
because the app only reacts once its own progress handler is installed. The app's own error
dialog is not treated as "waiting", so a genuinely rejected upload is left alone.

## Reader mode

`,r` extracts the article (Mozilla Readability) and opens it in a clean,
distraction-free page served locally — no ads, no sidebars, no chrome:

- **Paragraph-wise reading** — the current paragraph is highlighted (focus mode)
  and the rest dimmed. Move with the `↑`/`↓` toolbar buttons or the `,n` / `,N`
  keys; `,f` toggles focus; clicking a paragraph jumps to it.
- **AI score for one paragraph** — the `◀ AI score` button, the `←` key or `,e`
  asks the local model whether that paragraph looks AI-written (human / mixed /
  AI + likelihood), shown as a coloured left border and a score chip.
  **Double `←`** removes the AI-written paragraphs (an *Undo* button restores them).
- **Fact-check a paragraph** — the `Fact-check ▶` button, the `→` key or `,c`
  searches Google News (de + en) for the paragraph's key terms and asks the local
  model whether other news outlets corroborate or contradict it. The **verdict
  card appears to the LEFT of the paragraph** and a **wheel of supporting articles
  to the RIGHT**: press `→` again to focus the wheel, scroll the previews with
  `↑`/`↓` (or `,n`/`,N`, or the mouse wheel) and press **Enter** (or `,o`, or the
  *Open ↵* button) to open the focused article in a new tab. Press **`←`** to leave
  the wheel and return to the paragraph.
  **Double `→`** fact-checks the whole article in one pass.
- **Mark the whole article** — the *Mark AI text* button (`,M`) scores every
  paragraph in one pass.
- **AI summary** — the *Summarize* button (`,s`) adds a summary block *above the
  title* which takes part in paragraph focus, so `↑` from the headline reaches it.
  Pressing **`↑` on the first paragraph summarises the whole article** (when there is no
  summary yet — an existing one is never regenerated by stepping up; use the button, `,s`, or
  `Ctrl+↑` on a paragraph to replace it), and
  **`Ctrl+↑` summarises just the current paragraph** (one sentence; `,S` does the
  same).
- **Advertorial warning** — the same summary call also judges whether the piece
  reads as *paid or promotional content* (advertorial, sponsored/native ad, PR,
  affiliate). When it does, a warning sits at the top of the summary block — "⚠
  Probably paid or promotional content" (red) or "⚠ Some commercial-marketing
  signals" (amber) — naming the kind, a confidence score, and the concrete signal
  it was read from (an `ANZEIGE`/`sponsored` label, a `jetzt kaufen` call to
  action, unopposed brand praise…). Ordinary reporting is not flagged (a neutral
  article scores ~5, an undisclosed advertorial ~95).
- **Side layout** — the fact-check card and the article wheel sit in side padding
  the article *reserves* for them, so they never overflow or cover the text,
  full-screen or not; under ~1180px wide they simply flow under the paragraph.
- **Text size** — `A−` / `A+` in the toolbar.

The per-paragraph `AI?` button and score chip sit in a reserved gutter beside the
text, never on top of it.

Everything runs against the **local** agent (`hermes -z … --cli`) via a small
loopback HTTP server (`bin/reader-server`, started on demand, bound to 127.0.0.1
and gated by a per-session token). No text leaves the machine. Colours follow the
active Omarchy theme.

Note: qutebrowser swallows page key events in normal mode, so the reader page's
own `j`/`k`/`m`/`s` shortcuts only fire in insert mode — use the `,n` `,N` `,f`
`,m` `,M` `,s` keybindings (they drive the reader from normal mode and no-op on
other pages) or the toolbar buttons. Pressing `,r` on a reader page is refused so
you can't nest reader-inside-reader.

## Search engines

| Prefix | Engine |
|--------|--------|
| (default) | Brave Search |
| `g` | Google |
| `yt` | YouTube |
| `gh` | GitHub |
| `arch` | Arch Linux packages |
| `aur` | AUR |
| `mdn` | MDN Web Docs |
| `wp` | Wikipedia |

## Structure

```
omarchy-qutebrowser/
├── config/
│   ├── config.py           — main qutebrowser config (symlinked to ~/.config/qutebrowser/)
│   ├── themes.py           — palette engine for all 22 stock themes (+ aether)
│   ├── site-overrides.py   — turns qute-ai-fix JSON into per-domain Greasemonkey scripts
│   └── cosmetic-extra.txt  — hand-checked hide rules for sites where the filter lists lag behind
├── hooks/
│   └── theme-set           — omarchy hook: reloads qutebrowser on theme change
├── userscripts/
│   ├── qute-keepassxc-setup — KeePassXC setup check (,kp)
│   ├── qute-keepassxc-fill  — robust KeePassXC password/TOTP fill (pw / Alt+Shift+U / pt)
│   ├── qute-yt-dl           — yt-dlp download (,dv / ,dm)
│   ├── qute-zoom            — per-domain zoom persistence (,z / ,zl / ,zr)
│   ├── qute-ai-fix          — AI per-site fix engine (,af)
│   ├── qute-reader          — reader mode: ingest page + open the reader tab (,r)
│   ├── youtube-adblock.js   — Greasemonkey ad-blocking for YouTube
│   ├── cookie-banner-remover.js — Greasemonkey cookie-consent remover
│   ├── primesign-gwt-load-nudge.js — Greasemonkey: re-dispatches the load events GWT never gets
│   └── cosmetic-filters.js  — Greasemonkey element hiding, filled in by tools/build_cosmetic.py
├── reader/
│   ├── index.html           — reader page template
│   ├── reader.css           — distraction-free styling (theme-aware)
│   ├── reader.js            — extraction, focus, AI marks, summary
│   └── readability.js       — Mozilla Readability (Apache-2.0)
├── bin/
│   ├── reader-server        — loopback bridge: serves reader page + POST /ai (local agent)
│   ├── ai-fix-overblocking  — does this page's own JS look over-blocked? (used by ,af)
│   └── omarchy-cosmetic-update — rebuild the cosmetic-filter script from the filter lists
├── install.sh               — one-shot installer
└── manifest.json            — Omarchy plugin manifest
```

## Testing

`tools/run_tests.sh` runs every kind in escalating cost order — policy as code, unit, regression,
integration, e2e, js, shell, and mutation — and CI runs the same script.

The js tests include `tests/js/reader.harness.test.js`, which drives the **real** reader page
(`reader.js` + `readability.js`) in an offscreen QtWebEngine via `tests/js/qt_harness.py` and asserts
on the observations it prints, so `reader.js` is exercised as it actually runs rather than through a
DOM stub.

Two things about that harness are load-bearing:

- **Readiness is gated on the document, not on `loadFinished`.** QtWebEngine can *drop*
  `loadFinished` when `setHtml()` follows a previous `setHtml()`, and it can deliver it for the
  *previous* document. Either way a scenario was stranded — no driver, no observations — about one run
  in five, taking 30–47 s instead of ~15 s. The page now sets `window.__ready` and `window.__scenario`
  as its last script, and the harness starts a driver only when the document reports the expected
  scenario.
- **A scenario that produced no observations is a harness failure, never a reader result**, so the
  test retries the harness and takes the first complete run. It still fails (rather than passing) when
  no attempt completes, so a real regression cannot be retried away into a pass.

`reader/reader.js` is a mutation target whose test command runs this harness, so its timeout in
`tests/mutation.json` is set with headroom over a harness run.

## License

MIT

<!-- policy-as-code -->

## Policy as code

Policies that only live in prose drift. This repository enforces its own in
`tools/policy_check.py` (dependency-free), configured by `policy.json`:

    python3 tools/policy_check.py            # every tracked file
    python3 tools/policy_check.py --changed  # only what you changed (pre-commit)
    python3 tools/policy_check.py --ci       # changed vs the base branch (CI)

`--changed` is wired into `.githooks/pre-commit` and the checks also run in
`.github/workflows/policy.yml`, so a violation fails the commit or the pull
request. After cloning, enable the hook once:

    git config core.hooksPath .githooks

Documented exceptions belong in `policy.json` under `allow`, each with a reason —
an exception you can read is a decision; a check nobody runs is decoration.
