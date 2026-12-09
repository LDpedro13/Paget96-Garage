// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
// Datalog's lap timer (apps/p96_datalog/laps.js) on simulated drives where the true lap times are known, and its pages.
//   node tests/laps.test.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ROOT = path.join(__dirname, '..'), APP = path.join(ROOT, 'apps', 'p96_datalog');
const { Laps, N } = require(path.join(APP, 'laps'));
const LP = require(path.join(APP, 'lapspage'));
const { Recorder } = require(path.join(ROOT, 'kit', 'runtime', 'record'));
const UI = require('../lib/ui');

let failed = 0;
const test = (name, fn) => { try { fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n' + (e.stack || e)); } };

const LAT = 44.8, LON = 20.4, KY = 111194.93, KX = KY * Math.cos(LAT * Math.PI / 180);
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
/** A track of two straights of 600 m and two half circles of 100 m radius, driven to the right at first. */
const R0 = 100, S0 = 600, LEN = 2 * S0 + 2 * Math.PI * R0;
function on(s) {
    s = ((s % LEN) + LEN) % LEN;
    if (s < S0) return [s, 0];
    if (s < S0 + Math.PI * R0) { const a = (s - S0) / R0; return [S0 + R0 * Math.sin(a), -R0 + R0 * Math.cos(a)]; }
    if (s < 2 * S0 + Math.PI * R0) return [S0 - (s - S0 - Math.PI * R0), -2 * R0];
    const a = (s - 2 * S0 - Math.PI * R0) / R0;
    return [-R0 * Math.sin(a), -R0 - R0 * Math.cos(a)];
}
class Drive {
    constructor(l, o) { this.l = l; this.t = 1000; this.o = o || {}; this.rand = rng(9); this.s = 0; this.every = this.o.every || 330; }
    put(x, y, kmh) {
        const k = this.o.noise || 0, e = () => (this.rand() - 0.5) * 2 * k;
        this.l.speed(this.t, kmh);
        this.l.position(this.t, LAT + (y + e()) / KY, LON + (x + e()) / KX);
    }
    /** metres along the track at v m/s; cut(x): a place beside it. Returns when each whole lap from s = at0 was passed. */
    go(metres, v, at0) {
        const end = this.s + metres, pass = [];
        while (this.s < end) {
            const s1 = this.s + v * this.every / 1000;
            if (at0 !== undefined && Math.floor((s1 - at0) / LEN) > Math.floor((this.s - at0) / LEN)) pass.push(this.t + ((Math.floor((s1 - at0) / LEN) * LEN + at0) - this.s) / v * 1000);
            this.s = s1; this.t += this.every;
            const p = on(this.s);
            this.put(p[0], p[1], v * 3.6);
        }
        return pass;
    }
}

test('nothing happens without a session: no position is kept', () => {
    const l = new Laps({}), d = new Drive(l);
    d.go(3 * LEN, 40);
    assert.strictEqual(l.state, 'off');
    assert.strictEqual(l.origin, null); assert.strictEqual(l.last, null); assert.strictEqual(l.laps.length, 0);
});

test('a car that stands and sends no position keeps the road it drove; a jump while nothing came does not', () => {
    const l = new Laps({}), d = new Drive(l);
    l.begin(false);
    d.go(S0 + 150, 15);
    const n = l.path.length;
    assert(n > 100);
    d.t += 40000; l.speed(d.t, 0);                        // a red light
    assert(l.view(d.t).fresh, 'the position is still known');
    d.go(60, 15);
    assert(l.path.length > n, 'the road was forgotten at the light: ' + l.path.length + ' of ' + n);
    d.t += 40000; d.s += 400; d.go(20, 15);
    assert(l.path.length < 20, 'a jump is not a road');
});

test('a turn is seen on the road: the view is a few hundred metres, whatever was driven before', () => {
    const l = new Laps({}), m = { laps: () => l, lapNow: () => t, ui: {} };
    let t = 1000, x = 0, y = 0;
    l.begin(false);
    const put = () => { t += 330; l.speed(t, 50); l.position(t, LAT + y / KY, LON + x / KX); };
    for (; y < 5000; y += 5) put();                        // five kilometres straight on, then 150 m to the right
    for (; x < 150; x += 5) put();
    const rec = UI.shotRec(Recorder), raw = rec.__raw || rec, st = raw.stroke, wide = [];
    raw.stroke = function (p) { const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]); wide.push([Math.max.apply(null, xs) - Math.min.apply(null, xs), Math.max.apply(null, ys) - Math.min.apply(null, ys)]); return st.apply(raw, arguments); };
    LP.pageLaps(rec, m, { U: { speed: (v) => v }, info: {} });
    assert(wide.some((q) => q[0] > 80 && q[1] > 80), 'the turn cannot be seen: ' + JSON.stringify(wide));
});

