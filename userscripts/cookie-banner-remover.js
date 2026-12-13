// ==UserScript==
// @name         Cookie Banner Remover + Adblock Defuser (Omarchy)
// @description  Automatic, reject-by-default cookie-consent handling: click "reject all" when it exists, fall back to accept only when there is no reject option, and remove the banner either way. Also defuses anti-adblock detection and removes "disable your ad blocker" walls (e.g. bild.de), plus a generic overlay fallback.
// @version      4.5
// @author       omarchy-qutebrowser
// @namespace    https://github.com/Maximilian-Maag/omarchy-qutebrowser
// @match        *://*/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // What the script decided, per page — this is what the tests assert on.
  var log = [];
  try { window.__omarchyConsent = log; } catch (e) {}
  function note(action, detail) {
    try { log.push({ action: action, detail: (detail || '').slice(0, 80), at: Date.now() }); } catch (e) {}
    // …and the same thing where the *page* can see it. Userscripts run in their own JS
    // world, so `window.__omarchyConsent` is invisible to the browser's `:jseval` and a page
    // looks untouched even while the script is removing its UI — which is exactly how a
    // removed drawer cost an afternoon. The dataset lives on the shared DOM, so
    // `:jseval document.documentElement.dataset.omarchyConsent` answers "what did the script
    // do here?" without any tooling.
    try {
      var root = document && document.documentElement;
      if (root && root.dataset) {
        root.dataset.omarchyConsent = log.slice(-20).map(function (e) {
          return e.action + ':' + e.detail;
        }).join(' | ').slice(0, 1000);
      }
    } catch (e) {}
  }

  // ── 0. Never touch authentication pages ──────────────────────────────────
  // A sign-in flow is full of buttons this script would happily click ("I agree",
  // "Agree & continue", "Not now", "Decline") and of overlays it would remove — which is
  // how a login breaks (Gmail sign-in on accounts.google.com). A cookie banner on an auth
  // page is rare; breaking the login is not worth the risk.
  function isAuthPage() {
    try {
      var h = String((location && location.hostname) || '').toLowerCase();
      var p = String((location && location.pathname) || '').toLowerCase();
      if (/^(accounts?|login|signin|sign-in|auth|sso)\./.test(h)) return true;
      if (/^account\.google\./.test(h)) return true;
      if (/^\/(signin|sign-in|login|auth|accounts|oauth|consent|logout)/.test(p)) return true;
    } catch (e) { /* a page without location is not reason to skip */ }
    return false;
  }
  if (isAuthPage()) { note('skip', 'authentication page — left untouched'); return; }

  // ── 0b. Consent walls that are a page of their own ────────────────────────
  // Not every CMP overlays the article: some send the browser to a consent page and
  // redirect back only once consent is stored, so there is no banner to remove — the
  // wall *is* the page, and a sweep that only removes overlays leaves the user stuck
  // on it forever. golem.de does this (…/sonstiges/zustimmung/auswahl.html).
  //
  // Its one control (#btnsimplec, "Zustimmen und weiter") cannot be clicked from here:
  // the handler is a page-world `onclick`, and neither dispatchEvent nor calling it
  // from the userscript world makes golem store the consent — measured, the click
  // changes nothing while the same click from the page world passes the wall. What
  // does work is the request that control makes: a GET to golem's own
  // setconsentcookie.php, whose version string is read off GolemConsent so it cannot
  // go stale. A reload then finds the cookie and redirects back by itself.
  //
  // This is an accept, and it is the documented fallback: reject first, accept only
  // when the wall offers no reject at all — golem's page has no such control. The ad
  // and tracker hosts stay blocked, so what it buys is the article, not the tracking.
  // sessionStorage keeps a failing attempt from turning into a reload loop.
  var KNOWN_WALLS = [
    {
      host: /(^|\.)golem\.de$/,
      path: /^\/sonstiges\/zustimmung\//,
      action: 'accept',
      consent: function () {
        var cfg = null;
        try {
          cfg = (typeof GolemConsent === 'object' && GolemConsent.config) ? GolemConsent.config : null;
        } catch (e) { cfg = null; }
        // The page's config arrives with golem_consent_201-min.js, loaded asynchronously;
        // until then the version is unknown and golem would reject what we write.
        var version = (cfg && cfg.cookieVersion) || '';
        if (!version) return false;
        // What its own control ends up storing, written directly: setconsentcookie.php
        // answers with `golem_consent20=simple<version>` (measured), and doing it here
        // instead of over the network keeps the whole rule synchronous — no fetch, no
        // race with the reload.
        var name = (cfg && cfg.cookieName) || 'golem_consent20';
        var maxAge = 7776000;
        try {
          document.cookie = name + '=simple' + version
            + '; path=/; domain=golem.de; secure; max-age=' + maxAge;
          document.cookie = 'golem_c20date=' + Math.floor(Date.now() / 1000)
            + '; path=/; domain=golem.de; secure; max-age=' + maxAge;
        } catch (e) { return false; }
        // The wall does not redirect itself when it is reloaded with the cookie in place
        // (measured: same page, cookie present, still the wall), so go where it would have
        // sent us — the `from` it was reached with, else the front page.
        var target = 'https://www.golem.de/';
        try {
          var from = new URLSearchParams(location.search).get('from');
          if (from && /^https:\/\/([a-z0-9-]+\.)*golem\.de(\/|$)/i.test(from)) target = from;
        } catch (e) { /* keep the front page */ }
        try { location.replace(target); } catch (e) { return false; }
        return true;
      }
    }
  ];

  var wallBusy = false;

  function knownWall() {
    var host = '';
    var path = '';
    try {
      host = String((location && location.hostname) || '').toLowerCase();
      path = String((location && location.pathname) || '');
    } catch (e) { return null; }
    for (var i = 0; i < KNOWN_WALLS.length; i++) {
      var wall = KNOWN_WALLS[i];
      if (!wall.host.test(host) || !wall.path.test(path)) continue;
      // one attempt a minute: the wall reloads into itself when consent did not stick
      var key = 'omarchy-wall:' + host;
      var last = 0;
      try { last = Number(sessionStorage.getItem(key) || 0); } catch (e) { last = 0; }
      if (last && Date.now() - last < 60000) return null;
      if (wallBusy) return null;
      // A wall declares how to consent to it; there is no generic control to press
      // (golem's own control is a page-world handler that a userscript cannot fire).
      if (!wall.consent) return null;
      wallBusy = true;
      if (!wall.consent()) { wallBusy = false; return null; }  // not ready: retry later
      try { sessionStorage.setItem(key, String(Date.now())); } catch (e) {}
      note(wall.action, 'consent wall ' + host);
      return wall.action;
    }
    return null;
  }

  // ── 1. CMP containers / overlays ──────────────────────────────────────────
  // Two lists, because the two halves of the old single list are not the same evidence.
  // CMP_SPECIFIC names ids, classes and vendor paths a consent manager actually ships — a
  // hit means the site declared this element to be a consent UI, so it can go as it stands.
  // CMP_GENERIC is attribute *substring* matching, which any element can satisfy: an article
  // about the GDPR that styles a block `.gdpr-…` matches it too. A generic-only hit is
  // therefore only a candidate, and `removeMatching()` asks `isConsentPane()` whether it
  // looks like a banner before removing anything.
  var CMP_SPECIFIC = [
    // Sourcepoint (golem.de, heise.de, and many news sites) — first-party or CDN.
    '[id^="sp_message_container"]', '[id^="sp_message_iframe"]',
    '.sp_message_container', '.sp_veil', '#sp_veil', '.sp-overlay', '.sp_choice_type_wrapper',
    'div[class*="sp_message"]', 'iframe[src*="privacy-mgmt.com"]', 'iframe[src*="/index.html?message_id="]',
    // golem.de inline hint
    '#gspcookiehint', '#gspiframehint',
    // OneTrust
    '#onetrust-banner-sdk', '#onetrust-consent-sdk', '#onetrust-pc-sdk', '.onetrust-pc-dark-filter',
    '#ot-sdk-btn-floating', '.ot-fade-in',
    // Cookiebot
    '#CybotCookiebotDialog', '#CybotCookiebotDialogBodyUnderlay', '#CookiebotWidget',
    // Usercentrics
    '#usercentrics-root', '#usercentrics-cmp-ui', '#uc-center-container', 'uc-wall', '[data-testid="uc-default-wall"]', '.uc-banner',
    // Didomi
    '#didomi-host', '.didomi-popup-container', '.didomi-notice-banner', '.didomi-consent-popup',
    // CCM19 (DE)
    '#ccm', '#ccm-control-container', '.ccm-root', '#ccm-widget', '.ccm-modal',
    // Borlabs Cookie (DE)
    '#BorlabsCookieBox', '#BorlabsCookieWidget', '.borlabs-cookie', '.BorlabsCookie',
    // Klaro
    '.klaro', '#klaro', '.cm-modal', '.cookie-modal',
    // consentmanager.net (.cmpbox / #cmpbox)
    '#cmpbox', '#cmpbox2', '.cmpbox', '#cmpwrapper', '#cmpboxBackdrop', '[id^="cmpbox"]', '.cmpboxreset',
    // Quantcast Choice
    '#qc-cmp2-container', '.qc-cmp2-container', '#qcCmpUi', '.qc-cmp-ui-container',
    // iubenda
    '#iubenda-cs-banner', '.iubenda-cs-container', '#iubenda-iframe', '.iubenda-cs-overlay', '.iubenda-cs-opt-group',
    // Osano
    '.osano-cm-window', '.osano-cm-dialog', '.osano-cm-widget',
    // TrustArc
    '#truste-consent-track', '.truste_box_overlay', '.truste_overlay', '#truste-consent-content', '#consent_blackbar',
    // Google Funding Choices / consent
    '.fc-consent-root', '.fc-dialog-overlay', '.fc-monetization-dialog-container', '.fc-consent-header', '[id^="google-revocation-link"]',
    // CookieYes / Cookie Law Info
    '.cky-consent-container', '.cky-overlay', '#cookie-law-info-bar', '#cookie-law-info-again', '.cli-modal-backdrop',
    // Complianz (WP)
    '.cmplz-cookiebanner', '#cmplz-cookiebanner-container', '.cmplz-blocked-content-notice',
    // CookieFirst / Cookiehub / CookieNotice
    '#cookiefirst-root', '.cookiefirst-root', '.cookiehub', '.cookie-notice-container', '#cookie-notice',
    // Termly / Segmanta / common WP plugins
    '[class*="termly"]', '.termly-cookie-policy-widget', '#moove_gdpr_cookie_info_bar', '.moove-gdpr-info-bar-container',
    // Other common ones
    '.cc-window', '#hs-eu-cookie-confirmation', '#cookieChoiceInfo', '.pea_cook_wrapper',
    '.cookieConsent', '#cookieConsent', '.cc_banner', '#cookiescript_injected', '.cookiescript_injected',
    '#trustarc-banner-container', '#gdpr-banner', '.gdpr-banner',
    '#consent-banner', '.consent-banner', '.cookie-banner', '.cookie-consent', '.cookie-popup',
    // NOTE: `.introjs-overlay` used to be in this list. That is intro.js — a product-tour
    // layer, not a consent UI — so removing it broke every guided tour that used one.
  ].join(',');

  var CMP_GENERIC = [
    '[id*="cookie-consent" i]', '[id*="cookieConsent"]', '[id*="cookiebanner" i]', '[id*="cookie-banner" i]',
    '[class*="cookie-banner" i]', '[class*="cookie-consent" i]', '[class*="CookieBanner"]', '[class*="CookieConsent"]',
    '[id*="consent-manager" i]', '[class*="consent-manager" i]', '[class*="gdpr" i]', '[id*="gdpr" i]',
    '[aria-label*="cookie" i][role="dialog"]', '[aria-label*="consent" i][role="dialog"]', '[aria-label*="privacy" i][role="dialog"]',
  ].join(',');

  var CMP_SELECTORS = CMP_SPECIFIC + ',' + CMP_GENERIC;

  // Scroll-lock classes CMPs add to <html>/<body> that must be removed.
  var UNLOCK_CLASSES = [
    'sp-message-open', 'didomi-popup-open', 'ccm-blocked', 'ccm--open', 'cmp-open',
    'cookie-consent-open', 'modal-open', 'no-scroll', 'overflow-hidden', 'has-cookie-banner',
    'fc-consent-root', 'sp-message-open-', 'usercentrics-modal-open', 'cookiebanner-open',
  ];

  // REJECT first — this is the policy. "only necessary"/"save preferences" count
  // as a rejection too (they leave optional categories off).
  var REJECT_PATTERNS = [
    /reject\s*all/i, /decline\s*all/i, /deny\s*all/i, /refuse\s*all/i, /ablehnen/i,
    /reject\s*(optional|non[-\s]?essential|all\s*optional)/i, /alle\s*ablehnen/i,
    /necessary\s*only/i, /only\s*necessary/i, /essential\s*only/i, /only\s*essential/i,
    /nur\s*(notwendige|erforderliche|essen)/i, /nicht\s*zustimmen/i,
    /weiter\s*ohne/i, /ohne\s*zustimmung/i, /optionale?\s*ablehnen/i,
    /manage\s*(options|preferences|consent|settings)/i, /save\s*(preferences|settings|choices|selection)/i,
    /einstellungen\s*(speichern|übernehmen)/i,
    /^(close|dismiss|no,?\s*thanks|not\s*now|got\s*it|schlie[ßs]en|sp[äa]ter)[.!]?$/i,
  ];
  var ACCEPT_PATTERNS = [
    // NOTE: a bare /agree/i used to be here. "I agree"/"Agree & continue"
    // are terms buttons on sign-in and registration pages, and clicking one
    // mid-flow is how a login breaks. Banner text says "accept all".
    /accept\s*all/i, /allow\s*all/i, /i\s*accept/i, /agree\s*(and|&)\s*continue/i,
    /alle\s*akzeptieren/i, /akzeptieren/i, /einverstanden/i, /allen?\s*zustimmen/i, /zustimmen/i,
    /alles\s*(erlauben|annehmen)/i,
  ];

  function label(el) {
    if (!el) return '';
    return (el.innerText || el.textContent || el.value || el.title ||
            el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ');
  }

  // getComputedStyle must be reached through a REAL window. qutebrowser wraps
  // Greasemonkey scripts in `with (windowProxy)`, and its Proxy returns the
  // engine's getComputedStyle UNBOUND: its bind-to-window branch only fires for
  // functions whose .prototype is undefined, and getComputedStyle's is an object.
  // So `window.getComputedStyle(el)` throws "Illegal invocation" there, isVisible()
  // caught it and reported every element hidden, and no consent button was ever
  // found — the banner was never dismissed (measured in real qutebrowser on
  // YouTube's "Before you continue" lightbox). document.defaultView is the real
  // window and works in qutebrowser and in an ordinary page alike.
  function styleOf(el) {
    try {
      var view = (el && el.ownerDocument && el.ownerDocument.defaultView) || document.defaultView;
      if (view && view.getComputedStyle) return view.getComputedStyle(el);
    } catch (e) {}
    try { return window.getComputedStyle(el); } catch (e) {}
    return null;
  }

  function isVisible(el) {
    try {
      if (!el || el.nodeType !== 1) return false;
      var s = styleOf(el);
      // No readable style means we cannot vouch for visibility. Reporting false is
      // the safe answer: a banner we cannot measure is one we must not act on.
      if (!s) return false;
      if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') return false;
      var r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    } catch (e) { return false; }
  }

  // ── The consent decision ──────────────────────────────────────────────────
  // 1. a reject button  -> click it (default policy)
  // 2. otherwise an accept button -> click it, so the site still works
  // 3. otherwise nothing -> the banner is just removed (no consent recorded)
  var BUTTONS = 'button, [role="button"], input[type="button"], input[type="submit"], a[href="#"], a[href^="javascript:"]';

  function findButton(root, patterns) {
    var cands;
    try { cands = root.querySelectorAll(BUTTONS); } catch (e) { return null; }
    var best = null, bestScore = 0;
    for (var i = 0; i < cands.length; i++) {
      var el = cands[i];
      var t = label(el);
      if (!t || t.length > 60) continue;          // a consent button is short
      if (!isVisible(el)) continue;
      for (var p = 0; p < patterns.length; p++) {
        if (patterns[p].test(t)) {
          var score = patterns.length - p;        // earlier pattern = better
          if (score > bestScore) { bestScore = score; best = el; }
          break;
        }
      }
    }
    return best;
  }

  // A bare .click() is ignored by consent managers that listen for pointer events
  // (the same lesson as the password-fill userscript), so send the whole sequence.
  function press(el) {
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(function (type) {
      try {
        var Ctor = (type.indexOf('pointer') === 0 && window.PointerEvent) ? PointerEvent : MouseEvent;
        el.dispatchEvent(new Ctor(type, { bubbles: true, cancelable: true, view: window }));
      } catch (e) {}
    });
    try { el.click(); } catch (e) {}
  }

  function decideConsent(root) {
    var scope = root || document;
    var btn = findButton(scope, REJECT_PATTERNS);
    if (btn) { press(btn); return 'reject'; }
    btn = findButton(scope, ACCEPT_PATTERNS);
    if (btn) { press(btn); return 'accept'; }
    return null;
  }

  // ── Every document we can reach ───────────────────────────────────────────
  // Newer consent managers render inside an open shadow root, and some sit in a
  // same-origin iframe; both were invisible to sweeps that only looked at
  // `document`. Cross-origin frames throw and are skipped.
  function roots() {
    var out = [document];
    try {
      var els = document.querySelectorAll('*');
      for (var i = 0; i < els.length && out.length < 60 && i < 4000; i++) {
        var sr = els[i].shadowRoot;
        if (!sr) continue;
        out.push(sr);
        var inner = sr.querySelectorAll('*');
        for (var j = 0; j < inner.length && out.length < 60 && j < 1000; j++) {
          if (inner[j].shadowRoot) out.push(inner[j].shadowRoot);
        }
      }
      var frames = document.querySelectorAll('iframe');
      for (var k = 0; k < frames.length && out.length < 60; k++) {
        try {
          var doc = frames[k].contentDocument;      // throws if cross-origin
          if (doc) out.push(doc);
        } catch (e) {}
      }
    } catch (e) {}
    return out;
  }

  // The fixed/sticky thing that holds a consent button (the thing to take away).
  function bannerFor(btn, root) {
    var doc = (root && root.ownerDocument) || document;
    var el = btn, hops = 0;
    while (el && el !== doc.body && hops < 12) {
      try {
        var st = styleOf(el);
        var r = el.getBoundingClientRect();
        if (st && (st.position === 'fixed' || st.position === 'sticky') && r.height > 24) return el;
      } catch (e) { break; }
      el = el.parentElement; hops++;
    }
    return null;
  }

  // Is this pinned box actually a consent banner? A drawer, a modal and a settings
  // panel all carry a "Close" (or "Abbrechen") button, and the reject pattern that
  // recognises a consent banner's X matches any of them. deepConsentSweep scans the
  // whole document, so on Appwrite Console it found the X of the "Create DNS record"
  // drawer, took the drawer's own panel as the banner, clicked the X and removed the
  // panel 800 ms later — the drawer opened and vanished within a second, and the same
  // would happen to every other side panel with a labelled close button. Two things
  // have to hold before anything is treated as a banner:
  //   - the box never contains form controls (a consent banner has no input fields;
  //     a drawer full of them is asking for data, not consent), and
  //   - it reads like consent (the same CONSENT_WORDS guard barSweep applies).
  function looksLikeConsent(el) {
    try {
      if (!el) return false;
      if (el.querySelector && el.querySelector('input, select, textarea, form')) return false;
      var txt = (el.innerText || '').replace(/\s+/g, ' ');
      return txt.length >= 10 && txt.length <= 2000 && CONSENT_WORDS.test(txt);
    } catch (e) { return false; }
  }

  // One gate for the three paths that matched only a *shape* or a *substring*: the overlay
  // sweep, the bar sweep's ancestor walk, and the selector list's generic half. Consent
  // wording plus "not a form" are the baseline; a known CMP container inside the box is
  // evidence on its own, because some CMPS render a full-page layer whose own text is the
  // article behind it.
  function isConsentPane(el) {
    if (!el) return false;
    if (looksLikeConsent(el)) return true;
    try {
      if (!el.querySelector || !el.querySelector(CMP_SPECIFIC)) return false;
      if (el.querySelector('input, select, textarea, form')) return false;
      return true;
    } catch (e) { return false; }
  }

  // Is this element a candidate only because of a generic attribute substring? A vendor
  // selector outranks the generic pattern, so an element that also matches CMP_SPECIFIC is
  // left to the unguarded path.
  function isGenericOnly(el) {
    try {
      if (!el || !el.matches) return false;
      if (el.matches(CMP_SPECIFIC)) return false;
      return !!el.matches(CMP_GENERIC);
    } catch (e) { return false; }
  }

  // A generic-substring hit that covers half the page is page furniture — the article
  // section such a class usually styles — and not a bar. Size is the one signal the
  // wording cannot fake: an article about the GDPR quotes "consent" all the way through.
  function isPageSized(el) {
    try {
      var r = el.getBoundingClientRect();
      return r.width * r.height > 0.5 * window.innerWidth * window.innerHeight;
    } catch (e) { return false; }
  }

  // Root-aware consent sweep, with a verification pass: if the banner is still
  // there shortly after the click (some CMPs need a moment, or a second event),
  // press again and then simply remove it.
  var lastDeep = 0;
  var handledBanners = new WeakSet();
  function deepConsentSweep() {
    var now = Date.now();
    if (now - lastDeep < 400) return;        // onMutation can fire in bursts
    lastDeep = now;
    var list = roots();
    for (var i = 0; i < list.length; i++) {
      var root = list[i], btn = null;
      try { btn = findButton(root, REJECT_PATTERNS) || findButton(root, ACCEPT_PATTERNS); }
      catch (e) { continue; }
      if (!btn) continue;
      var container = bannerFor(btn, root) || btn;
      if (handledBanners.has(container)) continue;      // one decision per banner
      if (!looksLikeConsent(container)) continue;       // a Close button is not consent
      var action = decideConsent(container);
      if (!action) continue;
      handledBanners.add(container);
      note(action, root === document ? 'banner' : 'banner in shadow/iframe');
      (function (el) {
        if (!el) return;
        setTimeout(function () {
          try {
            if (!el.isConnected) return;
            var again = findButton(el, REJECT_PATTERNS) || findButton(el, ACCEPT_PATTERNS);
            if (again) press(again);
            el.remove();
            note('removed', 'banner did not go away after the click');
            unlockScroll();
          } catch (e) {}
        }, 800);
      })(container);
    }
  }

  function unlockScroll() {
    try {
      [document.documentElement, document.body].forEach(function (el) {
        if (!el) return;
        for (var i = 0; i < UNLOCK_CLASSES.length; i++) {
          try { el.classList.remove(UNLOCK_CLASSES[i]); } catch (e) {}
        }
        var cs = styleOf(el);
        if (!cs) return;
        if (cs.overflow === 'hidden' || cs.overflowY === 'hidden') el.style.overflow = '';
        if (cs.position === 'fixed' && el.tagName === 'BODY') el.style.position = '';
      });
    } catch (e) {}
  }

  function removeMatching(root) {
    try {
      var els = (root || document).querySelectorAll(CMP_SELECTORS);
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        if (!el || !el.isConnected) continue;
        // A generic-substring hit is not proof of a banner: an article about the GDPR that
        // styles a block `.gdpr-…` matches the same pattern. Those have to look like a
        // banner — and not be page-sized — before anything is removed; a named CMP container
        // does not.
        if (isGenericOnly(el) && (!isConsentPane(el) || isPageSized(el))) continue;
        var action = decideConsent(el);          // record the choice first…
        note(action || 'removed', (el.id || el.className || el.tagName) + '');
        try { el.remove(); } catch (e) {}        // …then take the banner away
      }
    } catch (e) {}
  }

  // ── 2. Generic overlay fallback (sites not covered by the selector list) ──
  // A fixed/sticky, high z-index element that covers a big chunk of the viewport
  // and talks about cookies/consent — same decision ladder, then hide.
  var CONSENT_WORDS = /(cookie|consent|privat|gdpr|dsgvo|datenschutz|tracking|zustimm|akzeptier|einverstand|privacy|advert)/i;
  function genericOverlaySweep() {
    try {
      var vw = window.innerWidth, vh = window.innerHeight;
      // Snapshot: document.body.children is a LIVE collection, and remove() shifts
      // it, so looping it directly skips the element that slides into the index.
      var nodes = document.body ? Array.prototype.slice.call(document.body.children) : [];
      for (var i = 0; i < nodes.length; i++) {
        var el = nodes[i];
        if (!el || !el.isConnected || !isVisible(el)) continue;
        var s = styleOf(el);
        if (!s) continue;
        if (s.position !== 'fixed' && s.position !== 'sticky') continue;
        var z = parseInt(s.zIndex, 10);
        if (!(z >= 1000)) continue;
        var r = el.getBoundingClientRect();
        if (r.width * r.height < 0.25 * vw * vh) continue;
        // CONSENT_WORDS also matches "privacy", "advert" and "tracking", so the wording
        // alone would delete an app's privacy-settings dialog; isConsentPane() adds the
        // "no form controls, bounded length" half of the test.
        if (!isConsentPane(el)) continue;
        var action = decideConsent(el);
        note(action || 'removed', 'overlay ' + (el.id || el.className || el.tagName));
        try { el.remove(); } catch (e) {}
        unlockScroll();
      }
    } catch (e) {}
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 3. Anti-adblock defusing
  //    The filter lists block ads, so a site runs its own detection: it plants a
  //    "bait" element (class ad-banner / adsbox / …), sees that it has no size or
  //    that window.adsbygoogle is missing, concludes "adblocker", and covers the
  //    article with a wall (bild.de and many German news sites do this).
  //    Make the detection find nothing, and remove a wall if one still appears.
  // ═══════════════════════════════════════════════════════════════════════════
  var BAIT_CLASSES = 'ad-banner adsbox ad-placement adBanner adPlacement text-ad textAd ' +
                     'sponsored-ad sponsoredAd ad-slot ad-slot-container ad-container ad-wrapper ' +
                     'advert advertisement banner-ad pub_300x250 pub_300x250m pub_728x90';
  var BAIT_RE = /(^|[\s-])(ad[-_]?(banner|box|placement|slot|container|wrapper|sbox)|adsbox|adbn|text[-_]?ad|sponsored[-_]?ad|pub_300x250|pub_728x90)([\s-]|$)/i;

  function isBait(el) {
    try {
      return BAIT_RE.test(String(el.className || '')) || BAIT_RE.test(String(el.id || '')) ||
             BAIT_RE.test(String(el.getAttribute && el.getAttribute('data-ad-slot') || ''));
    } catch (e) { return false; }
  }

  // The filter list *hides* bait elements (`##.adsbox { display:none }`), so a page
  // that measures one sees height 0 and concludes "adblocker". Force the usual
  // bait classes to look like a served ad — via CSS and, because a page may use
  // getBoundingClientRect or offsetHeight instead, by patching the measurements
  // for bait-classed elements only (everything else passes through untouched).
  function unhideBait() {
    try {
      if (document.getElementById('__omarchy_bait_css')) return;
      var st = document.createElement('style');
      st.id = '__omarchy_bait_css';
      st.textContent = BAIT_CLASSES.split(' ').map(function (c) { return '.' + c; }).join(',') +
        '{display:block!important;visibility:visible!important;opacity:1!important;' +
        'position:absolute!important;left:-9999px!important;top:-9999px!important;' +
        'width:300px!important;height:250px!important;}';
      (document.head || document.documentElement).appendChild(st);
    } catch (e) {}
  }

  function patchBaitMeasure() {
    try {
      if (window.__omarchy_bait_patched) return;
      window.__omarchy_bait_patched = true;
      [['offsetHeight', 250], ['offsetWidth', 300], ['clientHeight', 250], ['clientWidth', 300]].forEach(function (pair) {
        var d = Object.getOwnPropertyDescriptor(HTMLElement.prototype, pair[0]);
        if (!d || !d.get) return;
        Object.defineProperty(HTMLElement.prototype, pair[0], {
          configurable: true,
          get: function () { try { if (isBait(this)) return pair[1]; } catch (e) {} return d.get.call(this); },
        });
      });
      var rect = Element.prototype.getBoundingClientRect;
      Element.prototype.getBoundingClientRect = function () {
        try {
          if (isBait(this)) {
            var r = rect.call(this);
            if (!r.width || !r.height) {
              return { x: -9999, y: -9999, top: -9999, left: -9999, right: -9699, bottom: -9749,
                       width: 300, height: 250, toJSON: function () { return {}; } };
            }
          }
        } catch (e) {}
        return rect.call(this);
      };
    } catch (e) {}
  }

  function plantBait() {
    try {
      if (document.getElementById('__omarchy_bait')) return;
      var host = document.body || document.documentElement;
      if (!host) return;
      var bait = document.createElement('div');
      bait.id = '__omarchy_bait';
      bait.className = BAIT_CLASSES;
      bait.setAttribute('data-ad-slot', 'omarchy');
      bait.style.cssText = 'position:absolute!important;left:-9999px!important;top:-9999px!important;' +
                           'width:300px!important;height:250px!important;display:block!important;';
      bait.innerHTML = '&nbsp;';
      host.appendChild(bait);
      // the classic check is `bait.offsetHeight === 0` -> "blocked"
      try {
        Object.defineProperty(bait, 'offsetHeight', { configurable: true, get: function () { return 250; } });
        Object.defineProperty(bait, 'offsetWidth', { configurable: true, get: function () { return 300; } });
        Object.defineProperty(bait, 'clientHeight', { configurable: true, get: function () { return 250; } });
      } catch (e) {}
      setTimeout(function () { try { bait.remove(); } catch (e) {} }, 5000);
    } catch (e) {}
  }

  function chainableStub(onNotDetectedCallsBack) {
    var api = {};
    var self = function () { return api; };
    api.setOption = function () { return api; };
    api.setBaitClass = function () { return api; };
    api.setBaitStyle = function () { return api; };
    api.setBait = function () { return api; };
    api.check = function () { return api; };
    api.debug = function () { return api; };
    api.on = function () { return api; };
    api.clearEvent = function () { return api; };
    api.onDetected = function () { return api; };          // never "detected"
    api.onNotDetected = function (cb) { if (onNotDetectedCallsBack && typeof cb === 'function') { try { cb(); } catch (e) {} } return api; };
    return self;
  }

  function defuseFlags() {
    try {
      window.canRunAds = true;
      window.google_ad_status = 1;
      if (typeof window.adblockDetector === 'undefined') window.adblockDetector = { isAdBlockActive: false };
      try { Object.defineProperty(window, 'adBlockDetected', { configurable: true, get: function () { return false; }, set: function () {} }); } catch (e) {}
      if (!window.adsbygoogle || typeof window.adsbygoogle.push !== 'function') {
        var slot = { setTargeting: function () { return slot; }, defineSizeMapping: function () { return slot; },
                     addService: function () { return slot; }, setCollapseEmptyDiv: function () { return slot; },
                     getSlotElementId: function () { return ''; } };
        var ag = { loaded: true, push: function () {}, defineSlot: function () { return slot; },
                   defineOutOfPageSlot: function () { return slot; }, enableServices: function () {},
                   destroySlots: function () {} };
        ag.loaded = true;
        window.adsbygoogle = ag;
      }
      if (typeof window.BlockAdBlock === 'undefined') window.BlockAdBlock = chainableStub(true);
      if (typeof window.blockAdBlock === 'undefined') window.blockAdBlock = window.BlockAdBlock;
      if (typeof window.FuckAdBlock === 'undefined') window.FuckAdBlock = chainableStub(true);
      if (typeof window.fuckAdBlock === 'undefined') window.fuckAdBlock = window.FuckAdBlock;
      if (typeof window.SniffAdBlock === 'undefined') window.SniffAdBlock = chainableStub(true);
      if (typeof window.adBlockDetector === 'undefined') window.adBlockDetector = { init: function () {}, isAdBlockActive: false };
    } catch (e) {}
  }

  var WALL_RE = new RegExp([
    'adblock', 'ad-block', 'werbeblocker', 'werbung\\s*block', 'blocker\\s*erkannt',
    'deaktivieren\\s+sie\\s+(ihn|ihren|den)?\\s*(ad|werbe)', 'bitte\\s+(deaktivieren|schalten)',
    'uBlock', 'AdBlock\\s*Plus', 'Support\\s+(us|uns)', 'Werbung\\s*(aus|anzeigen|entfernen)',
    'schalt\\w*\\s+sie\\s+(werbung|den\\s+adblocker)', 'weiter\\s+ohne\\s+werbung',
    'ohne\\s+werbung\\s+weiter', 'schon\\s+abonniert', 'wir\\s+finanzieren\\s+uns',
    'whitelist', 'add\\s+us\\s+to\\s+your', 'disable\\s+your\\s+ad', 'turn\\s+off\\s+your\\s+ad',
  ].join('|'), 'i');

  var WALL_SELECTORS = [
    '[id*="adblock" i]', '[class*="adblock" i]', '[id*="ad-block" i]', '[class*="ad-block" i]',
    '[id*="antiad" i]', '[class*="antiad" i]', '[class*="werbeblocker" i]', '[id*="werbeblocker" i]',
    '[data-testid*="adblock" i]', '[class*="paywall" i][class*="overlay" i]',
    '[class*="blocker-overlay" i]', '[id*="blocker-overlay" i]',
  ].join(',');

  function dismissWall(el) {
    try {
      // prefer a "continue anyway"/close affordance inside the wall
      var close = findButton(el, [/^(close|dismiss|schlie[ßs]en|weiter|continue|no,?\s*thanks|sp[äa]ter)/i]);
      if (close) { press(close); }
    } catch (e) {}
    try { el.remove(); } catch (e) {}
    unlockScroll();
    note('wall-removed', (el.id || el.className || el.tagName) + '');
  }

  function removeAdblockWalls() {
    try {
      var hits = document.querySelectorAll(WALL_SELECTORS);
      for (var i = 0; i < hits.length; i++) {
        var el = hits[i];
        if (!el || !el.isConnected || !isVisible(el)) continue;
        var r = el.getBoundingClientRect();
        if (r.width * r.height < 0.05 * window.innerWidth * window.innerHeight) continue;
        dismissWall(el);
      }
      // text-based search over full-viewport overlays / dialogs
      var vw = window.innerWidth, vh = window.innerHeight;
      var cands = document.querySelectorAll('div, section, dialog, aside, [role="dialog"], [role="alertdialog"]');
      for (var k = 0; k < cands.length; k++) {
        var e2 = cands[k];
        if (!e2 || !e2.isConnected || !isVisible(e2)) continue;
        var s = styleOf(e2);
        if (!s) continue;
        var big = (s.position === 'fixed' || s.position === 'absolute') &&
                  parseInt(s.zIndex, 10) >= 500 &&
                  e2.getBoundingClientRect().width * e2.getBoundingClientRect().height >= 0.15 * vw * vh;
        if (!big) continue;
        var t = (e2.innerText || '').replace(/\s+/g, ' ');
        if (t.length < 25 || t.length > 1200 || !WALL_RE.test(t)) continue;
        dismissWall(e2);
      }
    } catch (e) {}
  }

  // ── 4. Consent *bars* ─────────────────────────────────────────────────────
  // A cookie bar is usually a strip at the bottom, far smaller than the overlay
  // sweep's 25% viewport threshold and often not in the CMP list. Find them by
  // their button labels: "Alle ablehnen" is an unambiguous signal. The accept-only
  // fallback additionally requires that the banner really talks about
  // cookies/consent, so an unrelated form is never clicked.
  function barSweep() {
    try {
      var btns = document.querySelectorAll(BUTTONS);
      var seen = [];
      for (var i = 0; i < btns.length && seen.length < 40; i++) {
        var b = btns[i];
        if (!b || !b.isConnected || !isVisible(b)) continue;
        var t = label(b);
        if (!t || t.length > 60) continue;
        var isReject = false, isAccept = false, p;
        for (p = 0; p < REJECT_PATTERNS.length; p++) { if (REJECT_PATTERNS[p].test(t)) { isReject = true; break; } }
        if (!isReject) {
          for (p = 0; p < ACCEPT_PATTERNS.length; p++) { if (ACCEPT_PATTERNS[p].test(t)) { isAccept = true; break; } }
        }
        if (!isReject && !isAccept) continue;
        // Start at the parent: the button itself is never the bar to take away, and with a
        // text-only test it never used to match anyway.
        var el = b.parentElement, hops = 0, banner = null;
        while (el && hops < 8 && el !== document.body) {
          // Every ancestor is a candidate, and a click handler on a wrapper can put the
          // button inside the page's own container — so the ancestor has to read like a
          // consent bar itself, not merely contain the word somewhere far above.
          if (isConsentPane(el)) { banner = el; break; }
          el = el.parentElement; hops++;
        }
        if (!banner || seen.indexOf(banner) !== -1) continue;
        seen.push(banner);
        var st = styleOf(banner) || {};
        var fixedish = (st.position === 'fixed' || st.position === 'sticky' || parseInt(st.zIndex, 10) >= 500);
        if (!isReject && !fixedish) continue;      // accept-only needs a real consent UI
        var action = decideConsent(banner);
        note(action || 'kept', 'bar ' + (banner.id || banner.className || banner.tagName));
        if (action) { try { banner.remove(); } catch (e) {} unlockScroll(); }
      }

      // Consent bars with NO buttons at all: there is nothing to click, so take the
      // bar away instead — but only when its text is unmistakably about consent and
      // it is a pinned strip, never a form or a piece of page furniture.
      var nodes = document.body ? Array.prototype.slice.call(document.body.children) : [];
      var vw = window.innerWidth, vh = window.innerHeight;
      var COOKIE_WORD = /(cookie|consent|datenschutz|einwilligung|privatsph)/i;
      var ACTION_WORD = /(zustimm|akzeptier|ablehn|einstell|verwend|nutzen|tracking|gdpr|dsgvo|privacy)/i;
      for (var n = 0; n < nodes.length; n++) {
        var el2 = nodes[n];
        if (!el2 || !el2.isConnected || !isVisible(el2)) continue;
        var st2 = styleOf(el2);
        if (!st2) continue;
        if (st2.position !== 'fixed' && st2.position !== 'sticky') continue;
        var r2 = el2.getBoundingClientRect();
        var area2 = r2.width * r2.height;
        // A consent strip is a strip: 2–35 % of the viewport. The old 60 % ceiling let a
        // page-level container through, and that container was then removed whole.
        if (area2 < 0.02 * vw * vh || area2 > 0.35 * vw * vh) continue;
        // …and it spans the viewport. The area window alone also admits an app's own command
        // menu: secure.oesterreich.gv.at's header menu is a fixed 240×220 box whose items read
        // "Abmelden / Einstellungen / Datenschutz" — COOKIE_WORD matches "datenschutz",
        // ACTION_WORD matches "einstell", and it carries no <button> because the items are
        // div[role=menuitem]. The sweep deleted the menu the moment it opened, so the profile
        // could not be reached. A bar is viewport-wide; a menu is not.
        if (r2.width < 0.5 * vw) continue;
        // And never take a menu or navigation for consent, however it is worded: app menus
        // routinely list "Datenschutz" and "Einstellungen" as items.
        if (el2.querySelector('[role="menu"],[role="menuitem"],[role="menubar"],nav,[role="navigation"]')) continue;
        if (el2.querySelector('input, select, textarea, form')) continue;   // not a form
        if (el2.querySelector(BUTTONS)) continue;                          // handled above
        var txt2 = (el2.innerText || '').replace(/\s+/g, ' ');
        if (txt2.length < 25 || txt2.length > 900) continue;
        if (!COOKIE_WORD.test(txt2) || !ACTION_WORD.test(txt2)) continue;
        note('removed', 'bar-nobuttons ' + (el2.id || el2.className || el2.tagName));
        try { el2.remove(); } catch (e) {}
        unlockScroll();
      }
    } catch (e) {}
  }

  // ── 5. Sweep + observe ────────────────────────────────────────────────────
  var MUTATION_SETTLE = 250;      // ms; the shortest gap between two mutation-driven sweeps
  var lastSweepAt = 0;
  var settleTimer = 0;
  function sweep() {
    knownWall();
    defuseFlags();
    unhideBait();
    patchBaitMeasure();
    plantBait();
    removeMatching(document);
    genericOverlaySweep();
    barSweep();
    removeAdblockWalls();
    deepConsentSweep();
    unlockScroll();
  }

  function onMutation() {
    // Five whole-document scans per DOM delta is what this used to do: a selector query over
    // ~40 attribute patterns, every button's label, every div's innerText. A SPA mutates
    // continuously, so the same elements were re-examined dozens of times a second for
    // nothing. Coalesce: one immediate pass, then at most one per MUTATION_SETTLE ms, with a
    // trailing pass so a banner injected at the end of a burst is still seen.
    if (settleTimer) return;                       // a pass is already queued
    var wait = MUTATION_SETTLE - (Date.now() - lastSweepAt);
    if (wait <= 0) { lastSweepAt = Date.now(); mutationSweep(); return; }
    settleTimer = setTimeout(function () {
      settleTimer = 0;
      lastSweepAt = Date.now();
      mutationSweep();
    }, wait);
  }

  function mutationSweep() {
    try {
      knownWall();
      removeMatching(document);
      genericOverlaySweep();
      barSweep();
      removeAdblockWalls();
      deepConsentSweep();
    } catch (e) {}
  }

  // Detectors run at document-start and again after load; be early and repeat.
  defuseFlags();
  unhideBait();
  patchBaitMeasure();
  plantBait();
  sweep();
  if (document.readyState !== 'complete') {
    document.addEventListener('DOMContentLoaded', function () { sweep(); }, false);
    window.addEventListener('load', function () { sweep(); }, false);
  }
  ['readystatechange', 'load'].forEach(function (ev) {
    try { document.addEventListener(ev, function () { defuseFlags(); sweep(); }, false); } catch (e) {}
  });

  // CMPs and walls inject late (1–8s); sweep a few times.
  [120, 300, 700, 1200, 2000, 3000, 5000, 8000].forEach(function (ms) {
    setTimeout(sweep, ms);
  });

  var observer = new MutationObserver(onMutation);
  function startObserver() {
    try { observer.observe(document.documentElement, { childList: true, subtree: true }); } catch (e) {}
  }
  if (document.documentElement) startObserver();
  else document.addEventListener('DOMContentLoaded', startObserver);

  // SPA navigations
  try {
    ['yt-navigate-finish', 'yt-page-data-updated', 'turbo:load', 'pjax:end'].forEach(function (ev) {
      document.addEventListener(ev, function () { sweep(); }, false);
    });
    window.addEventListener('popstate', function () { setTimeout(sweep, 500); }, false);
  } catch (e) {}
})();
