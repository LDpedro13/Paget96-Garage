// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
/**
 * coding.js - Lights reads the lighting units' coding, reads only (owner, 2026-12-01 16:32: "alat koji sve cita", and
 * "bekapovi moraju da postoje za sve izmene koje se rade").
 *
 * Why: the Outside page's settings (rear fogs, indicator taps, lights fully off, rear lights with the DRL, DRL
 * brightness) live in the coding of the body controller and the headlight units, at places that differ by unit and
 * by coding version. Before Lights may show "the car now", let alone change one, it needs this car's coding read once.
 *
 * What it reads, with UDS 22 (ReadDataByIdentifier) only, one identifier at a time, never anything that writes:
 *   - SVK (F101): the unit's software, the coding version (CAFD) included, so the records can be matched later
 *   - the coding records 3000 to 3FFF: every identifier that answers (most of the range answers "out of range")
 * from the body controller (40) and the left and right headlight units (43, 44).
 *
 * Every read is kept: saveDump() writes it to the app's data folder as coding/<date time>.json and never overwrites
 * or deletes one. That file is the backup every later change must start from (a write, when it comes, reads the coding
 * again first, keeps that copy too, and offers an undo to it).
 *
 * To get it out of the car without a cable: codesOf() turns a read into QR codes (the text compressed, cut into
 * pieces, "P96COD <i>/<n> <crc>" on each), the phone photographs them, tools/coding_decode.py joins them again.
 *
 * Node 8: no optional chaining, no object spread.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const UNITS = [[0x40, 'Body controller'], [0x43, 'Left headlight'], [0x44, 'Right headlight']];
const FIRST = 0x3000, LAST = 0x3FFF, SVK = 0xF101;
const FAILED = { failed: true };
const hex = (n, w) => ('0000' + n.toString(16).toUpperCase()).slice(-(w || 2));
const hexBytes = (a) => Array.prototype.map.call(a, (b) => hex(b)).join('');

/**
 * A reader over diag.physical(). read.run(onStep) goes through every unit and identifier; read.stop() ends it at the
 * next identifier. read.state: { running, unit, done, total, found, errors, note, dump }.
 */
