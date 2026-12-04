// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';

// The Screen layout setting (I56) on mgu-render's whole-screen page (I30): Whole screen (the default) takes the car's
// back arrow column, Car frame leaves it and the title strip to the car.
//   node tests/layout.test.js

const assert = require('assert');
const path = require('path');
const D = require(path.join(__dirname, '..', 'kit', 'runtime', 'display'));

let failed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

/** A Display on the whole-screen page with only what _place and _claimTabs read. */
function placed(layout) {
    D.FULL.bare = { rail: 300, top: 96, column: true };
    const d = Object.create(D.Display.prototype), out = { places: [], claims: [] };
    Object.assign(d, {
        settings: { get: (k) => (k === 'layout' ? layout : undefined) }, log: { info() {}, warn() {} }, recorders: new Map(), layoutHandlers: [],
        gpu: { ready: true, screen: { w: 1920, h: 720 }, mode: 'full', fullBox: { x: 0, y: 0, w: 1920, h: 720 },
            place: (p) => out.places.push(p), claim: (r) => out.claims.push(r) },
        screen: { buttons: [] }, headEnd: 1920,
        _grab() {}, _hmiBar() {}, own: () => true, buttons: () => [], headH: () => 0, barH: () => 0,
    });
    d._place();
    d._claimTabs([], true);
    out.hmiBack = D.FULL.bare.hmiBack;
    out.claim = out.claims[0][0];
    return out;
}

test('never chosen: the whole screen as before (our < column, touch from the left edge)', () => {
    const a = placed(undefined), b = placed('full');
    assert.deepStrictEqual(a.places[0], b.places[0]);
    assert.strictEqual(a.hmiBack, true);
    assert.deepStrictEqual(a.claim, { x: 0, y: 88, w: 1920, h: 632 });
});

test('Car frame: no touch over the car\'s back arrow column or its title strip', () => {
    const f = placed('framed');
    assert.strictEqual(f.hmiBack, false);
    assert.deepStrictEqual(f.claim, { x: 104, y: 88, w: 1816, h: 632 });
    assert.ok(f.places[0].fullEmbed && f.places[0].w === 1920, 'still the whole-screen page');
});

test('an old saved Off (standard) is not a Garage choice', () => {
    const UI = require(path.join(__dirname, '..', 'lib', 'ui'));
    assert.strictEqual(UI.LAYOUT_ROW.aliases.standard, 'full');
    assert.deepStrictEqual(UI.LAYOUT_ROW.options.map((o) => o[0]), ['full', 'framed']);
});

(async () => {
    for (const [name, fn] of tests) {
        try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e.message).split('\n')[0]); }
    }
    D.FULL.bare = null;
    console.log(failed ? failed + ' failed' : 'all ' + tests.length + ' passed');
    process.exit(failed ? 1 : 0);
})();
