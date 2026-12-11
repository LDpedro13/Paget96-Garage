// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
/**
 * kit/runtime/fonts.js: a character the baked font lacks draws as its plain stand-in, an accented Latin letter as its
 * base letter (F339: a road name "Königstraße" came out "K?nigstra?e"), anything else as '?'.
 *
 *   node tests/fonts.test.js
 */
const assert = require('assert');
const path = require('path');
const F = require(path.join(__dirname, '..', 'kit', 'runtime', 'fonts'));

let failed = 0, n = 0;
function test(name, fn) {
    n++;
    try { fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e && e.stack || e)); }
}
const drawn = (f, s) => Array.from(s).map((ch) => String.fromCharCode(F.code(f, ch.codePointAt(0)))).join('');

['label', 'bold'].forEach((name) => {
    const f = F.get(name, 24);
    test(name + ': accented letters the font lacks draw as their base letter', () => {
        assert.ok(!f.glyphs[0xF6] || !f.glyphs[0xDF], 'the test needs a font without these glyphs');
        // a glyph the font has wins; every other letter comes out plain
        const want = (s, plain) => {
            const a = Array.from(s), exp = a.map((ch, i) => f.glyphs[ch.codePointAt(0)] ? ch : plain[i]).join('');
            assert.strictEqual(Array.from(s).map((ch) => { const c = F.code(f, ch.codePointAt(0)); return String.fromCodePoint(c); }).join(''), exp);
        };
        want('Königstraße', 'Konigstrase');
        want('Šabac Đakovica Čačak', 'Sabac Dakovica Cacak');
        want('Łódź', 'Lodz');
        want('Brașov Timișoara Țara', 'Brasov Timisoara Tara');
        assert.ok(F.measure(f, 'Ä') > 0);
    });
    test(name + ': a letter with a glyph stays itself, one without a stand-in is ?', () => {
        assert.strictEqual(drawn(f, 'Abc'), 'Abc');
        assert.strictEqual(F.code(f, 0x0416), f.glyphs[0x0416] ? 0x0416 : 63, 'Cyrillic has no Latin stand-in');
        assert.strictEqual(F.code(f, 0x00D7), f.glyphs[0xD7] ? 0xD7 : 63, 'the times sign is no letter');
        assert.strictEqual(F.code(f, 0x2019), f.glyphs[0x2019] ? 0x2019 : 39);
    });
    test(name + ': get() with accented text keeps a size that can draw it', () => {
        const g = F.get(name, 24, 'Köln');
        assert.ok(g && g.glyphs[75] && g.glyphs[111], 'K and o are there');
    });
});

console.log(n + ' tests, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
