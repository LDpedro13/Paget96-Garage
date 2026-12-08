// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';

// Datalog's Fuel mix page (I49): the E85 blend calculator, the ethanol share only from an engine unit that lists it,
// and the page only for a petrol engine.
//   node tests/fuelmix.test.js

const assert = require('assert');
const path = require('path');
const APP = path.join(__dirname, '..', 'apps', 'p96_datalog');
const FM = require(path.join(APP, 'fuelmix'));

let failed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('blend: 60 l tank, a quarter of E10 left, E30 wanted, E85 at 85 %, petrol E5', () => {
    const r = FM.blend({ tank: 60, level: 25, now: 10, target: 30, e85: 85, petrol: 5 });
    // 45 l to add; ethanol now 1.5 l, wanted 18 l: x * 0.85 + (45 - x) * 0.05 = 16.5 -> x = 17.8125
    assert.strictEqual(r.add, 45);
    assert.strictEqual(r.e85, 17.8);
    assert.strictEqual(r.petrol, 27.2);
    assert.strictEqual(r.result, 30);
    assert.strictEqual(r.reach, 'ok');
});

test('blend: over the target already, petrol only, the mix after said honestly', () => {
    const r = FM.blend({ tank: 50, level: 80, now: 85, target: 30, e85: 85, petrol: 0 });
    assert.strictEqual(r.reach, 'low');
    assert.strictEqual(r.e85, 0);
    assert.strictEqual(r.petrol, 10);
    assert.strictEqual(r.result, 68);
});

test('blend: E85 only cannot reach, and a full tank', () => {
    const hi = FM.blend({ tank: 60, level: 50, now: 0, target: 80, e85: 85, petrol: 0 });
    assert.strictEqual(hi.reach, 'high');
    assert.strictEqual(hi.e85, 30);
    assert.strictEqual(hi.petrol, 0);
    assert.strictEqual(hi.result, 42.5);
    const full = FM.blend({ tank: 60, level: 100, now: 20, target: 30 });
    assert.strictEqual(full.reach, 'full');
    assert.strictEqual(full.add, 0);
});

test('a fill to a level below full', () => {
    const r = FM.blend({ tank: 60, level: 25, to: 50, now: 10, target: 30, e85: 85, petrol: 5 });
    // 15 l to add; wanted 9 l of ethanol, has 1.5: x * 0.85 + (15 - x) * 0.05 = 7.5 -> x = 8.4375
    assert.strictEqual(r.add, 15); assert.strictEqual(r.e85, 8.4); assert.strictEqual(r.result, 30);
    assert.strictEqual(FM.blend({ tank: 60, level: 50, to: 40, now: 10, target: 30 }).reach, 'full');
});

test('ethanol: only when PID 52 is listed, and its scaling', () => {
    assert.strictEqual(FM.ethanolListed([0x41, 0x40, 0, 0, 0x40, 0]), true);
    assert.strictEqual(FM.ethanolListed([0x41, 0x40, 0xff, 0xff, 0xbf, 0xff]), false);
    assert.strictEqual(FM.ethanolListed(null), null);
    assert.strictEqual(FM.ethanolListed([0x7f, 0x01, 0x12]), null);
    assert.strictEqual(FM.parseEthanol([0x41, 0x52, 0xff]), 100);
    assert.strictEqual(FM.parseEthanol([0x41, 0x52, 0x33]), 20);
    assert.strictEqual(FM.parseEthanol([0x41, 0x0f, 0x33]), null);
});

test('the reader asks PID 52 only when listed, and else the unit\'s own value', async () => {
    const { DmeReader } = require(path.join(APP, 'dme'));
    const asked = [];
    let own = [0x7F, 0x22, 0x31];
    const link = (bitmapC) => ({ read: async (ecu, did) => { asked.push(did); return own; }, physical: async (ecu, svc, data) => { asked.push(data[0]); return data[0] === 0x40 ? [0x41, 0x40, 0, 0, bitmapC, 0] : [0x41, 0x52, 0x80]; } });
    const yes = new DmeReader(link(0x40), {});
    assert.strictEqual(await yes.readEthanol(), 50.2);
    assert.strictEqual(yes.ethanol, true);
    assert.deepStrictEqual(asked, [0x40, 0x52]);
    asked.length = 0;
    const no = new DmeReader(link(0x00), {});
    assert.strictEqual(await no.readEthanol(), null);
    assert.deepStrictEqual(asked, [0x40, 0x550D], 'PID 52 never asked');
    own = [0x62, 0x55, 0x0D, 0x00];
    assert.strictEqual(await no.readEthanol(), null, '0 % is no reading');
    assert.ok(no.nextEth > Date.now() + 50000, 'asked again a minute later');
    own = [0x62, 0x55, 0x0D, 0x80];
    assert.strictEqual(await no.readEthanol(), 50.2);
    own = [0x7F, 0x22, 0x31];
    for (let i = 0; i < 3; i++) await no.readEthanol();
    assert.strictEqual(no.ethanol, false, 'refused three times: never asked again');
});

test('the page: petrol engines only, the demo never shows a share', () => {
    const { Model } = require(path.join(APP, 'model'));
    const P = require(path.join(APP, 'pages'));
    const vals = { demo: 'on', demoCar: 'b48' };
    const settings = { get: (k) => vals[k], set: (k, v) => { vals[k] = v; } };
    const demo = new Model({ settings, demo: () => true });
    assert(P.tabsFor(demo).indexOf('Fuel mix') >= 0, 'B48 demo');
    assert(!demo.has('ethanol'), 'the demo has no ethanol sensor');
    vals.demoCar = 'b57';
    assert(P.tabsFor(demo).indexOf('Fuel mix') < 0, 'not for a diesel');
    vals.demoCar = 'ev';
    assert(P.tabsFor(demo).indexOf('Fuel mix') < 0, 'not for an electric car');
    vals.demoCar = 'b48';
    const inp = P.fuelInputs(demo);
    assert.strictEqual(inp.sensor, false);
    assert.strictEqual(inp.tank, 60);
});

(async () => {
    for (const [name, fn] of tests) {
        try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e.message).split('\n')[0]); }
    }
    console.log(failed ? failed + ' failed' : 'all ' + tests.length + ' passed');
    process.exit(failed ? 1 : 0);
})();
