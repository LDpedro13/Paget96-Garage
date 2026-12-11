// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';

// The offline speed limit (T303, lib/speedlimit.js): the pack reads back what was built, the matcher keeps the road
// it is on next to a parallel one, follows a turn after two updates, respects one way roads, falls back to the
// country default as an inferred limit, holds the road through a short gap and a tunnel, and never shows red for a
// limit it does not know.
//   node tests/speedlimit.test.js

const assert = require('assert');
const S = require('../lib/speedlimit.js');

const LAT0 = 44.8, LON0 = 20.4;
// metres east/north of the origin to Mercator decimetres (the scale at this latitude)
const O = S.toXY(LAT0, LON0), K = 10 / Math.cos(LAT0 * Math.PI / 180);
const P = (e, n) => [Math.round(O[0] + e * K), Math.round(O[1] + n * K)];
// back from metres to lat/lon for a fix
function fix(t, e, n, speed, heading) {
    const x = (O[0] + e * K) / 10, y = (O[1] + n * K) / 10;
    const lon = x / 6378137 * 180 / Math.PI, lat = (2 * Math.atan(Math.exp(y / 6378137)) - Math.PI / 2) * 180 / Math.PI;
    const f = { t: t, lat: lat, lon: lon, speed: speed };
    if (typeof heading === 'number') f.heading = heading;
    return f;
}

const C = S.CLASS.indexOf.bind(S.CLASS);
// a main road going east (two pieces, 50 limit), a parallel service road 12 m north (no limit tagged, urban),
// a side road turning north at 400 m (one way north, 30), a motorway far away with no limit tagged, a tunnel road
const roads = [
    { pts: [P(0, 0), P(250, 0)], cls: C('primary'), flags: S.FLAG.urban, fwd: 50, back: 50, srcFwd: 1, srcBack: 1, way: 1 },
    { pts: [P(250, 0), P(500, 0)], cls: C('primary'), flags: S.FLAG.urban, fwd: 50, back: 50, srcFwd: 1, srcBack: 1, way: 1 },
    { pts: [P(0, 12), P(500, 12)], cls: C('service'), flags: S.FLAG.urban, way: 2 },
    { pts: [P(400, 0), P(400, 300)], cls: C('residential'), flags: S.FLAG.urban | S.FLAG.oneway, fwd: 30, srcFwd: 1, way: 3 },
    { pts: [P(0, 2000), P(500, 2000)], cls: C('motorway'), flags: S.FLAG.oneway, way: 4 },
    { pts: [P(0, 4000), P(500, 4000)], cls: C('primary'), flags: S.FLAG.tunnel, fwd: 80, back: 80, srcFwd: 1, srcBack: 1, way: 5 },
];
const meta = { defaults: { urban: 50, rural: 80, motorway: 130, living: 10 }, country: 'RS' };

function pack() { return new S.Pack(S.build(roads, meta)); }

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('the pack reads back what was built', () => {
    const p = pack();
    assert.strictEqual(p.meta.pieces, roads.length);
    assert.strictEqual(p.meta.country, 'RS');
    assert.ok(/OpenStreetMap/.test(p.meta.attribution));
    const pc = p.piece(3);
    assert.strictEqual(pc.fwd, 30); assert.strictEqual(pc.way, 3); assert.ok(pc.flags & S.FLAG.oneway);
    assert.deepStrictEqual(p.points(pc)[1], P(400, 300));
    assert.ok(p.near(P(100, 0)[0], P(100, 0)[1], 100).indexOf(0) >= 0);
    assert.strictEqual(p.near(P(100, 0)[0], P(100, 0)[1], 100).indexOf(4), -1, 'the motorway 2 km away is not near');
});

test('a broken pack is refused', () => {
    assert.throws(() => new S.Pack(Buffer.from('nope')));
    const b = S.build(roads, meta);
    assert.throws(() => new S.Pack(b.slice(0, b.length - 3)));
});

