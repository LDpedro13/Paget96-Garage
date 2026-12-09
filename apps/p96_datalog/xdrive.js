// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
// The DSC variants, their conditions, the xDrive request (2E DB E1) and its read (22 DB E1) are adapted from
// idrive7-apps apps/live_adjustments/xdrive.js, MIT, Copyright (c) 2026 cauliflowermossgrape (the MIT text is in NOTICE).
'use strict';
/**
 * xDrive off and back on by holding the cruise control's Cancel key 4 s (I50, T60). Ships Off.
 *
 * The switch: Settings > xDrive > "xDrive off by Cancel hold", Off by default. While it is Off nothing here runs: the
 * key is not read, the DSC is not asked and nothing is sent. The one exception is the way back: if this app's own
 * record says it switched xDrive off, the DSC is read and xDrive is put back to normal (below), switch on or not.
 * Turning the switch On first shows a warning that must be confirmed (pages.js).
 *
 * The key: the body unit (BDC, 0x40) is read for it, 22 E4 B4 (LENKRAD_MFL_TASTEN), every 250 ms while the switch is
 * On. Byte 5 of the data (STAT_FGR_OFF) is Cancel, 01 while pressed. Only a continuous 4 s hold counts, with the car's
 * own speed at exactly 0 and fresh; a release, a missed read, a gap or any speed starts it again; one hold fires once.
 *
 * The DSC (0x29): identified by its SGBD index (22 F1 50), and its xDrive state read with 22 DB E1 (LMV_FUNKTION:
 * 01 normal, 00 off). The write is 2E DB E1 00 (off for this ignition cycle) or 01 (back to normal), through
 * xdlink.js, which refuses anything else. Upstream's research (issue #28, #52, #63):
 *   - DBE1 is taken by DSC_G20, DSC_G30N, DSC_G11, DSC_I1 and IB_G2X; most of them only with the engine off, in P,
 *     the parking brake applied and the car stationary.
 *   - 01 bringing xDrive straight back was measured on one variant only, DSC_G30N 0F2850 (a G01 X3 M40i), which also
 *     took the write with the engine running. There DBE1 reads 01 when normal and 00 after the off write.
 * So xDrive off is offered ONLY where the way back is known (VARIANTS below, off: true): today 0F2850 alone. The other
 * researched variants say "not supported yet, the way back is not verified on this DSC"; an unknown variant says
 * this car's DSC is not supported yet. Neither ever gets a write.
 *
 * Conditions, read from the car's own signals and fresh (a missing or old one is a "no"): stationary (speed exactly
 * 0), the selector in P, and where a variant needs them, the engine off and the parking brake on. Datalog has no
 * parking brake signal, so a variant that needs the brake can never be written to.
 *
 * Every write is read back (22 DB E1). If the read back is not the value written, the screen says so plainly and this
 * app sends nothing more until the next start.
 *
 * The record (main.js keeps it in xdrive.json): { off, index } is saved BEFORE the off write is sent and cleared only
 * when a read shows xDrive normal again. On every start with the record saying off, the DSC is read: 01 (an ignition
 * cycle brought it back) clears it; 00 puts the "xDrive OFF" marker up and xDrive is switched back on by itself, once,
 * as soon as the same conditions hold. The same 4 s hold also switches it back on.
 */
const BDC = 0x40;
const DID = 0xE4B4;                 // LENKRAD_MFL_TASTEN
const CANCEL_AT = 5;                // STAT_FGR_OFF, in the data after 62 E4 B4
const DSC = 0x29;
const DID_SGBD = 0xF150;
const DID_LMV = 0xDBE1;             // LMV_FUNKTION
const VTG = 0x19, DID_VTG = 0xDB32; // the transfer case: its own view of the front axle (logged only)
const POLL_MS = 250;
const HOLD_MS = 4000;
const GAP_MS = 600;                 // two pressed reads further apart than this are not one continuous hold
const FRESH_MS = 1500;              // the car's own values: older than this is no value
const IDENT_MS = 5000;              // the DSC asked again this often while it has not answered
const CONFIRM_MS = 20000;           // the "switch xDrive off?" question stands this long
const ENGINE_OFF_RPM = 50;
const SETTING = 'xdriveHold';

const NEEDS_DSC_OFF = { engineOff: true, p: true, parkingBrake: true };
/**
 * The DSC variants upstream researched, by SGBD index. off: xDrive off is offered (the way back, 2E DB E1 01, was
 * measured on this variant). needs: the conditions besides standing still.
 */
