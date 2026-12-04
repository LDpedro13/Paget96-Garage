// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';

// lib/units.js (T52): one Units setting for every Garage app; the screen converts, a change made in one app reaches
// the others through each app's own note (its data folder and /tmp).
//   node tests/units.test.js

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const U = require(path.join(__dirname, '..', 'lib', 'units'));

let failed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.01, msg + ': ' + a + ' is not ' + b);

/** A kit-like settings object: get, set (calls the listeners), onChange. */
function settings(initial) {
    const v = Object.assign({}, initial), fns = [];
    return { get: (k) => v[k], set: (k, x) => { v[k] = x; fns.forEach((f) => f(k, x)); }, onChange: (f) => fns.push(f) };
}
/** <root>/apps/<id>/data for two or more apps and a /tmp of their own. */
function folders(ids) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'p96-units-')), tmp = path.join(root, 'tmp'), out = { root: root, tmp: tmp };
    fs.mkdirSync(tmp);
    fs.mkdirSync(path.join(root, 'apps'));
    ids.forEach((id) => { fs.mkdirSync(path.join(root, 'apps', id)); fs.mkdirSync(path.join(root, 'apps', id, 'data')); out[id] = path.join(root, 'apps', id, 'data'); });
    return out;
}

test('converters: metric, metric with psi, imperial', () => {
    const m = U.of('metric'), p = U.of('metric_psi'), i = U.of('imperial');
    assert.strictEqual(m.speed(100), 100); assert.strictEqual(m.speedU, 'km/h'); assert.strictEqual(m.pressU, 'bar'); assert.strictEqual(m.tempU, '°C');
    near(p.press(2.4), 34.81, 'bar to psi'); assert.strictEqual(p.pressU, 'psi'); assert.strictEqual(p.speedU, 'km/h'); assert.strictEqual(p.tempU, '°C');
    near(i.speed(100), 62.14, 'km/h to mph'); near(i.dist(100), 62.14, 'km to mi'); near(i.temp(90), 194, '°C to °F');
    near(i.dtemp(10), 18, 'a difference'); near(i.torque(400), 295.02, 'Nm to lb-ft'); assert.strictEqual(i.pressU, 'psi');
    assert.strictEqual(i.temp(null), null, 'a missing value stays missing');
    assert.strictEqual(U.of('kelvin').value, 'metric', 'an unknown saved value reads as Metric');
    assert.strictEqual(U.of(undefined).value, 'metric');
});

test('the Screen layout (I56) shares through the same notes, apart from Units', () => {
    const f = folders(['p96_hud', 'p96_health']);
    let t = 1000;
    const now = () => t, L = () => U.shared({ key: 'layout', def: 'full', options: ['full', 'framed'], note: 'p96-layout.json', tmp: 'p96-layout' });
    const sa = settings({ layout: 'full', units: 'metric' }), sb = settings({ layout: 'full', units: 'metric' });
    L().sync(sa, 'p96_hud', f.p96_hud, { tmp: f.tmp, now: now, noTimer: true });
    U.sync(sb, 'p96_health', f.p96_health, { tmp: f.tmp, now: now, noTimer: true });
    const b = L().sync(sb, 'p96_health', f.p96_health, { tmp: f.tmp, now: now, noTimer: true });
    assert.strictEqual(fs.readdirSync(f.tmp).length, 0, 'nothing chosen: nothing written');
    t = 2000; sa.set('layout', 'framed');
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(f.tmp, 'p96-layout-p96_hud.json'), 'utf8')).layout, 'framed');
    assert.strictEqual(b.check(), 'framed');
    assert.strictEqual(sb.get('layout'), 'framed');
    assert.strictEqual(sb.get('units'), 'metric', 'Units untouched');
    assert.ok(!fs.existsSync(path.join(f.tmp, 'p96-units-p96_hud.json')), 'no Units note from a layout change');
});

test('the row: Metric the default, three options', () => {
    assert.strictEqual(U.ROW.key, 'units');
    assert.strictEqual(U.ROW.default, 'metric');
    assert.deepStrictEqual(U.ROW.options.map((o) => o[0]), ['metric', 'metric_psi', 'imperial']);
});

