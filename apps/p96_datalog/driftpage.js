// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
/**
 * The Drift page (slide.js's numbers), the Cockpit tiles made of them (wheel speeds, slip angle, power) and the start
 * lights of the Runs page (startlights.js). Our own drawings, in the lines and the accent every Garage picture has.
 *
 *   pageDrift(cv, m, { U, info, when })      U: the units, info: INFO, when(ms): a time as text
 *   lightsCard(cv, m, x, y, w, h, o)         the five lights with what to do, the response after the start
 *   slipCar(cv, cx, cy, k, angle, steer)     a car from above turned by angle (degrees, + nose left), front wheels too
 */
function lib() { try { return require('./garage_ui'); } catch (e) { return require('../../lib/ui'); } }
function car3d() { try { return require('./garage_car3d'); } catch (e) { return require('../../lib/car3d'); } }
const UI = lib(), C = UI.C, RAD = Math.PI / 180;
const S = require('./slide');
const SL = require('./startlights');
const isNum = (x) => typeof x === 'number' && isFinite(x);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const light = () => UI.mix(C.accent, '#ffffff', 0.45);

/** Half of a car's outline from above, nose up, 100 long. */
const HALF = [[0, -50], [10, -49.5], [17, -46], [20, -38], [20.5, -22], [20, 0], [20.5, 24], [20, 40], [17, 48], [8, 50], [0, 50]];
const SMOOTH = (function () {
    // the whole outline once, rounded between its points (Catmull-Rom)
    const p = HALF.concat(HALF.slice(1, -1).reverse().map((q) => [-q[0], q[1]])), n = p.length, out = [];
    for (let i = 0; i < n; i++) {
        const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n], d = p[(i + 2) % n];
        for (let j = 0; j < 4; j++) {
            const u = j / 4, u2 = u * u, u3 = u2 * u;
            out.push([0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u3)));
        }
    }
    return out;
})();
const GLASS = [[[-15, -20], [0, -23], [15, -20], [12.5, -8], [-12.5, -8]], [[-12.5, 24], [12.5, 24], [15, 36], [0, 38.5], [-15, 36]]];
function slipCar(cv, cx, cy, k, angle, steer, marks) {
    // the 3D car every Garage app has, from above; the drawn one below only where its pictures are missing
    if (car3d().turnedCar(cv, cx, cy, 100 * k, angle, steer, marks || undefined)) return;
    const rot = (p, a, ox, oy) => { const s = Math.sin(a), c = Math.cos(a); return [ox + p[0] * c - p[1] * s, oy + p[0] * s + p[1] * c]; };
    const a = -(angle || 0) * RAD, at = (p) => rot([p[0] * k, p[1] * k], a, cx, cy);
    const lw = Math.max(2, k * 1.3), l1 = light();
    const wheel = (x, y, turn, col) => {
        const c = at([x, y]), pts = [[-3.4, -7.5], [3.4, -7.5], [3.4, 7.5], [-3.4, 7.5]].map((p) => rot([p[0] * k, p[1] * k], a - turn * RAD, c[0], c[1]));
        cv.fill(pts, col);
    };
    const st = clamp(steer || 0, -40, 40), rear = marks && marks.rear ? marks.rear : l1, front = marks && marks.front ? marks.front : l1;
    wheel(-20, -30, st, front); wheel(20, -30, st, front); wheel(-20, 30, 0, rear); wheel(20, 30, 0, rear);
    const body = SMOOTH.map(at);
    cv.fill(body, UI.mix(C.accent, '#06182c', 0.78));
    cv.stroke(body.concat([body[0]]), lw, l1);
    GLASS.forEach((g) => cv.stroke(g.concat([g[0]]).map(at), lw * 0.7, UI.withAlpha(l1, 0.7)));
}
/** The colour an angle has: the accent, amber from 30, red from 60 degrees. */
const angleCol = (a) => (a >= 60 ? C.red : a >= 30 ? C.amber : C.accent);

