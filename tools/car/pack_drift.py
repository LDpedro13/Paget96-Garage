#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
# Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
"""Pack what render_drift.py made into renderer/prebuilt/garage_drift.bin (read by apps/p96_datalog/driftcar.js).

    python tools/car/pack_drift.py <render dir> [--out file]

Every picture is cut to what it holds and deflated on its own after the Sub filter (each byte less the one a pixel to the
left). File: b'G20DRV01', uint32 LE index length, the index (JSON), then the pictures. The index: the camera (elev, dist,
target, pxm), w and h of the whole picture, step, steers, and per yaw { b, m, t, k, w: [...] }, each [offset, length, x, y, w, h]
(b and w: premultiplied RGBA; m, t, k: one byte a pixel, m in b's own box).
"""
import json
import os
import sys
import zlib

import numpy as np
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
src = sys.argv[1]
out = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else os.path.join(ROOT, 'renderer', 'prebuilt', 'garage_drift.bin')
meta = json.load(open(os.path.join(src, 'meta.json'), encoding='utf-8'))
blobs, off = [], 0


def put(a, x, y):
    """a: h x w x c bytes."""
    global off
    h, w, c = a.shape
    d = a.astype(np.int16)
    d[:, 1:] -= a[:, :-1].astype(np.int16)
    z = zlib.compress((d % 256).astype(np.uint8).tobytes(), 9)
    blobs.append(z)
    off += len(z)
    return [off - len(z), len(z), int(x), int(y), w, h]


def box(mask, pad=1):
    ys, xs = np.nonzero(mask)
    if not len(ys):
        return None
    return max(0, xs.min() - pad), max(0, ys.min() - pad), min(mask.shape[1], xs.max() + 1 + pad), min(mask.shape[0], ys.max() + 1 + pad)


def rgba(name):
    a = np.asarray(Image.open(os.path.join(src, name + '.png')).convert('RGBA')).astype(np.float32)
    a = np.concatenate([a[..., :3] * a[..., 3:] / 255, a[..., 3:]], axis=2)
    return a


def gray(name, floor):
    a = np.asarray(Image.open(os.path.join(src, name + '.png')).convert('RGBA')).astype(np.float32)
    g = (a[..., :3].max(axis=2) * a[..., 3] / 255)
    g[g < floor] = 0
    return (g // 4 * 4).astype(np.uint8)


index = {k: meta[k] for k in ('w', 'h', 'elev', 'dist', 'target', 'pxm', 'step', 'steers', 'axles', 'track')}
index['frames'] = []
for yaw in meta['yaws']:
    n = '%04d' % round(yaw * 10)
    b = rgba('b_' + n)
    # the shadow's faint outer part fades to nothing, or it would spread the picture wide
    al = b[..., 3]
    k = np.where(al >= 110, 1, np.clip((al - 30) / 80, 0, 1))
    b = (b * k[..., None]).astype(np.uint8)
    b[..., :3] = b[..., :3] // 4 * 4
    x0, y0, x1, y1 = box(b[..., 3] > 2)
    f = {'b': put(b[y0:y1, x0:x1], x0, y0), 'm': put(gray('m_' + n, 16)[y0:y1, x0:x1, None], x0, y0)}
    for q in ('t', 'k'):
        g = gray(q + '_' + n, 10)
        bx = box(g)
        f[q] = put(g[bx[1]:bx[3], bx[0]:bx[2], None], bx[0], bx[1]) if bx else None
    f['w'] = []
    for i in range(len(meta['steers'])):
        w = rgba('w_%s_%02d' % (n, i)).astype(np.uint8)
        w[..., :3] = w[..., :3] // 4 * 4
        bx = box(w[..., 3] > 8)
        f['w'].append(put(w[bx[1]:bx[3], bx[0]:bx[2]], bx[0], bx[1]) if bx else None)
    index['frames'].append(f)
ib = json.dumps(index, separators=(',', ':')).encode()
with open(out, 'wb') as fh:
    fh.write(b'G20DRV01' + len(ib).to_bytes(4, 'little') + ib)
    for z in blobs:
        fh.write(z)
print('wrote %s: %d angles, %.2f MB' % (out, len(index['frames']), os.path.getsize(out) / 1e6))
