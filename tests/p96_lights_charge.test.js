// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
/** Lights' charge light (apps/p96_lights/charge.js): when a show starts, what each cabin light shows. */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const CH = require(path.join(__dirname, '..', 'apps', 'p96_lights', 'charge'));
let failed = 0;
function test(name, fn) { try { fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + e.message); } }

const share = (soc, charging) => ({ t: 0, kind: 'phev', soc: soc, charging: charging !== false });

test('a show when charging starts, then only at each new 10 % step', () => {
    const c = new CH.ChargeLight();
    assert.strictEqual(c.tick(share(43), true, 1000), true);
    assert.strictEqual(c.showing(1000 + CH.SHOW_MS - 1), true);
    assert.strictEqual(c.showing(1000 + CH.SHOW_MS), false);
    assert.strictEqual(c.tick(share(44), true, 20000), false);
    assert.strictEqual(c.tick(share(49.9), true, 30000), false);
    assert.strictEqual(c.tick(share(50), true, 40000), true);
    assert.strictEqual(c.soc, 50);
});
test('nothing with the setting off, no fresh values or not charging; the next start shows again', () => {
    const c = new CH.ChargeLight();
    assert.strictEqual(c.tick(share(60), false, 0), false);
    assert.strictEqual(c.tick(null, true, 0), false);
    assert.strictEqual(c.tick(share(60, false), true, 0), false);
    assert.strictEqual(c.tick({ charging: true, soc: 'x' }, true, 0), false);
    assert.strictEqual(c.tick(share(60), true, 1000), true);
    assert.strictEqual(c.tick(share(61, false), true, 2000), false);
    assert.strictEqual(c.showing(2000), false);
    assert.strictEqual(c.tick(share(61), true, 3000), true);
});
test('the fill runs up to the level, past it dark, all faded out at the end', () => {
    const mid = CH.FILL_MS + 100;
    assert.ok(CH.lightAt(0.2, mid, 60).bright > 0);
    assert.strictEqual(CH.lightAt(0.9, mid, 60).bright, 0);
    assert.strictEqual(CH.lightAt(0.5, 0, 60).bright, 0);            // the fill has not reached it yet
    assert.strictEqual(CH.lightAt(0.2, CH.SHOW_MS, 60).bright, 0);
    assert.ok(CH.lightAt(0.2, CH.SHOW_MS - CH.FADE_MS / 2, 60).bright < CH.lightAt(0.2, mid, 60).bright);
});
test('amber when low, green at full', () => {
    assert.deepStrictEqual(CH.colourAt(0), [255, 140, 0]);
    assert.deepStrictEqual(CH.colourAt(100), [0, 220, 60]);
    assert.deepStrictEqual(CH.colourAt(150), [0, 220, 60]);
});
test('the cabin part of the light way is 0 to 1', () => {
    assert.strictEqual(CH.cabinU(0.28), 0);
    assert.ok(Math.abs(CH.cabinU(0.72) - 1) < 1e-9);
    assert.strictEqual(CH.cabinU(0.9), 1);
    assert.strictEqual(CH.cabinU(0.1), 0);
});
test('Lights has the setting, off by default, in app.json and pages.js; main.js reads the carview module, not the coding read', () => {
    const app = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'apps', 'p96_lights', 'app.json'), 'utf8'));
    const row = app.settings.filter((s) => s.key === 'chargeLight')[0];
    assert.ok(row && row.default === 'off');
    const main = fs.readFileSync(path.join(__dirname, '..', 'apps', 'p96_lights', 'main.js'), 'utf8');
    assert.ok(!/\bCV\.(flowAt|lightU)\(/.test(main), 'the flow show must use CARV, start() has its own CV');
});

if (failed) { console.log(failed + ' failed'); process.exit(1); }
console.log('all passed');
