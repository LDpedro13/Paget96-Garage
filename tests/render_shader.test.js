// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
/**
 * p96-renderd's shaders stay inside what OpenGL ES 2 promises every GPU, and are never made while driving.
 * A whole-HUD shader of about 70 uniform vectors restarted a G21's instrument cluster twice (DarkMuse1 idrive7-apps-ru,
 * 2026-11-09): our rule is 16 uniform vectors a stage at most (ES 2's fragment minimum) unless tried on a car first.
 * The renderer has one program, its vertex and fragment shader in renderer/src/gfx.c, made once in gfx_init at start
 * (main, or replay on a PC); no message lets an app send a shader of its own.
 *   node tests/render_shader.test.js
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const SRC = path.join(__dirname, '..', 'renderer', 'src');
let failed = 0;
function check(name, fn) { try { fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + ': ' + (e && e.message || e)); } }

const gfx = fs.readFileSync(path.join(SRC, 'gfx.c'), 'utf8');
/** the GLSL of `static const char *NAME = "..." "...";`: its string literals joined, C comments between them skipped */
function glsl(name) {
    const m = new RegExp('static const char \\*' + name + ' =([\\s\\S]*?";)\\s*\\n').exec(gfx);
    assert.ok(m, name + ' not found in gfx.c');
    const body = m[1].replace(/\/\*[\s\S]*?\*\//g, '');
    let out = '';
    body.replace(/"((?:[^"\\]|\\.)*)"/g, (_, s) => { out += s.replace(/\\n/g, '\n').replace(/\\"/g, '"'); return ''; });
    return out;
}
const SIZE = { float: 1, int: 1, bool: 1, vec2: 1, vec3: 1, vec4: 1, ivec2: 1, ivec3: 1, ivec4: 1, bvec2: 1, bvec3: 1, bvec4: 1, mat2: 2, mat3: 3, mat4: 4 };
/** declarations of one storage qualifier: { vectors (sampler excluded), samplers, names } */
function count(src, qual) {
    const r = { vectors: 0, samplers: 0, names: [] };
    const re = new RegExp('\\b' + qual + '\\s+(?:(?:lowp|mediump|highp)\\s+)?(\\w+)\\s+([^;]+);', 'g');
    let m;
    while ((m = re.exec(src))) {
        const type = m[1];
        m[2].split(',').forEach((d) => {
            const a = /^\s*(\w+)\s*(?:\[\s*(\d+)\s*\])?\s*$/.exec(d);
            assert.ok(a, 'cannot read the ' + qual + ' declaration "' + d.trim() + '"');
            const n = a[2] ? +a[2] : 1;
            r.names.push(a[1]);
            if (/^sampler/.test(type)) r.samplers += n;
            else { assert.ok(SIZE[type], 'unknown ' + qual + ' type ' + type); r.vectors += SIZE[type] * n; }
        });
    }
    return r;
}
const VS = glsl('VS'), FS = glsl('FS');

check('the vertex shader: 16 uniform vectors at most (ours is the stricter rule, ES 2 promises 128 there)', () => {
    const u = count(VS, 'uniform');
    assert.ok(u.names.length > 0, 'no uniform read: the parser missed the shader');
    assert.ok(u.vectors <= 16, u.vectors + ' uniform vectors: ' + u.names.join(', '));
    assert.strictEqual(u.samplers, 0, 'no texture in the vertex shader (ES 2 promises none there)');
});
check('the fragment shader: 16 uniform vectors and 8 textures at most (ES 2\'s minimums)', () => {
    const u = count(FS, 'uniform');
    assert.ok(u.names.length > 0, 'no uniform read: the parser missed the shader');
    assert.ok(u.vectors <= 16, u.vectors + ' uniform vectors: ' + u.names.join(', '));
    assert.ok(u.samplers <= 8, u.samplers + ' samplers');
});
check('8 vertex attributes and 8 varyings at most (ES 2\'s minimums; a varying counted as a whole vector)', () => {
    const a = count(VS, 'attribute'), v = count(VS, 'varying'), f = count(FS, 'varying');
    assert.ok(a.names.length <= 8, a.names.length + ' attributes');
    assert.ok(v.names.length <= 8, v.names.length + ' varyings');
    assert.deepStrictEqual(f.names.slice().sort(), v.names.slice().sort(), 'the stages\' varyings match');
});
check('no loop in either shader (a loop a pixel is what the cluster-restarting shader had)', () => {
    [VS, FS].forEach((s) => assert.ok(!/\b(for|while)\s*\(/.test(s)));
});
check('shaders are compiled in one place, gfx_init, and gfx_init runs only at start (main, replay)', () => {
    const files = fs.readdirSync(SRC).filter((f) => /\.c$/.test(f));
    const compiles = [];
    files.forEach((f) => { (fs.readFileSync(path.join(SRC, f), 'utf8').match(/\bglCompileShader\s*\(/g) || []).forEach(() => compiles.push(f)); });
    assert.deepStrictEqual(compiles, ['gfx.c']);
    assert.ok(/static GLuint shader\(GLenum t, const char \*src\)/.test(gfx));
    const callers = (gfx.match(/\bshader\(GL_(VERTEX|FRAGMENT)_SHADER/g) || []).length;
    assert.strictEqual(callers, 2, 'the two stages, once each');
    const inits = [];
    files.forEach((f) => {
        const lines = fs.readFileSync(path.join(SRC, f), 'utf8').split('\n');
        let fn = '';
        lines.forEach((l) => {
            // a function's own line starts at column 0 with its type (statements inside are indented)
            const d = /^(?:static\s+)?(?:inline\s+)?[A-Za-z_][\w ]*?\**\s*\b(\w+)\s*\([^;]*\)\s*\{/.exec(l);
            if (d) fn = d[1];
            if (/\bgfx_init\s*\(\s*\)/.test(l) && !/^int gfx_init/.test(l)) inits.push(f + ':' + fn);
        });
    });
    assert.ok(inits.length > 0, 'no gfx_init call found');
    inits.forEach((w) => assert.ok(w === 'main.c:main' || w === 'main.c:replay', 'gfx_init called from ' + w));
});
check('no message lets an app send a shader (proto.h has no shader op)', () => {
    const proto = fs.readFileSync(path.join(SRC, 'proto.h'), 'utf8');
    assert.ok(!/shader|glsl|program/i.test(proto.replace(/\/\*[\s\S]*?\*\//g, '')));
});
console.log(failed ? failed + ' failed' : 'all passed');
process.exit(failed ? 1 : 0);
