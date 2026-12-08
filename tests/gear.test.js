// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
// The gear (kit/runtime/car.js, cluster-gear.js): the gearbox's own first, on a manual the cluster's, last an estimate
// from revs and speed that says it is one; the samples (Datalog's dyno) carry the same gear as data().
//   node tests/gear.test.js
const assert = require('assert');
const Car = require('../kit/runtime/car');
const CG = require('../kit/runtime/cluster-gear');

function make() {
    const h = {}, samples = [];
    const ctx = { log: { info() {}, warn() {} }, spec: {}, settings: { get: () => 'off' }, signals: { watch: (i, n, f) => { Object.assign(h, f); return Promise.resolve({ available: true }); } } };
    const car = new Car(ctx, ['rpm', 'speed', 'gear', 'clusterGear']);
    car.onSample((d) => samples.push(d));
    const drive = (rpm, kmh) => { h.statusEngineSpeed2({ actualValueRPMEngineCrankshaft: rpm * 4 }); h.statusCarSpeed2({ speedVehicleCentreOfGravity: kmh * 64 }); };
    return { h, car, drive, last: () => samples[samples.length - 1] };
}
// the wire
assert.deepStrictEqual(CG.read({ dummy1: '_3_P_GANG', dummy4: 0 }), { gear: 3, stage: undefined });
assert.deepStrictEqual(CG.read({ dummy1: 6, dummy4: 4 }), { gear: 6, stage: 'D' });
assert.deepStrictEqual(CG.read({ dummy1: '_9_P__GANG', dummy4: 7 }), { gear: 9, stage: undefined });
assert.deepStrictEqual(CG.read({ dummy1: 15, dummy4: 'R' }), { gear: -1, stage: 'R' });
assert.deepStrictEqual(CG.read({ dummy1: 0, dummy4: 3 }), { gear: 0, stage: 'N' });
[{ dummy1: 0, dummy4: 0 }, { dummy1: 15, dummy4: 7 }, { dummy1: 'SIGNAL_UNGUELTIG', dummy4: 'SIGNAL_UNGUELTIG' }, {}, null].forEach((x) => assert.strictEqual(CG.read(x), null));
console.log('ok   the cluster\'s gear on the wire');
{
    const c = make();
    for (let i = 0; i < 40; i++) c.drive(3000, 30);
    assert.ok(c.car.data().gear === 1 && c.car.data().gearGuessed, 'a manual without the cluster\'s gear: an estimate, and it says so');
    assert.ok(c.last().gear === 1 && c.last().gearGuessed, 'the samples too');
    c.h.dataDisplayGearboxSecure({ dummy1: '_2_P_GANG', dummy4: 0 });
    c.drive(3000, 30);
    assert.ok(c.car.data().gear === 2 && c.car.data().gearFrom === 'cluster' && !c.car.data().gearGuessed);
    assert.ok(c.last().gear === 2 && !c.last().gearGuessed);
    c.h.dataDisplayGearboxSecure({ dummy1: 0, dummy4: 0 });
    assert.ok(c.car.data().gearGuessed, 'the cluster blank: back to the estimate');
    console.log('ok   a manual: the cluster\'s gear, else a marked estimate');
}
{
    const c = make();
    c.h.statusGearboxDrive({ statusActualGearDrive: 'G6', statusActualStageDrive: 'D' });
    c.h.dataDisplayGearboxSecure({ dummy1: 5, dummy4: 4 });
    c.drive(2000, 100);
    const d = c.car.data();
    assert.ok(d.gear === 6 && !d.gearFrom && !d.gearGuessed && c.last().gear === 6);
    console.log('ok   an automatic: the gearbox\'s own gear wins');
}
process.exit(0);