test('driving the main road shows 50, the parallel road 12 m away does not take over', () => {
    const m = new S.Matcher(pack());
    let v, t = 0;
    for (let e = 10; e <= 300; e += 15) { v = m.update(fix(t += 500, e, 4, 50, 90)); assert.ok(v, 'a road at ' + e); assert.strictEqual(v.way, 1, 'main road at ' + e); }
    assert.strictEqual(v.limit, 50); assert.strictEqual(v.inferred, false);
});

test('the parallel road alone gives the urban default, marked as inferred', () => {
    const m = new S.Matcher(pack());
    let v, t = 0;
    for (let e = 10; e <= 100; e += 15) v = m.update(fix(t += 500, e, 13, 30, 90));
    assert.strictEqual(v.way, 2); assert.strictEqual(v.limit, 50); assert.strictEqual(v.inferred, true);
});

test('a turn into the side road is taken after two updates, its 30 shows', () => {
    const m = new S.Matcher(pack());
    let v, t = 0;
    for (let e = 300; e <= 400; e += 15) m.update(fix(t += 500, e, 1, 30, 90));
    const seen = [];
    for (let n = 15; n <= 120; n += 15) { v = m.update(fix(t += 500, 401, n, 30, 0)); seen.push(v.way); }
    assert.strictEqual(v.way, 3); assert.strictEqual(v.limit, 30);
});

test('a closer road that is still a candidate takes over only after winning two updates', () => {
    const m = new S.Matcher(pack());
    let v, t = 0;
    for (let e = 10; e <= 100; e += 15) v = m.update(fix(t += 500, e, 2, 40, 90));
    assert.strictEqual(v.way, 1);
    v = m.update(fix(t += 500, 115, 10, 40, 90));
    assert.strictEqual(v.way, 1, 'one win is not enough');
    v = m.update(fix(t += 500, 130, 10, 40, 90));
    assert.strictEqual(v.way, 2, 'the second win switches');
});

test('F310: a parallel road with another limit about as near shows no limit, a clear gap shows it again', () => {
    // a 50 road and a 70 road 8 m apart, both two way, going east
    const two = [
        { pts: [P(0, 0), P(500, 0)], cls: C('primary'), flags: S.FLAG.urban, fwd: 50, back: 50, srcFwd: 1, srcBack: 1, way: 11 },
        { pts: [P(0, 8), P(500, 8)], cls: C('primary'), fwd: 70, back: 70, srcFwd: 1, srcBack: 1, way: 12 },
    ];
    const m = new S.Matcher(new S.Pack(S.build(two, meta)));
    let v, t = 0;
    for (let e = 10; e <= 100; e += 15) v = m.update(fix(t += 500, e, 3, 50, 90));
    assert.strictEqual(v.way, 11, 'the nearer road is still the one taken');
    assert.strictEqual(v.limit, 0, 'no limit while the other is only 2 m further');
    assert.strictEqual(v.unsure, true);
    assert.strictEqual(S.over(90, v.limit, 0), false, 'never red while unsure');
    // the second road is 20 m further: not tied any more, its own limit shows
    const far = [two[0], Object.assign({}, two[1], { pts: [P(0, 22), P(500, 22)] })];
    const m2 = new S.Matcher(new S.Pack(S.build(far, meta)));
    for (let e = 10; e <= 100; e += 15) v = m2.update(fix(t += 500, e, 1, 50, 90));
    assert.strictEqual(v.way, 11); assert.strictEqual(v.limit, 50); assert.ok(!v.unsure);
    // the same limit on both: nothing to choose between, the limit shows
    const same = [two[0], Object.assign({}, two[1], { fwd: 50, back: 50 })];
    const m3 = new S.Matcher(new S.Pack(S.build(same, meta)));
    for (let e = 10; e <= 100; e += 15) v = m3.update(fix(t += 500, e, 3, 50, 90));
    assert.strictEqual(v.limit, 50); assert.ok(!v.unsure);
});

