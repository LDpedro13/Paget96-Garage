// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
/**
 * The pictures an app keeps at the renderer (lib/render.js) and the ones it makes while the page goes on (lib/car3d.js): never
 * more than the renderer holds, none refused, none drawn before it is there. The renderer here is tools/bench_gpu.js.
 *
 *   node tests/pictures.test.js           (with today's renderer, then once more with one that holds 64)
 */
const path = require('path');
const assert = require('assert');
const ROOT = path.join(__dirname, '..'), KIT = path.join(ROOT, 'kit', 'runtime');
const REC = require(path.join(KIT, 'record'));
const UI = require('../lib/ui');
const R = require('../lib/render');
const car3d = require('../lib/car3d');
const { gpu } = require('../tools/bench_gpu');

const OLD = process.argv[2] === 'old', g = gpu(ROOT, KIT, OLD), cv = new REC.Recorder(1600, 520);
const picture = (id) => { REC.setImage(id, 16, 16, Buffer.alloc(16 * 16 * 4, 255)); return id; };
const frame = (draw) => { cv.reset(); draw(); g.client.frame(cv); return new Set(cv.images); };
/*
 * The time between two frames of a turning car, in which the pictures are made beside them: 16 ms of this process's own
 * CPU time, not of the clock (at most a second of it), and no more once nothing is left to make. On a machine busy with
 * other work 16 ms of the clock made a quarter of the pictures or less, and the car was 12 to 54 degrees off before and
 * after 7848e0f alike; given four times that it was 2 to 4 off. What a frame gets done is then the same on every machine.
 */
const between = async () => {
    const c0 = process.cpuUsage(), until = Date.now() + 1000;
    await g.rest(16);
    for (;;) {
        const c = process.cpuUsage(c0);
        if (c.user + c.system >= 16000 || Date.now() >= until || !car3d.bake.waiting()) return;
        await g.rest(1);
    }
};

(async function () {
    frame(() => {});
    const most = R.holds(), N = OLD ? 200 : 500;
    assert(most < g.max, 'the app keeps more pictures than the renderer holds');
    assert(OLD ? most === R.PICS : most > 200, 'the app keeps ' + most);

    // more pictures than that, three new ones a frame
    const all = []; for (let i = 0; i < N; i++) all.push(picture(900000 + i));
    for (let i = 0; i + 3 <= N; i += 3) frame(() => all.slice(i, i + 3).forEach((p, k) => cv.image(p, k * 20, 0, 16, 16)));
    assert.strictEqual(g.refused, 0); assert.strictEqual(g.missing, 0);
    assert(g.held.size <= most, 'held ' + g.held.size);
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
            await between();
        }
        assert.strictEqual(g.refused, 0); assert.strictEqual(g.missing, 0);
        assert.strictEqual(empty, 0, empty + ' frames without the car');
        assert(seen.size > 20, 'the car does not turn: ' + seen.size + ' pictures');
        assert(g.held.size <= most);
        // an indicator that flashes, then a cabin whose colour never stands still, on a turning car (owner 2026-12-09 00:51: it blinks)
        const lamps = (on) => Object.assign({ parkL: [235, 242, 255, 0.8], parkR: [235, 242, 255, 0.8] }, on ? { indL: [255, 170, 30, 1] } : {});
        const turns = { flash: (i) => car3d.drawCar(cv, box, { yaw: i * 2, pitch: 72 }, { lamps: lamps(i % 20 < 10) }) };
        if (car3d.hasSet('cab45')) {
            const col = (i, k) => [(i * 8 + k * 60) % 255, 120, 255 - (i * 8) % 255, 1];
            turns.show = (i) => car3d.drawCar(cv, box, { yaw: i * 2, elev: 45 }, { cabin: true, lit: { dash: col(i, 0), frontDoors: col(i, 0), rearDoors: col(i, 0) }, floor: false, fit: true });
            turns.wave = (i) => car3d.drawCar(cv, box, { yaw: i * 2, elev: 45 }, { cabin: true, lit: { dash: col(i, 0), frontDoors: col(i, 1), rearDoors: col(i, 2) }, floor: false, fit: true });
        }
        for (const name of Object.keys(turns)) {
            let far = 0, dark = 0;
            for (let i = 0; i < 480; i++) {
                let q;
                frame(() => { q = turns[name](i); });
                if (i >= 240) { far = Math.max(far, q.off); if (q.dark) dark++; }
                await between();
            }
            assert(far <= 10, name + ': a picture ' + far + ' degrees off');
            assert.strictEqual(dark, 0, name + ': ' + dark + ' frames without their light');
        }
        assert.strictEqual(g.refused, 0); assert.strictEqual(g.missing, 0);
        console.log('ok   lights that change on a turning car: the right side of it and its light in every frame');
        console.log('ok   a whole turn of the car while the page goes on: ' + seen.size + ' pictures, none refused, none missing');
    } else console.log('skip the car pictures are not here');
    // the app goes to the back: most of the pictures go, those it draws next come again
    const big = []; for (let i = 0; i < 40; i++) { REC.setImage(910000 + i, 400, 300, Buffer.alloc(400 * 300 * 4)); big.push(910000 + i); }
    big.forEach((p) => frame(() => cv.image(p, 0, 0, 400, 300)));
    g.client._p96hidden();
    assert(big.every((p) => g.held.has(p)), 'nothing goes while it is shown');
    g.client.visible = false; g.client._p96hidden();
    const left = big.filter((p) => g.held.has(p)).length;
    assert(left > 0 && left * 480000 <= 12 << 20, left + ' big pictures stay with the renderer');
    g.client.visible = true; g.missing = 0;
    frame(() => cv.image(big[0], 0, 0, 400, 300));
    assert.strictEqual(g.missing, 0);
    console.log('ok   an app that is not on the screen gives its pictures back');
    if (!OLD) process.stdout.write(require('child_process').execFileSync(process.execPath, [__filename, 'old']));
    process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
