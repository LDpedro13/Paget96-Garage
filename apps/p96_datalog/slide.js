// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
/**
 * How far the car is sideways: its slip angle, from what the car reports on its own (speed, yaw rate, sideways g, the
 * steering wheel), the slides made of it, and each wheel's speed. Read only; every number here is an estimate.
 *
 *   const s = new Slide({ saved, rand });      saved: what learned() gave the last time
 *   s.feed(t, { speed, yaw, gLat, steer, wheels })   t ms; km/h, degrees a second, g, degrees, raw { FL, FR, RL, RR }
 *   s.ready      the directions of the signals are known (a few normal corners)
 *   s.now        { angle, front, rear, counter } in degrees; angle + : the nose points left of where the car goes
 *   s.wheels(raw) -> km/h per wheel, null until the scale is learned on a straight
 *   s.live       the slide going on now, s.list the finished ones (newest last), s.best
 *   s.learned()  the directions and the wheel scale, to keep
 *
 * The angle: sideways speed is summed from what the g sensor and the yaw rate say. A sum wanders, so while the car goes
 * where it is steered it is pulled back to what a car without a slide has. In a slide the rear is loose but the front
 * wheels still roll about where they point, so there it is held, loosely, by the steering.
 * Nothing is assumed about which way a signal counts: the yaw rate has to agree with the steering and the sideways g with
 * the yaw rate over many samples first. The wheels' scale is not documented either: learned against the speed.
 * Nor is their form: most cars count from 0, one with the curved display reads 65407 on every wheel while it stands,
 * which is a count from the middle (32767) with its two bytes swapped. Each form is tried, the one that follows the speed stays.
 */
const G0 = 9.80665, RAD = Math.PI / 180;
// a mid size BMW: wheelbase and the centre of gravity's distance to the axles (m), steering ratio, slip of a gripping axle per m/s²
const BASE = 2.85, FRONT = 1.42, REAR = BASE - FRONT, RATIO = 15.5, REAR_SLIP = 0.0046, FRONT_SLIP = 0.0062, UNDER = 0.0022;
const ON_DEG = 10, OFF_DEG = 6, OFF_MS = 700, MIN_KMH = 20, MIN_S = 0.7, SPIN_DEG = 100, KEEP = 40;
const isNum = (x) => typeof x === 'number' && isFinite(x);
const WHEELS = ['FL', 'FR', 'RL', 'RR'];
const MID = 32767;
/** The forms a wheel's raw number can have: what it says as a count that is 0 when the wheel stands. */
const FORMS = {
    plain: (x) => x,
    middle: (x) => Math.abs(x - MID),
    swapped: (x) => Math.abs((((x & 0xFF) << 8) | (x >> 8)) - MID),
};

/** Which way a signal counts against another: +1, -1, or 0 while they have not agreed often enough. */
class Direction {
    constructor(sign) { this.sign = sign === 1 || sign === -1 ? sign : 0; this.sum = 0; this.all = 0; this.n = 0; }
    add(a, b) {
        const p = a * b;
        this.sum += p; this.all += Math.abs(p); this.n++;
        if (this.n >= 60 && Math.abs(this.sum) > 0.8 * this.all) this.sign = this.sum > 0 ? 1 : -1;
        if (this.n >= 2000) { this.sum /= 2; this.all /= 2; this.n /= 2; }
    }
}

class Slide {
    constructor(o) {
        const s = (o && o.saved) || {};
        this.yawDir = new Direction(s.yaw); this.latDir = new Direction(s.lat);
        this.scale = isNum(s.wheel) && s.wheel > 0 ? s.wheel : null; this.form = FORMS[s.form] ? s.form : 'plain';
        this.ratios = {};
        this.list = ((o && o.list) || []).slice(-KEEP);
        this.vy = 0; this.bias = 0; this.latOff = 0; this.t = null; this.live = null; this.now = null;
    }
    get ready() { return !!(this.yawDir.sign && this.latDir.sign); }
    get best() { return this.list.reduce((a, s) => (!s.spin && (!a || s.points > a.points) ? s : a), null); }
    learned() { return { yaw: this.yawDir.sign, lat: this.latDir.sign, wheel: this.scale, form: this.form }; }