test('the one way side road is no candidate driving against it', () => {
    const m = new S.Matcher(pack());
    let v, t = 0;
    for (let n = 200; n >= 50; n -= 15) v = m.update(fix(t += 500, 400, n, 40, 180));
    assert.strictEqual(v, null);
});

test('a motorway with no limit tagged gives the country motorway default', () => {
    const m = new S.Matcher(pack());
    let v, t = 0;
    for (let e = 0; e <= 400; e += 30) v = m.update(fix(t += 500, e, 2001, 120, 90));
    assert.strictEqual(v.limit, 130); assert.strictEqual(v.inferred, true); assert.strictEqual(v.cls, 'motorway');
    const m2 = new S.Matcher(pack(), { defaults: { motorway: 110 } });
    for (let e = 0; e <= 400; e += 30) v = m2.update(fix(t += 500, e, 2001, 120, 90));
    assert.strictEqual(v.limit, 110, 'a setting overrides the pack');
});

test('no position: the road holds 15 s, in a tunnel 10 minutes', () => {
    const m = new S.Matcher(pack());
    let t = 0;
    for (let e = 10; e <= 100; e += 15) m.update(fix(t += 500, e, 0, 50, 90));
    assert.ok(m.update({ t: t + 10000 }));
    assert.strictEqual(m.update({ t: t + 16000 }), null);
    const m2 = new S.Matcher(pack());
    t = 0;
    for (let e = 10; e <= 100; e += 15) m2.update(fix(t += 500, e, 4000, 60, 90));
    assert.strictEqual(m2.update({ t: t + 300000 }).limit, 80);
    assert.strictEqual(m2.update({ t: t + 601000 }), null);
});

test('slow, with no heading: the bearing of the last metres decides the side', () => {
    const m = new S.Matcher(pack());
    let v, t = 0;
    for (let e = 10; e <= 40; e += 3) v = m.update(fix(t += 500, e, 2, 5));
    assert.strictEqual(v.way, 1); assert.strictEqual(v.limit, 50);
});

test('red only over a known limit by the margin', () => {
    assert.strictEqual(S.over(54, 50, 5), false);
    assert.strictEqual(S.over(55, 50, 5), true);
    assert.strictEqual(S.over(200, 255, 5), false, 'no limit');
    assert.strictEqual(S.over(200, 0, 5), false, 'not known');
});

test('a replayed drive: on the main road, the turn, and gone off the map', () => {
    const m = new S.Matcher(pack());
    const out = [];
    let t = 0;
    for (let e = 0; e <= 395; e += 14) out.push(m.update(fix(t += 500, e, 1.5 + Math.sin(e) * 2, 45, 90 + Math.sin(e) * 5)));
    for (let n = 10; n <= 290; n += 14) out.push(m.update(fix(t += 500, 401 + Math.cos(n), n, 28, 0 + Math.cos(n) * 6)));
    for (let n = 500; n <= 600; n += 14) out.push(m.update(fix(t += 500, 401, n, 28, 0)));
    const ways = out.map((v) => v ? v.way : 0);
    assert.ok(ways.slice(0, 25).every((w) => w === 1), 'main road: ' + ways.slice(0, 25).join(','));
    assert.ok(ways.slice(32, 49).every((w) => w === 3), 'side road: ' + ways.slice(32, 49).join(','));
    assert.ok(ways.slice(-3).every((w) => w === 3 || w === 0), 'held then let go');
});

