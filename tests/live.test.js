// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';

// lib/live.js (T51): a value stays through a missed read, is marked old and then dropped; a unit that stops
// answering is quiet, asked again with one probe at a time, and what it left out is never "not on this car".
//   node tests/live.test.js

const assert = require('assert');
const path = require('path');
const Live = require(path.join(__dirname, '..', 'lib', 'live'));

let failed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('a value: fresh, then old, then gone', () => {
    const v = new Live.Values();
    assert.strictEqual(v.state('boost', 0), 'none');
    assert.strictEqual(v.get('boost', 0), null);
    v.put('boost', 1.2, 1000);
    assert.strictEqual(v.state('boost', 3000), 'fresh', 'a missed read or two changes nothing');
    assert.strictEqual(v.get('boost', 3000), 1.2);
    assert.strictEqual(v.state('boost', 5000), 'old');
    assert.strictEqual(v.get('boost', 5000), 1.2, 'an old value is still shown');
    assert.deepStrictEqual(v.old(5000), { boost: true });
    assert.strictEqual(v.state('boost', 16000), 'gone');
    assert.strictEqual(v.get('boost', 16000), null, 'a gone value is a dash, not a number');
    assert.deepStrictEqual(v.old(16000), {});
    v.put('boost', 1.3, 16000);
    assert.strictEqual(v.state('boost', 16000), 'fresh', 'a new reading makes it fresh again');
});

test('a value: what is not a number is not a reading; clear forgets', () => {
    const v = new Live.Values({ oldMs: 100, goneMs: 200 });
    v.put('a', 5, 0);
    v.put('a', null, 150);
    v.put('a', NaN, 150);
    assert.strictEqual(v.state('a', 150), 'old', 'the empty reads did not refresh it');
    v.clear();
    assert.strictEqual(v.state('a', 150), 'none');
});

test('a unit: answering, quiet, probed again, back', () => {
    const u = new Live.Units();
    assert.strictEqual(u.quiet(0x12, 0), false, 'a unit never heard is not quiet');
    u.asked(0x12, 0, null);
    assert.strictEqual(u.quiet(0x12, 10000), false, 'it never answered: not quiet, just not there yet');
    assert.strictEqual(u.answering(0x12, 10000), false);
    u.asked(0x12, 10000, [0x62, 0x58, 0x0F, 0x10]);
    assert.strictEqual(u.answering(0x12, 10000), true);
    u.asked(0x12, 11000, null);
    u.asked(0x12, 13000, null);
    assert.strictEqual(u.quiet(0x12, 14000), false, 'under 4 s since the first missed answer');
    assert.strictEqual(u.quiet(0x12, 15000), true);
    assert.deepStrictEqual(u.quietList(15000), [0x12]);
    assert.strictEqual(u.answering(0x12, 15000), false, 'a quiet unit leaves nothing out on purpose');
    assert.strictEqual(u.due(0x12, 15000), true, 'one probe');
    assert.strictEqual(u.due(0x12, 16000), false, 'not every read');
    assert.strictEqual(u.due(0x12, 20000), true, 'the next probe 5 s later');
    u.asked(0x12, 20000, [0x7F, 0x22, 0x31]);
    assert.strictEqual(u.quiet(0x12, 20000), false, 'a refusal is an answer');
    assert.strictEqual(u.answering(0x12, 20000), true);
    assert.strictEqual(u.due(0x12, 20001), true);
});

test('unit names in plain words', () => {
    assert.strictEqual(Live.unitName(0x12), 'the engine unit (DME)');
    assert.strictEqual(Live.unitName(0x13), 'the second engine unit (DME 2, bank 2)');
    assert.strictEqual(Live.unitName(0x5), 'the unit at 0x05');
});

(async () => {
    for (const [name, fn] of tests) {
        try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e.message).split('\n')[0]); }
    }
    console.log(failed ? failed + ' failed' : 'all ' + tests.length + ' passed');
    process.exit(failed ? 1 : 0);
})();
