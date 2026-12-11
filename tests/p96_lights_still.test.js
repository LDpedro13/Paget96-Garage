// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
/**
 * Lights' standing still gate (apps/p96_lights/still.js, F342): an old 0 km/h is no standing still, so the light show,
 * fog strobe and Stealth are held when the speed stops coming, and a show that runs stops. Plain node, Node 8
 * compatible:
 *
 *   node tests/p96_lights_still.test.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ST = require(path.join(__dirname, '..', 'apps', 'p96_lights', 'still'));

const tests = [];
function test(name, fn) { tests.push([name, fn]); }
const kmh = (k) => ({ speedVehicleCentreOfGravity: Math.round(k / 0.015625) });

test('no reading: not known; 0 fresh: standing; over 3 km/h: moving; 65535: no value', () => {
    let t = 0;
    const g = ST.gate(() => t);
    assert.strictEqual(g.moving(), null);
    assert.strictEqual(g.why(), 'no speed from the car yet');
    g.take(kmh(0));
    assert.strictEqual(g.moving(), false);
    g.take(kmh(30));
    assert.strictEqual(g.moving(), true);
    g.take({ speedVehicleCentreOfGravity: 65535 });
    assert.strictEqual(g.moving(), true, '65535 changes nothing');
    g.take(null);
    assert.strictEqual(g.moving(), true);
});

test('a 0 that is not read again for more than 10 s is no standing still (F342)', () => {
    let t = 1000;
    const g = ST.gate(() => t);
    g.take(kmh(0));
    // the 2 s re-read keeps it fresh
    for (let i = 0; i < 30; i++) { t += 2000; g.take(kmh(0)); }
    assert.strictEqual(g.moving(), false);
    // then the re-read and the change events stop
    t += ST.STALE_MS;
    assert.strictEqual(g.moving(), false, 'still fresh at the limit');
    t += 1;
    assert.strictEqual(g.moving(), null, 'an old 0 still counts as standing');
    assert.strictEqual(g.why(), 'the car\'s speed stopped coming');
    g.take(kmh(0));
    assert.strictEqual(g.moving(), false, 'a new reading counts again');
});

test('main.js gates on the fresh speed and stops a running show when the speed stops coming', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'apps', 'p96_lights', 'main.js'), 'utf8');
    assert.ok(/statusCarSpeed2: \(v\) => still\.take\(v\)/.test(src), 'the speed goes through the gate');
    assert.ok(/const moving = \(\) => still\.moving\(\);/.test(src));
    assert.ok(!/\bspeed = k \* 0\.015625/.test(src), 'a speed kept without its age');
    assert.ok(/V\.run && armed\(\) && moving\(\) !== false\) stopShow/.test(src), 'a running show is not stopped on an old speed');
});

let failed = 0;
for (const [name, fn] of tests) {
    try { fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e && e.stack || e)); }
}
console.log(tests.length + ' tests, ' + failed + ' failed');
if (failed) process.exit(1);
