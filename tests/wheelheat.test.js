// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';

// Standby's steering wheel heating from a favourite button (T329, apps/p96_standby/wheelheat.js): off by default,
// nothing sent on a car that reports no heating, the climate service first where it says it has the heating, the
// wheel's own service otherwise, and what the car reports afterwards is what is shown.
//   node tests/wheelheat.test.js

const assert = require('assert');
const path = require('path');
const APP = path.join(__dirname, '..', 'apps', 'p96_standby');
const { WheelHeat } = require(path.join(APP, 'wheelheat'));
const P = require(path.join(APP, 'pages'));
const spec = require(path.join(APP, 'app.json'));

let failed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

/** A fake car: o = { climate (has the climate service and the heating there), answer, body (the wheel's service), heating } */
function car(o) {
    o = Object.assign({ climate: false, answer: 'IS_ACCEPTED', body: true, heating: false }, o);
    const calls = [];
    let t = 0;
    const w = new WheelHeat({ now: () => (t += 100), signals: {
        call: async (p, method, args) => {
            calls.push(method + ' ' + JSON.stringify(args));
            if (method === 'requestSteeringWheelHeating') { if (o.answer === 'IS_ACCEPTED') h.climate.statusSteeringWheelHeating({ configuredIntensityLevel: args.steeringWheelHeating, availableRange: { minValue: 0, maxValue: 1 } }); return { accepted: o.answer }; }
            if (method === 'requestHeating') { if (o.follows !== false) h.body.heatingState({ heating: args.heating }); return undefined; }
            throw new Error('unknown ' + method);
        } } });
    const h = w.handlers();
    if (o.climate) {
        w.attach('climate', { proxy: {}, available: true });
        h.climate.statusAvailableSteeringWheelHeating({ steeringWheelHeatingAvailable: true });
        h.climate.statusSteeringWheelHeating({ configuredIntensityLevel: o.heating ? 1 : 0, availableRange: { minValue: 0, maxValue: 1 } });
    }
    if (o.body) { w.attach('body', { proxy: {}, available: true }); h.body.heatingState({ functionalityCoded: true, heating: o.heating }); }
    return { w, calls };
}

test('the setting is Nothing by default and listed in app.json with the two methods', () => {
    const r = P.APP_ROWS.filter((x) => x.key === 'openWheel')[0];
    assert.ok(r && r.default === 'none' && r.wheel === true);
    assert.strictEqual(P.DEFAULTS.openWheel, 'none');
    const s = spec.settings.filter((x) => x.key === 'openWheel')[0];
    assert.ok(s && s.default === 'none');
    assert.deepStrictEqual(spec.signals['de.bmw.body.steeringwheelcomfort.SteeringWheelClimate']._methods, ['requestHeating']);
    assert.deepStrictEqual(spec.signals['de.bmw.infotainment.climate.climatemaster.ClimateMaster']._methods, ['requestSteeringWheelHeating']);
});

test('no heating reported: nothing is sent', async () => {
    const c = car({ body: false });
    assert.strictEqual(c.w.has(), false);
    const r = await c.w.press('toggle');
    assert.strictEqual(r.ok, false);
    assert.strictEqual(c.calls.length, 0);
});

test('the wheel service: one request, toggles, and the car\'s answer is shown', async () => {
    const c = car();
    const r = await c.w.press('toggle');
    assert.ok(r.ok && r.on === true, JSON.stringify(r));
    assert.deepStrictEqual(c.calls, ['requestHeating {"requestor":[0,0,0,0,0],"heating":true}']);
    const r2 = await c.w.press('toggle');
    assert.strictEqual(r2.on, false);
});

test('"on" when it is on already sends nothing', async () => {
    const c = car({ heating: true });
    const r = await c.w.press('on');
    assert.ok(r.ok && r.on === true);
    assert.strictEqual(c.calls.length, 0);
});

test('the climate service first where it has the heating; turned down, the wheel service', async () => {
    const a = car({ climate: true });
    await a.w.press('toggle');
    assert.strictEqual(a.calls.length, 1);
    assert.ok(/^requestSteeringWheelHeating .*"steeringWheelHeating":1/.test(a.calls[0]));
    const b = car({ climate: true, answer: 'NOT_ACCEPTED' });
    const r = await b.w.press('toggle');
    assert.strictEqual(b.calls.length, 2);
    assert.ok(/^requestHeating/.test(b.calls[1]));
    assert.ok(r.ok);
});

test('the car does not report the change: said as asked, not as done', async () => {
    const c = car({ follows: false });
    const r = await c.w.press('toggle');
    assert.strictEqual(r.on, null);
    assert.ok(/has not said yet/.test(r.text));
});

(async () => {
    for (const [name, fn] of tests) {
        try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e && e.stack || e)); }
    }
    if (failed) { console.log(failed + ' failed'); process.exit(1); }
    console.log('all ' + tests.length + ' passed');
})();