function reader(diag, log) {
    const total = UNITS.length * (LAST - FIRST + 2);
    const st = { running: false, unit: null, done: 0, total: total, found: 0, errors: 0, note: null, dump: null, units: [] };
    let stop = false;
    // only this read's answer (another app may read the same unit): its identifier echoed, or a refusal of 22
    const echo = (did) => (u) => (u[0] === 0x62 && u[1] === (did >> 8) && u[2] === (did & 255)) || (u[0] === 0x7F && u[1] === 0x22);
    let lastErr = null;
    // one ask never waits more than ASK_MS, whatever the transport does (the read stood at 68 % for good after the app
    // was left and opened again, owner 2026-12-04 03:21); a transport that throws is waited for and asked again
    const ASK_MS = 5000;
    const within = (p, ms) => new Promise((res, rej) => { const tm = setTimeout(() => rej(new Error('no answer in ' + ms / 1000 + ' s')), ms); p.then((v) => { clearTimeout(tm); res(v); }, (e) => { clearTimeout(tm); rej(e); }); });
    async function ask(addr, did) {
        for (let tries = 0; ; tries++) {
            const r = await ask1(addr, did);
            if (r !== FAILED || tries >= 4 || stop) return r === FAILED ? null : r;
            st.note = 'Waiting for the car to answer again';
            await new Promise((res) => setTimeout(res, 2000));
            st.note = null;
        }
    }
    async function ask1(addr, did) {
        st.at = Date.now();
        try {
            const r = await within(diag.physical(addr, 0x22, [did >> 8, did & 255], 600, echo(did)), ASK_MS);
            if (r && r[0] === 0x62 && r[1] === (did >> 8) && r[2] === (did & 255)) return { data: hexBytes(r.slice(3)) };
            if (r && r[0] === 0x7F) return { nrc: r[2] };
            return null;
        } catch (e) { st.errors++; lastErr = String((e && e.message) || e).slice(0, 60); return FAILED; }
    }
    // the extended diagnostic session (10 03): some units give their coding records only there. It reads nothing and
    // changes nothing in the coding; the unit falls back to its default session by itself a few seconds after
    async function extended(addr) {
        try { const r = await diag.physical(addr, 0x10, [0x03], 1500, (u) => u[0] === 0x50 || (u[0] === 0x7F && u[1] === 0x10)); return !!(r && r[0] === 0x50); }
        catch (e) { return false; }
    }
    const tester = (addr) => diag.physical(addr, 0x3E, [0x80], 500).catch(() => null);   // keeps the session open, no answer wanted
    async function run() {
        if (st.running) return st.dump;
        st.running = true; stop = false; st.done = 0; st.found = 0; st.errors = 0; st.note = null; st.units = [];
        const dump = { kind: 'p96-coding-read', version: 1, at: new Date().toISOString(), units: {} };
        // each range ended once the records have stopped (owner 2026-12-04 03:42: 6 % after 15 minutes): GAP identifiers with nothing after the last record found, or nothing at
        // all in the first EMPTY ones (in the default session and then the extended one)
        const GAP = 2048, EMPTY = 1024, SPAN = LAST - FIRST + 1;
        async function readUnit(u) {
            const unit = { name: u[1], svk: null, records: {}, silent: 0, refused: {}, session: 'default' };
            const svk1 = async () => { const r = await ask1(u[0], SVK); return r === FAILED ? null : r; };
            let s = await svk1();
            if (!s) s = await svk1();                 // once more: a unit may wake slowly
            st.done++;
            if (s && s.data) unit.svk = s.data;
            // a unit that does not answer its SVK is not in this car (or asleep): its range is not asked
            if (!s) { unit.missing = true; unit.error = lastErr; st.done += SPAN; return unit; }
            const range = async () => {
                let n = 0, last = -1, did = FIRST;
                for (; did <= LAST && !stop; did++) {
                    const a = await ask(u[0], did);
                    st.done++;
                    if (a && a.data) { unit.records[hex(did, 4)] = a.data; st.found++; n++; last = did; }
                    else if (a && a.nrc != null) unit.refused[hex(a.nrc)] = (unit.refused[hex(a.nrc)] || 0) + 1;
                    else unit.silent++;
                    if (unit.session === 'extended' && (did & 31) === 0) await tester(u[0]);
                    if (last >= 0 ? did - last >= GAP : did - FIRST + 1 >= EMPTY) { did++; break; }
                }
                if (did <= LAST) { unit.endedAt = hex(did - 1, 4); st.done += LAST - did + 1; }
                return n;
            };
            const n = await range();
            // nothing given in the default session: once more in the extended one (2026-12-04, the owner's G20 read 0)
            if (!n && !stop && await extended(u[0])) {
                unit.session = 'extended'; unit.refused = {}; unit.silent = 0; st.total += SPAN;
                await range();
            }
            return unit;
        }
        try {
            // one unit after another: three at once filled the car's diagnostics and the app's screen went black during a
            // read (owner 2026-12-04 03:51); the early end of each range is what makes it fast
            const units = [];
            for (const u of UNITS) { if (stop) break; st.unit = u[1]; units.push(await readUnit(u)); }
            units.forEach((unit, i) => { dump.units[hex(UNITS[i][0])] = unit; st.units.push(unit); });
            dump.complete = !stop;
            st.dump = dump;
            st.note = stop ? 'Stopped: what was read so far is kept' : null;
            if (log) log.info('coding read: ' + st.found + ' records' + (stop ? ' (stopped)' : ''));
        } finally { st.running = false; st.unit = null; }
        return dump;
    }
    return { state: st, run: run, stop: () => { stop = true; } };
}

/** One line a unit for the screen: how it answered ("Body controller: 412 records (extended)", "...: no answer (why)",
 * "...: 0 records, refused 31 x 4096"), so a read that found nothing says why. */
