// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
// The front light's colour in a car that names only a place in its colour menu (lib/ambient.js).
//   node tests/ambient_place.test.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const A = require('../lib/ambient');
// a folder and the ones above it (Node 8's mkdirSync has no recursive)
const mkdirs = (d) => { if (fs.existsSync(d)) return; mkdirs(path.dirname(d)); fs.mkdirSync(d); };
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'p96-amb-')), tmp = path.join(root, 'tmp');
fs.mkdirSync(tmp);
let T = 1e12;
function app(id) {
    const cb = {}, dir = path.join(root, 'apps', id, 'data'), said = [];
    mkdirs(dir); try { fs.mkdirSync(path.join(root, 'apps')); } catch (e) { /* there */ }
    const real = global.setInterval; global.setInterval = () => 0;
    const a = A.follow({ spec: { id: id }, dataDir: dir, log: { info() {}, warn() {} }, signals: { watch: (i, n, h) => { Object.assign(cb, h); return Promise.resolve(); } } }, { changed: (h) => said.push(h), now: () => T, tmp: tmp, holdMs: 0 });
    global.setInterval = real;
    return { a: a, said: said, light: (n, hue) => cb.statusAmbientLightInteriorColour({ statusHueInteriorLighting: hue === undefined ? 4095 : hue, statusMenuAmbientePanoramicRoofInteriorLighting: n ? 'FARBAUSWAHL_' + n : 'AMBIENTEBELEUCHTUNG_AUS', statusBrightness: T % 7 }),
        mode: (m) => cb.statusFESVehicleDynamicSwitchHMI({ actualValueModeDrivingExperience: m }) };
}
const deg = (h) => (h === null ? null : Math.round(h / 4095 * 360));
const test = (n, f) => { f(); console.log('ok   ' + n); };

const x = app('p96_one'), y = app('p96_two');
test('a hue the car sends is the colour, whatever it is called', () => {
    x.light(3, 1365); assert.strictEqual(deg(x.a.hue()), 120); assert(!x.a.place());
    assert.strictEqual(A.statusOf({ statusHueInteriorLight: 10 }).hue, 10); assert.strictEqual(A.statusOf(4095).hue, null); assert.strictEqual(A.statusOf(null).hue, null);
});
test('only a place: picked once for each drive mode, then it follows by itself, in the other app too', () => {
    [x, y].forEach((q) => { q.light(3); q.mode('SPORT_DYNAMIC'); });
    assert.strictEqual(x.a.hue(), null); assert(x.a.place());
    x.a.teach([255, 40, 40]); assert.strictEqual(deg(x.a.hue()), 0);
    T += 5000; y.a.tick(); assert.strictEqual(deg(y.a.hue()), 0);
    [x, y].forEach((q) => q.mode('COMFORT'));
    T += 1000; y.a.teach([150, 40, 255]); x.a.tick();
    assert(deg(x.a.hue()) > 260 && deg(x.a.hue()) < 280, String(deg(x.a.hue())));
    x.mode('SPORT_DYNAMIC'); assert.strictEqual(deg(x.a.hue()), 0);
    const z = app('p96_one'); z.light(3); z.mode('COMFORT'); assert(deg(z.a.hue()) > 260, 'kept over a restart');
});
test('what Lights read counts where nobody picked', () => {
    const l = [{ loc: 0x01, rgb: [0, 254, 0] }, { loc: 0x15, rgb: [215, 110, 20] }];
    x.light(5); x.a.read(l, T); assert(deg(x.a.hue()) > 20 && deg(x.a.hue()) < 40);
    x.light(3); x.a.read(l, T); assert.strictEqual(deg(x.a.hue()), 0, 'the pick wins');
    assert.strictEqual(A.hueOf([144, 224, 144]), A.WHITE, 'BMW\'s white is no green');
    assert.strictEqual(A.frontOf([{ loc: 0x15, rgb: [0, 0, 0], blind: true }]), null);
});
test('while Lights colours the cabin its colour is everyone\'s, and not for longer', () => {
    y.light(5); y.a.tick(); const was = y.a.hue();
    x.a.ours([0, 254, 254]); y.a.tick(); assert.strictEqual(deg(y.a.hue()), 180); assert(!y.a.place());
    T += 31000; y.a.tick(); assert.strictEqual(y.a.hue(), was);
});
test('one other drive mode says nothing about this one; two that agree do', () => {
    x.light(7); x.mode('SPORT_DYNAMIC'); x.a.ours(null); x.a.teach([255, 40, 40]); assert.strictEqual(deg(x.a.hue()), 0);
    x.mode('COMFORT'); assert.strictEqual(x.a.hue(), null, 'the red of Sport stayed');
    T += 1000; x.a.teach([255, 40, 40]); x.mode('ECO_PRO_EFFICIENT'); assert.strictEqual(deg(x.a.hue()), 0);
});
test('a light read later in another colour wins over a tap', () => {
    x.light(8); x.mode('COMFORT'); x.a.teach([255, 40, 40]); T += 1000;
    x.a.read([{ loc: 0x15, rgb: [150, 40, 255] }], T); assert(deg(x.a.hue()) > 260, String(x.a.hue()));
});
test('what Lights shows reaches the others at its next look, white and given back too', () => {
    const L = app('p96_lights'), step = () => { T += 1000; };
    y.light(5); y.a.tick(); const was = y.a.hue();
    const told = (c) => { step(); L.a.ours(c); const f = path.join(tmp, 'p96-ambient-p96_lights.json'); fs.utimesSync(f, T / 1000, T / 1000); y.a.look(); return y.a.hue(); };
    assert.strictEqual(deg(told([40, 220, 90])), 137); assert.strictEqual(told([255, 245, 230]), A.WHITE); assert.strictEqual(told(null), was);
});
test('the light off: the app\'s own colour', () => { x.a.ours(null); x.light(0); assert.strictEqual(x.a.hue(), null); assert(!x.a.place()); });
test('nothing is asked of the car', () => assert(!/InternalTasu|require\([^)]*diag|physical\(/.test(fs.readFileSync(path.join(__dirname, '..', 'lib', 'ambient.js'), 'utf8'))));
test('switching the car off: values that are no drive mode change no colour', () => {
    x.light(9); x.mode('SPORT_DYNAMIC'); x.a.teach([255, 40, 40]); const red = deg(x.a.hue());
    ['SIGNAL_UNGUELTIG', 0, 255, 'INIT', ''].forEach((v) => { x.mode(v); assert.strictEqual(deg(x.a.hue()), red, 'changed on ' + v); });
});
{   // a drive mode counts only once it holds (the real wait, 40 ms here)
    const cb = {}, real = global.setInterval; global.setInterval = () => 0;
    const a = A.follow({ spec: { id: 'p96_hold' }, dataDir: null, log: { info() {}, warn() {} }, signals: { watch: (i, n, h) => { Object.assign(cb, h); return Promise.resolve(); } } }, { changed() {}, now: () => T, tmp: tmp, holdMs: 40 });
    global.setInterval = real;
    const mode = (m) => cb.statusFESVehicleDynamicSwitchHMI({ actualValueModeDrivingExperience: m });
    mode('COMFORT'); assert.ok(/\|COMFORT$/.test(a.where()));
    mode('SPORT'); mode('COMFORT'); assert.ok(/\|COMFORT$/.test(a.where()), 'a blip is no change');
    mode('SPORT'); assert.ok(/\|COMFORT$/.test(a.where()), 'not yet');
    setTimeout(() => { assert.ok(/\|SPORT$/.test(a.where()), a.where()); console.log('ok   a drive mode counts once it holds'); }, 120);
}
