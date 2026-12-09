// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
/**
 * The words for fault codes from the internet (owner 2026-12-09 05:34: a button that gives the faults their words, and
 * a note that it needs the internet). Only when the user taps it, never by itself.
 *
 * The head unit has no internet of its own: the MGU Store's mgu-uplink gives it to an app whose package asks for it
 * (app.json "internet": true), through a phone's hotspot or a tethered phone. While it is online it writes its lease to
 * the app's data folder (uplink.json: { interface, ip, router, dns[] }); no file, no connection. The unit's own
 * resolver does not reach the internet, so the name is looked up through the lease's DNS servers.
 *
 * What is asked: one file per unit, faults/<unit address in hex>.json from the Garage's own pages, { "<code>": [short,
 * words] }. Nothing about the car is sent: not the codes, not the car. What comes back is kept in the data folder
 * (fault_texts.json), so the words stay when the car is offline. Texts are shown as text, nothing in them runs.
 *
 * The clock of a head unit may be days off: a certificate whose only fault is its dates is taken when the host name
 * matches it (tls.checkServerIdentity). https only, one host, no redirects, a size limit and a limit on every wait.
 * Node 8: builtins only.
 */
const fs = require('fs');
const path = require('path');
const dns = require('dns');
const net = require('net');
const tls = require('tls');
const https = require('https');

const HOST = 'paget96.github.io';
const BASE = '/Paget96-Garage/faults/';
const WAIT_MS = 15000, MAX_BYTES = 2 * 1024 * 1024;
const DATE_ERRORS = ['CERT_NOT_YET_VALID', 'CERT_HAS_EXPIRED'];
const CACHE = 'fault_texts.json';

/** The uplink's lease: { dns: [ip] } while online, else null. */
function lease(dataDir) {
    for (const f of [dataDir && path.join(dataDir, 'uplink.json'), '/run/mgu-uplink/lease.json']) {
        if (!f) continue;
        try {
            const l = JSON.parse(fs.readFileSync(f, 'utf8'));
            const d = (Array.isArray(l.dns) ? l.dns : []).filter((s) => typeof s === 'string' && net.isIP(s));
            if (d.length) return { dns: d };
        } catch (e) { /* not there: offline */ }
    }
    return null;
}

/** One GET of https://HOST + p through the lease's DNS: the body as text, or an Error with a reason a person reads. */
function get(p, dnsServers, loose) {
    return new Promise((resolve, reject) => {
        const r = new dns.Resolver();
        r.setServers(dnsServers);
        // (newer Node asks for every address at once: all)
        const lookup = (host, o, cb) => r.resolve4(host, (e, a) => (e || !a || !a.length ? cb(e || new Error('no address'))
            : o && o.all ? cb(null, a.map((x) => ({ address: x, family: 4 }))) : cb(null, a[0], 4)));
        let done = false;
        const end = (e, v) => { if (done) return; done = true; clearTimeout(t); if (e) reject(e); else resolve(v); };
        const req = https.get({ host: HOST, path: p, lookup: lookup, servername: HOST, rejectUnauthorized: !loose, timeout: WAIT_MS,
            headers: { 'User-Agent': 'Paget96-Garage-Health', Accept: 'application/json' } }, (res) => {
            if (loose) {
                const s = res.socket, c = s && s.getPeerCertificate && s.getPeerCertificate();
                if (!c || DATE_ERRORS.indexOf(String(s.authorizationError)) < 0 || tls.checkServerIdentity(HOST, c)) { res.destroy(); return end(new Error('the server could not be checked')); }
            }
            if (res.statusCode === 404) { res.resume(); return end(null, null); }
            if (res.statusCode !== 200) { res.resume(); return end(new Error('the server answered ' + res.statusCode)); }
            let n = 0;
            const parts = [];
            res.on('data', (b) => { n += b.length; if (n > MAX_BYTES) { res.destroy(); end(new Error('too large')); } else parts.push(b); });
            res.on('end', () => end(null, Buffer.concat(parts).toString('utf8')));
            res.on('error', end);
        });
        const t = setTimeout(() => { req.abort(); end(new Error('no answer in time')); }, WAIT_MS);
        req.on('error', (e) => end(e));
    });
}

/** Only { code: [short, words] } of plain short strings passes. */
function clean(text) {
    let o;
    try { o = JSON.parse(text); } catch (e) { return {}; }
    const out = {};
    if (!o || typeof o !== 'object') return out;
    Object.keys(o).forEach((k) => {
        const v = o[k];
        if (!/^[0-9A-F]{4,8}$/.test(k) || !Array.isArray(v) || v.length !== 2) return;
        if (typeof v[0] !== 'string' || typeof v[1] !== 'string' || v[0].length > 60 || v[1].length > 300) return;
        out[k] = [v[0], v[1]];
    });
    return out;
}

/** The words kept from earlier: { "<addr hex>": { "<code>": [short, words] } }. */
function load(dataDir) {
    try { const o = JSON.parse(fs.readFileSync(path.join(dataDir, CACHE), 'utf8')); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
}

/**
 * Fetches the words for the units (addresses) and keeps them. Resolves { got: number of units read, missing: units the
 * server has no file for, error: why nothing came, or null, texts: all kept }.
 */
async function fetchTexts(dataDir, units, o) {
    const opt = o || {}, getter = opt.get || get, l = opt.lease || lease(dataDir);
    const texts = load(dataDir);
    if (!l) return { got: 0, missing: [], error: 'offline', texts: texts };
    let got = 0, error = null;
    const missing = [];
    for (const a of units) {
        const key = a.toString(16).toUpperCase().padStart(2, '0');
        let body = null;
        try {
            try { body = await getter(BASE + key + '.json', l.dns, false); } catch (e) {
                if (DATE_ERRORS.indexOf(e && e.code) < 0) throw e;
                body = await getter(BASE + key + '.json', l.dns, true);
            }
        } catch (e) { error = String((e && (e.code || e.message)) || e); break; }
        if (body == null) { missing.push(a); continue; }
        texts[key] = clean(body);
        got++;
    }
    if (got) { try { fs.writeFileSync(path.join(dataDir, CACHE), JSON.stringify(texts)); } catch (e) { /* kept for now only */ } }
    return { got: got, missing: missing, error: error, texts: texts };
}

module.exports = { lease, fetchTexts, load, clean, HOST, BASE };
