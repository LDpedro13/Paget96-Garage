// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
process.env.GARAGE_MENU = 'off';
/**
 * Usage statistics (T62): a switch in every app's Settings, Off by default, with a note that says what would be
 * counted and that nothing is sent yet. Nothing in lib/ or apps/ sends counts anywhere. Plain node, Node 8:
 *
 *   node tests/usage.test.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const { Recorder } = require(path.join(ROOT, 'kit', 'runtime', 'record'));
const UI = require(path.join(ROOT, 'lib', 'ui'));

const tests = [];
function test(name, fn) { tests.push([name, fn]); }

test('the row: a switch, Off by default, in every app\'s Settings rows', () => {
    const row = UI.DISPLAY_SETTINGS.filter((r) => r.key === 'usageStats')[0];
    assert.ok(row);
    assert.strictEqual(row.type, 'bool');
    assert.strictEqual(row.default, false);
    assert.strictEqual(UI.DISPLAY_DEFAULTS.usageStats, false);
});
test('usageStatsOn: only a saved true is on', () => {
    assert.strictEqual(UI.usageStatsOn({ usageStats: true }), true);
    [undefined, null, {}, { usageStats: false }, { usageStats: 'on' }, { usageStats: 1 }].forEach((v) =>
        assert.strictEqual(UI.usageStatsOn(v), false, JSON.stringify(v)));
});
test('the note says what would be counted, what never is, and that nothing is sent yet', () => {
    const n = UI.USAGE_NOTE;
    ['Garage apps', 'versions', 'iDrive 7 or iDrive 8', 'VIN', 'location', 'Nothing is sent today'].forEach((w) =>
        assert.ok(n.indexOf(w) >= 0, w));
    assert.ok(!/https?:\/\//.test(n), 'no address before there is one');
});
test('Settings, Statistics: the switch and its note are drawn; a tap turns it on', () => {
    const rec = new Recorder(1600, 520), drawn = [], text = rec.text.bind(rec);
    rec.text = (s, x, y, size, c, o) => { drawn.push(String(s)); return text(s, x, y, size, c, o); };
    let got = null;
    UI.settingsShow('Statistics');
    UI.settingsPage(rec, [], { usageStats: false }, (k, v) => { got = [k, v]; }, { title: 'TEST' });
    assert.ok(drawn.indexOf('Share usage statistics') >= 0, 'row label');
    assert.ok(drawn.some((s) => /^If you turn this on/.test(s)), 'note drawn');
    const t = rec.targets.filter((q) => /usageStats/.test(q.key))[0];
    assert.ok(t, 'the switch can be tapped');
    t.run();
    assert.deepStrictEqual(got, ['usageStats', true]);
});
test('nothing sends counts: no stats address and no request tied to usageStats in lib/ or apps/', () => {
    const files = [];
    ['lib'].concat(fs.readdirSync(path.join(ROOT, 'apps')).map((a) => path.join('apps', a))).forEach((d) =>
        fs.readdirSync(path.join(ROOT, d)).filter((f) => /\.js$/.test(f)).forEach((f) => files.push(path.join(ROOT, d, f))));
    files.forEach((f) => {
        const src = fs.readFileSync(f, 'utf8');
        if (src.indexOf('usageStats') < 0) return;
        assert.ok(!/require\(['"]https?['"]\)|stats_url|statsUrl/.test(src), path.relative(ROOT, f));
    });
});

let failed = 0;
tests.forEach(([name, fn]) => {
    try { fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e.stack || e)); }
});
console.log(failed ? failed + ' failed' : 'all ' + tests.length + ' passed');
process.exit(failed ? 1 : 0);
