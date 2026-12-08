// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
/**
 * The car of the Drift scene (driftscene.js): real pictures of it from a chase camera, every 2.5 degrees all round, its
 * wheels on their own so they turn and the front ones steer, its tail and brake lamps on their own so they light up. One pack for every
 * app, garage_drift.bin, installed with the renderer (made by tools/car/render_drift.py and pack_drift.py).
 *
 *   DC.ready()                      the pack is there
 *   DC.cam()                        { elev, dist, target, pxm, w, h }: the camera the pictures were taken with
 *   DC.draw(cv, cx, cy, yaw, o)     cx, cy: where the camera's target lies on the page. yaw: 0 from behind, + the nose to
 *                                   the left. o: { steer (degrees, + left), brake 0..1, paint [r, g, b],
 *                                   turn: { front, rear: [degrees rolled, degrees of blur] } }.
 *                                   Returns { yaw } as drawn (a step of 2.5), or null without the pack.
 *
 * The wheels are packed blurred over a whole spoke, only the light on them; spokes() puts the spokes in, rolled as far as the
 * wheel has and blurred as its speed asks. A pack without them (an older one) leaves the wheels as they are.
 *
 * Only half a turn is packed, the other half is its mirror image. A picture in the car's paint is made once and stays with
 * the renderer (BYTES of them, the one used longest ago goes first); while nothing new is needed the neighbours are made
 * ahead, one a frame, so a slide finds them ready.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const REC = (function () { try { return require('./kit/record'); } catch (e) { return require('../../kit/runtime/record'); } })();

const BASE = 0x6a20d000, BYTES = 26 << 20, SMALL = 160, AHEAD = 24;
let PACK = null;
function pack() {
    if (PACK) return PACK;
    const files = [path.join(__dirname, 'garage_drift.bin'), '/var/opt/p96-renderd/current/garage_drift.bin',
        path.join(__dirname, '..', '..', 'renderer', 'prebuilt', 'garage_drift.bin')];
    for (const f of files) {
        try {
            const fd = fs.openSync(f, 'r'), head = Buffer.alloc(12);
            fs.readSync(fd, head, 0, 12, 0);
            if (head.toString('latin1', 0, 8) !== 'G20DRV01') { fs.closeSync(fd); continue; }
            const n = head.readUInt32LE(8), ib = Buffer.alloc(n);
            fs.readSync(fd, ib, 0, n, 12);
            PACK = { fd: fd, base: 12 + n, ix: JSON.parse(ib.toString('utf8')) };
            return PACK;
        } catch (e) { /* the next place */ }
    }
    PACK = { none: true };
    return PACK;
}
const ready = () => !pack().none;
const cam = () => pack().ix;

/** One packed picture, inflated, the Sub filter undone. q: [offset, length, x, y, w, h]. */
function blob(q, bpp) {
    const P = pack(), b = Buffer.alloc(q[1]);
    if (fs.readSync(P.fd, b, 0, q[1], P.base + q[0]) !== q[1]) throw new Error('garage_drift.bin: cut off');
    const u = new Uint8Array(zlib.inflateSync(b)), rw = q[4] * bpp;
    for (let r = 0; r < u.length; r += rw) for (let i = r + bpp, e = r + rw; i < e; i++) u[i] = (u[i] + u[i - bpp]) & 255;
    return u;
}
function mirror(src, w, h) {
    const a = new Uint32Array(src.buffer, src.byteOffset, w * h), out = new Uint32Array(w * h);
    for (let y = 0, r = 0; y < h; y++, r += w) for (let x = 0; x < w; x++) out[r + x] = a[r + w - 1 - x];
    return new Uint8Array(out.buffer);
}
/** The body in its paint: the grey render's light times the colour, its highlights staying white; the tail lamps lit. */
function body(f, paint) {
    const px = blob(f.b, 4), m = blob(f.m, 1), K = 2.15 / 255, pr = paint[0] * K, pg = paint[1] * K, pb = paint[2] * K;
    for (let j = 0, i = 0; j < m.length; j++, i += 4) {
        const k = m[j];
        if (!k) continue;
        let l = 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2];
        // the planes between the lit edges deeper, as polished paint at night
        if (l < 150) l *= 0.5 + l / 300;
        let hl = (l - 150) / 105;
        hl = hl <= 0 ? 0 : hl * hl;
        const kf = k / 255, add = l * hl * 0.8;
        px[i] += (Math.min(255, l * pr * (1 - hl) + add + l * hl * 0.2) - px[i]) * kf;
        px[i + 1] += (Math.min(255, l * pg * (1 - hl) + add + l * hl * 0.2) - px[i + 1]) * kf;
        px[i + 2] += (Math.min(255, l * pb * (1 - hl) + add + l * hl * 0.2) - px[i + 2]) * kf;
    }
    if (f.t) {
        const t = blob(f.t, 1), q = f.t, b = f.b;
        for (let y = 0; y < q[5]; y++) for (let x = 0; x < q[4]; x++) {
            const v = t[y * q[4] + x], bx = x + q[2] - b[2], by = y + q[3] - b[3];
            if (!v || bx < 0 || by < 0 || bx >= b[4] || by >= b[5]) continue;
            const i = (by * b[4] + bx) * 4;
            px[i] = Math.min(255, px[i] + v * 0.95); px[i + 1] = Math.min(255, px[i + 1] + v * 0.1); px[i + 2] = Math.min(255, px[i + 2] + v * 0.08);
        }
    }
    return px;
}
/** Light as a picture: no cover, only colour added to what is under it. */
function glow(q, rgb) {
    const g = blob(q, 1), out = new Uint8Array(g.length * 4);
    for (let j = 0, i = 0; j < g.length; j++, i += 4) { out[i] = g[j] * rgb[0]; out[i + 1] = g[j] * rgb[1]; out[i + 2] = g[j] * rgb[2]; }
    return out;
}

