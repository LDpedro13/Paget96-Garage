// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';

// Datalog's xDrive by Cancel hold (I50, T60): Off by default reads and writes nothing, only a continuous 4 s hold while
// the car's own speed is 0 counts, a moving car does nothing, every start is xDrive normal, and nothing is ever written.
//   node tests/xdrive.test.js

const assert = require('assert');
const path = require('path');
const APP = path.join(__dirname, '..', 'apps', 'p96_datalog');
const XD = require(path.join(APP, 'xdrive'));
const { APP_ROWS } = require(path.join(APP, 'model'));
const spec = require(path.join(APP, 'app.json'));
const { check } = require(path.join(__dirname, '..', 'kit', 'runtime', 'readonly-diag'));

let failed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const PRESSED = [0x62, 0xE4, 0xB4, 0, 0, 0, 0, 0, 0x01, 0, 0];
const IDLE = [0x62, 0xE4, 0xB4, 0, 0, 0, 0, 0, 0x00, 0, 0];

/** A fake car: a settings store, a clock, a speed, and a link that records every request and checks it is a read. */
function rig(on, speed) {
    const vals = {};
    if (on !== undefined) vals.xdriveHold = on;
    const st = { now: 0, speed: speed === undefined ? 0 : speed, reply: PRESSED, requests: [], links: 0, fired: [] };
    const settings = { get: (k) => vals[k], set: (k, v) => { vals[k] = v; } };
    const link = {
        available: true,
        read(target, did) {
            const data = [did >> 8, did & 0xFF];
            check(target, 0x22, data, false);          // throws on anything that is not a read
            st.requests.push([target, 0x22].concat(data));
            return Promise.resolve(st.reply);
        },
    };
    const xd = new XD.XDriveHold({ settings, now: () => st.now,
        link: async () => { st.links++; return link; },
        speed: () => (st.speed === null ? null : { v: st.speed, t: st.now }),
        onFire: (r) => st.fired.push(r) });
    return { xd, st, vals, settings };
}
/** Polls every 250 ms from now to now + ms. */
async function hold(r, ms) {
    for (let t = 0; t <= ms; t += XD.POLL_MS) { await r.xd.poll(); r.st.now += XD.POLL_MS; }
}

test('the switch is Off by default, in the app rows and in app.json', () => {
    const row = APP_ROWS.find((x) => x.key === 'xdriveHold');
    assert.ok(row && row.type === 'bool' && row.default === false);
    assert.ok(/nothing is sent/i.test(row.hint));
    const js = spec.settings.find((x) => x.key === 'xdriveHold');
    assert.ok(js && js.type === 'bool' && js.default === false);
});

test('Off (unset, false or an odd value): no link, no read, nothing fired, even with Cancel held 10 s', async () => {
    for (const v of [undefined, false, 'on', 1, 'true']) {
        const r = rig(v, 0);
        await hold(r, 10000);
        assert.strictEqual(r.st.links, 0, 'no link for ' + v);
        assert.strictEqual(r.st.requests.length, 0, 'no request for ' + v);
        assert.strictEqual(r.st.fired.length, 0);
        assert.strictEqual(r.xd.view().on, false);
    }
});

test('On: only reads 22 E4 B4 from the body unit, nothing else', async () => {
    const r = rig(true, 0);
    r.st.reply = IDLE;
    await hold(r, 2000);
    assert.ok(r.st.requests.length > 0);
    r.st.requests.forEach((q) => assert.deepStrictEqual(q, [0x40, 0x22, 0xE4, 0xB4]));
});