test('the PC builder: maxspeed tags, one way, urban by a village, cut and simplified, back through the matcher', () => {
    const B = require('../tools/speedpack.js');
    assert.deepStrictEqual(B.speed('50'), { kmh: 50, src: S.SRC.number });
    assert.strictEqual(B.speed('30 mph').kmh, 48);
    assert.strictEqual(B.speed('none').kmh, 255);
    assert.strictEqual(B.speed('RS:urban', { urban: 50 }).kmh, 50);
    assert.strictEqual(B.speed('RS:urban', { urban: 50 }).src, S.SRC.zone);
    assert.strictEqual(B.speed('signals').src, S.SRC.variable);
    let nodes = '', refs = '';
    for (let i = 0; i < 40; i++) { const f = fix(0, i * 30, i % 2 ? 0.3 : 0, 0); nodes += '<node id="' + (i + 1) + '" lat="' + f.lat + '" lon="' + f.lon + '"/>'; refs += '<nd ref="' + (i + 1) + '"/>'; }
    const v = fix(0, 200, 100, 0);
    const xml = '<osm>' + nodes + '<node id="99" lat="' + v.lat + '" lon="' + v.lon + '"><tag k="place" v="village"/></node>' +
        '<way id="7">' + refs + '<tag k="highway" v="secondary"/><tag k="maxspeed:forward" v="60"/><tag k="oneway" v="yes"/></way>' +
        '<way id="8"><nd ref="1"/><nd ref="2"/><tag k="highway" v="speed_camera"/></way></osm>';
    const list = B.pieces(B.parse(xml), {});
    assert.strictEqual(B.pieces(B.parse(xml.replace('v="secondary"', 'v="service"').replace('<tag k="maxspeed:forward" v="60"/>', '')), {}).length, 0, 'an untagged service road is left out');
    assert.ok(list.length >= 3, 'a 1.2 km road is cut into pieces of 500 m at most: ' + list.length);
    assert.ok(list.every((p) => p.way === 7), 'only the road, no camera');
    assert.ok(list[0].pts.length <= 3, 'the 0.3 m zigzag is simplified away');
    assert.ok(list.some((p) => p.flags & S.FLAG.urban) && list.some((p) => !(p.flags & S.FLAG.urban)), 'urban only near the village');
    const m = new S.Matcher(new S.Pack(S.build(list, { defaults: { rural: 80 } })));
    let r, t = 0;
    for (let e = 10; e <= 200; e += 15) r = m.update(fix(t += 500, e, 1, 60, 90));
    assert.strictEqual(r.limit, 60);
});

test('F309: a conditional limit (school street, night) makes the piece variable, shown as not certain', () => {
    const B = require('../tools/speedpack.js');
    let nodes = '', refs = '';
    for (let i = 0; i < 10; i++) { const f = fix(0, i * 30, 0, 0); nodes += '<node id="' + (i + 1) + '" lat="' + f.lat + '" lon="' + f.lon + '"/>'; refs += '<nd ref="' + (i + 1) + '"/>'; }
    const way = (extra) => '<osm>' + nodes + '<way id="9">' + refs + '<tag k="highway" v="residential"/><tag k="maxspeed" v="50"/>' + extra + '</way></osm>';
    const cond = B.pieces(B.parse(way('<tag k="maxspeed:conditional" v="30 @ (Mo-Fr 07:00-17:00)"/>')), {});
    assert.ok(cond.length > 0);
    assert.ok(cond.every((p) => p.fwd === 50 && p.srcFwd === S.SRC.variable && p.srcBack === S.SRC.variable), 'both ways variable, the base kept');
    const one = B.pieces(B.parse(way('<tag k="maxspeed:forward:conditional" v="30 @ (22:00-06:00)"/>')), {});
    assert.ok(one.every((p) => p.srcFwd === S.SRC.variable && p.srcBack === S.SRC.number), 'only the tagged way');
    const plain = B.pieces(B.parse(way('')), {});
    assert.ok(plain.every((p) => p.srcFwd === S.SRC.number), 'no condition: a number as before');
    const at = (list) => { const m = new S.Matcher(new S.Pack(S.build(list, meta))); let v, t = 0; for (let e = 10; e <= 200; e += 15) v = m.update(fix(t += 500, e, 1, 60, 90)); return v; };
    const v = at(cond);
    assert.strictEqual(v.limit, 50); assert.strictEqual(v.variable, true); assert.strictEqual(v.inferred, true, 'grey ring, not the mapped red one');
    const p = at(plain);
    assert.strictEqual(p.variable, false); assert.strictEqual(p.inferred, false);
});

