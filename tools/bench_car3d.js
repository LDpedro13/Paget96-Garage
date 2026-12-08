// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
/**
 * What turning the rendered car costs (lib/car3d.js), frame by frame, the way the apps turn it: a finger on Lights'
 * Outside car (car3d Turner, pitch 72, a large box), at 60 frames a second on a clock of its own.
 *
 * Phases: a full 360 turn, the same turn again, a finger back and forth, a pitch change down to the car from above
 * and back, then 3 s with the car left alone. For each phase: frames, pack reads (calls, bytes), inflates, typed
 * arrays made (count, bytes), pixels composed, bytes handed to the renderer (an image is uploaded when a frame draws
 * a version the renderer has not got, as kit/runtime/renderd.js does), the angles shown, and JS ms per frame.
 *
 *   node tools/bench_car3d.js [--json]
 *
 * A tool for the PC; never shipped in an app (tools/build.py copies only lib/).
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const ROOT = path.join(__dirname, '..');
const REC = require(path.join(ROOT, 'kit', 'runtime', 'record'));

const C = { reads: 0, readBytes: 0, inflates: 0, inflateBytes: 0, arrays: 0, arrayBytes: 0, images: 0, imageBytes: 0, uploads: 0, uploadBytes: 0 };
// counted: the pack's reads, the inflates, every typed array car3d makes, every picture it hands over
const readSync = fs.readSync;
fs.readSync = function (fd, b, off, len, pos) { const n = readSync.apply(fs, arguments); C.reads++; C.readBytes += n; return n; };
const inflateSync = zlib.inflateSync;
zlib.inflateSync = function (b, o) { const u = inflateSync.call(zlib, b, o); C.inflates++; C.inflateBytes += u.length; return u; };
const U8 = global.Uint8Array;
class CountedU8 extends U8 { constructor(a, b, c) { super(a, b, c); if (typeof a === 'number') { C.arrays++; C.arrayBytes += a; } } }
const setImage = REC.setImage;
REC.setImage = function (id, w, h, data) { C.images++; C.imageBytes += data.length; return setImage.apply(REC, arguments); };

global.Uint8Array = CountedU8;
const car3d = require(path.join(ROOT, 'lib', 'car3d'));
global.Uint8Array = U8;
// car3d made its arrays through the global at call time: put the counter back for its calls only
const drawCar = car3d.drawCar;
function draw(cv, box, view, opts) { global.Uint8Array = CountedU8; try { return drawCar(cv, box, view, opts); } finally { global.Uint8Array = U8; } }

let now = 1e6;
const realNow = Date.now;
Date.now = () => now;
const FRAME = 1000 / 60;
const sent = new Map();
const box = { x: 40, y: 120, w: 900, h: 420 };
const cv = new REC.Recorder(1280, 720);
const turn = car3d.Turner({ yaw: 35, pitch: 72 }, { minPitch: 20, maxPitch: 88, rest: 15000 });

function frame(st) {
    cv.reset();
    const view = turn.view(now);
    const t0 = process.hrtime();
    draw(cv, box, view, {});
    // what the transport uploads for this frame: each image drawn whose version the renderer does not hold
    cv.images.forEach((id) => {
        const im = REC.imageById.get(id);
        if (im && sent.get(id) !== im.ver) { sent.set(id, im.ver); C.uploads++; C.uploadBytes += im.w * im.h * 4; }
    });
    const d = process.hrtime(t0), ms = d[0] * 1e3 + d[1] / 1e6;
    st.ms.push(ms);
    const f = car3d.frameFor(view, null, box, {});
    if (f) st.angles.add(f.id + ':' + f.fr.b[0]);
    now += FRAME;
}
function phase(name, n, input) {
    const c0 = Object.assign({}, C), st = { ms: [], angles: new Set() };
    for (let i = 0; i < n; i++) { if (input) input(i); frame(st); }
    const r = { phase: name, frames: n };
    Object.keys(C).forEach((k) => { r[k] = C[k] - c0[k]; });
    const s = st.ms.slice().sort((a, b) => a - b);
    r.angles = st.angles.size;
    r.msTotal = +s.reduce((a, b) => a + b, 0).toFixed(1);
    r.msMean = +(r.msTotal / n).toFixed(2);
    r.msP95 = +s[Math.floor(n * 0.95)].toFixed(2);
    r.msMax = +s[n - 1].toFixed(2);
    r.over16 = s.filter((x) => x > FRAME).length;
    return r;
}
// a finger: down at x, then each frame dx px (0.45 degrees a px in Turner), then up
let fx = 600, fy = 300;
const drag = (dx, dy) => (i) => { if (i === 0) turn.down(fx, fy, now); fx += dx; fy += dy; turn.move(fx, fy, now); };
const up = () => turn.up(now);

const out = [];
// let the car show at rest first (its large picture made once), as when the page opens
out.push(phase('open, at rest', 60));
// a page is open a moment before a finger turns the car: the angles made ahead meanwhile (lib/car3d.js warm)
out.push(phase('open, 2 s more', 120));
// 360 degrees at 120 degrees a second: 2 degrees a frame, 180 frames
out.push(phase('360 turn, first', 180, drag(2 / 0.45, 0))); up();
out.push(phase('settle', 60));
out.push(phase('360 turn, again', 180, drag(2 / 0.45, 0))); up();
out.push(phase('settle', 60));
const back = (i) => { if (i === 0) turn.down(fx, fy, now); const dir = Math.floor(i / 30) % 2 ? -1 : 1; fx += dir * 2 / 0.45; turn.move(fx, fy, now); };
out.push(phase('back and forth 60, 4 times', 120, back)); up();
out.push(phase('settle', 60));
// pitch 72 down to 20 (the car from above) and back: 0.3 degrees a px
out.push(phase('pitch down', 60, drag(0, (52 / 60) / 0.3))); up();
out.push(phase('settle', 30));
out.push(phase('pitch up', 60, drag(0, -(52 / 60) / 0.3))); up();
out.push(phase('settle', 60));
out.push(phase('left alone 3 s', 180));
Date.now = realNow;

if (process.argv.indexOf('--json') >= 0) { process.stdout.write(JSON.stringify(out, null, 1) + '\n'); process.exit(0); }
const kb = (n) => (n / 1024).toFixed(0) + 'k';
const cols = ['phase', 'frames', 'angles', 'reads', 'readBytes', 'inflates', 'arrays', 'arrayBytes', 'images', 'uploads', 'uploadBytes', 'msMean', 'msP95', 'msMax', 'over16'];
console.log(cols.join('\t'));
out.forEach((r) => console.log(cols.map((k) => (/Bytes$/.test(k) ? kb(r[k]) : r[k])).join('\t')));
const turning = out.filter((r) => /turn|back|pitch/.test(r.phase));
const sum = (k) => turning.reduce((a, r) => a + r[k], 0), fr = sum('frames');
console.log('turning, per frame: reads ' + (sum('reads') / fr).toFixed(2) + ', read ' + kb(sum('readBytes') / fr) + ', arrays ' + (sum('arrays') / fr).toFixed(2) +
    ' (' + kb(sum('arrayBytes') / fr) + '), to the renderer ' + kb(sum('uploadBytes') / fr) + ', JS ' + (sum('msTotal') / fr).toFixed(2) + ' ms');
