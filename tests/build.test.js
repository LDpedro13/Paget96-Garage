// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
/**
 * tools/build.py and the kit's packing keep OS junk out of packages (after mgu-store PR 123): Thumbs.db and
 * desktop.ini from Windows, .DS_Store and ._ AppleDouble files from macOS. An app folder with such files is staged
 * without them (and without README.md, as before), and the kit's archive filter drops them from what it packs.
 * Needs python3.
 *   node tests/build.test.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const cp = require('child_process');
// a folder and the ones above it (Node 8's mkdirSync has no recursive)
const mkdirs = (d) => { if (fs.existsSync(d)) return; mkdirs(path.dirname(d)); fs.mkdirSync(d); };

const ROOT = path.join(__dirname, '..');
let failed = 0;
function check(name, fn) { try { fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + (e && e.stack || e)); } }
function py(code, args) {
    return cp.execFileSync('python3', ['-c', code].concat(args || []), { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
}
try { py('pass'); } catch (e) { console.log('skip build.test.js: no python3'); process.exit(0); }

const JUNK = ['Thumbs.db', 'thumbs.db', 'desktop.ini', 'Desktop.ini', '.DS_Store', '._main.js', 'ehthumbs.db'];
const KEEP = ['main.js', 'app.json', 'pages.js', 'thumbs.js', '.keep', 'icon.png'];

check('tools/build.py stages an app without OS junk, at any depth, and without README.md', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'p96build-'));
    const app = path.join(tmp, 'apps', 'p96_x');
    mkdirs(path.join(app, 'data', 'deep'));
    mkdirs(path.join(tmp, 'lib'));
    mkdirs(path.join(tmp, 'kit'));
    fs.writeFileSync(path.join(app, 'app.json'), '{}');
    KEEP.concat(JUNK, ['README.md']).forEach((n) => fs.writeFileSync(path.join(app, n), 'x'));
    JUNK.concat(['table.json']).forEach((n) => fs.writeFileSync(path.join(app, 'data', 'deep', n), 'x'));
    fs.readdirSync(path.join(ROOT, 'lib')).forEach((n) => fs.copyFileSync(path.join(ROOT, 'lib', n), path.join(tmp, 'lib', n)));
    const out = py([
        'import importlib.util, json, os, sys',
        'spec = importlib.util.spec_from_file_location("garage_build", sys.argv[1])',
        'b = importlib.util.module_from_spec(spec); spec.loader.exec_module(b)',
        'b.ROOT = sys.argv[2]; b.STAGE = os.path.join(sys.argv[2], ".stage")',
        'b.stage(["p96_x"])',
        'top = os.path.join(b.STAGE, "apps", "p96_x")',
        'print(json.dumps([sorted(os.listdir(top)), sorted(os.listdir(os.path.join(top, "data", "deep")))]))',
    ].join('\n'), [path.join(ROOT, 'tools', 'build.py'), tmp]);
    const got = JSON.parse(out);
    KEEP.forEach((n) => assert.ok(got[0].indexOf(n) >= 0, n + ' kept'));
    JUNK.concat(['README.md']).forEach((n) => assert.ok(got[0].indexOf(n) < 0, n + ' dropped'));
    assert.deepStrictEqual(got[1], ['table.json']);
    fs.rmSync ? fs.rmSync(tmp, { recursive: true, force: true }) : null;
});

check('the kit\'s archive filter drops the same names and keeps the rest', () => {
    // the filter is local to the kit's build(); read it from the source and run it on tar entries
    // (CRLF in a Windows checkout)
    const src = fs.readFileSync(path.join(ROOT, 'kit', 'tools', 'build.py'), 'utf8').replace(/\r\n/g, '\n');
    const m = /\n( {4}def no_os_junk\(ti\):\n(?: {8}.*\n)+)/.exec(src);
    assert.ok(m, 'no_os_junk in kit/tools/build.py');
    assert.ok((src.match(/filter=no_os_junk/g) || []).length === 2, 'both archives filtered');
    const body = m[1].replace(/^ {4}/gm, '');
    const out = py(['import json, os, sys, tarfile', body,
        'names = json.loads(sys.argv[1])',
        'print(json.dumps([n for n in names if no_os_junk(tarfile.TarInfo("package/javascript/kit/fonts/" + n)) is not None]))',
    ].join('\n'), [JSON.stringify(KEEP.concat(JUNK))]);
    assert.deepStrictEqual(JSON.parse(out), KEEP);
});

console.log(failed ? failed + ' failed' : 'all passed');
process.exit(failed ? 1 : 0);
