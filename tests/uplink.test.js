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

    // the name lookup (F354): a silent server is passed by after a step, a refusal at once, "no such name" is final
    const dns = require('dns'), P = dns.Resolver.prototype, was = [P.setServers, P.resolve4, P.cancel];
    const look = (servers, how, o) => new Promise((res) => {
        const asked = [], t0 = Date.now();
        P.setServers = function (s) { this._s = s.join(); };
        P.cancel = function () { this._gone = true; };
        P.resolve4 = function (h, cb) { asked.push(this._s); how(this._s, (e, a) => { if (!this._gone) cb(e, a); }); };
        U.lookupVia(servers, o)('paget96.github.io', {}, (e, ip) => res({ e: e, ip: ip, asked: asked, ms: Date.now() - t0 }));
    });
    const err = (code) => { const e = new Error(code); e.code = code; return e; };
    try {
        // the phone's DNS stays silent: the first public one answers after one step, well inside the 15 s request limit
        let r = await look(['192.168.42.129'], (s, cb) => { if (s === '1.1.1.1') cb(null, ['185.199.108.153']); }, { stepMs: 50, allMs: 2000 });
        assert.strictEqual(r.ip, '185.199.108.153');
        assert.deepStrictEqual(r.asked, ['192.168.42.129', '1.1.1.1']);
        assert.ok(r.ms >= 40 && r.ms < 1000, r.ms);
        // the silent one answers late, but still first: it wins
        r = await look(['192.168.42.129'], (s, cb) => { if (s === '192.168.42.129') setTimeout(() => cb(null, ['185.199.109.153']), 80); }, { stepMs: 50, allMs: 2000 });
        assert.strictEqual(r.ip, '185.199.109.153');
        // every one silent: the lookup ends after allMs with a name step error
        r = await look(['192.168.42.129'], () => {}, { stepMs: 20, allMs: 200 });
        assert.strictEqual(r.e.step, 'name');
        assert.strictEqual(r.e.code, 'ETIMEOUT');
        assert.deepStrictEqual(r.asked, ['192.168.42.129', '1.1.1.1', '8.8.8.8']);
        // refused everywhere: the first error, without waiting for the steps
        r = await look(['192.168.42.129'], (s, cb) => cb(err('ECONNREFUSED')), { stepMs: 5000, allMs: 10000 });
        assert.strictEqual(r.e.code, 'ECONNREFUSED');
        assert.ok(r.ms < 1000, r.ms);
        // no such name is final: the public servers are not asked
        r = await look(['192.168.42.129'], (s, cb) => cb(err('ENOTFOUND')), { stepMs: 5000, allMs: 10000 });
        assert.strictEqual(r.e.code, 'ENOTFOUND');
        assert.deepStrictEqual(r.asked, ['192.168.42.129']);
    } finally { P.setServers = was[0]; P.resolve4 = was[1]; P.cancel = was[2]; }
    // the defaults: 1.5 s a step, 6 s in all, under the apps' 15 s request limit
    assert.strictEqual(U.DNS_STEP_MS, 1500);
    assert.strictEqual(U.DNS_ALL_MS, 6000);
    // a lease's server may carry a port (F340); anything else is no server
    assert.deepStrictEqual(['127.0.0.1:5354', '[::1]:53', '192.168.42.129', 'fe80::1', '127.0.0.1:0', '127.0.0.1:70000', 'phone', '1.2.3:53', null].map(U.dnsServer),
        [true, true, true, true, false, false, false, false, false]);
    console.log('ok   uplink: the name lookup passes a silent or refusing DNS by, a lease server with a port counts');
})().catch((e) => { console.error(e); process.exit(1); });