test('the track is learned on the first lap and every lap is timed', () => {
    const l = new Laps({}), d = new Drive(l);
    l.begin(false);
    d.go(LEN * 0.9, 40);
    assert.strictEqual(l.state, 'learn');
    d.go(LEN * 0.3, 40);
    assert.strictEqual(l.state, 'lap');
    assert(Math.abs(l.track.len - LEN) < 15, 'length ' + l.track.len + ' of ' + LEN);
    assert.strictEqual(l.laps.length, 1);
    assert(Math.abs(l.laps[0].time - LEN / 40) < 0.1, 'lap 1 ' + l.laps[0].time + ' of ' + LEN / 40);
    d.go(2 * LEN, 40);
    assert.strictEqual(l.laps.length, 3);
    l.laps.forEach((q) => { assert(Math.abs(q.time - LEN / 40) < 0.05, q.time + ' of ' + LEN / 40); assert(Math.abs(q.sec[0] + q.sec[1] + q.sec[2] - q.time) < 1e-6); });
    assert.deepStrictEqual(l.laps.map((q) => q.n), [1, 2, 3]);
});

test('a lap time is right to a few hundredths with positions a metre off, and at one position a second', () => {
    [[330, 1, 0.12], [1000, 0, 0.12], [100, 0.5, 0.06]].forEach((c) => {
        const l = new Laps({}), d = new Drive(l, { every: c[0], noise: c[1] });
        l.begin(false);
        d.go(1.2 * LEN, 45);
        [41, 47, 44.5].forEach((v) => d.go(LEN, v));
        assert(l.laps.length >= 4, 'laps ' + l.laps.length);
        // the true time of each lap: from where the line came to lie, over the speeds driven
        const line = on(0), at0 = l.line.x + 0;              // the line is on the first straight, x metres from the first position
        const s0 = ((at0 + on(45 * c[0] / 1000)[0]) % LEN + LEN) % LEN, parts = [[0, 1.2 * LEN, 45], [0, 0, 41], [0, 0, 47], [0, 0, 44.5]];
        assert(line);
        let a = 1.2 * LEN; for (let i = 1; i < 4; i++) { parts[i][0] = a; parts[i][1] = a + LEN; a += LEN; }
        const when = (s) => { let t = 0; parts.forEach((p) => { t += Math.max(0, Math.min(s, p[1]) - p[0]) / p[2]; }); return t; };
        l.laps.slice(1).forEach((q, i) => {
            const true1 = when(s0 + (i + 2) * LEN) - when(s0 + (i + 1) * LEN);
            assert(Math.abs(q.time - true1) < c[2] + 0.06, 'every ' + c[0] + ' ms, lap ' + q.n + ': ' + q.time.toFixed(3) + ' of ' + true1.toFixed(3));
        });
    });
});

test('ahead and behind: against the best lap at the same place, with the ghost and the pieces', () => {
    const l = new Laps({}), d = new Drive(l);
    l.begin(false);
    d.go(1.15 * LEN, 40);
    d.go(LEN, 40);                                      // the same again
    const from = l.cur.s;
    d.go(600, 44);
    let v = l.view(d.t);
    const want = -600 * (1 / 40 - 1 / 44);
    assert(v.running && Math.abs(v.delta - want) < 0.08, 'ahead ' + v.delta + ' of ' + want);
    assert(v.ghost !== null && v.ghost * l.track.len < l.cur.s, 'the best lap is behind');
    assert(v.parts.length && v.parts[v.parts.length - 2][2] < 0, 'gained there');
    assert(v.parts.every((p) => isFinite(p[2])));
    d.go(700, 30);
    v = l.view(d.t);
    assert(v.delta > 0, 'behind after a slow part: ' + v.delta);
    assert(from < 0.3 * LEN);
});

