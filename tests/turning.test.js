// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
/**
 * A finger turns the car while its angles are still being made (lib/car3d.js drawCar on a running page): the car shown
 * never goes back against the finger. On the head unit the pictures come slowly; the nearest one there was could lie on
 * the far side of those made, and the car, its lamps with it, jumped back up to 90 degrees (Lights, Outside, owner
 * 2026-12-09 05:10). Here nothing is made while the finger turns, the slowest case there is.
 *
 *   node tests/turning.test.js
 */
const assert = require('assert');
const UI = require('../lib/ui');
const car3d = require('../lib/car3d');

const REC = require('../kit/runtime/record');
const cv = new REC.Recorder(1600, 520);
const box = { x: 40, y: 60, w: 900, h: 420 };
// Lights' Outside page: the parking lights on, a car turned round at 72 degrees
const opts = { lamps: { parkL: [235, 242, 255, 0.8], parkR: [235, 242, 255, 0.8] }, warm: false };
const draw = (yaw) => { cv.reset(); return car3d.drawCar(cv, box, { yaw: yaw, pitch: 72 }, opts); };
const made = () => new Promise((done) => { (function look() { if (!car3d.bake.waiting()) done(); else setImmediate(look); })(); });
const diff = (a, b) => ((((b - a) % 360) + 540) % 360) - 180;

(async function () {
    if (!car3d.hasSet || !car3d.hasSet('side')) { console.log('skip the car pictures are not here'); process.exit(0); }
    UI.look.live = true;
    // a few angles made, 30 to 50 degrees, then a whole turn and more with nothing made meanwhile
    for (let y = 30; y <= 50; y += 5) { draw(y); await made(); }
    let was = draw(51).shown, back = 0, worst = 0;
    for (let y = 52; y <= 50 + 400; y += 2) {
        const q = draw(y), d = diff(was, q.shown);
        // the car stays or follows the finger; back only onto the very angle asked for
        if (d < 0 && q.off > 2.5) { back++; worst = Math.min(worst, d); }
        was = q.shown;
    }
    assert.strictEqual(back, 0, back + ' frames the car went back against the finger, up to ' + -worst + ' degrees');
    console.log('ok   angles still being made: the car never goes back against the finger');

    // and back the other way
    was = draw(48).shown; back = 0;
    for (let y = 46; y >= 46 - 400; y -= 2) {
        const q = draw(y), d = diff(was, q.shown);
        if (d > 0 && q.off > 2.5) back++;
        was = q.shown;
    }
    assert.strictEqual(back, 0, back + ' frames the car went back against the finger turning the other way');
    console.log('ok   the same turning the other way');

    // every angle made: each frame shows the angle asked for
    for (let y = 0; y < 360; y += 5) { draw(y); await made(); }
    let far = 0;
    for (let y = 0; y <= 720; y += 3) far = Math.max(far, draw(y).off);
    assert(far <= 2.5, 'a picture ' + far + ' degrees off with every angle made');
    console.log('ok   every angle made: the car shows the angle asked for');
    process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