/* ---------- the pictures the renderer holds: bodies by bytes, the small ones (wheels, lamps) by number ---------- */
const big = new Map(), small = new Map();           // key -> { id, w, h, x, y, n }
let bytes = 0, nextId = BASE, freeIds = [];
function hold(map, key, it, px) {
    it.id = freeIds.length ? freeIds.pop() : nextId++;
    it.n = px.length;
    map.set(key, it);
    REC.setImage(it.id, it.w, it.h, px);
    return it;
}
function use(map, key) { const it = map.get(key); if (it) { map.delete(key); map.set(key, it); } return it; }
function drop(map) { const k = map.keys().next().value, it = map.get(k); map.delete(k); freeIds.push(it.id); return it; }

/** The frame of a yaw in steps: { f, flip }. */
function frameOf(i) {
    const ix = pack().ix, half = ix.frames.length - 1, n = half * 2, j = ((i % n) + n) % n;
    return j <= half ? { f: ix.frames[j], flip: false, j: j } : { f: ix.frames[n - j], flip: true, j: j };
}
const placed = (q, flip) => ({ w: q[4], h: q[5], x: flip ? pack().ix.w - q[2] - q[4] : q[2], y: q[3] });
function bodyFor(i, paint) {
    const F = frameOf(i), key = F.j + '|' + paint.join();
    let it = use(big, key);
    if (it) return it;
    const px = body(F.f, paint);
    it = placed(F.f.b, F.flip);
    while (big.size > 1 && bytes + px.length > BYTES) bytes -= drop(big).n;
    bytes += px.length;
    return hold(big, key, it, F.flip ? mirror(px, it.w, it.h) : px);
}
const hasBody = (i, paint) => big.has(frameOf(i).j + '|' + paint.join());
function smallFor(key, q, flip, make) {
    let it = use(small, key);
    if (it) return it;
    it = placed(q, flip);
    if (small.size >= SMALL) drop(small);
    const px = make();
    return hold(small, key, it, flip ? mirror(px, it.w, it.h) : px);
}

/* ---------- the spokes ---------- */
const RAD = Math.PI / 180, BLURS = [2, 8, 18, 32, 50], GAIN = 2.8, ROLL = 48, SPOTS = 48;
let GAINS = null;
/** For each blur: how much brighter or darker than the blurred wheel, by radius and angle (one spoke wide). */
function gains() {
    if (GAINS) return GAINS;
    const ix = pack().ix.rim, q = ix.p, A = q[4], R = q[5], t = blob(q, 1), wide = 360 / ix.n;
    const tab = BLURS.map((deg) => {
        const half = Math.max(1, Math.round(deg / wide * A / 2)), out = new Float32Array(A * R);
        for (let r = 0; r < R; r++) {
            let mean = 0;
            const lin = (a) => { const v = t[r * A + ((a % A) + A) % A] / 255; return v * v; };
            for (let a = 0; a < A; a++) mean += lin(a) / A;
            for (let a = 0; a < A; a++) {
                let s = 0;
                for (let k = -half; k <= half; k++) s += lin(a + k);
                out[r * A + a] = Math.min(GAIN, Math.pow(s / (2 * half + 1) / Math.max(1e-4, mean), 1 / 2.2));
            }
        }
        return out;
    });
    GAINS = { A: A, R: R, tab: tab };
    return GAINS;
}
const spots = new Map();
/**
 * Where the face of one wheel lies in its axle's picture q: the pixels, and for each its radius and angle on the rim. The same
 * camera as the render, turned round: from the pixel along its ray to the wheel's face. side -1 left, 1 right; steer in degrees.
 */
