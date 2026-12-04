// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
/**
 * xDrive off and on by holding the cruise control's Cancel key 4 s (I50, T60). Ships Off.
 *
 * The switch: Settings > xDrive > "xDrive off by Cancel hold", Off by default. While it is Off nothing here runs: the
 * key is not read and nothing is sent. Turning it On first shows a warning that must be confirmed (pages.js).
 *
 * The key: the head unit gets no event for the cruise control keys, so the body unit (BDC, 0x40) is asked for them
 * with one read, 22 E4 B4 (LENKRAD_MFL_TASTEN, BDC_G05 family), every 250 ms, only while the switch is On. Byte 5 of
 * the data (STAT_FGR_OFF) is Cancel, 01 while pressed. The read goes through the kit's ReadOnlyDiag, which refuses
 * anything that is not a read. A BDC that refuses E4B4 does not report the key: the gesture says so and stops asking.
 * (The DID and byte are the ones upstream's Engine Config 0.9.24 documents; a G01 X3 M40i answered them.)
 *
 * The gate: only while the car stands still, by the car's own speed signal (exactly 0, and fresh); a missing or old
 * speed counts as moving. Only a continuous 4 s hold counts: every read in between must say pressed and stationary,
 * a release, a missed read, a gap or any speed starts it again. One hold fires once.
 *
 * The command: Paget96 Garage has no tested way to command the transfer case yet, so COMMAND is null and a hold
 * fires nothing but a message saying so. Nothing is ever written to the car from this file. The xDrive state lives
 * only in memory and starts as 'normal' with every app start (every ignition cycle restarts the apps); it is never
 * saved, so "xDrive off" can never come back after a restart.
 */
const BDC = 0x40;
const DID = 0xE4B4;                 // LENKRAD_MFL_TASTEN
const CANCEL_AT = 5;                // STAT_FGR_OFF, in the data after 62 E4 B4
const POLL_MS = 250;
const HOLD_MS = 4000;
const GAP_MS = 600;                 // two pressed reads further apart than this are not one continuous hold
const SPEED_FRESH_MS = 1500;
const SETTING = 'xdriveHold';
/** The xDrive command. null: not available in Paget96 Garage yet (no tested write); a hold sends nothing. */
const COMMAND = null;

/** True only when the user turned the switch on; a missing or odd saved value is Off. */
function switchOn(settings) { return !!settings && settings.get(SETTING) === true; }

class XDriveHold {
    /**
     * opts: { settings, link: () => Promise<ReadOnlyDiag-like> (made only when first needed), speed: () => { v, t }
     * (km/h and when it came, from the car's own signal), now?, onFire?: (result) => void, log? }
     */
    constructor(opts) {
        this.settings = opts.settings;
        this.linkFn = opts.link;
        this.speedFn = opts.speed;
        this.now = opts.now || (() => Date.now());
        this.onFire = opts.onFire || (() => {});
        this.log = opts.log || { info() {}, warn() {} };
        this.link = null;
        this.polling = false;
        this.supported = null;          // false: the BDC refused the read (this car does not report the key)
        this.downAt = 0;                // the hold started (pressed and stationary)
        this.lastDown = 0;              // the last read that said pressed and stationary
        this.fired = false;             // this hold already fired; a release arms it again
        this.state = 'normal';          // xDrive as this app last set it: memory only, 'normal' at every start
        this.last = null;               // the last hold's result, for the screen
    }

    get on() { return switchOn(this.settings); }
    get available() { return COMMAND !== null; }

    /** Stationary by the car's own signal: a fresh speed of exactly 0. Anything else is moving. */
    stationary() {
        const s = this.speedFn ? this.speedFn() : null;
        return !!s && typeof s.v === 'number' && s.v === 0 && typeof s.t === 'number' && this.now() - s.t < SPEED_FRESH_MS;
    }

    /** One read of the key, while the switch is on. Off: returns at once, no link is made, nothing is read. */
    async poll() {
        if (!this.on) { this.reset(); return; }
        if (this.polling || this.supported === false) return;
        this.polling = true;
        try {
            if (!this.link) this.link = await this.linkFn();
            if (!this.link || this.link.available === false || !this.on) return;
            this.onReply(await this.link.read(BDC, DID));
        } catch (e) {
            this.reset();
            this.log.warn('xdrive key: ' + (e && e.message ? e.message : e));
        } finally { this.polling = false; }
    }

    reset() { this.downAt = 0; this.lastDown = 0; }

    /** The BDC's reply (null when none came). Exposed for the tests. */
    onReply(uds) {
        const now = this.now();
        if (!this.on) { this.reset(); return; }
        if (!uds || !uds.length) { this.reset(); return; }                 // a missed read breaks the hold
        if (uds[0] === 0x7F) { this.supported = false; this.reset(); this.log.info('xdrive key: the BDC does not report the cruise keys'); return; }
        if (uds[0] !== 0x62 || uds[1] !== (DID >> 8) || uds[2] !== (DID & 0xFF) || uds.length < 3 + CANCEL_AT + 1) { this.reset(); return; }
        this.supported = true;
        const pressed = uds[3 + CANCEL_AT] === 0x01;
        if (!pressed) { this.reset(); this.fired = false; return; }
        if (!this.stationary()) { this.reset(); return; }
        if (this.downAt && now - this.lastDown > GAP_MS) this.reset();
        if (!this.downAt) this.downAt = now;
        this.lastDown = now;
        if (!this.fired && now - this.downAt >= HOLD_MS) { this.fired = true; this.fire(); }
    }

    /** A 4 s hold while stationary. With no command available it sends nothing and says so. */
    fire() {
        const want = this.state === 'normal' ? 'off' : 'normal';
        let result;
        if (!this.available) result = { want, sent: false, text: 'The xDrive command is not available in Paget96 Garage yet. Nothing was sent; xDrive stays normal.' };
        else result = { want, sent: false, text: 'Not sent.' };
        this.last = Object.assign({ at: this.now() }, result);
        this.log.info('xdrive key: Cancel held 4 s while stationary, wants ' + want + (result.sent ? '' : ' (nothing sent)'));
        this.onFire(this.last);
    }

    /** For the screen and Settings. */
    view() {
        let text;
        if (!this.on) text = 'Off. The key is not read and nothing is sent.';
        else if (this.supported === false) text = 'This car does not report the Cancel key.';
        else if (this.downAt) text = 'Cancel held ' + Math.min(4, Math.floor((this.now() - this.downAt) / 1000)) + ' / 4 s';
        else text = 'Hold Cancel 4 s while stopped. xDrive: ' + this.state + '.';
        return { on: this.on, state: this.state, available: this.available, supported: this.supported, text };
    }
}

module.exports = { XDriveHold, switchOn, SETTING, BDC, DID, CANCEL_AT, POLL_MS, HOLD_MS, COMMAND };