/** The scale over the car: 0 up, 60 degrees either side, filled from 0 to the angle. + (nose left) goes left. */
const TOP = 60, SPREAD = 78;
function angleArc(cv, cx, cy, r, angle, best) {
    const pos = (d) => -clamp(d / TOP, -1, 1) * SPREAD, th = 10;
    cv.arc(cx, cy, r - th / 2, r + th / 2, -SPREAD, SPREAD, C.track, { round: true });
    const p = pos(angle || 0), col = angleCol(Math.abs(angle || 0));
    if (Math.abs(p) > 0.8) cv.arc(cx, cy, r - th / 2, r + th / 2, Math.min(0, p), Math.max(0, p), col, { round: true });
    [-60, -40, -20, 0, 20, 40, 60].forEach((d) => {
        const q = pos(d) * RAD, sx = Math.sin(q), sy = -Math.cos(q);
        cv.line(cx + sx * (r + 9), cy + sy * (r + 9), cx + sx * (r + 16), cy + sy * (r + 16), 2, C.dim);
        cv.text(String(Math.abs(d)), cx + sx * (r + 29), cy + sy * (r + 29) + 5, 14, C.soft, { align: 'center', literal: true });
    });
    if (isNum(best) && best > 0) [-1, 1].forEach((s) => { const q = pos(s * best) * RAD; cv.line(cx + Math.sin(q) * (r - 10), cy - Math.cos(q) * (r - 10), cx + Math.sin(q) * (r + 8), cy - Math.cos(q) * (r + 8), 3, C.text); });
}