function spotsOf(key, q, yaw, steer, axleY, side) {
    let it = spots.get(key);
    if (it) { spots.delete(key); spots.set(key, it); return it; }
    const ix = pack().ix, g = gains(), rim = ix.rim, e = ix.elev * RAD, ce = Math.cos(e), se = Math.sin(e), f = ix.pxm * ix.dist, D = ix.dist;
    const cy = Math.cos(yaw * RAD), sy = Math.sin(yaw * RAD), cs = Math.cos(steer * RAD), ss = Math.sin(steer * RAD), hx = side * ix.track;
    // a direction or a point of the world, in the wheel's own directions
    const toWheel = (x, y, at) => { const a = x * cy + y * sy - (at ? hx : 0), b = y * cy - x * sy - (at ? axleY : 0); return [a * cs + b * ss, b * cs - a * ss]; };
    const o = toWheel(0, -D * ce, true), oz = ix.target + D * se - ix.hub;
    it = { n: 0 };
    if (o[0] * side > 0.15) {
        // the hub on the picture, and a box round it
        const X = hx * cy - axleY * sy, Y = hx * sy + axleY * cy, h = ix.hub - ix.target - D * se, d = (Y + D * ce) * ce - h * se, half = Math.ceil(rim.r * 1.25 * f / d);
        const mx = ix.w / 2 + f * X / d - q[2], my = ix.h / 2 - f * ((Y + D * ce) * se + h * ce) / d - q[3];
        const x0 = Math.max(0, Math.floor(mx - half)), x1 = Math.min(q[4], Math.ceil(mx + half)), y0 = Math.max(0, Math.floor(my - half)), y1 = Math.min(q[5], Math.ceil(my + half));
        if (x1 > x0 && y1 > y0) {
            const w = x1 - x0, hh = y1 - y0, px = blob(q, 4), at = new Int32Array(w * hh), ring = new Int32Array(w * hh), ang = new Uint16Array(w * hh), base = new Uint8Array(w * hh * 4);
            let n = 0;
            for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
                const s = (y * q[4] + x) * 4;
                if (!px[s + 3]) continue;
                const a = (x + q[2] + 0.5 - ix.w / 2) / f, b = -(y + q[3] + 0.5 - ix.h / 2) / f, v = toWheel(a, ce + b * se, false), vz = b * ce - se;
                let r = rim.r * 0.6, wy = 0, wz = 0;
                for (let k = 0; k < 3; k++) {
                    const u = Math.min(15.99, r / rim.r * 16), i = u | 0, deep = rim.deep[i] + (rim.deep[i + 1] - rim.deep[i]) * (u - i), t = (side * deep - o[0]) / v[0];
                    wy = o[1] + v[1] * t; wz = oz + vz * t; r = Math.sqrt(wy * wy + wz * wz);
                }
                if (r >= rim.r) continue;
                const turn = Math.atan2(wz, wy) / (2 * Math.PI) * rim.n, c = turn - Math.floor(turn), j = (y - y0) * w + x - x0;
                at[n] = j * 4; ring[n] = Math.min(g.R - 1, (r / rim.r * g.R) | 0) * g.A; ang[n] = Math.min(g.A - 1, (c * g.A) | 0); n++;
                base[j * 4] = px[s]; base[j * 4 + 1] = px[s + 1]; base[j * 4 + 2] = px[s + 2]; base[j * 4 + 3] = px[s + 3];
            }
            it = { n: n, q: [0, 0, q[2] + x0, q[3] + y0, w, hh], at: at, ring: ring, ang: ang, base: base };
        }
    }
    if (spots.size >= SPOTS) spots.delete(spots.keys().next().value);
    spots.set(key, it);
    return it;
}
/** The face of a wheel with its spokes: step of ROLL rolled, blur one of BLURS. */
function spokes(it, step, blur) {
    const g = gains(), tab = g.tab[blur], out = new Uint8Array(it.base), off = Math.round(step / ROLL * g.A);
    for (let i = 0; i < it.n; i++) {
        const j = it.at[i], k = tab[it.ring[i] + (it.ang[i] + off) % g.A], a = out[j + 3];
        out[j] = Math.min(a, out[j] * k); out[j + 1] = Math.min(a, out[j + 1] * k); out[j + 2] = Math.min(a, out[j + 2] * k);
    }
    return out;
}

