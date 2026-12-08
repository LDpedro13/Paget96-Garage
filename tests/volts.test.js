// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
// The 12 V voltage's source on every kind of car (lib/volts.js), on made-up cars. Run: node tests/volts.test.js
const assert = require('assert');
const { Volts } = require('../lib/volts');

const NO = [0x7F, 0x22, 0x31], BUSY = [0x7F, 0x22, 0x21];
/** A car: { 'unit:did': volts or a reply }; a unit not named at all stays silent, one that is named refuses the rest. */
function car(has) {
    const asked = [];
    const ask = (unit, did) => {
        const key = unit.toString(16) + ':' + did.toString(16), x = has[key];
        asked.push(key);
        if (typeof x === 'number') { const mv = Math.round(x * 1000); return Promise.resolve([0x62, did >> 8, did & 0xFF, mv >> 8, mv & 0xFF]); }
        if (x !== undefined) return Promise.resolve(x);
        return Promise.resolve(Object.keys(has).some((k) => k.split(':')[0] === unit.toString(16)) ? NO : null);
    };
    return { ask: ask, asked: asked, has: has };
}
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('a usual petrol car: the battery sensor, and nothing else is asked', async () => {
    const c = car({ '12:5853': 12.61, '12:f442': 12.4 }), v = new Volts();
    assert.strictEqual(await v.read(c.ask), 12.61);
    assert.strictEqual(v.source.id, 'sensor');
    assert.deepStrictEqual(c.asked, ['12:5853']);
});
test('an engine unit that refuses the sensor: its own supply, at the first read', async () => {
    const c = car({ '12:f442': 14.2 }), v = new Volts();
    assert.strictEqual(await v.read(c.ask), 14.2);
    assert.strictEqual(v.source.id, 'engine');
    c.asked.length = 0;
    await v.read(c.ask);
    assert.deepStrictEqual(c.asked, ['12:f442']);
});
test('an electric car has no engine unit: the high voltage battery\'s unit', async () => {
    const v = new Volts();
    assert.strictEqual(await v.read(car({ '7:f442': 14.8 }).ask), 14.8);
    assert.strictEqual(v.source.id, 'hv');
    assert.strictEqual(new Volts({ saved: 'hv' }).source.unit, 0x07);
});
test('a car that falls asleep keeps its source', async () => {
    const c = car({ '12:5853': 12.6, '18:f442': 12.2 }), v = new Volts();
    await v.read(c.ask);
    c.has['12:5853'] = null; c.asked.length = 0;
    assert.strictEqual(await v.read(c.ask), null);
    assert.deepStrictEqual(c.asked, ['12:5853']);
    c.has['12:5853'] = 12.5;
    assert.strictEqual(await v.read(c.ask), 12.5);
});
test('a saved source that the car does not have is given up', async () => {
    const c = car({ '12:5853': 12.6 }), v = new Volts({ saved: 'hv' });
    for (let i = 0; i < 4; i++) assert.strictEqual(await v.read(c.ask), null);
    assert.strictEqual(await v.read(c.ask), 12.6);
    assert.strictEqual(v.source.id, 'sensor');
});
test('"this car has none" only after confirmed refusals, never from silence, a busy unit or one refusal', async () => {
    const asleep = new Volts();
    for (let i = 0; i < 10; i++) await asleep.read(car({}).ask);
    assert.strictEqual(asleep.none, false, 'everything silent: asleep');
    const busy = new Volts(), b = car({ '12:5853': BUSY, '12:f442': BUSY });
    for (let i = 0; i < 10; i++) await busy.read(b.ask);
    assert.strictEqual(busy.none, false, 'busy is not a no');
    const c = car({ '12:1234': 1 }), v = new Volts();
    await v.read(c.ask); assert.strictEqual(v.none, false, 'one refusal can be another app\'s');
    await v.read(c.ask); await v.read(c.ask);
    assert.strictEqual(v.none, true);
});
test('a number that is no 12 V voltage is not shown, and a read that was not sent says nothing', async () => {
    assert.strictEqual(await new Volts().read(car({ '12:5853': 0 }).ask), null);
    const v = new Volts();
    for (let i = 0; i < 9; i++) assert.strictEqual(await v.read(() => Promise.resolve(undefined)), null);
    assert(v.st.every((s) => !s.no && s.misses === 0));
});

(async () => {
    for (const [name, fn] of tests) { await fn(); console.log('ok   ' + name); }
    console.log('all ' + tests.length + ' passed');
})().catch((e) => { console.error(e); process.exit(1); });
