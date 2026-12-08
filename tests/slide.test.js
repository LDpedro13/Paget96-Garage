// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';

// Datalog's slip angle, slides and wheel speeds (apps/p96_datalog/slide.js) and its start lights (startlights.js), on a
// made up car whose real angle is known:   node tests/slide.test.js

const assert = require('assert');
const path = require('path');
const APP = path.join(__dirname, '..', 'apps', 'p96_datalog');
const { Slide } = require(path.join(APP, 'slide'));
const { StartLights } = require(path.join(APP, 'startlights'));
let failed = 0;
const test = (name, fn) => { try { fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e && e.stack)); } };

const RAD = Math.PI / 180, G0 = 9.80665, B = 1.43, RATIO = 15.5;
/** A car on a path: yaw rate r(t) and slip angle beta(t) in degrees given, the sensors worked out from them. */
function drive(s, t0, secs, o) {
    const dt = 0.02, v = (o.kmh || 60) / 3.6;
    const vyOf = (t) => -v * Math.tan(o.beta(t) * RAD);
    let worst = 0;
    for (let t = 0; t < secs; t += dt) {
        const r = o.r(t) * RAD, ay = (vyOf(t + 0.005) - vyOf(t - 0.005)) / 0.01 + r * v;
        s.feed(t0 + t * 1000, { speed: v * 3.6, yaw: (o.yawSign || 1) * o.r(t) + (o.bias || 0), gLat: (o.latSign || 1) * ay / G0, steer: o.steer(t), wheels: o.wheels });
        if (o.check && s.now) worst = Math.max(worst, Math.abs(s.now.angle - o.beta(t)));
    }
    return worst;
}
/** The slip angle and steering of a car that grips, for a yaw rate in degrees a second. */
const grip = (r, kmh) => {
    const v = kmh / 3.6, rr = r * RAD, ay = rr * v;
    return { beta: -Math.atan2(B * rr - v * ay * 0.0046, v) / RAD, steer: rr * (2.85 + 0.0022 * v * v) / v * RATIO / RAD };
};
const corners = (s, t0, o) => drive(s, t0, 24, Object.assign({ kmh: 50, r: (t) => 12 * Math.sin(t / 1.5), beta: (t) => grip(12 * Math.sin(t / 1.5), 50).beta, steer: (t) => grip(12 * Math.sin(t / 1.5), 50).steer }, o));