test('a 3.9 s hold does nothing, a 4 s hold fires once', async () => {
    const r = rig(true, 0);
    r.st.reply = PRESSED;
    for (let t = 0; t < 3900; t += XD.POLL_MS) { await r.xd.poll(); r.st.now += XD.POLL_MS; }
    r.st.now = 3900; await r.xd.poll();
    assert.strictEqual(r.st.fired.length, 0, '3.9 s fired');
    r.st.reply = IDLE; await r.xd.poll();
    r.st.reply = PRESSED; r.st.now += 1000;
    await hold(r, 3800);
    assert.strictEqual(r.st.fired.length, 0, 'the hold after a release starts from 0');
    await hold(r, 2000);
    assert.strictEqual(r.st.fired.length, 1);
    await hold(r, 6000);
    assert.strictEqual(r.st.fired.length, 1, 'one hold fires once');
});

test('a missed read or a gap breaks the hold', async () => {
    const r = rig(true, 0);
    r.st.reply = PRESSED;
    await hold(r, 2000);
    r.st.reply = null; await r.xd.poll(); r.st.now += XD.POLL_MS;
    r.st.reply = PRESSED;
    await hold(r, 3000);
    assert.strictEqual(r.st.fired.length, 0);
    const g = rig(true, 0);
    await hold(g, 2000);
    g.st.now += 1500;                                  // no read for 1.5 s
    await hold(g, 2500);
    assert.strictEqual(g.st.fired.length, 0);
});

test('a moving car does nothing: any speed, no speed, an old speed, the demo', async () => {
    for (const v of [0.5, 3, 120, null, undefined, NaN]) {
        const r = rig(true, v === undefined ? 0 : v);
        if (v === undefined) r.xd.speedFn = () => ({ v: undefined, t: r.st.now });
        await hold(r, 6000);
        assert.strictEqual(r.st.fired.length, 0, 'fired at ' + v);
    }
    const old = rig(true, 0);
    old.xd.speedFn = () => ({ v: 0, t: old.st.now - 2000 });
    await hold(old, 6000);
    assert.strictEqual(old.st.fired.length, 0, 'an old speed of 0 is not standing still');
    // rolling for one read in the middle starts the hold again
    const r = rig(true, 0);
    await hold(r, 3000);
    r.st.speed = 1; await r.xd.poll(); r.st.now += XD.POLL_MS; r.st.speed = 0;
    await hold(r, 3000);
    assert.strictEqual(r.st.fired.length, 0);
});

test('no command in Garage: a hold sends nothing, says so, and xDrive stays normal', async () => {
    assert.strictEqual(XD.COMMAND, null);
    const r = rig(true, 0);
    await hold(r, 4500);
    assert.strictEqual(r.st.fired.length, 1);
    assert.strictEqual(r.st.fired[0].sent, false);
    assert.ok(/not available/i.test(r.st.fired[0].text));
    assert.strictEqual(r.xd.state, 'normal');
    r.st.requests.forEach((q) => assert.strictEqual(q[1], 0x22));
});

test('every start is xDrive normal, and no xDrive state is ever saved', async () => {
    const r = rig(true, 0);
    await hold(r, 4500);
    r.xd.state = 'off';                                // even if a command had switched it off
    const again = new XD.XDriveHold({ settings: r.settings, link: async () => null, speed: () => null });
    assert.strictEqual(again.state, 'normal');
    assert.deepStrictEqual(Object.keys(r.vals), ['xdriveHold'], 'only the switch is in the settings');
});

test('a body unit that refuses the read: the gesture stops asking and says so', async () => {
    const r = rig(true, 0);
    r.st.reply = [0x7F, 0x22, 0x31];
    await hold(r, 3000);
    assert.strictEqual(r.st.requests.length, 1);
    assert.strictEqual(r.xd.view().supported, false);
    assert.ok(/does not report/.test(r.xd.view().text));
});

test('switched off during a hold: nothing fires', async () => {
    const r = rig(true, 0);
    await hold(r, 3000);
    r.vals.xdriveHold = false;
    await hold(r, 3000);
    assert.strictEqual(r.st.fired.length, 0);
});

(async () => {
    for (const [name, fn] of tests) {
        try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e && e.stack || e)); }
    }
    if (failed) { console.log(failed + ' failed'); process.exit(1); }
    console.log('all ' + tests.length + ' passed');
})();
