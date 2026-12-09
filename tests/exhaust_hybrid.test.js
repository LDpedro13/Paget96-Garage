// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';

// Exhaust on a plug-in hybrid (T331, I197): its own driving modes are known, Sport ones open with the Sport mode rule,
// Hybrid and Hybrid comfort leave the flap to the car, and the Electric modes rule (Hybrid Eco, Electric, Electric
// individual: close) is offered switched off. A V8's two flap drivers and the 61 1E fallback are checked in
// tests/p96_exhaust.test.js.
//   node tests/exhaust_hybrid.test.js

const assert = require('assert');
const path = require('path');
const R = require(path.join(__dirname, '..', 'apps', 'p96_exhaust', 'rules'));

assert.ok(R.isPhevMode(15) && R.isPhevMode('20') && R.isPhevMode(28) && R.isPhevMode('PHEV_ELECTRIC_STANDARD'));
assert.ok(!R.isPhevMode(1) && !R.isPhevMode(7) && !R.isPhevMode('SPORT') && !R.isPhevMode(null) && !R.isPhevMode(''));

const list = R.defaults().concat([R.hybridRule(7)]);
assert.strictEqual(list[6].on, false, 'added switched off');
const rs = new R.Rules(list.map((r) => Object.assign({}, r, { on: r.id === 7 || r.id === 4 })));
const pick = (mode) => { rs.tick({ mode: mode, rpm: 900, coolant: 90, load: 10, speed: 30, minutes: 720 }); const r = rs.pick(); return r ? r.action : null; };
[15, 16, 23, 28].forEach((m) => assert.strictEqual(pick(m), 'OPEN', 'sport ' + m));
[18, 20, 21].forEach((m) => assert.strictEqual(pick(m), 'CLOSED', 'electric ' + m));
[17, 19].forEach((m) => assert.notStrictEqual(pick(m), 'OPEN', 'hybrid ' + m));
[17, 19].forEach((m) => assert.notStrictEqual(pick(m), 'CLOSED', 'hybrid ' + m));
console.log('exhaust hybrid: all passed');