    feed(t, d) {
        const last = this.t, dt = last === null ? 0 : (t - last) / 1000;
        if (last !== null && dt <= 0) return;
        this.t = t;
        this._wheelScale(d);
        if (!isNum(d.speed) || !isNum(d.yaw) || !isNum(d.gLat) || !isNum(d.steer)) { this._end(t); this.now = null; this.vy = 0; return; }
        // standing: what the yaw sensor shows now is its own error
        if (d.speed < 0.5) {
            if (Math.abs(d.yaw) < 3) this.bias += (d.yaw - this.bias) * Math.min(1, dt);
            this.latOff += (d.gLat - this.latOff) * Math.min(1, dt);
        }
        // a little sideways g while standing is the road's slope; 0.15 g and more is the sensor (some cars read 0.6 g)
        const yaw = d.yaw - this.bias;
        if (Math.abs(this.latOff) > 0.15) d = Object.assign({}, d, { gLat: d.gLat - this.latOff });
        // ordinary corners teach the directions
        if (d.speed > 15 && Math.abs(d.steer) > 20 && Math.abs(d.steer) < 220 && Math.abs(d.gLat) < 0.45 && Math.abs(yaw) > 3) {
            this.yawDir.add(d.steer, yaw);
            if (Math.abs(d.gLat) > 0.05) this.latDir.add(yaw, d.gLat);
        }
        if (!this.ready) { this.now = null; return; }
        // a gap in the samples: start again from a car without a slide
        if (dt > 0.5 || d.speed < 5) { this._end(t); this.vy = 0; this.now = { angle: 0, front: 0, rear: 0, counter: 0 }; return; }
        const v = d.speed / 3.6, r = yaw * this.yawDir.sign * RAD, ay = d.gLat * G0 * this.latDir.sign * this.yawDir.sign, st = d.steer / RATIO * RAD;
        const asSteered = v * st / (BASE + UNDER * v * v), off = (r - asSteered) / RAD;
        const grips = Math.exp(-(off / 7) * (off / 7));
        const rearSays = REAR * r - v * ay * REAR_SLIP, frontSays = v * Math.tan(st - ay * FRONT_SLIP) - FRONT * r;
        this.vy += (ay - r * v) * dt;
        this.vy += (rearSays - this.vy) * (1 - Math.exp(-4 * grips * dt));
        this.vy += (frontSays - this.vy) * (1 - Math.exp(-0.6 * (1 - grips) * dt));
        this.vy = Math.max(-4 * v, Math.min(4 * v, this.vy));
        const angle = -Math.atan2(this.vy, v) / RAD, way = Math.sign(angle) || 1;
        this.now = {
            angle: angle,
            front: Math.abs(Math.atan2(this.vy + FRONT * r, v) - st) / RAD,
            rear: Math.abs(Math.atan2(this.vy - REAR * r, v)) / RAD,
            // the front wheels turned against the way the nose went
            counter: Math.max(0, -way * st / RAD),
        };
        this._slide(t, dt, d.speed, angle);
    }

    _slide(t, dt, kmh, angle) {
        const a = Math.abs(angle), s = this.live;
        if (!s) {
            if (a >= ON_DEG && kmh >= MIN_KMH) this.live = { at: t, secs: 0, peak: a, left: angle > 0, kmh: kmh, metres: 0, points: 0, links: 0, spin: false, way: Math.sign(angle), inT: t };
            return;
        }
        if (a >= OFF_DEG) s.inT = t;
        if (a >= ON_DEG && Math.sign(angle) !== s.way) { s.way = Math.sign(angle); s.links++; }
        s.secs = (t - s.at) / 1000;
        if (a > s.peak) { s.peak = a; s.left = angle > 0; }
        s.kmh = Math.max(s.kmh, kmh); s.metres += kmh / 3.6 * dt;
        // degrees times metres a second, a tenth of it, each change of side worth a quarter more
        if (a >= OFF_DEG) s.points += a * kmh / 3.6 * dt / 10 * (1 + 0.25 * Math.min(8, s.links));
        if (a >= SPIN_DEG) s.spin = true;
        if (s.spin || t - s.inT > OFF_MS || kmh < MIN_KMH / 2) this._end(t);
    }
    _end(t) {
        const s = this.live;
        this.live = null;
        if (!s) return;
        const secs = Math.max(0, (s.inT - s.at) / 1000);
        if (secs < MIN_S && !s.spin) return;
        const r = (x, k) => Math.round(x * k) / k;
        this.list.push({ at: Math.round(s.at), secs: r(secs, 10), peak: Math.round(s.peak), left: s.left, kmh: Math.round(s.kmh), metres: Math.round(s.metres),
            points: s.spin ? 0 : Math.round(s.points), links: s.links, spin: s.spin });
        if (this.list.length > KEEP) this.list.shift();
        void t;
    }

    /** Straight and steady, all four wheels turn at the car's speed: that gives the raw number's scale. */
    _wheelScale(d) {
        const raw = d.wheels;
        if (!raw || !isNum(d.speed) || d.speed < 25 || !isNum(d.steer) || Math.abs(d.steer) > 8 || Math.abs(d.gLat || 0) > 0.08) return;
        if (!WHEELS.every((k) => isNum(raw[k]))) return;
        Object.keys(FORMS).some((f) => this._tryForm(f, WHEELS.map((k) => FORMS[f](raw[k])), d.speed));
    }
    /** One more sample for one form; true once that form gave the scale. */
    _tryForm(form, w, speed) {
        if (!w.every((x) => x > 0)) return false;
        const mean = (w[0] + w[1] + w[2] + w[3]) / 4, r = this.ratios[form] || (this.ratios[form] = []);
        if (w.some((x) => Math.abs(x / mean - 1) > 0.03)) return false;
        r.push([speed / mean, speed]);
        if (r.length > 200) r.shift();
        if (r.length < 80 || r.length % 20) return false;
        // believed only when it is one scale at different speeds
        const q = r.map((x) => x[0]).sort((a, b) => a - b), v = r.map((x) => x[1]), mid = q[q.length >> 1];
        const steady = (q[Math.floor(q.length * 0.9)] - q[Math.floor(q.length * 0.1)]) / mid < 0.03;
        if (!steady || Math.max.apply(null, v) - Math.min.apply(null, v) < 15) return false;
        this.scale = mid; this.form = form; this.ratios = {};
        return true;
    }
    wheels(raw) {
        if (!this.scale || !raw || !WHEELS.every((k) => isNum(raw[k]))) return null;
        const out = {}, count = FORMS[this.form];
        WHEELS.forEach((k) => { out[k] = Math.max(0, count(raw[k]) * this.scale); });
        return out;
    }
}

module.exports = { Slide, Direction, WHEELS, ON_DEG, MIN_KMH, SPIN_DEG };