const VARIANTS = {
    '0F2850': { name: 'DSC_G30N', off: true, back: true, needs: { engineOff: false, p: true, parkingBrake: false } },
    // off until the next ignition (T332, I202): confirmed by other drivers on a G22 M440i and a 230i xDrive; the way back
    // (01) is not verified here, so it is never sent: xDrive comes back when the car is switched off and on. Engine off and
    // P are ours to check; a DSC that also wants the parking brake refuses (NRC 22), which is shown as it is
    '0F2510': { name: 'DSC_G20', off: true, back: false, needs: { engineOff: true, p: true, parkingBrake: false } },
    '0F2100': { name: 'DSC_G11', off: false, needs: NEEDS_DSC_OFF },
    '0F1970': { name: 'DSC_I1', off: false, needs: NEEDS_DSC_OFF },
    '0F1C50': { name: 'DSC_I1', off: false, needs: NEEDS_DSC_OFF },
    '0F1CE0': { name: 'DSC_I1', off: false, needs: NEEDS_DSC_OFF },
    '0F2CE0': { name: 'IB_G2X', off: false, needs: NEEDS_DSC_OFF },
};
const NRC = { 0x10: 'refused', 0x11: 'not supported', 0x12: 'not supported', 0x13: 'wrong length', 0x22: 'conditions not met',
    0x31: 'not supported by this DSC', 0x33: 'locked (security access)', 0x7E: 'not in this session', 0x7F: 'not in this session' };

const hex2 = (b) => (b < 16 ? '0' : '') + b.toString(16).toUpperCase();
/** 62 F1 50 <data> -> the SGBD index ('0F2850'), or '' when the reply is not one. */
function sgbdIndex(uds) {
    if (!uds || uds[0] !== 0x62 || uds[1] !== 0xF1 || uds[2] !== 0x50 || uds.length < 6) return '';
    return Array.prototype.slice.call(uds, 3).map(hex2).join('').replace(/^0+(?=.{6})/, '');
}
/** 62 DB E1 vv -> 1 (normal) or 0 (off); null for anything else. */
function lmvValue(uds) {
    if (!uds || uds.length < 4 || uds[0] !== 0x62 || uds[1] !== 0xDB || uds[2] !== 0xE1) return null;
    return uds[3] ? 1 : 0;
}
const nrcText = (u) => (u && u[0] === 0x7F ? (NRC[u[2]] || 'refused') + ' (NRC ' + hex2(u[2]) + ')' : 'no answer');

/** True only when the user turned the switch on; a missing or odd saved value is Off. */
function switchOn(settings) { return !!settings && settings.get(SETTING) === true; }

class XDriveHold {
    /**
     * opts: { settings, link: () => Promise<XdLink-like { available, read(target, did), write(on) }> (made only when
     * first needed), car: () => { demo, speed, rpm, stage, parkingBrake, t } (the car's own values, t: when they came),
     * record: { get() -> { off, index } | null, set(obj | null) }, now?, onFire?: (result) => void, onChange?, log?,
     * variants? (the tests) }
     */
    constructor(opts) {
        this.settings = opts.settings;
        this.linkFn = opts.link;
        this.carFn = opts.car || (() => null);
        this.record = opts.record || { get: () => null, set: () => {} };
        this.now = opts.now || (() => Date.now());
        this.onFire = opts.onFire || (() => {});
        this.onChange = opts.onChange || (() => {});
        this.log = opts.log || { info() {}, warn() {} };
        this.variants = opts.variants || VARIANTS;
        this.link = null;
        this.polling = false;
        this.busy = false;
        this.supported = null;          // false: the BDC refused the key read (this car does not report the key)
        this.downAt = 0;                // the hold started (pressed and stationary)
        this.lastDown = 0;              // the last read that said pressed and stationary
        this.fired = false;             // this hold already fired; a release arms it again
        this.index = null;              // the DSC's SGBD index once it answered ('' when it refused)
        this.identAt = -Infinity;
        this.stopped = false;           // a read back disagreed: nothing more is sent until the next start
        this.confirm = null;            // { at }: the "switch xDrive off?" question is up
        this.last = null;               // the last hold's result, for the screen
        this.note = null;               // a line about the DSC (identified, restored, refused)
        let rec = null;
        try { rec = this.record.get(); } catch (e) { rec = null; }
        this.known = rec && typeof rec.index === 'string' ? rec.index : null;   // the DSC found on an earlier start
        this.ours = !!(rec && rec.off === true);   // this app switched xDrive off and has not seen it back yet
        this.state = this.ours ? 'off' : 'normal';
        this.restoring = this.ours;     // switch it back on by itself, once, when the conditions hold
        this.restoreTried = false;
    }

