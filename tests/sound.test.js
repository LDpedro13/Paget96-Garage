// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
// The warning chime (lib/sound.js, I98): joins the overlay source to the speakers, plays, leaves; never a volume (F258).
const test = require('node:test');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Sound, chimeWav, SIGNALS } = require(path.join(__dirname, '..', 'lib', 'sound'));

function car(o) {
    o = o || {};
    const calls = [], joins = {};
    let n = 40;
    const signals = {
        proxy: async (iface, inst) => ({ iface, inst }),
        call: async (p, method, args) => {
            calls.push(method);
            if (/[Vv]olume/.test(method)) throw new Error('a volume was set');
            if (method === 'getListMainConnections') return { listConnections: Object.keys(joins).map((k) => ({ mainConnectionID: +k, sourceID: 1048, sinkID: 1024, connectionState: 2 })) };
            if (method === 'connect') { if (o.refuse) throw new Error('refused'); n++; joins[n] = true; return { mainConnectionID: n }; }
            if (method === 'disconnect') { delete joins[args.mainConnectionID]; return {}; }
            if (method === 'playFile') { assert.ok(fs.existsSync(args.path)); return {}; }
            return {};
        },
    };
    return { signals, calls, joins };
}
const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'p96snd-'));

test('a chime: join, play, leave; the join is closed after it', async () => {
    const c = car(), s = new Sound({ signals: c.signals, dir: dir(), tmp: dir() });
    assert.strictEqual(await s.start(), true);
    assert.strictEqual(await s.chime(), true);
    assert.deepStrictEqual(c.calls, ['getListMainConnections', 'connect', 'getListMainConnections', 'playFile', 'disconnect']);
    assert.deepStrictEqual(Object.keys(c.joins), [], 'nothing left joined');
});
test('a join a stop left open is closed at the next start, so the music is not left lowered', async () => {
    const d = dir(), c = car();
    fs.writeFileSync(path.join(d, 'sound-open.json'), JSON.stringify({ id: 7 }));
    await new Sound({ signals: c.signals, dir: d, tmp: dir() }).start();
    assert.ok(c.calls.indexOf('disconnect') >= 0);
    assert.ok(!fs.existsSync(path.join(d, 'sound-open.json')));
});
test('refused or off here: no throw, no chime', async () => {
    const c = car({ refuse: true }), s = new Sound({ signals: c.signals, dir: dir(), tmp: dir() });
    await s.start();
    assert.strictEqual(await s.chime(), false);
    const off = new Sound({ signals: {}, dir: dir() });
    await off.start();
    assert.strictEqual(off.state, 'off here');
    assert.strictEqual(await off.chime(), false);
});
test('the chime file is a short WAV, its loudness in the file, never more than half scale', () => {
    const w = chimeWav(1);
    assert.strictEqual(w.toString('ascii', 0, 4), 'RIFF');
    let peak = 0;
    for (let i = 44; i < w.length; i += 2) peak = Math.max(peak, Math.abs(w.readInt16LE(i)));
    assert.ok(peak > 8000 && peak <= 32767 * 0.5, 'peak ' + peak);
    assert.ok(w.length < 44 + 44100 * 2, 'under a second');
});
test('an app that uses the chime declares its signals', () => {
    const app = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'apps', 'p96_datalog', 'app.json'), 'utf8'));
    Object.keys(SIGNALS).forEach((k) => assert.deepStrictEqual(app.signals[k]._methods, SIGNALS[k]._methods, k));
    assert.strictEqual(app.settings.filter((s) => s.key === 'warmChime')[0].default, 'off');
});