function unitLines(dump) {
    return Object.keys((dump && dump.units) || {}).map((k) => {
        const u = dump.units[k], n = Object.keys(u.records || {}).length;
        if (u.missing) return u.name + ': no answer' + (u.error ? ' (' + u.error + ')' : '');
        const ref = Object.keys(u.refused || {}).sort((a, b) => u.refused[b] - u.refused[a]).slice(0, 2).map((c) => c + ' x ' + u.refused[c]).join(', ');
        return u.name + ': ' + n + ' records' + (u.session === 'extended' ? ' (extended session)' : '') + (ref ? ', refused ' + ref : '') + (u.silent ? ', ' + u.silent + ' silent' : '');
    });
}

/** The read as a file in <dir>/coding/, named by its time; never overwrites one. Returns the path, or null. */
function saveDump(dir, dump) {
    try {
        const d = path.join(dir, 'coding');
        if (!fs.existsSync(d)) fs.mkdirSync(d);
        let name = dump.at.replace(/[:.]/g, '-') + '.json', n = 1;
        while (fs.existsSync(path.join(d, name))) name = dump.at.replace(/[:.]/g, '-') + '-' + (++n) + '.json';
        fs.writeFileSync(path.join(d, name), JSON.stringify(dump));
        return path.join(d, name);
    } catch (e) { return null; }
}

/** Every read kept, newest first: [{ file, at, found }]. */
function listDumps(dir) {
    try {
        const d = path.join(dir, 'coding');
        return fs.readdirSync(d).filter((f) => /\.json$/.test(f)).sort().reverse().map((f) => {
            let at = f, found = null;
            try { const j = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')); at = j.at; found = Object.keys(j.units).reduce((a, k) => a + Object.keys(j.units[k].records || {}).length, 0); } catch (e) { /* listed by its name */ }
            return { file: path.join(d, f), at: at, found: found };
        });
    } catch (e) { return []; }
}

/** The read as text lines: "<unit> SVK <hex>", "<unit> <did> <hex>". */
function textOf(dump) {
    const lines = ['P96 coding read ' + dump.at + (dump.complete ? '' : ' (stopped)')];
    Object.keys(dump.units).forEach((k) => {
        const u = dump.units[k];
        if (u.missing) { lines.push(k + ' missing'); return; }
        lines.push(k + ' SVK ' + (u.svk || '-'));
        Object.keys(u.records).forEach((did) => lines.push(k + ' ' + did + ' ' + u.records[did]));
    });
    return lines.join('\n') + '\n';
}

/** CRC-32 of a buffer, as 8 hex digits (each code says what the whole is, so the decoder knows it has all of it). */
function crc32(buf) {
    let c, crc = 0xFFFFFFFF;
    for (let i = 0; i < buf.length; i++) {
        c = (crc ^ buf[i]) & 0xFF;
        for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1;
        crc = (crc >>> 8) ^ c;
    }
    return ((crc ^ 0xFFFFFFFF) >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

/**
 * The read as QR code payloads: the text deflated, cut into pieces of `room` bytes, each "P96COD <i>/<n> <crc>\n" and
 * then its bytes in base 64 (a phone's camera app hands text over cleanly, raw bytes not always). -> [string]
 */
function codesOf(dump, room) {
    const z = zlib.deflateRawSync(Buffer.from(textOf(dump), 'utf8'), { level: 9 });
    const sum = crc32(z), b64 = z.toString('base64'), per = Math.max(64, (room || 1200) - 40);
    const n = Math.max(1, Math.ceil(b64.length / per)), out = [];
    for (let i = 0; i < n; i++) out.push('P96COD ' + (i + 1) + '/' + n + ' ' + sum + '\n' + b64.slice(i * per, (i + 1) * per));
    return out;
}

module.exports = { unitLines, UNITS, FIRST, LAST, SVK, reader, saveDump, listDumps, textOf, codesOf, crc32 };