    get on() { return switchOn(this.settings); }
    /** Anything to do at all: the switch is on, or our own "off" waits to be put back. */
    get active() { return this.on || this.ours; }
    get available() { return !!this.variant() && this.variant().off === true; }

    /** The DSC variant found ({ name, off, needs }), or null (not found yet, or not researched). */
    variant() { return this.index ? this.variants[this.index] || null : null; }
    dscName() {
        const v = this.variant();
        return this.index ? (v ? v.name + ' (' + this.index + ')' : this.index) : this.known ? this.known : null;
    }

    _car() {
        const d = this.carFn ? this.carFn() : null;
        if (!d || d.demo) return null;
        if (typeof d.t !== 'number' || this.now() - d.t >= FRESH_MS) return null;
        return d;
    }
    /** Stationary by the car's own signal: a fresh speed of exactly 0. Anything else is moving. */
    /** A value's own time, where the car gives one (speedT, rpmT): older than FRESH_MS is no value (F260). */
    _fresh(d, k) { const t = d[k + 'T']; return t === undefined || (typeof t === 'number' && this.now() - t < FRESH_MS); }
    stationary() { const d = this._car(); return !!d && typeof d.speed === 'number' && d.speed === 0 && this._fresh(d, 'speed'); }

    /** The conditions for a write on this DSC, each ok true only when the car's own fresh value says so. */
    checks() {
        const v = this.variant(), d = this._car(), needs = (v && v.needs) || NEEDS_DSC_OFF;
        const list = [
            { label: 'Live car data', ok: !!d },
            { label: 'Stationary', ok: this.stationary() },
        ];
        if (needs.p) list.push({ label: 'Selector in P', ok: !!d && d.stage === 'P' });
        if (needs.engineOff) list.push({ label: 'Engine off', ok: !!d && typeof d.rpm === 'number' && d.rpm < ENGINE_OFF_RPM && this._fresh(d, 'rpm') });
        if (needs.parkingBrake) list.push({ label: 'Parking brake on', ok: !!d && d.parkingBrake === true });
        return list;
    }

    /** Why a write would not go now, in words, or null when it may. want: 'off' | 'normal'. */
    blocker(want) {
        if (this.stopped) return 'Paget96 Garage stopped after a read back that did not match. Nothing more is sent until the next start.';
        if (this.busy) return 'Busy.';
        if (!this.link || this.link.available === false) return 'The diagnostic link is not up.';
        if (this.index === null) return 'The DSC has not answered yet.';
        const v = this.variant();
        if (!v) return 'This car\'s DSC' + (this.index ? ' (' + this.index + ')' : '') + ' is not supported yet. Nothing was sent.';
        if (!v.off) return 'Not supported yet on ' + v.name + ' (' + this.index + '): the way back is not verified on this DSC. Nothing was sent.';
        if (want === 'normal' && !v.back) return 'On ' + v.name + ' xDrive comes back at the next ignition: switch the car off and on. Nothing was sent.';
        if (want === 'off' && this.state !== 'normal') return 'xDrive is not normal now. Nothing was sent.';
        const bad = this.checks().filter((c) => c.ok !== true).map((c) => c.label.toLowerCase());
        return bad.length ? 'Needs: ' + bad.join(', ') + '. Nothing was sent.' : null;
    }

    /** One step, every POLL_MS (main.js). Off with nothing of ours to put back: returns at once, nothing is read. */
    async poll() {
        if (!this.active) { this.reset(); this.confirm = null; return; }
        if (this.polling || this.busy) return;
        this.polling = true;
        try {
            if (!this.link) this.link = await this.linkFn();
            if (!this.link || this.link.available === false || !this.active) return;
            if (this.index === null && this.now() - this.identAt >= IDENT_MS) await this.identify();
            // the switch went Off while our "off" stands: that is a wish for normal, put it back by itself
            if (!this.on && this.ours && !this.restoring) { this.restoring = true; this.restoreTried = false; }
            if (this.restoring && this.ours && !this.restoreTried && this.index !== null && this.blocker('normal') === null) {
                this.restoreTried = true;
                const r = await this.write(true);
                this.note = r.text;
                if (!r.ok) this.onFire(Object.assign({ at: this.now(), want: 'normal' }, r));
            }
            if (this.on && this.supported !== false) await this.onReply(await this.link.read(BDC, DID));
        } catch (e) {
            this.reset();
            this.log.warn('xdrive: ' + (e && e.message ? e.message : e));
        } finally { this.polling = false; }
    }

