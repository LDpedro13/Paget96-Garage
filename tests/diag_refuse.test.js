// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
// A request the transport rejects or fails ends at once with no answer instead of waiting out its whole
// timeout (kit/runtime/diag.js physical()); a rejection from before the transport took the request is not its own.
// The read only link paces on a steady clock, so a wall clock set back never stalls it (readonly-diag.js).
//   node tests/diag_refuse.test.js
const assert = require('assert');
const path = require('path');
const { Diag } = require(path.join(__dirname, '..', 'kit', 'runtime', 'diag'));

const quiet = { info() {}, warn() {} };
/** A pretend head unit: answer(q) gives the event the transport sends after a request, or null for silence. */
function pretend(answer, early) {
    const s = { listeners: [],
        watch: () => Promise.resolve(), proxy: () => Promise.resolve({}),
        onAvailable(p, fn) { fn(true); return Promise.resolve(); },
        on(p, name, fn) { s.listeners.push(fn); return Promise.resolve(); },
        emit(v) { s.listeners.forEach((fn) => fn(v)); },
        call(p, name, q) {
            if (early) s.emit(early);                   // arrives while the transport has not taken the request yet
            const v = answer(q);
            if (v) setTimeout(() => s.emit(v), 5);
            return Promise.resolve('NO_ERROR');
        } };
    return s;
}
const reject = { udsResponse: [0, 0, 0x7F, 0, 0x22, 0, 0, 0, 0], errorCode: 'NO_ERROR' };
const failed = { errorCode: 'TASU_TIMEOUT' };
const answer = (q) => ({ udsResponse: [0, 0, 0, 0, 0, 0, q.targetAddress, 0, 0, q.serviceID + 0x40].concat(Array.from(q.udsData), [1, 2]), errorCode: 'NO_ERROR' });
async function link(s) { const d = new Diag(s, quiet); await d.init(); d.quiet = true; d.sleep.now = () => Date.now() + 1e9; return d; }
async function timed(p) { const t = Date.now(); const v = await p; return { v: v, ms: Date.now() - t }; }

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('a rejection ends the request at once with no answer', async () => {
    const d = await link(pretend(() => reject));
    const r = await timed(d.physical(0x12, 0x22, [0x58, 0x53], 3000));
    assert.strictEqual(r.v, null);
    assert.ok(r.ms < 1000, 'waited ' + r.ms + ' ms');
    assert.strictEqual(d.listenerCount('tasReject') + d.listenerCount('tasError') + d.listenerCount('frame'), 0);
});
test('a transport error ends the request at once with no answer', async () => {
    const d = await link(pretend(() => failed));
    const r = await timed(d.physical(0x12, 0x22, [0x58, 0x53], 3000, null, { hardTimeoutMs: 5000 }));
    assert.strictEqual(r.v, null);
    assert.ok(r.ms < 1000, 'waited ' + r.ms + ' ms');
});
test('a rejection before the transport took the request is not its own', async () => {
    const d = await link(pretend(answer, reject));
    const r = await d.physical(0x12, 0x22, [0x58, 0x53], 3000);
    assert.deepStrictEqual(r, [0x62, 0x58, 0x53, 1, 2]);
});
test('an answer still comes as before, and silence still waits its timeout', async () => {
    const d = await link(pretend(answer));
    assert.deepStrictEqual(await d.physical(0x12, 0x22, [0x58, 0x53], 3000), [0x62, 0x58, 0x53, 1, 2]);
    const q = await link(pretend(() => null));
    const r = await timed(q.physical(0x12, 0x22, [0x58, 0x53], 300));
    assert.strictEqual(r.v, null);
    assert.ok(r.ms >= 250, 'ended after ' + r.ms + ' ms');
});

test('a wall clock set back an hour does not stall the read only link (F306)', async () => {
    const { ReadOnlyDiag } = require(path.join(__dirname, '..', 'kit', 'runtime', 'readonly-diag'));
    const ro = new ReadOnlyDiag(pretend(answer), quiet);
    await ro.init();
    assert.ok(await ro.read(0x12, 0x5853, 500));
    const real = Date.now, back = real() - 3600e3;
    Date.now = () => back;                       // a time step from the car or GPS
    try {
        const r = await Promise.race([ro.read(0x12, 0x5853, 500), new Promise((res) => setTimeout(() => res('stalled'), 1500))]);
        assert.notStrictEqual(r, 'stalled');
        assert.ok(r && r[0] === 0x62);
    } finally { Date.now = real; }
});

(async function () {
    let n = 0;
    for (const q of tests) {
        try { await q[1](); console.log('ok   ' + q[0]); } catch (e) { n++; console.log('FAIL ' + q[0] + '\n     ' + (e && e.stack || e)); }
    }
    console.log(tests.length + ' tests, ' + n + ' failed');
    process.exit(n ? 1 : 0);
})();
