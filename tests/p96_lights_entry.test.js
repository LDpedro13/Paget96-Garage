// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
// With a door open the footwells are the car's own (its white entry light): given back at once, not written while it is
// open, and ours again when it shuts (apps/p96_lights/main.js footwells(), lights.js carOwn()).
//   node tests/p96_lights_entry.test.js
const assert = require('assert');
const { Lights } = require('../apps/p96_lights/lights');

const sent = [];
const diag = { physical: (a, sid, data) => { sent.push(data.slice()); return Promise.resolve([sid + 0x40].concat(data.slice(0, 2))); } };
const known = [{ bus: 0, nad: 1, name: 'Footwell driver front', part: 'lower', x: 0.3, y: 0.2 }, { bus: 0, nad: 5, name: 'Driver front door line', part: 'upper', x: 0.1, y: 0.3 }];
const rest = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
    const l = new Lights({ diag: diag, log: { info() {}, warn() {} }, known: known });
    const foot = l.lights[0], line = l.lights[1], red = { rgb: [255, 0, 0], bright: 80 };
    l.show({ kind: 'solid', upper: red, lower: red });
    await rest(50);
    assert.ok(l._last.has(foot) && l._last.has(line), 'both lights are ours');
    const test = (x) => /^Footwell/.test(x.name);
    l.carOwn('entry', test);
    await rest(50);
    assert.ok(!l._last.has(foot), 'the footwell is given back');
    assert.ok(l._last.has(line), 'the others stay ours');
    assert.strictEqual(l.at(foot), null);
    l.show({ kind: 'solid', upper: { rgb: [0, 0, 255], bright: 80 }, lower: { rgb: [0, 0, 255], bright: 80 } });
    await rest(50);
    assert.ok(!l._last.has(foot), 'a new colour leaves it alone while the door is open');
    assert.deepStrictEqual(l._last.get(line).rgb, [0, 0, 255]);
    l.carOwn('entry', null);
    await rest(50);
    assert.deepStrictEqual(l._last.get(foot).rgb, [0, 0, 255], 'ours again once it shuts');
    l.stop();
    console.log('ok   footwells are the car\'s own with a door open (' + sent.length + ' writes)');
    process.exit(0);
})().catch((e) => { console.log('FAIL ' + (e.stack || e)); process.exit(1); });
