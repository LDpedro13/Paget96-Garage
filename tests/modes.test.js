// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
// Electric's driving mode switch (T76): off sends nothing, once per drive, only a plug-in hybrid, the driver wins.
const assert = require('assert');
const { ModeSwitch, request } = require('../apps/p96_electric/modes');
const P = require('../apps/p96_electric/pages');

let n = 0;
const test = (name, fn) => { fn(); n++; };
const ON = { start: true, low: 'off', at: 20 }, LOW = { start: false, low: 'sport', at: 20 }, OFF = { start: false, low: 'off', at: 20 };
// a car with a clock: follow says whether it does what it is asked
function rig(o) {
    o = o || {};
    const r = { t: 1000000, sent: [], set: o.set || ON };
    r.s = new ModeSwitch({ log: { info() {}, warn() {} }, justBooted: () => !!o.booted, write: (v) => { r.sent.push(v.operationTargetModeDrivingExperience); return Promise.resolve(); } });
    // the write goes out in a promise: here it is looked at through ask, so the clock can run without waiting
    r.s._send = function (t) { this.ask.tries++; this.ask.at = t; r.sent.push(request(this.ask.to).operationTargetModeDrivingExperience); };
    r.run = (sec, soc) => { for (let i = 0; i < sec; i++) { r.t += 1000; if (soc !== undefined) r.s.charge(soc, r.t); r.s.tick(r.t, r.set); } return r; };
    r.car = (x) => { r.s.car(x, r.t); return r; };
    r.mode = (x) => { r.s.mode(x, r.t); return r; };
    r.drive = (m) => r.car(5).mode(m || 17).car(8).car(10);
    return r;
}

test('off: nothing is ever sent', () => { assert.deepStrictEqual(rig({ set: OFF }).drive().run(300, 5).sent, []); });
test('Battery Control once per drive, again on the next', () => {
    const r = rig().drive().run(2);
    assert.strictEqual(r.sent.length, 0, 'a moment first');
    r.run(3); assert.deepStrictEqual(r.sent, ['PHEV_BATTERYCONTROL']);
    r.mode('PHEV_BATTERYCONTROL').run(600); assert.strictEqual(r.sent.length, 1); assert.strictEqual(r.s.did, 'control');
    r.mode(17).run(600); assert.strictEqual(r.sent.length, 1, 'the driver went back to Hybrid: left alone');
    r.car(12).car(10).run(60); assert.strictEqual(r.sent.length, 1, 'the same drive');
    r.drive().run(5); assert.strictEqual(r.sent.length, 2);
    const q = rig().car(5).mode(22).car(10).run(4); q.mode(17).run(3);
    assert.strictEqual(q.sent.length, 1, 'the mode of the last drive was still reported for a few seconds');
});
test('the driver picked a mode: left alone', () => {
    assert.deepStrictEqual(rig().drive(20).run(60).sent, [], 'it started in another mode');
    const r = rig().drive().run(1); r.mode(15).run(1).mode(17).run(60);
    assert.deepStrictEqual(r.sent, [], 'changed in the first seconds');
    const q = rig().drive().run(4); q.mode(15).run(60);
    assert.strictEqual(q.sent.length, 1, 'another mode while it was asked for: not asked again');
});
test('a car that does not follow is asked once more, then left', () => { assert.strictEqual(rig().drive().run(600).sent.length, 2); });
test('a mode that comes late: only in the first minute', () => {
    const r = rig().car(5).car(10).run(90); r.mode(17).run(60); assert.deepStrictEqual(r.sent, []);
    const q = rig().car(5).car(10).run(20); q.mode(17).run(3); assert.strictEqual(q.sent.length, 1);
});
test('the app came up with the car ready: only when the head unit has just started', () => {
    assert.strictEqual(rig().car(10).mode(17).run(60).sent.length, 0);
    assert.strictEqual(rig({ booted: true }).car(10).mode(17).run(5).sent.length, 1);
});
test('not a plug-in hybrid, or not ready to drive: nothing', () => {
    assert.deepStrictEqual(rig().drive('COMFORT').run(60).sent, []);
    assert.deepStrictEqual(rig().drive(4).run(60).sent, []);
    assert.deepStrictEqual(rig({ set: LOW }).car(5).mode(17).car(7).run(60, 10).sent, []);
});
test('Sport at a low charge: at the level, from Hybrid or Electric, once', () => {
    const r = rig({ set: LOW }).drive(20).run(60, 21);
    assert.deepStrictEqual(r.sent, []);
    r.run(2, 20); assert.deepStrictEqual(r.sent, ['PHEV_SPORT_STANDARD']);
    r.mode(15).run(60, 19); assert.strictEqual(r.s.did, 'sport');
    r.mode(20).run(600, 15); assert.strictEqual(r.sent.length, 1, 'the driver went back to Electric: left alone');
    assert.deepStrictEqual(rig({ set: LOW }).drive(22).run(60, 10).sent, [], 'never out of Battery Control');
    assert.deepStrictEqual(rig({ set: LOW }).drive(16).run(60, 10).sent, [], 'never out of Sport');
    const old = rig({ set: LOW }).drive(17); old.s.charge(10, old.t - 120000); assert.deepStrictEqual(old.run(30).sent, [], 'an old charge does not count');
    const pl = rig({ set: { start: false, low: 'sportPlus', at: 30 } }).drive(17).run(5, 28); assert.deepStrictEqual(pl.sent, ['PHEV_SPORT_PLUS']);
});
test('the driver picked Electric during the drive: no Sport at the low charge after it (F313)', () => {
    const r = rig({ set: LOW }).drive(17).run(120, 60);
    r.mode(20).run(60, 50);
    r.run(600, 15);
    assert.deepStrictEqual(r.sent, [], 'the driver\'s Electric was switched to Sport');
    const q = rig({ set: LOW }).drive(20).run(60, 50); q.run(5, 20);
    assert.deepStrictEqual(q.sent, ['PHEV_SPORT_STANDARD'], 'a drive started in Electric still gets it');
});
test('both on: Battery Control keeps the charge, Sport stays out of it', () => {
    const r = rig({ set: { start: true, low: 'sport', at: 20 } }).drive().run(4, 15);
    assert.deepStrictEqual(r.sent, ['PHEV_BATTERYCONTROL']);
    r.mode(22).run(600, 15); assert.strictEqual(r.sent.length, 1);
});
test('the rows are a plug-in hybrid\'s only and off', () => {
    const keys = (k) => P.rowsFor({ kind: k }).map((r) => r.key);
    ['bcStart', 'lowMode', 'lowAt'].forEach((k) => { assert.ok(keys('phev').indexOf(k) >= 0); ['bev', 'mhev', 'none', 'unknown'].forEach((q) => assert.ok(keys(q).indexOf(k) < 0)); });
    assert.ok(P.DEFAULTS.bcStart === false && P.DEFAULTS.lowMode === 'off');
});
console.log('ok   modes: ' + n + ' tests');
