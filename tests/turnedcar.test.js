// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
// The car from above at any angle with its wheels in sight (lib/car3d.js turnedCar, Datalog's Drift page).
const assert = require('assert');
const path = require('path');
const { Recorder, imageById } = require(path.join(__dirname, '..', 'kit', 'runtime', 'record'));
const C = require('../lib/car3d');
const realNow = Date.now;
let t = realNow();
Date.now = () => t;

/** One drawing: the wheels' middles and directions (each has its edge, then its tyre) and the picture. */
function draw(deg, steer) {
    const cv = new Recorder(), fills = [], pics = [], fill = cv.fill, image = cv.image;
    cv.fill = function (p, c) { fills.push(p); return fill.call(cv, p, c); };
    cv.image = function (id, x, y, w, h) { pics.push({ id, x, y, w, h }); return image.call(cv, id, x, y, w, h); };
    assert.strictEqual(C.turnedCar(cv, 300, 300, 240, deg, steer, {}), true, 'the car pack is there');
    const wheels = fills.filter((p, i) => i % 2 === 1).map((p) => {
        const n = p.length, x = p.reduce((a, q) => a + q[0], 0) / n, y = p.reduce((a, q) => a + q[1], 0) / n;
        // the long way of the tyre, as degrees from straight up, + to the left
        let xx = 0, yy = 0, xy = 0;
        p.forEach((q) => { const a = q[0] - x, b = q[1] - y; xx += a * a; yy += b * b; xy += a * b; });
        return { x, y, left: Math.atan2(2 * xy, yy - xx) / 2 * 180 / Math.PI };
    });
    return { wheels, pic: pics[0], pics: pics.length };
}
const near = (a, b, e, why) => assert.ok(Math.abs(a - b) <= e, why + ': ' + a + ' against ' + b);

// straight: four wheels straight, the front ones ahead
let d = draw(0, 0);
assert.strictEqual(d.wheels.length, 4); assert.strictEqual(d.pics, 1);
d.wheels.forEach((w) => near(w.left, 0, 0.5, 'a straight wheel'));
assert.ok(d.wheels[0].y < 300 && d.wheels[2].y > 300 && d.wheels[0].x < d.wheels[1].x);

// steering turns the front wheels only, to the side steered
d = draw(0, 20);
near(d.wheels[0].left, 20, 0.5, 'front left'); near(d.wheels[1].left, 20, 0.5, 'front right');
near(d.wheels[2].left, 0, 0.5, 'rear left'); near(d.wheels[3].left, 0, 0.5, 'rear right');

// nose left with counter-steer: the rear wheels go with the car, the front ones point where it goes
t += 1000;
d = draw(30, -30);
near(d.wheels[2].left, 30, 0.5, 'the rear goes with the body'); near(d.wheels[0].left, 0, 0.5, 'the front points on');
assert.ok((d.wheels[0].x + d.wheels[1].x) / 2 < 300, 'the nose is on the left');

// the next angle comes too soon: the last picture stays and the wheels stay on it
const one = draw(31, -30);
assert.strictEqual(one.pic.id, d.pic.id); near(one.wheels[2].left, 30, 0.5, 'the wheels wait for the body');
t += 100;
near(draw(31, -30).wheels[2].left, 31, 0.5, 'then both turn');

// a whole round keeps at most 24 pictures, each drawn pixel for pixel, with the car in it
const ids = new Set();
for (let a = -180; a <= 180; a += 3) {
    t += 100;
    const p = draw(a, 0).pic, im = imageById.get(p.id);
    ids.add(p.id);
    assert.strictEqual(im.w, p.w); assert.strictEqual(im.h, p.h);
    assert.strictEqual(im.data.length, im.w * im.h * 4);
    assert.ok(im.data[((im.h >> 1) * im.w + (im.w >> 1)) * 4 + 3] > 200, 'the roof is in the middle at ' + a);
}
assert.ok(ids.size <= 24, ids.size + ' pictures');
Date.now = realNow;
console.log('turnedcar: ok');