test('could be: the three best sectors, from two laps on', () => {
    const l = new Laps({}), d = new Drive(l);
    l.begin(false);
    d.go(1.1 * LEN, 40);
    assert.strictEqual(l.couldBe(), null);
    const rest = l.track.len - l.cur.s;
    d.go(rest / 2, 50); d.go(rest / 2 + 60, 35); d.go(LEN * 0.5, 35); d.go(LEN * 0.6, 50);
    assert.strictEqual(l.laps.length, 3);
    assert(l.couldBe() < l.best.time, l.couldBe() + ' under ' + l.best.time);
    const sum = l.bestSec().reduce((a, b) => a + b, 0);
    assert(Math.abs(sum - l.couldBe()) < 1e-9);
});

test('a lap through the pits and one with the position gone do not count, the next one does', () => {
    const l = new Laps({}), d = new Drive(l);
    l.begin(false);
    d.go(1.3 * LEN, 40);
    // off the track: 200 m beside it for 10 s, then back on it further on
    for (let i = 0; i < 30; i++) { d.t += 330; d.s += 10; const p = on(d.s); d.put(p[0], p[1] + 200, 36); }
    assert.strictEqual(l.view(d.t).running, false);
    d.go(LEN, 40);
    assert.strictEqual(l.laps.length, 1, 'the lap with the pits is not one');
    d.go(LEN, 40);
    assert.strictEqual(l.laps.length, 2);
    // 8 s without a position
    d.t += 8000; d.s += 320;
    d.go(LEN, 40);
    assert.strictEqual(l.laps.length, 2, 'not with a gap');
    d.go(LEN, 40);
    assert.strictEqual(l.laps.length, 3);
    assert(l.laps.every((q) => Math.abs(q.time - LEN / 40) < 0.1));
});

test('the other way along a road just beside, or the same road back, is not a lap', () => {
    const l = new Laps({}), d = new Drive(l);
    l.begin(false);
    for (let x = 0; x < 2000; x += 12) { d.t += 330; d.put(x, 0, 130); }
    for (let x = 2000; x > 0; x -= 12) { d.t += 330; d.put(x, 8, 130); }
    assert.strictEqual(l.state, 'learn');
});

test('standing still and rolling over the line again is not a lap', () => {
    const l = new Laps({}), d = new Drive(l, { noise: 1.5 });
    l.begin(false);
    d.go(1.05 * LEN, 40);
    while (l.state !== 'lap') d.go(20, 40);
    const n = l.laps.length;
    for (let i = 0; i < 400; i++) { d.t += 330; d.put(l.line.x + on(40 * 0.33)[0] + ((i % 8) - 4) * 2, 0, 2); }
    assert(l.laps.length <= n, 'laps ' + l.laps.length);
});

test('the start line set by hand, and the same track again', () => {
    const l = new Laps({}), d = new Drive(l);
    assert.strictEqual(l.lineHere(), false, 'no session');
    l.begin(false);
    assert.strictEqual(l.lineHere(), false, 'the way the car goes is not known');
    d.go(300, 40);
    assert.strictEqual(l.lineHere(), true);
    const x = l.line.x;
    d.go(0.95 * LEN, 40);
    assert.strictEqual(l.state, 'learn', 'not before the line');
    d.go(0.1 * LEN, 40);
    assert.strictEqual(l.state, 'lap');
    assert.strictEqual(l.line.x, x);
    assert(Math.abs(l.laps[0].time - LEN / 40) < 0.05, String(l.laps[0].time));
    l.begin(true);
    assert.strictEqual(l.state, 'lap'); assert.strictEqual(l.laps.length, 0); assert.strictEqual(l.best, null);
    d.go(2.2 * LEN, 40);
    assert(l.laps.length >= 1 && l.laps[0].n >= 1, 'timed at once, nothing to learn');
});

