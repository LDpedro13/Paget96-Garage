// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
// Lights' coding read (apps/p96_lights/coding.js): reads only, every read kept, and the QR codes carry it whole.
const test = require('node:test');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const C = require('../apps/p96_lights/coding');
const QR = require('../lib/qr');

// a car: the body controller answers its SVK and three records, the left headlight one record, the right is absent
function fakeDiag(asked) {
    return {
        async physical(addr, sid, data) {
            asked.push([addr, sid]);
            const did = (data[0] << 8) | data[1];
            if (addr === 0x44) throw new Error('no answer');
            if (data.length > 2) return [0x7F, 0x22, 0x13];        // one identifier at a time only
            if (did === 0xF101) return [0x62, 0xF1, 0x01, 0x01, 0x02, 0x03];
            const have = addr === 0x40 ? [0x3000, 0x3105, 0x37FE] : addr === 0x43 ? [0x3010] : [];
            if (have.indexOf(did) >= 0) return [0x62, data[0], data[1]].concat(Array.from({ length: 40 }, (_, i) => (did + i) & 255));
            return [0x7F, 0x22, 0x31];
        },
    };
}

test('the read asks nothing but ReadDataByIdentifier, and keeps every record that answers', async () => {
    const asked = [];
    const r = C.reader(fakeDiag(asked));
    const dump = await r.run();
    assert.ok(asked.every((a) => a[1] === 0x22), 'only service 22 (units that gave records need no other session)');
    assert.deepStrictEqual(Object.keys(dump.units['40'].records), ['3000', '3105', '37FE']);
    assert.deepStrictEqual(Object.keys(dump.units['43'].records), ['3010']);
    assert.strictEqual(dump.units['44'].missing, true, 'a unit without an SVK answer is not scanned');
    assert.strictEqual(asked.filter((a) => a[0] === 0x44).length, 2, 'its SVK asked twice (a unit may wake slowly), nothing more');
    assert.strictEqual(dump.complete, true);
    assert.strictEqual(r.state.found, 4);
});

test('every read is saved as its own file and none is overwritten', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'p96cod-'));
    const dump = await C.reader(fakeDiag([])).run();
    const a = C.saveDump(dir, dump), b = C.saveDump(dir, dump);
    assert.ok(a && b && a !== b);
    assert.strictEqual(C.listDumps(dir).length, 2);
    assert.strictEqual(C.listDumps(dir)[0].found, 4);
});

test('the QR codes fit and join back into the same text', async () => {
    const dump = await C.reader(fakeDiag([])).run();
    // a bigger read, as a real body controller gives
    for (let i = 0; i < 300; i++) dump.units['40'].records[(0x3200 + i).toString(16).toUpperCase()] = Buffer.from(Array.from({ length: 120 }, (_, k) => (i * 7 + k * 13) & 255)).toString('hex').toUpperCase();
    const codes = C.codesOf(dump, 1200);
    assert.ok(codes.length > 1);
    codes.forEach((c) => QR.encode(c, { ecl: 'L', maxVersion: 30 }));      // throws when a code does not fit
    const parts = codes.map((c) => c.split('\n'));
    const crc = parts[0][0].split(' ')[2];
    const z = Buffer.from(parts.map((p) => p[1]).join(''), 'base64');
    assert.strictEqual(C.crc32(z), crc);
    assert.strictEqual(zlib.inflateRawSync(z).toString('utf8'), C.textOf(dump));
});

/* ---------- what was found once is kept (owner, 2026-12-09 00:03) ---------- */
// a unit that answers several identifiers with those it has; asleep() makes it silent
function manyDiag(log, have, o) {
    o = o || {};
    return {
        async physical(addr, sid, data) {
            if (sid !== 0x22) return [0x7F, sid, 0x11];
            const dids = []; for (let i = 0; i < data.length; i += 2) dids.push((data[i] << 8) | data[i + 1]);
            log.push([addr, dids]);
            if (o.asleep && o.asleep()) return null;
            if (addr !== 0x40) return null;
            const all = have.concat([0xF101, 0xF186]), got = dids.filter((d) => all.indexOf(d) >= 0);
            if (!got.length || (o.strict && got.length < dids.length)) return [0x7F, 0x22, 0x31];
            return [0x62].concat(...got.map((d) => [d >> 8, d & 255, d & 7, o.version || 1]));
        },
    };
}
const HAVE = [0x3000, 0x3001, 0x3105, 0x37FE, 0x3C00], opts = (dir, x) => Object.assign({ map: C.loadMap(dir), keep: (m) => C.saveMap(dir, m), waitMs: 1 }, x);
const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'p96map-'));
const found = (d) => Object.keys(d.units['40'].records);

