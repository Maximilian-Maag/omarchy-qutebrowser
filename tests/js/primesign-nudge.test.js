// Unit tests for userscripts/primesign-gwt-load-nudge.js — the pure parts.
//
// The script is an IIFE, so its functions are not importable. They are sliced out of
// the shipped source (cutting at the next 2-space declaration, which is where the
// script separates its top-level pieces) and evaluated in a sandbox. That tests the
// code that actually runs, with no npm dependencies and no browser: the sweep takes
// its root document and its state as arguments, so a fake root stands in for the page.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const SOURCE = fs.readFileSync(
  path.join(__dirname, '..', '..', 'userscripts', 'primesign-gwt-load-nudge.js'), 'utf8');

function slice(names) {
  const parts = [];
  for (const name of names) {
    const needle = (name.startsWith('var ') ? '  var ' : '  function ') + name.replace(/^var /, '');
    const start = SOURCE.indexOf(needle);
    assert.notStrictEqual(start, -1, `not found in source: ${needle}`);
    const rest = SOURCE.slice(start + 2);
    const next = /\n  (?:function [A-Za-z_$]|var [A-Za-z_$]|window\.|const |let |if \(|setInterval|\/\/)/.exec(rest);
    parts.push(rest.slice(0, next ? next.index : rest.length));
  }
  return parts.join('\n');
}

class FakeEvent {
  constructor(type) { this.type = type; }
}

function sandbox() {
  const ctx = {console, Event: FakeEvent, WeakMap};
  vm.createContext(ctx);
  vm.runInContext(
    slice(['var BLOCKING', 'var MIN_FRAME_TEXT', 'var IMAGE_COOLDOWN',
      'blocks', 'dialogBlocking', 'frameText', 'fire', 'newState', 'sweep']),
    ctx);
  return ctx;
}

// An element that records what was dispatched on it.
function node(extra = {}) {
  return {
    dispatched: [],
    dispatchEvent(event) { this.dispatched.push(event.type); },
    ...extra,
  };
}

function dialog(text) {
  return {innerText: text};
}

function frame(text) {
  return node({contentDocument: {body: {innerText: text}}});
}

// The page: GWT dialogs, the hidden upload frame(s) and the rendered document image(s).
function page({dialogs = [], frames = [], images = []} = {}) {
  return {
    querySelectorAll(selector) {
      if (selector === '.gwt-DialogBox') return dialogs;
      if (selector === 'iframe') return frames;
      return assert.fail(`unexpected selector: ${selector}`);
    },
    images,
  };
}

const WAITING = ' Please wait... Uploading Document... 0% ';

test('a waiting dialog is recognised, and the upload error is not', () => {
  const ctx = sandbox();
  assert.strictEqual(ctx.blocks(WAITING), true);
  assert.strictEqual(ctx.blocks(' Please wait... Preparing Document... '), true);
  assert.strictEqual(ctx.blocks(' Bitte warten... '), true);
  assert.strictEqual(ctx.blocks(''), false);
  assert.strictEqual(ctx.blocks(undefined), false);
  // The app's own failure dialog says "An error occurred uploading the document";
  // treating that as "waiting" would keep the sweep firing at a page that is done.
  assert.strictEqual(ctx.blocks(' Error An error occurred uploading the document. OK '), false);
});

test('nothing is dispatched while the page is not waiting', () => {
  const ctx = sandbox();
  const upload = frame('{"documentId":"6f00af54"}');
  const image = node({complete: true, naturalWidth: 1200});
  const root = page({dialogs: [dialog(' Error An internal error ocurred. OK ')], frames: [upload], images: [image]});
  const state = ctx.newState();

  ctx.sweep(root, state);

  assert.strictEqual(state.tick, 1);
  assert.deepStrictEqual(upload.dispatched, []);
  assert.deepStrictEqual(image.dispatched, []);
});

test('the upload frame is dispatched once per response, not on every sweep', () => {
  const ctx = sandbox();
  const upload = frame('{"name":"Anforderung.pdf","documentId":"6f00af54"}');
  const root = page({dialogs: [dialog(WAITING)], frames: [upload]});
  const state = ctx.newState();

  ctx.sweep(root, state);
  ctx.sweep(root, state);
  ctx.sweep(root, state);
  // A second load on the upload frame makes the app process the response twice and
  // answer "An error occurred uploading the document", so three sweeps stay at one.
  assert.deepStrictEqual(upload.dispatched, ['load']);

  // A new response in the same frame is a new thing to advance.
  upload.contentDocument.body.innerText = '{"name":"Zweite.pdf"}';
  ctx.sweep(root, state);
  assert.deepStrictEqual(upload.dispatched, ['load', 'load']);
});

test('an empty or cross-origin frame is left alone', () => {
  const ctx = sandbox();
  const empty = frame(' ');
  const short = frame('x');
  const foreign = node();
  Object.defineProperty(foreign, 'contentDocument', {
    get() { throw new Error('SecurityError'); },  // a cross-origin frame reads like this
  });
  const root = page({dialogs: [dialog(WAITING)], frames: [empty, short, foreign]});

  ctx.sweep(root, ctx.newState());

  assert.deepStrictEqual(empty.dispatched, []);
  assert.deepStrictEqual(short.dispatched, []);
  assert.deepStrictEqual(foreign.dispatched, []);
});

test('a two-character response is the smallest one worth dispatching', () => {
  const ctx = sandbox();
  const json = frame('{}');
  const root = page({dialogs: [dialog(WAITING)], frames: [json]});

  ctx.sweep(root, ctx.newState());

  // The empty body of a frame that never navigated is ''; '{}' is a real response, so
  // the floor has to sit below two characters or the first valid upload is skipped.
  assert.deepStrictEqual(json.dispatched, ['load']);
});

test('the page image is dispatched at once, then only after the cooldown', () => {
  const ctx = sandbox();
  const image = node({complete: true, naturalWidth: 1200});
  const root = page({dialogs: [dialog(WAITING)], images: [image]});
  const state = ctx.newState();

  ctx.sweep(root, state);                       // tick 1: first nudge, no waiting
  assert.deepStrictEqual(image.dispatched, ['load'], 'the first sweep must not wait');

  for (let i = 0; i < 5; i += 1) {
    ctx.sweep(root, state);                     // ticks 2-6: still inside the cooldown
  }
  assert.deepStrictEqual(image.dispatched, ['load'], 'a nudge inside the cooldown is wasted');

  ctx.sweep(root, state);                       // tick 7: six sweeps after the last one
  assert.deepStrictEqual(image.dispatched, ['load', 'load'], 'the cooldown expires at six');
});

test('an image that has not loaded is not nudged', () => {
  const ctx = sandbox();
  const pending = node({complete: false, naturalWidth: 0});
  const broken = node({complete: true, naturalWidth: 0});
  const root = page({dialogs: [dialog(WAITING)], images: [pending, broken]});

  ctx.sweep(root, ctx.newState());

  assert.deepStrictEqual(pending.dispatched, []);
  assert.deepStrictEqual(broken.dispatched, []);
});

// The bootstrap is not sliceable (it touches window/document), so it is run whole.
function bootstrap(readyState = 'complete') {
  const intervals = [];
  const listeners = [];
  const ctx = {
    console, Event: FakeEvent, WeakMap,
    window: {},
    document: {
      readyState,
      querySelectorAll: () => [],
      images: [],
      addEventListener(type, fn) { listeners.push([type, fn]); },
    },
    setInterval(fn, ms) { intervals.push({fn, ms}); return intervals.length; },
  };
  vm.createContext(ctx);
  vm.runInContext(SOURCE, ctx);
  return {ctx, intervals, listeners};
}

test('the script arms one sweep timer, once, even if it is injected twice', () => {
  const {ctx, intervals} = bootstrap();

  assert.strictEqual(intervals.length, 1);
  assert.strictEqual(intervals[0].ms, 800, 'the sweep interval is 800 ms');

  vm.runInContext(SOURCE, ctx);  // the same page, a second copy of the script
  assert.strictEqual(intervals.length, 1, 'the __psLoadNudge guard must stop the second copy');
});

test('a page that is still loading arms the timer after DOMContentLoaded', () => {
  const {intervals, listeners} = bootstrap('loading');

  assert.deepStrictEqual(listeners.map(([type]) => type), ['DOMContentLoaded']);
  assert.strictEqual(intervals.length, 0, 'nothing is swept before the page has a body');

  listeners[0][1]();
  assert.strictEqual(intervals.length, 1);
});
