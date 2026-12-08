// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
/**
 * kit/runtime/renderd.js: a renderer that closes a connection which had held (mgu-render does so to an app whose fonts and
 * pictures it freed) gets the app back at once with everything sent anew; one that closes again and again waits.
 * A stand-in renderer on a local socket (a named pipe on Windows).
 *   node tests/reconnect.test.js
 */
const assert = require('assert');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const RT = path.join(__dirname, '..', 'kit', 'runtime');
const { RenderClient } = require(path.join(RT, 'renderd'));
const { Recorder } = require(path.join(RT, 'record'));
const WIN = process.platform === 'win32', NAME = 'p96rc' + process.pid;
const SOCK = WIN ? ['', '', '.', 'pipe', NAME].join(path.win32.sep) : path.join(os.tmpdir(), NAME + '.sock');
const ATLAS = 4, FRAME = 7, HELD = 150;
const log = { info() {}, warn() {}, error() {} };
const wait = (ms) => new Promise((res) => setTimeout(res, ms));
async function until(fn, ms) { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > ms) return false; await wait(5); } return true; }

/** Stand-in: answers HELLO with READY, notes each connection's message types. */
const conns = [];
const server = net.createServer((s) => {
    const c = { s: s, types: [], t: Date.now(), buf: Buffer.alloc(0) };
    conns.push(c);
    s.on('error', () => {});
    s.on('data', (d) => {
        c.buf = Buffer.concat([c.buf, d]);
        while (c.buf.length >= 8 && c.buf.length >= 8 + c.buf.readUInt32LE(4)) {
            const type = c.buf.readUInt32LE(0);
            c.types.push(type); c.buf = c.buf.slice(8 + c.buf.readUInt32LE(4));
            if (type === 1) { const b = Buffer.alloc(24); [101, 16, 1, 1920, 720, 1].forEach((v, i) => b.writeUInt32LE(v, i * 4)); s.write(b); }
        }
    });
});

(async () => {
    await new Promise((res) => server.listen(SOCK, res));
    const c = new RenderClient('p96_test', log, { socket: SOCK, heldMs: HELD });
    const draw = () => { const r = new Recorder(400, 200); r.text('21:47', 10, 100, 40, '#ffffff', { literal: true }); c.frame(r); };
    c.on('ready', () => { c.place({ x: 0, y: 0, w: 400, h: 200, scale: 1 }); draw(); });
    c.connect();
    assert.ok(await until(() => conns.length === 1 && conns[0].types.indexOf(FRAME) >= 0, 2000), 'the first frame');
    assert.ok(conns[0].types.indexOf(ATLAS) >= 0, 'the font with it');
    draw();
    await wait(HELD + 50);
    assert.strictEqual(conns[0].types.filter((t) => t === ATLAS).length, 1, 'the font once per connection');

    let t = Date.now();
    conns[0].s.destroy();
    assert.ok(await until(() => conns.length === 2 && conns[1].types.indexOf(FRAME) >= 0, 2000), 'back at once');
    assert.ok(Date.now() - t < 1500, 'not after the usual three seconds');
    assert.ok(conns[1].types.indexOf(ATLAS) >= 0, 'the font again: the renderer freed it');

    t = Date.now();
    conns[1].s.destroy();               // closed right away again: no storm of connections
    await wait(1000);
    assert.strictEqual(conns.length, 2, 'one that keeps closing waits');
    assert.ok(await until(() => conns.length === 3, 4000) && Date.now() - t >= 2800, 'three seconds');

    await wait(HELD + 50);
    const at = c.at || 0;
    server.close(); conns[2].s.destroy();   // the renderer restarts: the quick try finds nobody
    await wait(600);
    assert.strictEqual(c.at || 0, at, 'the quick try does not pass the app on to the next renderer');
    c.close();
    if (!WIN) { try { fs.unlinkSync(SOCK); } catch (e) { /* gone */ } }
    console.log('reconnect: all passed');
    process.exit(0);
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
