// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
// The GPU polygon fill (kit/runtime/record.js triangulate()) cuts concave shapes into triangles that cover the shape
// once: a point lying exactly on an edge of an ear blocks it, so block arrows that start at their tip (drift HUD,
// Exhaust) no longer get overlapping triangles (F328).
//   node tests/triangulate.test.js
const assert = require('assert');
const path = require('path');
const { triangulate } = require(path.join(__dirname, '..', 'kit', 'runtime', 'record'));

const area = (P) => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
/**
 * Triangles cover the shape exactly once: all wound like the shape and inside it (their centres), their areas adding
 * up to its own (more is an overlap, less a hole).
 */
function covers(P) {
    const T = triangulate(P), A = area(P);
    let sum = 0;
    for (const t of T) {
        const m = [(t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3];
        if (!within(m, P)) return 'a triangle outside the shape';
    }
    for (const t of T) {
        const a = area(t);
        if (a * A <= 0) return 'a triangle wound the other way';
        sum += Math.abs(a);
    }
    return Math.abs(sum - Math.abs(A)) < 1e-6 * Math.max(1, Math.abs(A)) ? '' : 'area ' + sum + ' against ' + Math.abs(A);
}
/** Is point m inside polygon P (even odd rule)? */
function within(m, P) {
    let c = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
        const a = P[i], b = P[j];
        if ((a[1] > m[1]) !== (b[1] > m[1]) && m[0] < (b[0] - a[0]) * (m[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
}
/** Do segments ab and cd meet (touching counts)? */
function touches(a, b, c, d) {
    const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
    const on = (p, q, r) => Math.min(p[0], q[0]) <= r[0] && r[0] <= Math.max(p[0], q[0]) && Math.min(p[1], q[1]) <= r[1] && r[1] <= Math.max(p[1], q[1]);
    const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
    if (d1 !== d2 && d3 !== d4 && d1 * d2 <= 0 && d3 * d4 <= 0 && (d1 || d2) && (d3 || d4)) return true;
    return (!d1 && on(c, d, a)) || (!d2 && on(c, d, b)) || (!d3 && on(a, b, c)) || (!d4 && on(a, b, d));
}
/** A seven point block arrow pointing up, from its tip: head w wide and h high, shaft s wide and l long. */
function arrow(w, h, s, l) {
    return [[0, 0], [w / 2, h], [s / 2, h], [s / 2, h + l], [-s / 2, h + l], [-s / 2, h], [-w / 2, h]];
}

let failed = 0, n = 0;
function test(name, fn) {
    n++;
    try { fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e && e.message || e)); }
}

test('block arrows from their tip, both ways round, every size', () => {
    const bad = [];
    for (const w of [4, 6, 8, 10]) for (const h of [2, 3, 4, 6]) for (const s of [2, 4]) for (const l of [2, 4, 7]) for (const rev of [false, true]) {
        if (s >= w) continue;
        const P = arrow(w, h, s, l);
        if (rev) P.reverse();
        const why = covers(P);
        if (why) bad.push([w, h, s, l, rev ? 'reversed' : ''].join(' ') + ': ' + why);
    }
    assert.deepStrictEqual(bad, []);
});
test('a vertex on the edge of an ear blocks it', () => {
    // the point (2, 0) lies on the line from (0, 0) to (4, 0): cutting (4, 0) (0, 0) (2, 2) first would overlap
    assert.strictEqual(covers([[0, 0], [2, 0], [2, -2], [4, 0], [2, 2]]), '');
    assert.strictEqual(covers([[0, 0], [2, 2], [4, 0], [2, -2], [2, 0]]), '');
});
test('3000 random simple shapes on a whole pixel grid', () => {
    let seed = 96;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const bad = [];
    for (let k = 0; k < 3000; k++) {
        // a star shaped polygon: points round a centre in angle order, radii at random, rounded to the grid
        const m = 4 + Math.floor(rnd() * 9), P = [];
        for (let i = 0; i < m; i++) {
            const t = (i + rnd() * 0.8) / m * 2 * Math.PI, r = 2 + rnd() * 10;
            const q = [Math.round(r * Math.cos(t)), Math.round(r * Math.sin(t))], z = P[P.length - 1];
            if (!z || z[0] !== q[0] || z[1] !== q[1]) P.push(q);
        }
        if (P.length < 3 || Math.abs(area(P)) < 1) continue;
        let simple = true;      // rounding may make it touch itself: such a shape is no test of the fill
        for (let i = 0; i < P.length && simple; i++) for (let j = i + 2; j < P.length; j++) {
            if (i === 0 && j === P.length - 1) continue;
            if (touches(P[i], P[(i + 1) % P.length], P[j], P[(j + 1) % P.length])) { simple = false; break; }
        }
        if (P.some((p, i) => P.findIndex((q) => q[0] === p[0] && q[1] === p[1]) !== i)) simple = false;
        if (!simple) continue;
        const why = covers(P);
        if (why) bad.push(JSON.stringify(P) + ': ' + why);
    }
    assert.deepStrictEqual(bad.slice(0, 3), []);
});
test('convex shapes, straight runs and closed lists as before', () => {
    assert.strictEqual(triangulate([[0, 0], [4, 0], [4, 4], [0, 4]]).length, 2);
    assert.strictEqual(covers([[0, 0], [2, 0], [4, 0], [4, 4], [0, 4], [0, 0]].slice(0, 5)), '');
    assert.strictEqual(covers([[0, 0], [10, 0], [10, 10], [5, 3], [0, 10]]), '');
});

console.log(n + ' tests, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