test('a change in one app reaches another, through /tmp and through the data folders', () => {
    const f = folders(['p96_health', 'p96_datalog']);
    let t = 1000;
    const now = () => t;
    const sh = settings({ units: 'metric' }), sd = settings({ units: 'metric' });
    U.sync(sh, 'p96_health', f.p96_health, { tmp: f.tmp, now: now, noTimer: true });
    const d = U.sync(sd, 'p96_datalog', f.p96_datalog, { tmp: f.tmp, now: now, noTimer: true });
    t = 2000; sh.set('units', 'imperial');
    assert.ok(fs.existsSync(path.join(f.tmp, 'p96-units-p96_health.json')), 'the /tmp note');
    assert.ok(fs.existsSync(path.join(f.p96_health, U.NOTE)), 'the note in its own folder');
    assert.strictEqual(d.check(), 'imperial');
    assert.strictEqual(sd.get('units'), 'imperial');
    // after a restart (/tmp empty) the data folders still carry it to an app that starts later
    fs.readdirSync(f.tmp).forEach((n) => fs.unlinkSync(path.join(f.tmp, n)));
    fs.mkdirSync(path.join(f.root, 'apps', 'p96_exhaust')); fs.mkdirSync(path.join(f.root, 'apps', 'p96_exhaust', 'data'));
    const se = settings({ units: 'metric' });
    U.sync(se, 'p96_exhaust', path.join(f.root, 'apps', 'p96_exhaust', 'data'), { tmp: f.tmp, now: now, noTimer: true });
    assert.strictEqual(se.get('units'), 'imperial');
});

test('the newest change wins; taking it is not a new change', () => {
    const f = folders(['p96_health', 'p96_datalog']);
    let t = 1000;
    const now = () => t;
    const sh = settings({ units: 'metric' }), sd = settings({ units: 'metric' });
    const h = U.sync(sh, 'p96_health', f.p96_health, { tmp: f.tmp, now: now, noTimer: true });
    const d = U.sync(sd, 'p96_datalog', f.p96_datalog, { tmp: f.tmp, now: now, noTimer: true });
    t = 2000; sh.set('units', 'imperial');
    t = 3000; sd.set('units', 'metric_psi');
    assert.strictEqual(h.check(), 'metric_psi');
    assert.strictEqual(sh.get('units'), 'metric_psi');
    assert.strictEqual(d.check(), null, 'nothing newer for the app that made the change');
    const note = JSON.parse(fs.readFileSync(path.join(f.p96_health, U.NOTE), 'utf8'));
    assert.strictEqual(note.t, 3000, 'kept with the time it was made, not the time it was taken');
});

test('a choice made before the setting was shared counts, but any later change wins', () => {
    const f = folders(['p96_health', 'p96_datalog']);
    let t = 5000;
    const now = () => t;
    const sd = settings({ units: 'imperial' }), sh = settings({ units: 'metric' });
    U.sync(sd, 'p96_datalog', f.p96_datalog, { tmp: f.tmp, now: now, noTimer: true });
    const h = U.sync(sh, 'p96_health', f.p96_health, { tmp: f.tmp, now: now, noTimer: true });
    assert.strictEqual(sh.get('units'), 'imperial', 'Datalog\'s old Imperial reaches Health');
    t = 6000; sh.set('units', 'metric');
    assert.strictEqual(h.check(), null);
    assert.strictEqual(sh.get('units'), 'metric');
});

test('nothing chosen anywhere: nothing written, nothing changed', () => {
    const f = folders(['p96_health']);
    const sh = settings({ units: 'metric' });
    U.sync(sh, 'p96_health', f.p96_health, { tmp: f.tmp, noTimer: true });
    assert.strictEqual(sh.get('units'), 'metric');
    assert.deepStrictEqual(fs.readdirSync(f.tmp), []);
    assert.ok(!fs.existsSync(path.join(f.p96_health, U.NOTE)));
});

test('a broken note is ignored', () => {
    const f = folders(['p96_health']);
    fs.writeFileSync(path.join(f.tmp, 'p96-units-p96_datalog.json'), '{ not json');
    fs.writeFileSync(path.join(f.tmp, 'p96-units-p96_lights.json'), JSON.stringify({ units: 'furlongs', t: 9e12 }));
    const sh = settings({ units: 'metric' });
    U.sync(sh, 'p96_health', f.p96_health, { tmp: f.tmp, noTimer: true });
    assert.strictEqual(sh.get('units'), 'metric');
});

(async () => {
    for (const [name, fn] of tests) {
        try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e.message).split('\n')[0]); }
    }
    console.log(failed ? failed + ' failed' : 'all ' + tests.length + ' passed');
    process.exit(failed ? 1 : 0);
})();