function pageDrift(cv, m, o) {
    const T = UI.CONTENT_TOP, L = UI.MARGIN, R = UI.W - UI.MARGIN, H = UI.hh(), U = o.U, v = m.v, s = m.slide(), now = s.now, info = o.info;
    const lw = UI.pw(560), x = L + lw + 14, w = R - x, best = s.best;
    // left: the car as it stands on its way, the way is up
    UI.card(cv, L, T, lw, H, 'Angle', { info: info.slip });
    const cx = L + lw / 2, r = Math.min(lw * 0.36, (H - 118) * 0.62), cy = T + 78 + r;
    const ang = now ? UI.glide('dlslip', now.angle) : 0, road = isNum(v.steer) ? v.steer / 15.5 : 0;
    angleArc(cv, cx, cy, r, ang, best ? best.peak : null);
    cv.line(cx, cy - r + 14, cx, cy - r * 0.62, 2.5, UI.withAlpha(C.text, 0.55));
    cv.stroke([[cx - 7, cy - r + 24], [cx, cy - r + 14], [cx + 7, cy - r + 24]], 2.5, UI.withAlpha(C.text, 0.55));
    slipCar(cv, cx, cy + r * 0.06, r * 0.0118, ang, road, now ? { rear: angleCol(now.rear * 2), front: angleCol(now.front * 2) } : null);
    const a = Math.abs(ang), by = T + H - 24;
    if (!s.ready) {
        UI.wrap(cv, 'Drive a few normal corners first: Datalog learns which way this car counts its sensors.', 16, lw - 44).slice(0, 2)
            .forEach((ln, i) => cv.text(ln, cx, by - 18 + i * 21, 16, C.amber, { align: 'center', literal: true }));
    } else {
        const tx = now ? a.toFixed(0) : '--', nw = cv.textWidth(tx, 50, { font: 'num', literal: true });
        cv.text(tx, L + 22, by, 50, now ? (a >= S.ON_DEG ? angleCol(a) : C.text) : C.dim, { font: 'num', literal: true });
        cv.text('°', L + 24 + nw, by - 12, 26, C.dim, { literal: true });
        cv.text(!now ? 'no signal' : a < 3 ? 'straight' : ang > 0 ? 'nose left' : 'nose right', L + lw - 22, by - 4, 18, C.soft, { align: 'right', literal: true });
    }
    // right, above: what the car does
    const h1 = 112, gap = 12, cells = [['Counter-steer', now ? now.counter : null, 0, '°', info.slipTyres], ['Front tyres slip', now ? now.front : null, 0, '°', info.slipTyres],
        ['Rear tyres slip', now ? now.rear : null, 0, '°', info.slipTyres], ['Speed', U.speed(v.speed), 0, U.speedU, info.slides]], cw = (w - 3 * gap) / 4;
    cells.forEach((c, i) => {
        const bx = x + i * (cw + gap), g = isNum(c[1]) ? UI.glide('dldr|' + i, c[1]) : null;
        UI.tileFace(cv, bx, T, cw, h1);
        UI.fitText(cv, c[0], bx + 14, T + 28, 16, C.sub, { font: 'label', literal: true }, cw - 24);
        const t = isNum(g) ? Math.abs(g).toFixed(c[2]) : '--', nw = cv.textWidth(t, 38, { font: 'bold', literal: true });
        cv.text(t, bx + 14, T + 78, 38, C.strong, { font: 'bold', literal: true });
        cv.text(c[3], bx + 18 + nw, T + 78, 17, C.soft, { literal: true });
        if (cv.target && c[4]) cv.target(bx, T, cw, h1, () => UI.openInfo(c[4]), 'dldr|' + i, 6);
    });
    // right, below: the slide going on, the last ones and the best
    const ty = T + h1 + gap, th = H - h1 - gap, live = s.live, rows = s.list.slice().reverse();
    UI.card(cv, x, ty, w, th, live ? 'Sliding now' : 'Slides and their points', { info: info.slides });
    const cols = [20, 0.25, 0.4, 0.55, 0.72].map((c, i) => x + (i ? Math.round(c * w) : c)), top = ty + 66, pitch = 36, n = Math.max(1, Math.floor((th - 84) / pitch));
    const row = (q, y, name, col, mark) => {
        if (mark) UI.listBand(cv, x + 12, y - 25, w - 24, 34);
        const cell = (t, i, c, f) => UI.fitText(cv, t, cols[i], y, 18, c || col, { font: f || 'label', literal: true }, (i < 4 ? cols[i + 1] : x + w - 90) - cols[i] - 8);
        cell(name, 0); cell(Math.round(q.peak) + '° ' + (q.left ? 'left' : 'right'), 1, null, 'bold'); cell(q.secs.toFixed(1) + ' s', 2);
        cell(U.imp ? Math.round(q.metres * 3.28084) + ' ft' : Math.round(q.metres) + ' m', 3);
        cell(q.spin ? 'spin' : q.links ? q.links + (q.links === 1 ? ' change of side' : ' changes of side') : 'one side', 4, q.spin ? C.red : C.soft);
        cv.text(String(Math.round(q.points)), x + w - 22, y, 21, q === best ? C.green : col, { font: 'bold', align: 'right', literal: true });
    };
    if (!live && !rows.length) {
        UI.wrap(cv, 'No slide yet. One counts from ' + S.ON_DEG + '° at ' + Math.round(U.speed(S.MIN_KMH)) + ' ' + U.speedU + ' or more. Only on a closed course, never on the road.', 17, w - 44)
            .forEach((ln, i) => cv.text(ln, x + 20, top + 6 + i * 24, 17, C.dim, { literal: true }));
        return;
    }
    const list = [];
    if (live) list.push([live, 'now', C.amber, true]);
    if (best) list.push([best, 'best', C.text, !live]);
    rows.forEach((q) => { if (q !== best) list.push([q, o.when(q.at), C.text, false]); });
    list.slice(0, n).forEach((q, i) => row(q[0], top + 6 + i * pitch, q[1], q[2], q[3]));
}

/* ---------- Cockpit tiles ---------- */

