// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
// The whole page follows the front ambient light: its colour, its background picture, and titles that stay readable.
//   node tests/ambient.test.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const { Recorder, play } = require(path.join(ROOT, 'kit', 'runtime', 'record'));
const { Canvas } = require(path.join(ROOT, 'kit', 'runtime', 'canvas'));
const UI = require('../lib/ui');
const test = (name, fn) => { fn(); console.log('ok   ' + name); };

const lum = (q) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(q[0]) + 0.7152 * f(q[1]) + 0.0722 * f(q[2]); };
const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
const hex = (c) => (Array.isArray(c) ? c : [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));

const set = { theme: 'dark', followAmbient: true, carPaintCode: 'x' }, cb = {};
let changed = null;
const real = [global.setInterval, global.setTimeout];
global.setInterval = global.setTimeout = () => 0;
UI.attach({ settings: { get: (k) => set[k], set() {}, onChange(f) { changed = f; } }, signals: { watch: (i, n, h) => { Object.assign(cb, h); return Promise.resolve(); } },
    log: { info() {}, warn() {} }, spec: { id: 'x', signals: {} } });
global.setInterval = real[0]; global.setTimeout = real[1];
const light = (deg) => cb.statusAmbientLightInteriorColour(Math.round(deg / 360 * 4095) % 4095);
/** The finished background at points across the page. */
function page() {
    const rec = UI.shotRec(Recorder), cv = new Canvas(UI.RW, UI.RH + UI.SHOT_EXTRA), out = [];
    UI.background(rec);
    play(rec.words(), cv);
    for (let y = 60; y < UI.RH; y += 90) for (let x = 60; x < UI.RW; x += 190) { const i = (y * cv.w + x) * 4; out.push([cv.d[i], cv.d[i + 1], cv.d[i + 2]]); }
    return out;
}
const mean = (p) => [0, 1, 2].map((k) => p.reduce((s, q) => s + q[k], 0) / p.length);

test('the background takes the light\'s colour, on dark and light, and goes back', () => {
    set.theme = 'dark'; changed('theme');
    light(0); let m = mean(page()); assert(m[0] > m[1] * 2 && m[0] > m[2] * 1.5, 'red: ' + m);
    light(120); m = mean(page()); assert(m[1] > m[0] * 2 && m[1] > m[2] * 2, 'green: ' + m);
    set.theme = 'light'; changed('theme');
    light(0); m = mean(page()); assert(m[0] > m[2], 'light, red: ' + m);
    set.followAmbient = false; changed('followAmbient'); m = mean(page()); assert(m[2] > m[0], 'off, the theme\'s own blue: ' + m);
    set.followAmbient = true; changed('followAmbient');
});
test('titles and text hold 4.5 : 1 on the page in every colour', () => {
    ['dark', 'light'].forEach((th) => {
        set.theme = th; changed('theme');
        for (let d = 0; d < 360; d += 30) {
            light(d);
            page().forEach((b) => ['accent', 'text', 'dim'].forEach((k) => { const r = ratio(hex(UI.C[k]), b); assert(r >= (k === 'dim' ? 3.5 : 4.5), th + ' ' + d + ' ' + k + ' ' + UI.C[k] + ' on ' + b + ': ' + r.toFixed(2)); }));
        }
    });
});
test('every app asks for the light\'s colour', () => {
    fs.readdirSync(path.join(ROOT, 'apps')).filter((d) => fs.existsSync(path.join(ROOT, 'apps', d, 'app.json'))).forEach((id) => {
        const s = JSON.parse(fs.readFileSync(path.join(ROOT, 'apps', id, 'app.json'), 'utf8'));
        if (!(s.settings || []).some((q) => q.key === 'followAmbient')) return;
        assert((s.signals['de.bmw.infotainment.misc.ComfortFunctionIuK'] || {}).statusAmbientLightInteriorColour, id + ' never gets the ambient colour');
    });
});
