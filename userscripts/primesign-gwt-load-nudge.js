// ==UserScript==
// @name        primesign-gwt-load-nudge
// @namespace   omarchy
// @description Re-dispatch the load events GWT never receives, so PrimeSign's "Please wait…" dialogs finish
// @match       https://www.prime-sign.com/*
// @run-at      document-start
// @qute-js-world main
// ==/UserScript==
//
// PrimeSign is a GWT app with two steps that wait for a `load` event: the upload form
// posts into a hidden iframe and parses the JSON in its `onload`, and the document view
// waits for the rendered page image. In qutebrowser (QtWebEngine) neither event reaches
// the handler — the handler is attached, the iframe body already holds
// {"name":…,"documentId":…}, the image is `complete` — so "Please wait… Uploading
// Document… 0 %" and "Please wait… Preparing Document…" stay up for ever even though the
// upload itself succeeded. Dispatching the same event by hand advances the app, so this
// script does it automatically and only while such a dialog is actually on screen.
//
// The iframe is dispatched once per distinct body text: a second `load` on the upload
// frame makes the app process the same response twice, and the second pass answers
// "An error occurred uploading the document". The page image is re-dispatched on a
// cooldown instead, because the app only reacts once its own progress handler is in.
(function () {
  'use strict';

  var BLOCKING = /Please wait|Bitte warten|Veuillez patienter|Attendez/i;
  var MIN_FRAME_TEXT = 2;
  var IMAGE_COOLDOWN = 6;  // sweeps; the interval is 800 ms, so ~5 s

  // Does this dialog text mean the app is waiting for something?
  function blocks(text) {
    return BLOCKING.test(text || '');
  }

  // Is any GWT dialog on screen asking to wait?
  function dialogBlocking(root) {
    var boxes = root.querySelectorAll('.gwt-DialogBox');
    for (var i = 0; i < boxes.length; i++) {
      if (blocks(boxes[i].innerText)) {
        return true;
      }
    }
    return false;
  }

  // The response the app is waiting for sits in a same-origin frame's body text.
  function frameText(frame) {
    try {
      var doc = frame.contentDocument;
      return (doc && doc.body && doc.body.innerText) || '';
    } catch (err) {
      return '';  // cross-origin frame — never the upload one
    }
  }

  function fire(target) {
    try {
      target.dispatchEvent(new Event('load'));
    } catch (err) { /* the app's handler threw; nothing this side can do */ }
  }

  function newState() {
    return {tick: 0, frames: new WeakMap(), images: new WeakMap()};
  }

  // One sweep: advance whatever the app waits for, and only if it is waiting at all.
  function sweep(root, state) {
    state.tick += 1;
    if (!dialogBlocking(root)) {
      return;
    }

    var frames = root.querySelectorAll('iframe');
    for (var i = 0; i < frames.length; i++) {
      var text = frameText(frames[i]);
      if (text.length < MIN_FRAME_TEXT || state.frames.get(frames[i]) === text) {
        continue;
      }
      state.frames.set(frames[i], text);
      fire(frames[i]);
    }

    var images = root.images || [];
    for (var j = 0; j < images.length; j++) {
      var img = images[j];
      if (!img.complete || img.naturalWidth === 0) {
        continue;
      }
      // The first sweep fires at once; after that the image is re-dispatched only
      // once the cooldown is over, so the app gets a bounded number of nudges.
      var last = state.images.get(img);
      if (last !== undefined && state.tick - last < IMAGE_COOLDOWN) {
        continue;
      }
      state.images.set(img, state.tick);
      fire(img);
    }
  }

  if (window.__psLoadNudge) {
    return;
  }
  window.__psLoadNudge = true;

  var state = newState();

  function step() {
    sweep(document, state);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setInterval(step, 800); });
  } else {
    setInterval(step, 800);
  }
})();
