// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
/**
 * The pictures an app keeps at the renderer (lib/render.js) and the ones it makes while the page goes on (lib/car3d.js): never
 * more than the renderer holds, none refused, none drawn before it is there. The renderer here is tools/bench_gpu.js.
 *
 *   node tests/pictures.test.js
 */
const path = require('path');
const assert = require('assert');
const ROOT = path.join(__dirname, '..'), KIT = path.join(ROOT, 'kit', 'runtime');
const REC = require(path.join(KIT, 'record'));
const UI = require('../lib/ui');
const R = require('../lib/render');
const car3d = require('../lib/car3d');
const { gpu } = require('../tools/bench_gpu');

const g = gpu(ROOT, KIT), cv = new REC.Recorder(1600, 520);
const picture = (id) => { REC.setImage(id, 16, 16, Buffer.alloc(16 * 16 * 4, 255)); return id; };
const frame = (draw) => { cv.reset(); draw(); g.client.frame(cv); return new Set(cv.images); };

(async function () {
    assert(R.PICS <= g.max, 'the app keeps more pictures than the renderer holds');

    // 200 pictures, three new ones a frame
    const all = []; for (let i = 0; i < 200; i++) all.push(picture(900000 + i));
    for (let i = 0; i + 3 <= 200; i += 3) frame(() => all.slice(i, i + 3).forEach((p, k) => cv.image(p, k * 20, 0, 16, 16)));
    assert.strictEqual(g.refused, 0); assert.strictEqual(g.missing, 0);
    assert(g.held.size <= R.PICS, 'held ' + g.held.size);
    frame(() => cv.image(all[0], 0, 0, 16, 16));
    assert.strictEqual(g.missing, 0, 'a dropped picture is sent again when it is drawn again');
    console.log('ok   more pictures than the renderer holds: the longest unused make room');

    // a refused one is not taken for sent
    const id = [...frame(() => cv.image(all[5], 0, 0, 16, 16))][0];
    g.held.delete(id); g.client._refused('image ' + id + ': an app holds at most 64');
    const real = Date.now;
    Date.now = () => real() + 1500;
    frame(() => cv.image(all[5], 0, 0, 16, 16));
    Date.now = real;
    assert(g.held.has(id), 'a refused picture never came back');
    console.log('ok   a refused picture is sent again');

    // the car on a running page: a whole turn
    if (car3d.hasSet && car3d.hasSet('side')) {
        UI.look.live = true;
        g.refused = g.missing = 0;
        const box = { x: 40, y: 60, w: 900, h: 420 };
        let empty = 0, seen = new Set();
        for (let i = 0; i < 180; i++) {
            const ids = frame(() => car3d.drawCar(cv, box, { yaw: i * 2, elev: 14 }, {}));
            if (i > 60 && !ids.size) empty++;
            ids.forEach((x) => seen.add(x));
            await g.rest(16);
        }
        assert.strictEqual(g.refused, 0); assert.strictEqual(g.missing, 0);
        assert.strictEqual(empty, 0, empty + ' frames without the car');
        assert(seen.size > 20, 'the car does not turn: ' + seen.size + ' pictures');
        assert(g.held.size <= R.PICS);
        console.log('ok   a whole turn of the car while the page goes on: ' + seen.size + ' pictures, none refused, none missing');
    } else console.log('skip the car pictures are not here');
    process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