/** A pack that cannot be read (cut off, broken) is no pack: the page goes on with the other drawing. */
function draw(cv, cx, cy, yaw, o) {
    if (!ready()) return null;
    try { return drawCar(cv, cx, cy, yaw, o); } catch (e) { PACK = { none: true, why: e.message }; return null; }
}
let room = 0;        // how many bodies fit, from the ones made so far
function drawCar(cv, cx, cy, yaw, o) {
    const ix = pack().ix, k = cv.__zk || 1, i = Math.round(yaw / ix.step), F = frameOf(i), paint = o.paint;
    // on whole screen pixels: the renderer draws the picture pixel for pixel
    const zy = cv.__zy || 0, left = Math.round(cx * k - ix.w / 2), top = Math.round(zy + (cy - zy) * k - ix.h / 2);
    const put = (it) => cv.image(it.id, (left + it.x) / k, zy + (top + it.y - zy) / k, it.w / k, it.h / k);
    const made = !hasBody(i, paint), b = bodyFor(i, paint);
    put(b);
    // the mirror image steers the other way
    const st = F.flip ? -(o.steer || 0) : o.steer || 0, n = ix.steers.length;
    let s = 0;
    for (let q = 1; q < n; q++) if (Math.abs(ix.steers[q] - st) < Math.abs(ix.steers[s] - st)) s = q;
    const w = F.f.w[s];
    const half = ix.frames.length - 1, yawF = (F.flip ? 2 * half - F.j : F.j) * ix.step;
    // an axle: its wheels, then the spokes of the one whose face is in sight, rolled forwards (the picture's angle grows with it)
    const axle = (name, q, steer, y, turn) => {
        if (!q) return;
        put(smallFor(name, q, F.flip, () => blob(q, 4)));
        if (!ix.rim || !turn) return;
        const one = 360 / ix.rim.n, step = Math.floor(((turn[0] % one) + one) % one / one * ROLL) % ROLL;
        let b = 0;
        for (let k = 1; k < BLURS.length; k++) if (Math.abs(BLURS[k] - turn[1]) < Math.abs(BLURS[b] - turn[1])) b = k;
        [-1, 1].forEach((side) => {
            const it = spotsOf(name + (side < 0 ? 'l' : 'r'), q, yawF, steer, y, side);
            if (it.n) put(smallFor(name + side + '|' + step + '|' + b, it.q, F.flip, () => spokes(it, step, b)));
        });
    };
    const turn = o.turn || { front: [0, 0], rear: [0, 0] };
    axle('r' + F.j, F.f.r, 0, ix.axles[1], turn.rear);
    axle('w' + F.j + '|' + s, w, ix.steers[s], ix.axles[0], turn.front);
    if (o.brake > 0.3 && F.f.k) put(smallFor('k' + F.j, F.f.k, F.flip, () => glow(F.f.k, [1, 0.16, 0.12])));
    if (!made) {
        room = Math.max(8, Math.floor(BYTES / Math.max(1, bytes / big.size)) - 3);
        // the neighbours ahead, the nearest first, as many as may stay
        const reach = Math.min(AHEAD, Math.floor(room / 2));
        for (let a = 1; a <= reach; a++) {
            const j = !hasBody(i + a, paint) ? i + a : !hasBody(i - a, paint) ? i - a : null;
            if (j === null) continue;
            const it = bodyFor(j, paint), raw = cv.__raw || cv;
            // sent with this frame, not drawn yet
            if (raw.images && raw.images.add) raw.images.add(it.id);
            break;
        }
    }
    return { yaw: i * ix.step };
}

module.exports = { ready, cam, draw, frameOf };
