// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
/**
 * The Store catalog's offers (T62, tools/publish_catalog.py): every app still being built ("draft") is listed as an
 * offer with a status and no download, and no published app is ever an offer. Needs python3. Node 8:
 *
 *   node tests/offers.test.js
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const ROOT = path.join(__dirname, '..');

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'p96-offers-'));
const py = 'import json, sys; sys.path.insert(0, "tools"); import publish_catalog as P\n' +
    'print(json.dumps({"offers": P.offers(sys.argv[1]), "apps": [a["id"] for a in P.apps()]}))';
const got = JSON.parse(cp.execFileSync('python3', ['-c', py, out], { cwd: ROOT }).toString());
const drafts = fs.readdirSync(path.join(ROOT, 'apps')).filter((id) => {
    const f = path.join(ROOT, 'apps', id, 'app.json');
    return fs.existsSync(f) && JSON.parse(fs.readFileSync(f, 'utf8')).draft;
});

assert.deepStrictEqual(got.offers.map((o) => o.id).sort(), drafts.sort(), 'every draft app is an offer');
got.offers.forEach((o) => {
    assert.strictEqual(o.kind, 'app');
    assert.ok(o.title && o.status, o.id + ': title and status');
    assert.ok(!o.artifact && !o.buyUrl, o.id + ': no download, no buy link');
    assert.ok(got.apps.indexOf(o.id) < 0, o.id + ': not also a component');
    if (o.icon) assert.ok(fs.existsSync(path.join(out, o.icon)), o.id + ': icon beside the catalog');
});
console.log('ok   ' + got.offers.length + ' offer(s): ' + got.offers.map((o) => o.id).join(', '));
