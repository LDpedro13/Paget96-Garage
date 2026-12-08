// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
/**
 * The Store catalog names the head units each app is for exactly as its app.json does (tools/publish_catalog.py hmi()).
 * The catalog once said ID7 for every app, so on an iDrive 8 the Store hid every Garage app on Releases and showed only
 * the renderer. Needs python3. Node 8:
 *
 *   node tests/catalog_hmi.test.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const ROOT = path.join(__dirname, '..');

const py = 'import json, sys; sys.path.insert(0, "tools"); import publish_catalog as P\n' +
    'print(json.dumps({a["id"]: P.hmi(a) for a in P.specs()}))';
const got = JSON.parse(cp.execFileSync('python3', ['-c', py], { cwd: ROOT }).toString());
let n = 0;
fs.readdirSync(path.join(ROOT, 'apps')).forEach((id) => {
    const f = path.join(ROOT, 'apps', id, 'app.json');
    if (!fs.existsSync(f)) return;
    const want = JSON.parse(fs.readFileSync(f, 'utf8')).mguHmi || ['ID7'];
    assert.deepStrictEqual(got[id], want, id + ': catalog mguHmi as app.json');
    n++;
});
const src = fs.readFileSync(path.join(ROOT, 'tools', 'publish_catalog.py'), 'utf8');
assert.ok(!/'mguHmi': \['ID7'\]/.test(src), 'no app entry with a fixed ID7');
console.log('ok   ' + n + ' app(s): catalog mguHmi as app.json');
