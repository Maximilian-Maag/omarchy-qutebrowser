// ==UserScript==
// @name        Microsoft sign-in: Chrome identity tells
// @namespace   Maximilian-Maag.omarchy-qutebrowser
// @description The JavaScript half of the stock-Chrome identity on the Microsoft sign-in hosts.
//              The request half (config/config.py `_STOCK_CHROME_HOSTS`) has always sent these
//              hosts a `sec-ch-ua` that says "Google Chrome", while this half was missing - so the
//              header claimed Chrome and navigator.userAgentData.brands answered Chromium-only, the
//              header and the page disagreeing about what browser this is. Measured drift: 12 hosts
//              in the request half, 7 in the JavaScript half. This closes the Microsoft four.
//
//              The shape is the one verified on Google (omarchy-google-signin-chrome-identity.js),
//              copied deliberately rather than reinvented: patch the PROTOTYPE getter and wrap the
//              engine's own values, build "Google Chrome" with the engine's real major, delete
//              nothing, touch no WebAuthn API. The retired google-signin-compat.js shim did the
//              opposite (an own property on `navigator`, deletions, PublicKeyCredential surgery)
//              and got the browser refused as tampered.
//
//              Kept to the two/three tells below and to Microsoft hosts only, held to both by
//              tests/test_regression_signin_untouched.py. No WebAuthn API is touched here: the
//              platform-authenticator correction is a separate, deliberately separate script
//              (omarchy-ms-passkey-platform-probe.js).
//
// @match       https://login.microsoftonline.com/*
// @match       https://login.live.com/*
// @match       https://login.microsoft.com/*
// @match       https://account.microsoft.com/*
// @run-at      document-start
// ==/UserScript==
(function () {
    'use strict';
    try {
        // navigator.userAgentData.brands says Chromium only; Chrome says "Google Chrome".
        //
        // Patch the CLASS PROTOTYPE - not the navigator instance (an own property there is itself
        // the tell), and NOT by returning a stand-in object. The stand-in was a real bug:
        // getHighEntropyValues() on it threw
        //   TypeError: Failed to execute 'getHighEntropyValues' on 'NavigatorUAData':
        //              Illegal invocation
        // because a DOM binding refuses to run on anything that is not a genuine NavigatorUAData
        // - and a TypeError where a page expects a promise is a louder tampering signal than the
        // missing brand it was hiding. Measured on the live engine, then on Google's sign-in,
        // which answers it with "This browser or app may not be secure".
        //
        // Two things QtWebEngine gets wrong, both measured on the live engine
        // (brands = ["Not=A?Brand 24", "Chromium 140"]):
        //  - the GREASE brand is listed FIRST; Chrome keeps it last, and the sec-ch-ua header
        //    this config sends already puts it last, so the JS should agree with the header;
        //  - "Google Chrome" is absent from every list, and the reduced and high-entropy lists
        //    are read through different entry points, so both go through the same rewrite.
        function chromeBrandList(source) {
            if (!source || !source.length) { return source; }
            var chromium = null;
            var grease = [];
            var rest = [];
            Array.prototype.forEach.call(source, function (b) {
                if (b.brand === 'Google Chrome') { return; }               // drop duplicates
                if (/^Not.?A.?Brand$/i.test(b.brand)) { grease.push(b); return; }
                if (b.brand === 'Chromium') { chromium = b; }
                rest.push({ brand: b.brand, version: b.version });
            });
            // The major comes from the "Chromium" brand, never from source[0]: that is the GREASE
            // version ("24") and would stamp "Google Chrome" with a version no Chrome has.
            var major = (chromium && chromium.version) || (source[0] && source[0].version) || '';
            return [{ brand: 'Google Chrome', version: major }].concat(rest, grease);
        }

        var uad = navigator.userAgentData;
        var uadProto = uad && Object.getPrototypeOf(uad);
        var brandsDesc = uadProto && Object.getOwnPropertyDescriptor(uadProto, 'brands');
        if (brandsDesc && typeof brandsDesc.get === 'function') {
            Object.defineProperty(uadProto, 'brands', {
                configurable: true,
                enumerable: brandsDesc.enumerable,
                get: function () { return chromeBrandList(brandsDesc.get.call(this)); }
            });
        }

        // The high-entropy view must say the same thing - and it must keep working. The original
        // is called ON THE REAL INSTANCE, so the binding stays satisfied and nothing throws.
        var hevDesc = uadProto && Object.getOwnPropertyDescriptor(uadProto, 'getHighEntropyValues');
        if (hevDesc && typeof hevDesc.value === 'function') {
            var realHev = hevDesc.value;
            Object.defineProperty(uadProto, 'getHighEntropyValues', {
                configurable: true, enumerable: hevDesc.enumerable, writable: true,
                value: function (hints) {
                    return Promise.resolve(realHev.call(this, hints)).then(function (values) {
                        if (!values) { return values; }
                        var out = {};
                        for (var key in values) { out[key] = values[key]; }
                        if (out.brands) { out.brands = chromeBrandList(out.brands); }
                        if (out.fullVersionList) {
                            out.fullVersionList = chromeBrandList(out.fullVersionList);
                        }
                        return out;
                    });
                }
            });
        }

        // toJSON() is the third view of the same list, and it is synchronous.
        var jsonDesc = uadProto && Object.getOwnPropertyDescriptor(uadProto, 'toJSON');
        if (jsonDesc && typeof jsonDesc.value === 'function') {
            var realJson = jsonDesc.value;
            Object.defineProperty(uadProto, 'toJSON', {
                configurable: true, enumerable: jsonDesc.enumerable, writable: true,
                value: function () {
                    var values = realJson.call(this);
                    if (values && values.brands) { values.brands = chromeBrandList(values.brands); }
                    return values;
                }
            });
        }

        // window.chrome is empty in this engine; real Chrome exposes these members.
        if (!window.chrome) { window.chrome = {}; }
        if (!window.chrome.app) { window.chrome.app = {}; }
        if (!window.chrome.runtime) { window.chrome.runtime = {}; }
        if (typeof window.chrome.csi !== 'function') {
            window.chrome.csi = function () { return {}; };
        }
        if (typeof window.chrome.loadTimes !== 'function') {
            window.chrome.loadTimes = function () { return {}; };
        }

        // pdfViewerEnabled reports false; a desktop Chrome with a PDF viewer reports true.
        var navPdfDesc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(navigator),
                                                         'pdfViewerEnabled');
        if (navPdfDesc && typeof navPdfDesc.get === 'function') {
            Object.defineProperty(Object.getPrototypeOf(navigator), 'pdfViewerEnabled', {
                configurable: true,
                enumerable: navPdfDesc.enumerable,
                get: function () { return true; }
            });
        }
    } catch (e) { /* never break the page */ }
})();