    /** The DSC: which one (22 F1 50) and its xDrive state (22 DB E1). Reads only. */
    async identify() {
        this.identAt = this.now();
        const id = await this.link.read(DSC, DID_SGBD);
        if (!id || !id.length) return;                                     // asleep or not there: asked again later
        this.index = id[0] === 0x7F ? '' : sgbdIndex(id);
        const v = this.variant();
        if (this.index && this.index !== this.known) { this.known = this.index; this._save(); }
        this.log.info('xdrive: DSC ' + (this.index || 'refused 22 F1 50') + (v ? ' ' + v.name + (v.off ? '' : ', off not offered') : ', not researched'));
        if (!v || !v.off) {
            if (this.ours) this.note = 'xDrive was switched off by Paget96 Garage, but this DSC cannot be switched back by it. Switch the ignition off and on.';
            this.onChange();
            return;
        }
        const val = lmvValue(await this.link.read(DSC, DID_LMV));
        if (val === 1) {
            if (this.ours) { this.note = 'xDrive is back to normal.'; this.log.info('xdrive: normal again (read 01)'); }
            this._set('normal');
        } else if (val === 0) {
            this.state = 'off';
            if (!v.back) this.note = 'xDrive reads off. It comes back when you switch the car off and on.';
            else if (!this.ours) this.note = 'xDrive reads off on this car. A 4 s hold switches it back on.';
            this.log.info('xdrive: reads off (00)' + (this.ours ? ', switched off by this app' : ''));
        }
        this.onChange();
    }

    _save() {
        try { this.record.set(this.ours || this.known ? { off: this.ours, index: this.known } : null); } catch (e) { this.log.warn('xdrive record: ' + e.message); }
    }
    _set(state) {
        this.state = state;
        if (state === 'normal') { this.ours = false; this.restoring = false; }
        this._save();
        this.onChange();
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
        if (!this.fired && now - this.downAt >= HOLD_MS) { this.fired = true; return this.fire(); }
    }

    /** A 4 s hold while stationary: off asks first (confirmOff), back to normal goes at once. */
    async fire() {
        const want = this.state === 'off' ? 'normal' : 'off';
        const why = this.blocker(want);
        let result;
        if (why) result = { want, sent: false, text: why };
        else if (want === 'off') {
            this.confirm = { at: this.now() };
            result = { want, sent: false, ask: true, dsc: this.dscName(), text: 'Switch xDrive off?' };
        } else result = Object.assign({ want }, await this.write(true));
        this.last = Object.assign({ at: this.now() }, result);
        this.log.info('xdrive key: Cancel held 4 s while stationary, wants ' + want + (result.sent ? ', sent' : result.ask ? ', asking' : ', nothing sent'));
        this.onFire(this.last);
        return this.last;
    }

    /** The user confirmed "switch xDrive off" (pages.js). Every condition is checked again, then the one write. */
    async confirmOff() {
        const asked = this.confirm;
        this.confirm = null;
        let result;
        if (!asked || this.now() - asked.at > CONFIRM_MS) result = { want: 'off', sent: false, text: 'The question timed out. Nothing was sent. Hold Cancel 4 s again.' };
        else {
            const why = this.blocker('off');
            result = why ? { want: 'off', sent: false, text: why } : Object.assign({ want: 'off' }, await this.write(false));
        }
        this.last = Object.assign({ at: this.now() }, result);
        this.onFire(this.last);
        return this.last;
    }
    cancelConfirm() { this.confirm = null; }

