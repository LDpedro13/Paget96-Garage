// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
/**
 * Every app installs on a car that lacks one of the interfaces it listens to: a required one the car's list does not hold
 * stops the whole install. So every interface in app.json says what is lost without it ("_optional"), and a watch on an
 * interface the installer left out ends in an error the app logs, never in a throw.
 *   node tests/optional.test.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const APPS = path.join(__dirname, '..', 'apps');
let n = 0;
fs.readdirSync(APPS).forEach((a) => {
    const p = path.join(APPS, a, 'app.json');
    if (!fs.existsSync(p)) return;
    const sig = JSON.parse(fs.readFileSync(p, 'utf8')).signals || {};
    Object.keys(sig).forEach((i) => { n++; assert.ok(String(sig[i]._optional || '').length > 5, a + ': ' + i + ' has no "_optional"'); });
});
assert.ok(n > 20);
const signals = require('../kit/runtime/signals');
signals.watch('de.bmw.not.on.this.Car', '1', { x() {} }, { info() {}, warn() {} }).then((s) => {
    assert.ok(s.error && s.available === false);
    return s.shutdown();
}).then(() => { console.log('optional: ' + n + ' interfaces, all passed'); })
    .catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