test('kept over a restart, nothing left after the end, a broken file is no harm', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dl-laps-')), 'laps.json');
    const l = new Laps({ file }), d = new Drive(l);
    l.begin(false);
    d.go(3.2 * LEN, 40);
    const n = l.laps.length;
    const b = new Laps({ file });
    assert.strictEqual(b.state, 'lap'); assert.strictEqual(b.laps.length, n); assert.strictEqual(b.best.t.length, N + 1);
    d.l = b;
    d.go(2.1 * LEN, 40);
    assert(b.laps.length > n, 'goes on on the same track');
    assert(b.laps[b.laps.length - 1].n > b.laps[n - 1].n);
    b.stop();
    assert(!/lat|lon/.test(fs.readFileSync(file, 'utf8')), 'no position left');
    ['', '{', 'null', '[]', '{"state":"lap"}', '{"state":"lap","origin":{"lat":1,"lon":2},"line":{},"track":{"pts":[1]}}'].forEach((s) => {
        fs.writeFileSync(file, s);
        const c = new Laps({ file });
        new Drive(c).go(300, 40);
        c.view(1e6);
    });
});

test('values that are no position, the same one twice and a clock set back change nothing', () => {
    const l = new Laps({}), d = new Drive(l);
    l.begin(false);
    d.go(1.2 * LEN, 40);
    const s = l.cur.s;
    [[NaN, 1], [0, 0], [undefined, undefined], [95, 3], [1, 400]].forEach((p) => l.position(d.t + 10, p[0], p[1]));
    l.position(d.t, LAT, LON);
    assert.strictEqual(l.cur.s, s);
});

test('lap times as text', () => {
    assert.strictEqual(LP.lapTime(102.87, 2), '1:42.87');
    assert.strictEqual(LP.lapTime(54.29, 1, true), '0:54.2');
    assert.strictEqual(LP.lapTime(59.999, 2), '1:00.00');
    assert.strictEqual(LP.lapTime(605.04, 2), '10:05.04');
    assert.strictEqual(LP.lapTime(null, 2), '--');
});

test('both pages draw in every state, in the demo and on a car', () => {
    const { Model } = require(path.join(APP, 'model')), P = require(path.join(APP, 'pages'));
    const texts = (m) => { const r = new Recorder(UI.W, UI.H), out = [], t = r.text; r.text = function (s) { out.push(String(s)); return t.apply(this, arguments); }; P.draw(r, m, 1); return { s: out.join(' | '), r: r }; };
    const vals = { demo: 'on' }, settings = { get: (k) => vals[k], set: (k, v) => { vals[k] = v; } };
    const demo = new Model({ settings, demo: () => true });
    demo.tick(1e12);
    demo.ui.page = 'Laps'; assert(/of your best|with your best|behind your best/.test(texts(demo).s));
    demo.ui.page = 'Lap times'; assert(/Sector 3/.test(texts(demo).s));
    let now = 5000;
    const m = new Model({ settings, demo: () => false, mono: () => now });
    assert(P.tabsFor(m).indexOf('Laps') < 0, 'a car without a position has no lap timer');
    m.lapPosition(LAT, LON);
    assert(P.tabsFor(m).indexOf('Laps') >= 0 && P.tabsFor(m).indexOf('Lap times') >= 0);
    const both = (re, what) => { m.ui.page = 'Laps'; assert(re.test(texts(m).s), what + ': ' + texts(m).s); m.ui.page = 'Lap times'; texts(m); };
    both(/no session/, 'off');
    m.laps().begin(false);
    both(/learning the track/, 'learning');
    const d = new Drive(m.laps()); d.t = now;
    d.go(500, 40); now = d.t; both(/learning the track/, 'learning');
    d.go(LEN, 40); now = d.t; both(/your best/, 'lap');
    now += 20000; both(/no position/, 'no position');
    m.laps().begin(true); both(/no position|starts at the line/, 'same track');
    m.ui.page = 'Lap times'; m.ui.lapnew = true;
    // (the question fades in: drawn for up to a second)
    let s = ''; for (const e = Date.now() + 1000; Date.now() < e && !/Start a new session/.test(s);) s = texts(m).s;
    assert(/Start a new session/.test(s));
});

if (failed) { console.log(failed + ' failed'); process.exit(1); }
console.log('laps: all passed');