test('I286: a ramp never takes the motorway or expressway default, a trunk outside town takes the trunk one', () => {
    const B = require('../tools/speedpack.js');
    const d = B.COUNTRIES.RO;
    const r = [
        { pts: [P(0, 0), P(300, 0)], cls: C('motorway'), flags: S.FLAG.oneway | S.FLAG.ramp, way: 11 },
        { pts: [P(0, 500), P(300, 500)], cls: C('trunk'), flags: S.FLAG.expressway, way: 12 },
        { pts: [P(0, 1000), P(300, 1000)], cls: C('trunk'), flags: 0, way: 13 },
        { pts: [P(0, 1500), P(300, 1500)], cls: C('trunk'), flags: S.FLAG.urban, way: 14 },
        { pts: [P(0, 2000), P(300, 2000)], cls: C('motorway'), flags: S.FLAG.ramp, fwd: 70, srcFwd: 1, way: 15 },
    ];
    const pk = new S.Pack(S.build(r, { defaults: d }));
    const at = (n) => { const m = new S.Matcher(pk); let v, t = 0; for (let e = 10; e <= 200; e += 15) v = m.update(fix(t += 500, e, n, 60, 90)); return v; };
    assert.strictEqual(at(0).limit, 90, 'ramp outside town: rural');
    assert.strictEqual(at(500).limit, 120, 'expressway');
    assert.strictEqual(at(1000).limit, 100, 'trunk (European road)');
    assert.strictEqual(at(1500).limit, 50, 'trunk in town');
    const tagged = at(2000);
    assert.strictEqual(tagged.limit, 70); assert.strictEqual(tagged.inferred, false, 'a tagged number wins');
});

test('version 2: a step longer than 2 bytes hold is split, far apart cells cost nothing', () => {
    const long = [{ pts: [P(0, 0), P(5000, 0)], cls: C('motorway'), flags: S.FLAG.oneway, fwd: 130, srcFwd: 1, way: 21 },
        { pts: [P(200000, 200000), P(200300, 200000)], cls: C('primary'), fwd: 70, back: 70, srcFwd: 1, srcBack: 1, way: 22 }];
    const b = S.build(long, {});
    const pk = new S.Pack(b);
    assert.ok(pk.meta.cells < 30, 'only cells with a road: ' + pk.meta.cells);
    const pts = pk.points(pk.piece(0));
    assert.ok(pts.length > 2, 'split: ' + pts.length);
    assert.deepStrictEqual(pts[pts.length - 1], P(5000, 0));
    const m = new S.Matcher(pk);
    let v, t = 0;
    for (let e = 199990; e <= 200200; e += 15) v = m.update(fix(t += 500, e, 200001, 60, 90));
    assert.strictEqual(v.limit, 70);
});

test('Node 8 syntax: no optional chaining, no ?? and no object spread', () => {
    const src = require('fs').readFileSync(require.resolve('../lib/speedlimit.js'), 'utf8').replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, '');
    assert.ok(!/\?\.[a-zA-Z_\[(]/.test(src)); assert.ok(!/\?\?/.test(src)); assert.ok(!/\{\s*\.\.\./.test(src));
});

(async () => {
    let fail = 0;
    for (const [name, fn] of tests) {
        try { await fn(); console.log('ok   ' + name); } catch (e) { fail++; console.log('FAIL ' + name + '\n     ' + (e && e.message)); }
    }
    console.log(fail ? fail + ' failed' : tests.length + ' passed');
    process.exit(fail ? 1 : 0);
})();
