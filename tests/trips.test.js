// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
// Standby's trip book (T74): drives, months, the tank in whole litres, refuelling, an odometer that cannot be trusted.
const assert = require('assert');
const T = require('../apps/p96_standby/trips');
const M = require('../apps/p96_standby/model');
let n = 0;
const test = (name, fn) => { fn(); n++; };
const H = 3600000, t0 = new Date(2026, 10, 10, 8, 0).getTime();
const near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, a + ' is not about ' + b);
const drive = (s, km, more) => Object.assign({ start: s, end: s + km * 60000, km: km }, more || {});

test('a drive counts once, in its month', () => {
    const b = new T.Book();
    assert.ok(b.add(drive(t0, 20))); assert.ok(!b.add(drive(t0, 20)), 'the same drive again');
    b.add(drive(t0 - 40 * 24 * H, 30));
    const m = b.months(t0, 3);
    assert.deepStrictEqual(m.map((q) => [q.key, q.n, q.km]), [[202609, 0, 0], [202610, 1, 30], [202611, 1, 20]]);
    assert.deepStrictEqual(b.list.map((d) => d.km), [30, 20], 'oldest first');
    assert.deepStrictEqual(b.months(new Date(2027, 1, 5).getTime(), 4).map((q) => q.key), [202611, 202612, 202701, 202702], 'over the new year');
});
test('the odometer: only a long drive, only when it agrees with the speed', () => {
    assert.strictEqual(T.kmOf(drive(t0, 101.3, { odo0: 50000, odo1: 50102 })), 102);
    assert.strictEqual(T.kmOf(drive(t0, 12.4, { odo0: 50000, odo1: 50013 })), 12.4, 'whole km are too coarse on a short one');
    assert.strictEqual(T.kmOf(drive(t0, 101.3, { odo0: 1024, odo1: 35748 })), 101.3, 'nonsense');
    assert.strictEqual(T.kmOf(drive(t0, 101.3, { odo0: null, odo1: 50102 })), 101.3);
    [0, 65533, 65535, 16777215, undefined, 'x'].forEach((v) => assert.strictEqual(T.odoOf(v), null));
    assert.strictEqual(T.odoOf(77761), 77761);
});
test('fuel: whole litres that go up and down on slopes add up right; no l/100 km before 5 litres', () => {
    const b = new T.Book(), d = drive(t0, 100);
    b.level(40, t0, 0); b.mark(d);
    [39, 40, 38, 39, 37, 36, 37, 35, 34].forEach((l, i) => b.level(l, t0 + i * 60000, i * 10));
    b.add(d);
    assert.strictEqual(b.list[0].l, 6);
    near(b.months(t0, 1)[0].per100, 6, 0.001);
    const c = new T.Book(), e = drive(t0, 20);
    c.level(40, t0, 0); c.mark(e); c.level(38, t0 + 1, 10); c.add(e);
    assert.strictEqual(c.months(t0, 1)[0].per100, null, 'two litres say nothing');
});
test('refuelling: a rise that stays; parking on a slope is none', () => {
    const b = new T.Book(), d = drive(t0, 50);
    b.level(12, t0, 0); assert.strictEqual(b.since(0), null);
    b.level(18, t0 + 1000, 0); b.level(18, t0 + 60000, 0); b.level(12, t0 + 90000, 0);
    assert.strictEqual(b.since(0), null, 'a slope');
    for (let s = 0; s <= 130; s++) b.level(52, t0 + 100000 + s * 1000, 0);
    assert.deepStrictEqual([b.since(0).km, b.since(0).l, b.since(0).filled], [0, 0, 40]);
    b.mark(d); b.level(49, t0 + H, 30); near(b.since(30).km, 30, 0.001);
    b.add(d); near(b.since(0).km, 50, 0.001);
    b.level(46, t0 + 2 * H, 0); near(b.since(25).per100, 8, 0.001);
});
test('kept over a restart; a drive cut off by the head unit has no fuel of its own', () => {
    const b = new T.Book(), d = drive(t0, 30);
    b.level(40, t0, 0); b.mark(d); b.level(37, t0 + H, 20);
    const c = new T.Book(JSON.parse(JSON.stringify(b)));
    c.add(d); assert.strictEqual(c.list[0].l, null); assert.strictEqual(c.l, 37);
    assert.ok(new T.Book({ list: [null, {}], month: undefined }).list.length === 0, 'a broken file');
    const m = new T.Book(); for (let i = 0; i < 450; i++) m.add(drive(t0 + i * H, 5));
    assert.strictEqual(m.list.length, 400); near(m.km, 2250, 0.001);
});
test('a car without a tank has no fuel', () => { const b = new T.Book(); b.add(drive(t0, 9)); assert.ok(!b.tank && b.list[0].l === null && b.since(0) === null); });
test('the demo has half a year', () => {
    const b = M.Demo.book(t0, null); assert.ok(b.list.length > 250 && b.months(t0, 6).every((m) => m.km > 100) && b.since(0).per100 > 7);
    assert.ok(!M.Demo.book(t0, { engine: false }).tank);
});
console.log('ok   trips: ' + n + ' tests');