/** The slip angle as a tile: the car on its way, the angle, a bar from the middle. */
function slipTile(cv, m, x, y, w, h) {
    const s = m.slide(), now = s.now, ang = now ? UI.glide('dlckslip', now.angle) : 0, cx = x + w / 2, a = Math.abs(ang);
    UI.tileFace(cv, x, y, w, h);
    const k = Math.min(w * 0.34, h * 0.36, 74) * 0.0125;
    cv.line(cx, y + h * 0.31 - 56 * k, cx, y + h * 0.31 + 56 * k, 1.5, UI.withAlpha(C.accent, 0.4));
    slipCar(cv, cx, y + h * 0.31, k, ang, isNum(m.v.steer) ? m.v.steer / 15.5 : 0);
    const vs = Math.round(Math.min(34, h * 0.2)), vy = Math.min(y + h * 0.76, y + h - 40), tx = now ? a.toFixed(0) + '°' : '--';
    cv.text(tx, cx, vy, vs, a >= S.ON_DEG ? angleCol(a) : C.strong, { font: 'bold', align: 'center', literal: true });
    const bw = w * 0.7, bx = cx - bw / 2, bb = y + h - 32, f = clamp(-ang / TOP, -1, 1) * bw / 2;
    cv.roundRect(bx, bb, bw, 5, 2.5, C.track);
    if (Math.abs(f) > 2) cv.roundRect(Math.min(cx, cx + f), bb, Math.abs(f), 5, 2.5, angleCol(a));
    cv.roundRect(cx - 1, bb - 4, 2, 13, 1, C.soft);
    cv.text(!m.has('slip') ? 'slip angle, not on this car' : !s.ready ? 'slip angle, drive a few corners' : 'slip angle', cx, y + h - 10, 14, C.dim, { font: 'label', align: 'center', literal: true });
}
/** Power as a dial: an open ring filled to the most this engine makes (or has shown), the number in it. */
function powerTile(cv, m, x, y, w, h, max) {
    const p = m.has('power') && isNum(m.v.power) ? UI.glide('dlckpw', m.v.power) : null, cx = x + w / 2, r = Math.min(w * 0.36, h * 0.37), cy = y + h * 0.46, a0 = -130, a1 = 130;
    UI.tileFace(cv, x, y, w, h);
    cv.arc(cx, cy, r - 7, r, a0, a1, C.track, { round: true });
    if (isNum(p) && p > 0.5) cv.arc(cx, cy, r - 7, r, a0, a0 + (a1 - a0) * clamp(p / max, 0.01, 1), C.accent, { round: true });
    cv.text(isNum(p) ? String(Math.round(p * 1.35962)) : '--', cx, cy + 10, Math.round(Math.min(34, r * 0.6)), C.strong, { font: 'bold', align: 'center', literal: true });
    cv.text('hp', cx, cy + 28, 15, C.soft, { font: 'label', align: 'center', literal: true });
    cv.text(isNum(p) ? Math.round(p) + ' kW' : '', cx, cy + r * 0.92, 16, C.strong, { font: 'bold', align: 'center', literal: true });
    cv.text(m.has('power') ? 'power at the engine' : 'power, not on this car', cx, y + h - 10, 14, C.dim, { font: 'label', align: 'center', literal: true });
}

/* ---------- start lights ---------- */

