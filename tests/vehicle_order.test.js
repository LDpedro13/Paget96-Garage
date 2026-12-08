// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
// The vehicle order the car sends (lib/paints.js): the paint and the model from it, and what is asked when it is missing.
const assert = require('assert');
const P = require('../lib/paints');

/** Packs the five fields as the FA does: a version byte, then letters of 6 bits; two bytes of length before it. */
function pack(text) {
    let bits = '00000011';
    for (const c of text) bits += ('00000' + (c.charCodeAt(0) - 0x20).toString(2)).slice(-6);
    bits += '1000' + '000000000000';
    while (bits.length % 8) bits += '0';
    const fa = bits.match(/.{8}/g).map((x) => parseInt(x, 2));
    return [0, fa.length].concat(fa);
}
const link = (units) => ({ asked: [], read(ecu, did) { const k = ecu.toString(16) + ' ' + did.toString(16); this.asked.push(k); return Promise.resolve(units[k] ? [0x62, did >> 8, did & 255].concat(units[k]) : [0x7F, 0x22, 0x31]); } });
const ascii = (s) => Array.from(Buffer.from(s));

(async () => {
    const g20 = pack('0319G0205R110475KGSW');
    assert.deepStrictEqual(P.decodeOrder(g20), { built: { year: 2019, month: 3 }, series: 'G20', type: '5R11', paint: '475' });
    assert.strictEqual(P.modelOf(P.decodeOrder(g20)), 'G20');
    assert.strictEqual(P.modelOf(P.decodeOrder(pack('0622G0205R110475KGSW'))), 'G20');
    assert.strictEqual(P.modelOf(P.decodeOrder(pack('0722G0205R110C4EKGSW'))), 'G20 LCI');
    assert.strictEqual(P.decodeOrder(pack('0722G0205R110C4EKGSW')).paint, 'C4E');
    assert.strictEqual(P.modelOf(P.decodeOrder(pack('0123G0305R110300KGSW'))), 'G30');
    console.log('ok   month, series, type and paint out of the packed order; the G20 facelift from July 2022');

    [[], [0, 5, 1, 2], g20.slice(0, 12), ascii('G020#0319*5R11%0475&KGSW'), pack('1319G0205R110475KGSW'), pack('0319????5R110475KGSW')].forEach((b) => assert.strictEqual(P.decodeOrder(b), null));
    console.log('ok   anything else is not taken for one');

    let l = link({ '10 3f06': g20 });
    assert.deepStrictEqual(await P.detect(l), { paint: '475', model: 'G20' });
    assert.deepStrictEqual(l.asked, ['10 3f06']);
    l = link({ '40 3f06': g20 });
    assert.deepStrictEqual(await P.detect(l), { paint: '475', model: 'G20' });
    l = link({ '40 3f1c': ascii('G020#0319*5R11%0475&KGSW') });
    assert.deepStrictEqual(await P.detect(l), { paint: '475', model: null });
    l = link({});
    assert.deepStrictEqual(await P.detect(l), { paint: null, model: null });
    console.log('ok   the gateway first, then the body controller, then the order as text; nothing found is said');

    l = link({ '10 3f06': g20 });
    assert.deepStrictEqual(await P.detect(l, null, () => true), { paint: null, model: null });
    assert.deepStrictEqual(l.asked, []);
    console.log('ok   a car that is locked and left is not asked');
})().catch((e) => { console.error(e); process.exit(1); });
