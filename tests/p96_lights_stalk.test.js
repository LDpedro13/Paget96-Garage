// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
const test = require('node:test');
const assert = require('assert');
const path = require('path');
const { Stalk } = require(path.join(__dirname, '..', 'apps', 'p96_lights', 'stalk'));

// pulls: [on at, off at] in ms; returns what the stalk said at each change
function play(s, pulls) {
    const out = [];
    pulls.forEach((p) => { [s.feed(true, p[0]), s.feed(false, p[1])].forEach((r) => { if (r) out.push(r); }); });
    return out;
}

test('three quick pulls start the flashes, two do not', () => {
    assert.deepStrictEqual(play(new Stalk({ pulls: 3 }), [[2000, 2200], [2600, 2800], [3200, 3400]]), ['start']);
    assert.deepStrictEqual(play(new Stalk({ pulls: 3 }), [[2000, 2200], [2600, 2800]]), []);
});
test('a pull held too long, or pulls too far apart, are not a set', () => {
    assert.deepStrictEqual(play(new Stalk({ pulls: 3 }), [[2000, 2200], [2600, 4400], [4800, 5000], [5400, 5600]]), [], 'the long one breaks the set and the next two are only two');
    assert.deepStrictEqual(play(new Stalk({ pulls: 2 }), [[2000, 2200], [4000, 4200]]), [], '1.8 s apart');
});
test('the first pull needs the beam off a moment before it; nothing counts right after a set', () => {
    const s = new Stalk({ pulls: 2 });
    s.feed(true, 1000); s.feed(false, 3000);          // the beam held, then let go
    assert.deepStrictEqual(play(s, [[3300, 3400], [3700, 3800]]), [], 'the first came 0.3 s after the beam went off');
    const q = new Stalk({ pulls: 2 });
    assert.deepStrictEqual(play(q, [[2000, 2100], [2400, 2500], [3000, 3100], [3300, 3400]]), ['start'], 'the two right after the set are not a new one');
});
test('while it flashes, the stalk held 2 s stops it; the flashes themselves do not', () => {
    const s = new Stalk({ pulls: 2 });
    s.running(true, 0);
    // the flashes as the car reports them: 300 ms on, 300 ms off
    for (let t = 0; t < 3000; t += 600) { assert.strictEqual(s.feed(true, t), null); assert.strictEqual(s.feed(false, t + 300), null); }
    assert.strictEqual(s.feed(true, 3000), null);
    assert.strictEqual(s.feed(true, 4000), null);
    assert.strictEqual(s.feed(true, 5100), 'stop');
});
