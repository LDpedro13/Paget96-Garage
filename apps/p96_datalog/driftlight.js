// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
/**
 * Light for the Drift page: the renderer has no blur, so a glow is a small picture made once per colour and strength, drawn at
 * any size, and the page behind the scene goes dark towards its edges with a pool of the accent's light under the car.
 *
 *   L.glow(cv, x, y, rx, ry, colour, k)     a soft light round x, y (k 0..1: how strong)
 *   L.deep(colour)                         the colour deeper, for light spread over the ground
 *   L.stage(cv, x, y)                       over the page's background, before anything else; x, y: where the car stands
 */
function lib() { try { return require('./garage_ui'); } catch (e) { return require('../../lib/ui'); } }
const REC = (function () { try { return require('./kit/record'); } catch (e) { return require('../../kit/runtime/record'); } })();
const UI = lib(), C = UI.C;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const isLight = () => UI.look.theme === 'light';

const BASE = 0x6a20e000, N = 128, LEVELS = 10, KEEP = 48, STAGE = BASE + 0x800;
const held = new Map();         // colour, strength -> id, the one used longest ago first
let next = BASE, shape = null;
/** Noise of half a step either way, so a slow fall shows no rings. */
function grain() { let s = 77; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

function falloff() {
    if (shape) return shape;
    shape = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const d = Math.hypot((x + 0.5) / N * 2 - 1, (y + 0.5) / N * 2 - 1), e = clamp(1 - d, 0, 1);
        shape[y * N + x] = e * e * (0.45 + 0.55 * e);
    }
    return shape;
}
function glow(cv, x, y, rx, ry, colour, k) {
    const lv = Math.round(clamp(k, 0, 1) * LEVELS);
    if (!lv) return;
    // colours in steps of 16: an angle that moves does not make a new picture every frame
    const c = UI.withAlpha(colour, 1).slice(0, 3).map((v) => Math.min(255, Math.round(v / 16) * 16)), light = isLight(), key = c.join() + '|' + lv + (light ? 'l' : '');
    let id = held.get(key);
    if (id !== undefined) held.delete(key);
    else {
        if (held.size >= KEEP) { const old = held.keys().next().value; id = held.get(old); held.delete(old); } else id = next++;
        const f = falloff(), px = new Uint8Array(N * N * 4), rnd = grain(), s = lv / LEVELS;
        for (let i = 0, o = 0; i < f.length; i++, o += 4) {
            const q = f[i] * s;
            if (q <= 0) continue;
            const g = rnd();
            px[o] = Math.min(255, c[0] * q + g); px[o + 1] = Math.min(255, c[1] * q + g); px[o + 2] = Math.min(255, c[2] * q + g);
            // on the dark page light only adds; on the light one it has to cover, or nothing would show
            if (light) px[o + 3] = Math.max(px[o], px[o + 1], px[o + 2], Math.min(255, 255 * q));
        }
        REC.setImage(id, N, N, px);
    }
    held.set(key, id);
    cv.image(id, x - rx, y - ry, 2 * rx, 2 * ry);
}

/** The accent deeper: a pale colour spread thin over the ground would look grey. */
function deep(colour) { const c = UI.withAlpha(colour, 1).slice(0, 3), lo = Math.min.apply(null, c) * 0.75; return c.map((v) => Math.round(clamp((v - lo) * 1.25, 0, 255))); }

let made = '';
function stage(cv, x, y) {
    const at = UI.look.bgAt;
    if (!at) return;
    const x0 = at[1], w = at[3], h = at[4], pw = 512, ph = Math.max(64, Math.round(512 * h / w)), light = isLight(), a = deep(C.accent);
    const key = [w, h, Math.round(x), Math.round(y), light, a.join()].join('|');
    if (made !== key) {
        made = key;
        const px = new Uint8Array(pw * ph * 4), rnd = grain(), mx = (x - x0) / w, my = (y + 40) / h, ar = h / w;
        for (let j = 0, o = 0; j < ph; j++) for (let i = 0; i < pw; i++, o += 4) {
            const dx = (i + 0.5) / pw - mx, dy = ((j + 0.5) / ph - my) * ar, g = rnd();
            // the pool lies on the ground: wide and flat
            const p = clamp(1 - Math.hypot(dx / 0.34, dy / 0.17), 0, 1), pool = p * p * (3 - 2 * p);
            const far = clamp(Math.hypot(dx / 0.62, dy / 0.34), 0, 1), dark = light ? 0.10 * far : 0.50 + 0.34 * far - 0.16 * pool;
            const k = (light ? 0.10 : 0.24) * pool, al = clamp(light ? dark + k : dark, 0, 1);
            px[o] = Math.min(255, a[0] * k + g); px[o + 1] = Math.min(255, a[1] * k + g); px[o + 2] = Math.min(255, a[2] * k + g);
            px[o + 3] = Math.min(255, al * 255 + g);
            if (light) for (let q = 0; q < 3; q++) px[o + q] = Math.min(px[o + 3], px[o + q]);
        }
        REC.setImage(STAGE, pw, ph, px);
    }
    cv.image(STAGE, x0, at[2], w, h);
}

module.exports = { glow, stage, deep };
