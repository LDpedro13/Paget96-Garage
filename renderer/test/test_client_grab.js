'use strict';
// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage, p96-renderd. See NOTICE.
/*
 * js/mgu_render_client.js grab(on, hold) (mgu-store PR 307): the parts named go as X_GRAB's second word, none named
 * sends one word as before (an older renderer reads only that), an unknown part throws.
 *   node test/test_client_grab.js
 */
const { RenderClient } = require('../js/mgu_render_client');

let fails = 0;
const check = (cond, what) => { console.log((cond ? 'ok   ' : 'FAIL ') + what); if (!cond) fails++; };

const X_GRAB = 0x4d520002;
const sent = [];
const sock = {
    write(b) {
        for (let o = 0; o + 8 <= b.length;) {
            const type = b.readUInt32LE(o), len = b.readUInt32LE(o + 4);
            if (type === X_GRAB) { const w = []; for (let k = 0; k < len; k += 4) w.push(b.readUInt32LE(o + 8 + k)); sent.push(w); }
            o += 8 + len;
        }
        return true;
    },
    destroy() {},
};
const gpu = new RenderClient('test', { info() {}, warn() {} }, {});
gpu.sock = sock;
gpu.connected = gpu.ready = gpu.native = true;
const last = () => JSON.stringify(sent[sent.length - 1]);

gpu.grab(true);
check(last() === '[1]', 'all three: one word');
gpu.grab(true, ['knob', 'press']);
check(last() === '[1,3]', 'knob and press: hold 3');
gpu.grab(true, 'tilt');
check(last() === '[1,4]', 'tilt alone: hold 4');
let threw = false;
try { gpu.grab(true, 'wheel'); } catch (e) { threw = e instanceof TypeError; }
check(threw, 'an unknown part throws');
gpu.grab(false);
check(last() === '[0]', 'released: one word 0');

console.log(fails ? 'test_client_grab: ' + fails + ' failed' : 'test_client_grab: all passed');
process.exit(fails ? 1 : 0);
