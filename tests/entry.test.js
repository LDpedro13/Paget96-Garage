// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
/**
 * kit/runtime/entry.js: a tap on the tile opens the app's main screen, also when the start took longer than the
 * HMI's 10 s and it refuses the entry state on every try (INVALID_UUID). A stand-in HMI.
 *   node tests/entry.test.js
 */
const assert = require('assert');
const path = require('path');
const { entryOpener, refused } = require(path.join(__dirname, '..', 'kit', 'runtime', 'entry'));

const quiet = { info() {}, warn() {}, error() {} };
const settle = () => new Promise((res) => setTimeout(res, 0));

/** An HMI that refuses the entry state `refuse` times with `err`, then takes it. */
function hmi(refuse, err) {
    const h = { entry: 0, main: 0, shown: 0, errors: [], timers: [] };
    h.open = entryOpener({
        map: () => null,
        prepare: () => null,
        openEntry: () => { h.entry++; return h.entry <= refuse ? Promise.reject(err) : Promise.resolve(); },
        openMain: () => { h.main++; return Promise.resolve(); },
        shown: () => { h.shown++; },
        log: { info() {}, warn() {}, error: (w, e) => h.errors.push(w + ': ' + e) },
        later: (fn, ms) => { assert.strictEqual(ms, 800); h.timers.push(fn); },
    });
    h.run = async () => { while (h.timers.length) { h.timers.shift()(); await settle(); await settle(); } };
    return h;
}

(async () => {
    const uuidErr = { message: 'INVALID_UUID' };

    // the old way: the tap that started the app, refused on all six tries, opened nothing
    let h = hmi(99, uuidErr);
    await h.open('tile', 6);
    await h.run();
    assert.strictEqual(h.entry, 6, 'asked six times');
    assert.strictEqual(h.main, 1, 'then the main screen opened directly');
    assert.strictEqual(h.shown, 1, 'and it counts as shown');
    assert.deepStrictEqual(h.errors, []);

    // taken on the third try: no direct open
    h = hmi(2, uuidErr);
    await h.open('tile', 6);
    await h.run();
    assert.strictEqual(h.entry, 3);
    assert.strictEqual(h.main, 0);
    assert.strictEqual(h.shown, 1);

    // a later tap (one try) the HMI refuses: straight to the main screen
    h = hmi(99, new Error('INVALID_COMPONENTID'));
    await h.open('tile');
    await h.run();
    assert.strictEqual(h.entry, 1);
    assert.strictEqual(h.main, 1);
    assert.strictEqual(h.shown, 1);

    // another error is logged, nothing opened in its place, not shown
    h = hmi(99, new Error('TIMEOUT'));
    await h.open('tile', 6);
    await h.run();
    assert.strictEqual(h.entry, 1);
    assert.strictEqual(h.main, 0);
    assert.strictEqual(h.shown, 0);
    assert.strictEqual(h.errors.length, 1);

    // the direct open failing too is logged, not shown
    let errs = 0;
    const o = entryOpener({
        map: () => null, openEntry: () => Promise.reject(uuidErr), openMain: () => Promise.reject(new Error('no state')),
        shown: () => { throw new Error('must not be shown'); }, log: { warn() {}, error: () => { errs++; } }, later: () => {},
    });
    await o('tile');
    assert.strictEqual(errs, 1);

    // the same tap twice while the first is on its way: one open
    let n = 0, release;
    const twice = entryOpener({ map: () => new Promise((res) => { release = res; }), openEntry: () => { n++; }, openMain() {}, log: quiet });
    const a = twice('tile'), b = twice('tile');
    assert.strictEqual(a, b);
    await settle();
    release();
    await a;
    assert.strictEqual(n, 1);

    assert.ok(refused({ code: 'INVALID_UUID' }));
    assert.ok(!refused(new Error('timeout')));
    console.log('entry: ok');
})().catch((e) => { console.error(e); process.exit(1); });
