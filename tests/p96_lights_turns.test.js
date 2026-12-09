// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
// One request to the car at a time for the whole of Lights (apps/p96_lights/turns.js), the paint read of the library
// included: lib/ui.js reads the car's paint code a few seconds after the start through a link of its own, and that read
// went out while Lights was asking the body controller, so the head unit turned one of them away (F192: the smoke test saw
// 22 D542 refused while 22 3F06 was under way).
//   node tests/p96_lights_turns.test.js
const assert = require('assert');
const path = require('path');
const RT = path.join(__dirname, '..', 'kit', 'runtime');
const { Diag } = require(path.join(RT, 'diag'));
const { ReadOnlyDiag } = require(path.join(RT, 'readonly-diag'));
const { turns, allInTurn } = require('../apps/p96_lights/turns');

const REQ_MS = 30;                        // a request's time on the link
const sent = [], refused = [], frames = [];
let busy = false;
const hx = (n) => (n < 16 ? '0' : '') + n.toString(16).toUpperCase();
const answer = (ecu, r) => frames.forEach((h) => h({ udsResponse: Buffer.from([0, 0, 0, 0, 0, 0, ecu, 0, 0].concat(r)) }));
const signals = {
    watch() { return Promise.resolve({ available: true }); },
    proxy() { return Promise.resolve({ fake: true }); },
    on(p, name, fn) { frames.push(fn); return Promise.resolve(); },
    onAvailable(p, fn) { fn(true); return Promise.resolve(); },
    call(p, method, req) {
        const d = Array.prototype.slice.call(req.udsData), what = hx(req.targetAddress) + ' ' + hx(req.serviceID) + ' ' + d.map(hx).join(' ');
        // the head unit's transport: a second request while the first is under way is turned away
        if (busy) { refused.push(what); return Promise.resolve('APP_REQUEST_TEMPORARILY_NOT_ACCEPTED'); }
        busy = true; sent.push(what);
        setTimeout(() => { busy = false; answer(req.targetAddress, [0x62].concat(d.slice(0, 2), [1, 2, 3, 4])); }, REQ_MS);
        return Promise.resolve('NO_ERROR');
    },
};
const log = { info() {}, warn() {}, error() {} };

(async () => {
    allInTurn(Diag);
    allInTurn(Diag);                                     // twice is the same as once
    // Lights' own link, as main.js makes it
    const lights = turns(await new Diag(signals, log).init());
    // the library's paint read, as lib/ui.js makes it: a link of its own
    const paint = await new ReadOnlyDiag(signals, log).init();

    // Lights looks for its lamps (22 D542, again on a refusal) while the paint read asks gateway and body controller
    const fn = [];
    for (let i = 0; i < 4; i++) fn.push(lights.physical(0x40, 0x22, [0xD5, 0x42], 1500, null, { retryBaseMs: 20, maxRetries: 0 }));
    const order = [paint.read(0x10, 0x3F06, 3000), paint.read(0x40, 0x3F06, 3000), paint.read(0x40, 0x3F1C, 3000)];
    const r = await Promise.all(fn.concat(order));
    assert.deepStrictEqual(refused, [], 'no request of Lights turned away by another of its own');
    assert.ok(r.every((x) => x && x[0] === 0x62), 'every read answered');
    console.log('ok   Lights and the paint read take turns (' + sent.length + ' sent, none turned away)');

    // a functional request waits its turn too, and a failed request lets the next one go
    busy = false; refused.length = 0;
    const scan = lights.functional(0x22, [0xF1, 0x50], { idleMs: 60, maxMs: 400 });
    const after = paint.read(0x40, 0x3F06, 3000);
    const failing = lights.physical(0x40, 0x22, [0xD5, 0x42], 50).then(() => 'answered', () => 'failed');
    await Promise.all([scan, after, failing]);
    assert.deepStrictEqual(refused, [], 'a scan and the reads after it do not meet');
    console.log('ok   a scan waits its turn and the next read goes after it');

    // an instance wrapped by turns() is not put in the queue twice (that would wait for itself for ever)
    const late = turns(await new Diag(signals, log).init());
    const t0 = Date.now();
    const one = await late.physical(0x40, 0x22, [0xD5, 0x42], 1500);
    assert.ok(one && one[0] === 0x62 && Date.now() - t0 < 1000, 'answered at once');
    console.log('ok   turns() on a link already in turn does not wait for itself');
    process.exit(0);
})().catch((e) => { console.log('FAIL ' + (e.stack || e)); process.exit(1); });