[[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach((q) => test('ordinary corners teach the directions, no slide is seen (yaw ' + q[0] + ', g ' + q[1] + ')', () => {
    const s = new Slide();
    assert(!s.ready);
    corners(s, 0, { yawSign: q[0], latSign: q[1] });
    assert(s.ready);
    assert.strictEqual(s.learned().yaw, q[0]); assert.strictEqual(s.learned().lat, q[0] * q[1]);
    const worst = corners(s, 30000, { yawSign: q[0], latSign: q[1], check: true });
    assert(worst < 2.5, 'off by ' + worst);
    assert.strictEqual(s.list.length, 0);
    // a slide: the nose 30 degrees to the left of the way the car goes for 3 s, steered against it
    // (its front wheels roll where they point, less what a loaded tyre slips)
    const beta = (t) => (t < 1 ? 30 * t * t * (3 - 2 * t) : t < 4 ? 30 : t < 5 ? 30 * (1 - (t - 4) * (t - 4) * (3 - 2 * (t - 4))) : 0);
    const r = (t) => (t < 5 ? 28 : Math.max(0, 28 - 56 * (t - 5))), v = 60 / 3.6;
    const steer = (t) => (Math.atan((-v * Math.tan(beta(t) * RAD) + 1.42 * r(t) * RAD) / v) + r(t) * RAD * v * 0.005) * RATIO / RAD;
    const off = drive(s, 60000, 8, { kmh: 60, yawSign: q[0], latSign: q[1], beta: beta, r: r, steer: steer, check: true });
    assert(off < 8, 'off by ' + off);
    assert.strictEqual(s.list.length, 1);
    const sl = s.list[0];
    assert(Math.abs(sl.peak - 30) <= 7, 'peak ' + sl.peak); assert(sl.left); assert(!sl.spin); assert(sl.secs > 3 && sl.secs < 6, 'secs ' + sl.secs); assert(sl.points > 50);
    assert.strictEqual(s.best, sl);
}));

test('the yaw sensor\'s own error is learned while standing', () => {
    const s = new Slide({ saved: { yaw: 1, lat: 1 } });
    for (let t = 0; t < 10000; t += 50) s.feed(t, { speed: 0, yaw: 1.2, gLat: 0.01, steer: 0 });
    assert(Math.abs(s.bias - 1.2) < 0.05);
    const worst = drive(s, 10000, 10, { kmh: 100, bias: 1.2, r: () => 0, beta: () => 0, steer: () => 0, check: true });
    assert(worst < 0.5, 'off by ' + worst);
});

test('a g sensor that reads 0.6 g while standing', () => {
    const s = new Slide({ saved: { yaw: 1, lat: 1 } });
    for (let t = 0; t < 10000; t += 50) s.feed(t, { speed: 0, yaw: 0, gLat: 0.6, steer: 0 });
    for (let t = 10000; t < 20000; t += 50) s.feed(t, { speed: 80, yaw: 0, gLat: 0.6, steer: 0 });
    assert(Math.abs(s.now.angle) < 0.5, 'now ' + s.now.angle); assert.strictEqual(s.list.length, 0);
});

test('a long slide with a sensor that is a little off does not wander away', () => {
    const s = new Slide({ saved: { yaw: 1, lat: 1 } }), v = 50 / 3.6, b = 35, r = 30;
    const beta = (t) => b * Math.min(1, t), steer = (t) => (Math.atan((-v * Math.tan(beta(t) * RAD) + 1.42 * r * RAD) / v) + r * RAD * v * 0.0062) * RATIO / RAD;
    drive(s, 0, 30, { kmh: 50, bias: 0.7, beta: beta, r: () => r, steer: steer });
    assert(Math.abs(s.now.angle - b) < 7, 'now ' + s.now.angle);
    assert(s.now.counter > 10); assert(s.live && s.live.secs > 25);
});

test('a missing signal shows nothing instead of an old angle', () => {
    const s = new Slide({ saved: { yaw: 1, lat: 1 } });
    s.feed(0, { speed: 50, yaw: 0, gLat: 0, steer: 0 }); s.feed(50, { speed: 50, yaw: 0, gLat: 0, steer: 0 });
    assert(s.now);
    s.feed(100, { speed: 50, yaw: undefined, gLat: 0, steer: 0 });
    assert.strictEqual(s.now, null);
});

test('wheel speeds: the scale from straight steady driving at different speeds, not from one speed or spinning wheels', () => {
    const s = new Slide(), raw = (kmh, k) => ({ FL: kmh / 0.0625, FR: kmh / 0.0625, RL: kmh * (k || 1) / 0.0625, RR: kmh * (k || 1) / 0.0625 });
    let t = 0;
    for (let i = 0; i < 300; i++) s.feed(t += 50, { speed: 60, steer: 0, gLat: 0, wheels: raw(60) });
    assert.strictEqual(s.wheels(raw(60)), null, 'one speed proves no scale');
    for (let i = 0; i < 300; i++) s.feed(t += 50, { speed: 40 + i / 4, steer: 0, gLat: 0, wheels: raw(40 + i / 4) });
    assert(Math.abs(s.wheels(raw(100)).FL - 100) < 0.5);
    assert(Math.abs(s.wheels(raw(50, 1.4)).RL - 70) < 0.5);
    const o = new Slide();
    for (let i = 0; i < 400; i++) o.feed(t += 50, { speed: 30 + i / 4, steer: 0, gLat: 0, wheels: { FL: 1000, FR: 1000, RL: 1000, RR: 1000 } });
    assert.strictEqual(o.wheels(raw(50)), null, 'a number that does not follow the speed is no wheel speed');
    // a count from the middle with its bytes swapped: 65407 on every wheel while the car stands
    const swap = (x) => ((x & 0xFF) << 8) | (x >> 8), odd = (kmh) => { const n = swap(32767 + Math.round(kmh * 16)); return { FL: n, FR: n, RL: n, RR: n }; };
    assert.strictEqual(odd(0).FL, 65407);
    const c = new Slide();
    for (let i = 0; i < 400; i++) c.feed(t += 50, { speed: 30 + i / 4, steer: 0, gLat: 0, wheels: odd(30 + i / 4) });
    assert.strictEqual(c.wheels(odd(0)).FL, 0, 'standing is 0, not a speed');
    assert(Math.abs(c.wheels(odd(90)).RR - 90) < 0.5);
    assert(Math.abs(new Slide({ saved: c.learned() }).wheels(odd(90)).RR - 90) < 0.5, 'the form is kept with the scale');
});

test('start lights: five reds, a wait, green; the response split into you and the car', () => {
    const l = new StartLights({ rand: () => 0.5 });
    assert.strictEqual(l.launch(5), null, 'not used: nothing');
    l.arm(1000);
    const lit = [];
    let t = 1000, green = null;
    for (; green === null; t += 50) { l.tick(t, true, 0); if (lit[lit.length - 1] !== l.lit) lit.push(l.lit); if (l.phase === 'go') green = l.greenAt; assert(t < 20000); }
    assert.deepStrictEqual(lit, [0, 1, 2, 3, 4, 5]);
    assert.strictEqual(green, 1000 + 700 + 4 * 800 + 900 + 950);
    l.drawn(green + 30);
    for (; t < green + 1000; t += 50) l.tick(t, true, t >= green + 280 ? 80 : 0);
    const s = l.launch(green + 530);
    assert(Math.abs(s - 0.5) < 1e-9); assert.strictEqual(l.phase, 'done');
    assert(l.result.you >= 0.25 && l.result.you <= 0.31, 'you ' + l.result.you); assert(Math.abs(l.result.you + l.result.car - s) < 1e-9);
});

test('start lights: too early, never left, on the gas before the green, cancelled when the car is moved', () => {
    const l = new StartLights({ rand: () => 0 });
    l.arm(0); l.tick(3000, true, 0);
    assert.strictEqual(l.launch(4300), null); assert.strictEqual(l.phase, 'early'); assert(Math.abs(l.result.early - 0.5) < 1e-9);
    l.arm(0); l.tick(4850, true, 0); l.tick(14000, true, 0); assert.strictEqual(l.phase, 'missed');
    l.arm(0); l.tick(4850, true, 60); l.tick(4900, true, 60);
    assert(Math.abs(l.launch(5000) - 0.2) < 1e-9); assert.strictEqual(l.result.you, null);
    l.arm(0); l.tick(2000, false, 0); assert.strictEqual(l.phase, 'off');
});

process.exit(failed ? 1 : 0);