test('eight identifiers at once where the unit can, and every record found still', async () => {
    const log = [], d = await C.reader(manyDiag(log, HAVE), null, opts(folder())).run();
    assert.deepStrictEqual(found(d), HAVE.map((x) => x.toString(16).toUpperCase()));
    assert.ok(log.length < 800, 'asked ' + log.length + ' times');
});
test('a unit that refuses eight because of one is asked one by one', async () => {
    const d = await C.reader(manyDiag([], HAVE, { strict: true }), null, opts(folder())).run();
    assert.strictEqual(found(d).length, 5);
});
test('the next read asks only what was found, with its values of now', async () => {
    const dir = folder(), log = [];
    await C.reader(manyDiag([], HAVE), null, opts(dir)).run();
    const d = await C.reader(manyDiag(log, HAVE), null, opts(dir)).run();
    assert.strictEqual(found(d).length, 5); assert.strictEqual(d.complete, true);
    assert.ok(log.filter((a) => a[0] === 0x40).length <= 6, 'asked ' + log.length);
});
test('a read stopped halfway goes on where it stopped', async () => {
    const dir = folder(), log = []; let r;
    const diag = manyDiag(log, HAVE), own = diag.physical;
    diag.physical = (a, s, d) => { if (((d[0] << 8) | d[1]) >= 0x3200 && d[0] < 0xF0) r.stop(); return own(a, s, d); };
    r = C.reader(diag, null, opts(dir));
    const half = await r.run();
    assert.strictEqual(half.complete, false); assert.strictEqual(found(half).length, 3); assert.ok(/goes on/.test(r.state.note));
    const log2 = [], d = await C.reader(manyDiag(log2, HAVE), null, opts(dir)).run();
    assert.strictEqual(found(d).length, 5);
    assert.ok(!log2.some((a) => a[1].indexOf(0x3150) >= 0), 'searched again');
});
test('the car locked and left stops it; a unit that falls asleep is not taken for empty', async () => {
    let n = 0;
    const r = C.reader(manyDiag([], HAVE), null, opts(folder(), { away: () => ++n > 300 })), d = await r.run();
    assert.strictEqual(d.complete, false); assert.ok(/locked and left/.test(r.state.note));
    const dir = folder(), log = [], q = C.reader(manyDiag(log, HAVE, { asleep: () => log.length > 120 }), null, opts(dir)), e = await q.run();
    assert.strictEqual(e.complete, false); assert.ok(/stopped answering/.test(q.state.note), q.state.note);
    assert.strictEqual(found(await C.reader(manyDiag([], HAVE), null, opts(dir)).run()).length, 5);
});
test('driving off stops it with its own words, and it goes on from there', async () => {
    const dir = folder(); let n = 0;
    const r = C.reader(manyDiag([], HAVE), null, opts(dir, { away: () => (++n > 200 ? 'moving' : false) })); await r.run();
    assert.strictEqual(r.state.note, 'moving');
    assert.strictEqual(found(await C.reader(manyDiag([], HAVE), null, opts(dir)).run()).length, 5);
});
test('the full search goes over everything again, to the end, and loses nothing when stopped', async () => {
    const dir = folder(), log = [];
    await C.reader(manyDiag([], HAVE), null, opts(dir)).run();
    const late = HAVE.concat([0x3FFE, 0x3010]), d = await C.reader(manyDiag(log, late), null, opts(dir, { full: true })).run();
    assert.strictEqual(found(d).length, 7);
    assert.ok(log.some((a) => a[1].indexOf(0x3FFF) >= 0));
    const r = C.reader(manyDiag([], late), null, opts(dir, { full: true })); const p = r.run(); r.stop(); await p;
    assert.strictEqual(C.loadMap(dir).units['40'].dids.length, 7);
});
test('other software in the unit: searched anew', async () => {
    const dir = folder(), log = [];
    await C.reader(manyDiag([], HAVE), null, opts(dir)).run();
    const d = await C.reader(manyDiag(log, [0x3020], { version: 2 }), null, opts(dir)).run();
    assert.deepStrictEqual(found(d), ['3020']);
});