    /**
     * The one write and its read back. on: true back to normal (2E DB E1 01), false off (00). Resolves
     * { sent, ok, text }. The record says off before the off write leaves, so a restart always looks.
     */
    async write(on) {
        this.busy = true;
        const want = on ? 1 : 0;
        try {
            if (!on) { this.ours = true; this.restoring = false; this._save(); }
            let reply = null, err = null;
            try { reply = await this.link.write(on); } catch (e) { err = e; }
            // refused as "not in this session" (NRC 7E or 7F): the DSC's extended session (10 03), then once more (I202)
            if (reply && reply[0] === 0x7F && (reply[2] === 0x7E || reply[2] === 0x7F) && this.link.session) {
                // the conditions again before the session request and the second write (F260)
                const bad = this.checks().filter((c) => c.ok !== true).map((c) => c.label.toLowerCase());
                if (bad.length) {
                    this.log.info('xdrive: ' + nrcText(reply) + ', not again, needs: ' + bad.join(', '));
                    return { sent: true, ok: false, text: 'The DSC did not take it (' + nrcText(reply) + ') and it was not sent again. Needs: ' + bad.join(', ') + '.' };
                }
                let ses = null;
                try { ses = await this.link.session(); } catch (e) { ses = null; }
                this.log.info('xdrive: ' + nrcText(reply) + ', extended session ' + (ses && ses[0] === 0x50 ? 'taken' : nrcText(ses)) + ', again');
                if (ses && ses[0] === 0x50) { try { reply = await this.link.write(on); err = null; } catch (e) { err = e; } }
            }
            const took = !!(reply && reply[0] === 0x6E && reply[1] === 0xDB && reply[2] === 0xE1);
            let back = null;
            try { back = lmvValue(await this.link.read(DSC, DID_LMV)); } catch (e) { back = null; }
            this.log.info('xdrive: wrote ' + want + ', DSC ' + (took ? 'took it' : nrcText(reply)) + ', reads back ' + (back === null ? 'nothing' : back));
            // the transfer case's own view (0x19, 22 DB 32), logged for reports: not used to decide anything (I202)
            if (took && this.link.read) {
                try { const vtg = await this.link.read(VTG, DID_VTG); if (vtg) this.log.info('xdrive: transfer case 22 DB 32: ' + Array.prototype.map.call(vtg, hex2).join(' ')); } catch (e) { /* not there */ }
            }
            if (back === 1) this._set('normal');
            else if (back === 0) { this.state = 'off'; this.onChange(); }
            else if (!on && !took) { /* the state is not known: the record stays, the next start reads it */ }
            if (took && back === want) {
                return { sent: true, ok: true, text: on ? 'xDrive is back to normal. The DSC reads it back as on.'
                    : 'xDrive is off: the car is rear-wheel drive now. The DSC reads it back as off. ' + (this.variant() && this.variant().back === false
                        ? 'It comes back when you switch the car off and on. The DSC keeps a fault (480724) while it is off.'
                        : 'Hold Cancel 4 s again to switch it back on.') };
            }
            if (took) {
                this.stopped = true;
                return { sent: true, ok: false, mismatch: true, text: 'The DSC took the command, but reading it back says ' +
                    (back === null ? 'nothing' : back ? 'on' : 'off') + ', not ' + (on ? 'on' : 'off') + '. Paget96 Garage stops here and sends nothing more until the next start.' +
                    (back === 1 ? '' : ' xDrive may be off: switch the ignition off and on, then check.') };
            }
            return { sent: true, ok: false, text: 'The DSC did not take it: ' + (err ? String(err.message || err) : nrcText(reply)) + '. ' +
                (back === 1 ? 'xDrive reads normal.' : back === 0 ? 'xDrive reads off.' : 'The state could not be read back.') };
        } finally { this.busy = false; }
    }

    /** For the screen and Settings. */
    view() {
        let text;
        const dsc = this.dscName();
        if (!this.on) text = 'Off. The key is not read and nothing is sent.';
        else if (this.stopped) text = 'Stopped after a read back that did not match.';
        else if (this.supported === false) text = 'This car does not report the Cancel key.';
        else if (this.downAt) text = 'Cancel held ' + Math.min(4, Math.floor((this.now() - this.downAt) / 1000)) + ' / 4 s';
        else if (this.index === null) text = 'Looking for the DSC.';
        else if (!this.available) text = this.variant() ? 'Not supported yet on ' + dsc + ': the way back is not verified.' : 'This car\'s DSC is not supported yet.';
        else if (this.variant().back === false) text = 'DSC ' + dsc + '. Hold Cancel 4 s while stopped in P, engine off. Back at the next ignition. xDrive: ' + this.state + '.';
        else text = 'DSC ' + dsc + '. Hold Cancel 4 s while stopped in P. xDrive: ' + this.state + '.';
        return { on: this.on, state: this.state, off: this.state === 'off', ours: this.ours, available: this.available,
            supported: this.supported, dsc, stopped: this.stopped, note: this.note, text };
    }
}

module.exports = { XDriveHold, switchOn, sgbdIndex, lmvValue, SETTING, BDC, DID, CANCEL_AT, DSC, DID_SGBD, DID_LMV, POLL_MS, HOLD_MS, CONFIRM_MS, VARIANTS };