// the lamps' own colours, not the theme's softer red and green
const RED = '#e8322c', GREEN = '#25c765';
const LIGHT_WORDS = { count: 'Wait for green', hold: 'Wait for green', go: 'GO', early: 'Too early', missed: 'The lights went out' };
function lightsCard(cv, m, x, y, w, h, o) {
    const l = m.lights, now = Date.now();
    if (l.phase === 'go') l.drawn(now);
    UI.card(cv, x, y, w, h, 'Start lights', { info: o.info });
    const r = Math.min(48, w / 14, h * 0.13), step = r * 2.6, cx = x + w / 2, ly = y + 64 + r;
    for (let i = 0; i < SL.N; i++) {
        const lx = cx + (i - (SL.N - 1) / 2) * step, red = (l.phase === 'count' || l.phase === 'hold') && i < l.lit, green = l.phase === 'go' || l.phase === 'done';
        const col = red || l.phase === 'early' ? RED : green ? GREEN : null;
        if (col) for (let k = 3; k >= 1; k--) cv.circle(lx, ly, r + k * 5, UI.withAlpha(col, 0.07));
        cv.circle(lx, ly, r, col || UI.withAlpha(C.text, 0.07));
        cv.arc(lx, ly, r - 1.5, r + 1.5, 0, 360, col ? UI.mix(col, '#ffffff', 0.4) : C.line);
    }
    const ty = ly + r + 74, res = l.result, mid = (t, yy, s, c, f) => cv.text(t, cx, yy, s, c, { font: f || 'label', align: 'center', literal: true });
    if (l.phase === 'done' && res) {
        mid(Math.round(res.total * 1000) + ' ms', ty, 58, C.text, 'num');
        mid(res.you === null ? 'from green until the car moved' : 'you ' + Math.round(res.you * 1000) + ' ms, the car ' + Math.round(res.car * 1000) + ' ms', ty + 34, 18, C.soft);
    } else {
        mid(LIGHT_WORDS[l.phase] || '', ty, l.phase === 'go' ? 58 : 34, l.phase === 'go' ? C.green : l.phase === 'early' ? C.red : C.text, 'bold');
        if (l.phase === 'early' && res) mid(Math.round(res.early * 1000) + ' ms before green', ty + 34, 18, C.soft);
        else if (l.phase === 'missed') mid('No start within 8 s.', ty + 34, 18, C.soft);
    }
    const by = y + h - 60, ready = m.log().state === 'ready';
    if (l.busy) { UI.button(cv, x + 20, by, 'Cancel', () => l.cancel(), { key: 'dllcancel' }); return; }
    const bw = UI.button(cv, x + 20, by, 'Again', () => l.arm(Date.now()), { key: 'dllagain', filled: true, disabled: !ready });
    UI.button(cv, x + 34 + bw, by, 'Close', () => l.cancel(), { key: 'dllclose' });
}

/* ---------- pictures for the info popups and How to use ---------- */

function slipArt(cv, x, y, w, h, t) {
    const a = 34 * Math.sin(t * 0.9), cx = x + w / 2, r = Math.min(w * 0.34, h * 0.42), cy = y + 60 + r;
    angleArc(cv, cx, cy, r, a);
    cv.line(cx, cy - r + 14, cx, cy - r * 0.62, 2.5, C.text);
    cv.stroke([[cx - 7, cy - r + 24], [cx, cy - r + 14], [cx + 7, cy - r + 24]], 2.5, C.text);
    slipCar(cv, cx, cy + r * 0.06, r * 0.0118, a, -a * 0.8, { rear: angleCol(Math.abs(a) * 1.6) });
    cv.text(Math.abs(a).toFixed(0) + '° ' + (a > 0 ? 'nose left' : 'nose right'), cx, y + h - 26, 22, C.text, { font: 'bold', align: 'center', literal: true });
}
function lightsArt(cv, x, y, w, h, t) {
    const p = t % 6.5, green = p > 4.4, lit = Math.max(0, Math.min(SL.N, Math.floor(p / 0.65))), r = Math.min(30, w / 14), cx = x + w / 2, cy = y + h * 0.36;
    for (let i = 0; i < SL.N; i++) {
        const lx = cx + (i - 2) * r * 2.6, col = green ? GREEN : i < lit ? RED : null;
        cv.circle(lx, cy, r, col || UI.withAlpha(C.text, 0.08));
        cv.arc(lx, cy, r - 1.5, r + 1.5, 0, 360, col ? UI.mix(col, '#ffffff', 0.4) : C.line);
    }
    const ms = Math.min(412, Math.max(0, (p - 4.4) * 1000));
    cv.text(green ? Math.round(ms) + ' ms' : 'wait', cx, y + h * 0.68, 46, green ? C.text : C.dim, { font: 'num', align: 'center', literal: true });
}

module.exports = { pageDrift, lightsCard, slipCar, slipTile, powerTile, slipArt, lightsArt, angleCol };
