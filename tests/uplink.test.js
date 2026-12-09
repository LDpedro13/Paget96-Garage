// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
/**
 * lib/uplink.js: the words for no internet follow the uplink's status.json, and Install Internet uplink asks the Store's
 * updater over its socket ({"op":"install","id":"mgu-uplink"}, with a hello first), reading its answer by rid.
 *
 *   node tests/uplink.test.js
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const U = require('../lib/uplink');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'p96up-'));
const put = (o) => { const f = path.join(dir, 's' + Math.random().toString(36).slice(2) + '.json'); fs.writeFileSync(f, JSON.stringify(o)); return f; };

// no status file: the uplink is not there, so the dialog offers to install it
let w = U.why(path.join(dir, 'none.json'));
assert.strictEqual(w.install, true);
assert.ok(/Install it from here/.test(w.text));
// running, nothing plugged in, Wi-Fi off: USB first, then the one Store visit for Wi-Fi
w = U.why(path.join(__dirname, 'fixtures', 'uplink-searching.json'));
assert.ok(!w.install);
assert.ok(/USB tethering/.test(w.text) && /Settings, Wi-Fi/.test(w.text), w.text);
// a saved hotspot out of range is named
w = U.why(put({ device: null, state: 'searching', wifi: { enabled: true, link: 'scanning', saved: ['Pixel'] } }));
assert.ok(/Pixel/.test(w.text), w.text);
// the iPhone asks for Trust
w = U.why(put({ device: { kind: 'iphone' }, state: 'trust-needed', error: 'Unlock the iPhone' }));
assert.strictEqual(w.title, 'Tap Trust on the iPhone');
// online, but this app has no lease
assert.ok(/not on its list/.test(U.why(put({ state: 'online' })).text));
// no em or en dash in what a driver reads
[U.why(path.join(dir, 'none.json')).text, U.why(path.join(__dirname, 'fixtures', 'uplink-searching.json')).text].forEach((t) => assert.ok(!/[\u2013\u2014]/.test(t)));

(async () => {
    // the updater's socket: a hello, then the install with a rid, answered with the state
    const sock = process.platform === 'win32' ? '\\\\.\\pipe\\p96up-' + process.pid : path.join(dir, 'u.sock');
    const got = [];
    const srv = net.createServer((c) => {
        let buf = '';
        c.on('data', (b) => {
            buf += b; let k;
            while ((k = buf.indexOf('\n')) >= 0) {
                const m = JSON.parse(buf.slice(0, k)); buf = buf.slice(k + 1); got.push(m);
                if (m.op === 'install') c.write(JSON.stringify({ type: 'state', rid: m.rid, components: [{ id: 'mgu-uplink', status: 'available', queued: true }], busy: null }) + '\n');
            }
        });
    });
    await new Promise((r) => srv.listen(sock, r));
    const r = await U.install({ sock: sock, app: 'p96_health' });
    assert.strictEqual(r.ok, true, r.text);
    assert.deepStrictEqual(got.map((m) => m.op), ['hello', 'install']);
    assert.strictEqual(got[1].id, 'mgu-uplink');
    // a refusal is said in words
    srv.removeAllListeners('connection');
    srv.on('connection', (c) => c.on('data', (b) => String(b).split('\n').filter(Boolean).forEach((l) => { const m = JSON.parse(l); if (m.op === 'install') c.write(JSON.stringify({ type: 'error', op: 'install', rid: m.rid, error: 'no source lists it' }) + '\n'); })));
    const r2 = await U.install({ sock: sock });
    assert.ok(!r2.ok && /no source lists it/.test(r2.text), r2.text);
    srv.close();
    // no updater at all
    const r3 = await U.install({ sock: path.join(dir, 'missing.sock'), waitMs: 500 });
    assert.ok(!r3.ok && /did not answer/.test(r3.text));
    console.log('ok   uplink: words from status.json, install through the updater');
})().catch((e) => { console.error(e); process.exit(1); });
