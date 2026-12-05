// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
/**
 * Datalog (Paget96 Garage): 402 m runs from a standstill with their splits, the air they were run in and the times
 * corrected to standard air, a dyno sheet from a full throttle pull, boost, the three air temperatures, tyres cold
 * to hot, fluid temperatures, a log of every run and two runs compared.
 *
 * Read only. The car's broadcast signals (speed, rpm, torque, gear, oil, coolant, gearbox, outside temperature,
 * tyres) are only listened to. The engine unit's values (intake and charge air, manifold and outside pressure, the
 * boost target, torque, pedal) are read with UDS 22 through the kit's ReadOnlyDiag, and only while Datalog's screen
 * is shown: nothing goes on the bus while it is hidden, and nothing is ever written. One exception to "only while
 * shown": with Settings > xDrive switched on (Off by default) the body unit is read for the Cancel key every 250 ms
 * and the DSC is identified (xdrive.js). The one write is xDrive off and back on (2E DB E1 00 / 01 to the DSC, through
 * xdlink.js), only on the DSC variant where the way back is known, stationary in P, each read back.
 *
 * The pages: pages.js. The values and the run logs: model.js. Runs: runs.js; dyno pulls: dyno.js; the engine unit:
 * dme.js; demo data: demo.js. Node 8.
 */
const mgu = require('./kit/mgu');
const Car = require('./kit/car');
const { ReadOnlyDiag } = require('./kit/readonly-diag');
const { Model } = require('./model');
const { DmeReader, Bank2Reader } = require('./dme');
const Live = require('./garage_live');     // values that keep coming, units that went quiet (T51)
const Bus = (function () { try { return require('./garage_bus'); } catch (e) { return require('../../lib/bus'); } })();   // what the car sends on its own (F109)
const fs = require('fs');
const path = require('path');
const E = require('./garage_engine');
const CT = require('./garage_time');   // the car's time (the head unit keeps UTC)
const UI = require('./garage_ui');
const P = require('./pages');
const Report = require('./garage_report');
const WG = require('./widget');
const { ScaledCanvas } = require('./kit/canvas');

const SCREEN = 'MAIN';

mgu.run({
    async start(ctx) {
        const { ui, settings, log } = ctx;
        UI.attach(ctx);         // the layout setting, and touch in the Standard layout
        CT.source(() => settings.get('timeZone'));   // times shown in the car's zone (Display card, Time zone)
        CT.watchCluster(ctx.signals, log);           // Auto: the offset of the cluster's own clock, once it sends it
        let car = null;
        /* the engine (lib/engine.js): asked once, kept in engine.json; a V8's second engine unit gives bank 2 */
        const engineStore = E.fileStore(fs, path.join(ctx.dataDir, 'engine.json'));
        let detector = null, bank2 = null;
        // Demo data is On or Off, Off by default; it never turns on by itself (owner, 2026-11-26 20:20, D26). The kit's
        // car.js would start its demo drive when no car answers within 5 s ("auto"): it sees only 'on' or 'off'.
        const m = new Model({ settings, dataDir: ctx.dataDir, log, demo: () => UI.demoOn(settings.get('demo')),
            live: () => !!(car && car.carPresent()),
            facts: () => (detector ? detector.facts : engineStore.get() || {}) });
        // Settings, Send a report (lib/report.js), with the engine as found on this car
        m.report = Report.forApp(ctx, { engineFacts: () => (detector ? detector.facts : engineStore.get()) });
        const L = m.live;

        /* ---------- broadcast signals: only listened to ---------- */
        const extra = {
            // the steering wheel's angle, as the car's own M Cockpit shows it: signed, 0.04395 ° a step (as Live Data reads it)
            // boost as the car's sport display shows it (upstream Redline, issue #186): 0.01 bar a step, or 0.1 psi a
            // step on a car set to psi (then the first values read implausibly high and are left out); 255 = none (F109)
            'de.bmw.infotainment.drivingexcitement.FES': {
                statusSwitchDriveDynamicSport2: (v) => {
                    const raw = v && v.displayBoostPressure;
                    if (typeof raw !== 'number' || raw === 255 || raw < 0) return;
                    const bar = raw * 0.01;
                    if (bar > 4) return;
                    L.busBoost = bar; L.busBoostT = Date.now();
                },
            },
            'de.bmw.chassis.SteeringAngle': {
                ActualSteeringAngleDriver: (v) => {
                    const raw = v && v.actualValueSteeringAngleDriver;
                    if (typeof raw !== 'number' || raw < 0 || raw > 65535) return;
                    const a = (raw >= 32768 ? raw - 65536 : raw) * 0.04395;
                    if (a >= -900 && a <= 900) L.steer = a;
                },
            },
            'de.bmw.infrastructure.EnvironmentalInformation': {
                // the mirror sensor: 0.5 °C a step from -40, 255 = no value (as Drag Timer reads it)
                ExteriorTemperature: (v) => { const raw = v && v.temperatureExterior; if (typeof raw === 'number' && raw !== 255) L.outside = raw * 0.5 - 40; },
            },
            'de.bmw.infrastructure.analytics.BasicDataSet': {
                // gearbox oil, °C + 48, 255 = no value; a car that never fills it stays at one number (shown as --)
                basicDataSet: (v) => {
                    const raw = v && v.valueTemperatureTransmissionOil;
                    if (typeof raw !== 'number' || raw === 255) return;
                    const c = raw - 48;
                    // shown from the first value (owner 2026-12-04 03:16: the gearbox belongs in Warm-up from the start);
                    // a car that never fills it stays at one number while the engine oil warms 25 °C: then it is dropped
                    if (L.gearboxFirst === undefined) { L.gearboxFirst = c; L.oilAtGearbox = L.oil; }
                    if (c !== L.gearboxFirst) L.gearboxMoved = true;
                    const stuck = !L.gearboxMoved && typeof L.oil === 'number' && typeof L.oilAtGearbox === 'number' && L.oil - L.oilAtGearbox >= 25;
                    if (typeof L.oilAtGearbox !== 'number' && typeof L.oil === 'number') L.oilAtGearbox = L.oil;
                    L.gearbox = stuck ? undefined : c;
                },
            },
        };
        const carCtx = Object.create(ctx);
        carCtx.settings = UI.demoSettings(settings);
        car = new Car(carCtx, ['rpm', 'speed', 'accel', 'temps', 'torque', 'gear'], extra);
        const bus = Bus.start(ctx, log, ['pedal', 'boost', 'gLat', 'gLong', 'steer', 'outside']);
        const fresh = (t) => typeof t === 'number' && Date.now() - t < 1500;
        car.onSample((d, t) => {
            if (d.demo) return;
            L.speedT = Date.now();
            L.speed = d.speed; L.rpm = d.rpm; L.gear = d.gear; L.oil = d.oil; L.coolant = d.coolant; L.gLong = d.gLong; L.gLat = d.gLat;
            // what the car sends on its own fills what the car object or the engine unit's reads did not bring (F109)
            const b = (k) => bus.get(k), num = (x) => typeof x === 'number';
            if (!num(L.gLat) && num(b('gLat'))) L.gLat = b('gLat');
            if (!num(L.gLong) && num(b('gLong'))) L.gLong = b('gLong');
            if (!num(L.steer) && num(b('steer'))) L.steer = b('steer');
            if (!num(L.outside) && num(b('outside'))) L.outside = b('outside');
            if (!fresh(L.dmeT) || !num(L.pedal)) { const pd = b('pedal'); if (num(pd)) L.pedal = pd; }
            if (num(b('boost'))) { L.busBoost = b('boost'); L.busBoostT = Date.now(); }
            // torque: the engine unit's own while it is read (the screen shown), else the car's torque signal
            L.torque = fresh(L.dmeT) && typeof L.torqueDme === 'number' ? L.torqueDme : d.torque;
            m.carSample(t, { speed: d.speed, rpm: d.rpm, gear: d.gear, gLong: d.gLong, torque: L.torque, pedal: fresh(L.dmeT) ? L.pedal : undefined });
        });

        // tyres: the car's TPMS, pressure 0.1 a step in the car's own unit, temperature + 40 (as M Vitals reads them)
        const tyreP = (raw) => {
            if (typeof raw !== 'number' || raw >= 65532) return null;
            const v = raw * 0.1;
            if (v >= 0.5 && v <= 6) return v;                  // bar
            if (v >= 7 && v < 60) { L.psi = true; return v / 14.5038; }
            if (v >= 60 && v <= 600) return v / 100;            // kPa
            return null;
        };
        const tyreT = (raw) => {
            if (typeof raw !== 'number' || raw >= 65535) return null;
            const v = raw - 40, c = L.psi ? (v - 32) * 5 / 9 : v;
            return c > -40 && c < 150 ? c : null;
        };
        const ty = L.tyres;
        ctx.signals.watch('de.bmw.infotainment.vehicle.TPMS', '1', {
            statusTyrePressure: (v) => { ty.p = { FL: tyreP(v.actualValuePressureTyreFLH), FR: tyreP(v.actualValuePressureTyreFRH), RL: tyreP(v.actualValuePressureTyreRLH), RR: tyreP(v.actualValuePressureTyreRRH) }; },
            statusTyreTemperature: (v) => { ty.t = { FL: tyreT(v.actualValueTemperatureTyreFLH), FR: tyreT(v.actualValueTemperatureTyreFRH), RL: tyreT(v.actualValueTemperatureTyreRLH), RR: tyreT(v.actualValueTemperatureTyreRRH) }; },
            statusTargetTyrePressure: (v) => { ty.target = { FL: tyreP(v.targetPressureTyreFLH), FR: tyreP(v.targetPressureTyreFRH), RL: tyreP(v.targetPressureTyreRLH), RR: tyreP(v.targetPressureTyreRRH) }; },
        }, log, { pollMs: 10000 }).then((s) => log.info('signal TPMS ' + (s.error ? 'error: ' + s.error : 'subscribed')));

        /* ---------- the engine unit: read only, only while shown ---------- */
        let link = null, dme = null, shown = false, opening = null;
        /*
         * The engine units' values keep coming (lib/live.js, T51): a missed read keeps the last value, after a few
         * seconds without one the card shows it dim and OLD, after 15 s it is dropped (a dash); the reader asks a quiet
         * unit again. m.oldKeys: the values shown as old now, by their name in L.
         */
        const dmeVals = new Live.Values(), dmeUnits = new Live.Units();
        const PLAIN = ['intake', 'charge', 'manifold', 'kPa', 'egt', 'pedal', 'wastegate', 'wgDuty', 'knock', 'lambda', 'rail', 'wastegate2'];
        const AS = { torque: 'torqueDme', boostTargetAbs: 'boostTarget', charge2: 'boost2' };
        m.oldKeys = {};
        function applyDme(now) {
            const g = (k) => { const x = dmeVals.get(k, now); return x == null ? undefined : x; };
            const had = (k) => dmeVals.state(k, now) !== 'none';
            PLAIN.forEach((k) => { if (had(k)) L[k] = g(k); });
            if (had('torque')) L.torqueDme = g('torque');
            if (had('kPa')) L.ambient = typeof L.kPa === 'number' ? L.kPa / 100 : undefined;
            const amb = L.ambient, num = (x) => typeof x === 'number';
            if (had('boostTargetAbs')) L.boostTarget = num(g('boostTargetAbs')) && num(amb) ? g('boostTargetAbs') - amb : undefined;
            if (had('charge2')) L.boost2 = num(g('charge2')) && num(amb) ? g('charge2') - amb : undefined;
            const old = dmeVals.old(now), keys = {};
            Object.keys(old).forEach((k) => { keys[AS[k] || k] = true; });
            m.oldKeys = keys;
        }
        const onValues = (v) => {
            L.dmeT = Date.now();
            // the ethanol share changes only at a fill: kept as read (every 10 s), not aged like the live values
            if (typeof v.ethanol === 'number') L.ethanol = v.ethanol;
            Object.keys(v).forEach((k) => { if (k !== 'ethanol') dmeVals.put(k, v[k], L.dmeT); });
            applyDme(L.dmeT);
        };
        const onBank2 = (v) => {
            const now = Date.now();
            Object.keys(v).forEach((k) => dmeVals.put(k, v[k], now));
            applyDme(now);
        };
        async function dmeOn() {
            if (!shown || m.isDemo()) return;
            if (!dme) {
                if (!opening) {
                    opening = (async () => {
                        link = new ReadOnlyDiag(ctx.signals, log);
                        await link.init();
                        dme = new DmeReader(link, { log, onValues, units: dmeUnits });
                        detector = new E.Detector(link, engineStore, log);
                        log.info('engine unit: read only link ready');
                    })().catch((e) => { log.warn('engine unit: ' + (e && e.message ? e.message : e)); opening = null; });
                }
                await opening;
            }
            if (dme && shown && !m.isDemo()) dme.start();
            if (detector && !detector.known()) await detector.run();
            if (detector && detector.facts.units === 2 && shown && !m.isDemo()) { if (!bank2) bank2 = new Bank2Reader(link, { onValues: onBank2, units: dmeUnits }); bank2.start(); }
        }
        const dmeOff = () => { if (dme) dme.stop(); if (bank2) bank2.stop(); };
        ui.onVisible((name, v) => {
            if (name !== SCREEN) return;
            shown = !!v;
            if (shown) dmeOn(); else dmeOff();
        });
        if (ui.isVisible(SCREEN)) { shown = true; dmeOn(); }

        /* ---------- xDrive by Cancel hold (I50, T60): nothing runs while the switch is Off and nothing of ours waits ---------- */
        const XD = require('./xdrive');
        const { XdLink } = require('./xdlink');
        let xdLink = null;
        const xdFile = path.join(ctx.dataDir, 'xdrive.json');
        const xd = new XD.XDriveHold({ settings, log,
            // its own link (reads, and the one write xdlink.js allows), made only once something has to run
            link: async () => { if (!xdLink) { xdLink = new XdLink(ctx.signals, log); await xdLink.init(); } return xdLink; },
            // the car's own values only: none in the demo, so the demo never counts as standing still or in P
            car: () => {
                if (m.isDemo() || !car) return null;
                const d = car.data();
                return { demo: !!d.demo, speed: L.speed, rpm: L.rpm, stage: d.stage, t: L.speedT };
            },
            // what this app did to xDrive, kept across starts: { off, index }
            record: {
                get: () => { try { return JSON.parse(fs.readFileSync(xdFile, 'utf8')); } catch (e) { return null; } },
                set: (r) => { if (r) fs.writeFileSync(xdFile, JSON.stringify(r) + '\n'); else { try { fs.unlinkSync(xdFile); } catch (e) { /* none */ } } },
            },
            onFire: (r) => { m.ui.xmsg = r; UI.frameWake(); },
            onChange: () => { m.ui.xdOff = xd.view().off; UI.frameWake(); } });
        m.xd = xd;
        m.ui.xdOff = xd.view().off;
        setInterval(() => { if (xd.active) xd.poll(); else xd.reset(); }, XD.POLL_MS);

        /* ---------- the model's clock: runs, demo, history ---------- */
        setInterval(() => {
            m.tick(Date.now());
            // values the units stopped sending turn old, then go (also while nothing new comes)
            if (!m.isDemo()) applyDme(Date.now());
            // the demo came or went (Settings, or the car answered): reads follow it
            if (dme) { if (m.isDemo() && dme.on) dmeOff(); else if (!m.isDemo() && shown && !dme.on) dmeOn(); }
            else if (shown && !m.isDemo() && !opening) dmeOn();
        }, 50);

        /* ---------- drawing: every screen refresh, at the frame rate set ---------- */
        const t0 = Date.now();
        let last = 0;
        let render = async function () {
            const now = Date.now(), fps = UI.frameFps(settings.get('fps'), now);
            if (now - last < 1000 / fps - 4) return null;
            last = now;
            // draw only what changed (D36): the page's state; moving values show within the rest and then every frame
            // the live values in the signature too: a new rpm, boost or g draws on the next frame instead of waiting for
            // the 200 ms rest redraw (owner 2026-12-05: the gauges were slow next to other apps)
            const v = m.v || {}, r1 = (x) => (typeof x === 'number' ? Math.round(x * 100) : x);
            const sig = UI.frameSig([m.ui, P.CK && P.CK.drag, P.CK && P.CK.over, r1(v.rpm), r1(v.boost), r1(v.speed), r1(v.pedal), r1(v.gLat), r1(v.gLong), r1(v.steer), r1(v.torque)]);
            if (!UI.frameDue(sig, now)) return null;
            const cv = UI.zoom(ctx.canvas(UI.RW, UI.RH));
            // where the kit runs the screen, it draws the tabs in its header too and routes their taps to ctx.onTab
            if (cv.chrome) {
                // the header menu: every page, then How to use and Settings (owner 2026-11-26 20:41)
                const pages = P.tabsFor(m);
                cv.chrome.tabs = UI.menu(pages, pages.indexOf(m.ui.page), m.ui.view);
                // xDrive switched off (xdrive.js): a red mark in the header on every page while it is
                if (m.ui.xdOff) cv.chrome.tabs.badges = (cv.chrome.tabs.badges || []).concat([{ text: 'xDrive OFF', color: UI.C.red }]);
            }
            P.draw(cv, m, (now - t0) / 1000);
            UI.frameDrawn(cv, sig, now);
            return ui.image(SCREEN + '_GFX', cv);
        };
        // a tab of the kit's header (tapped, or the iDrive knob turned onto it and pressed)
        ctx.onTab((i) => {
            const tabs = P.tabsFor(m), pick = UI.menuPick(tabs, i);
            if (pick === 'more') return;
            if (pick === 'help' || pick === 'settings') m.ui.view = pick;
            else if (pick >= 0 && pick < tabs.length) { m.ui.view = 'main'; m.ui.page = tabs[pick]; }
        });
        /* ---------- Cockpit: hold a set's name to arrange the sets; drag tiles in its editor ---------- */
        const CKS = require('./cockpit');
        let press = null;
        const holdCheck = () => {
            // held long enough on a name: the sets open to arrange, while the finger is still down
            if (press && press.kind === 'tab' && !press.fired && Date.now() - press.t > 550) {
                press.fired = true; P.sets(m).select(press.i); m.ui.carr = true;
            }
        };
        if (ctx.onTouch) ctx.onTouch((phase, x, y) => {
            UI.frameWake();      // a finger on the screen: draw at once (D36)
            const CK = P.CK, now = Date.now(), inR = (r) => r && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
            if (m.ui.view !== 'main' || m.ui.page !== 'Cockpit' || m.ui.carr || m.ui.cname) { press = null; CK.drag = null; return false; }
            const overIdx = () => {
                const g = CK.grid.find(inR);
                if (g) return g.idx;
                return inR(CK.gridBox) ? CK.grid.length : null;
            };
            if (phase === 1) {
                if (m.ui.cedit == null) {
                    const tb = CK.tabs.find(inR);
                    if (tb && tb.i >= 0) { press = { kind: 'tab', i: tb.i, t: now, x, y }; return true; }
                    return false;
                }
                const g = CK.grid.find(inR);
                if (g) {
                    if (inR(g.xb)) return false;              // its x: the button's own tap
                    press = { kind: 'grid', key: g.key, idx: g.idx, t: now, x, y }; CK.drag = { from: 'grid', key: g.key, idx: g.idx, x, y, moved: false }; return true;
                }
                const pl = CK.pal.find(inR);
                if (pl) { press = { kind: 'pal', key: pl.key, t: now, x, y }; CK.drag = { from: 'pal', key: pl.key, x, y, moved: false }; return true; }
                return false;
            }
            if (!press) return false;
            if (phase === 2) {
                if (CK.drag) {
                    if (Math.hypot(x - press.x, y - press.y) > 12) CK.drag.moved = true;
                    CK.drag.x = x; CK.drag.y = y; CK.over = CK.drag.moved ? overIdx() : null;
                }
                return true;
            }
            const pr = press, d = CK.drag;
            press = null; CK.drag = null; CK.over = null;
            if (pr.kind === 'tab') { if (!pr.fired) P.sets(m).select(pr.i); return true; }
            const S = P.sets(m), i = m.ui.cedit, set = S.list[i];
            if (!set) return true;
            if (!d || !d.moved) {
                // a tap: a tile of the list goes in or out
                if (pr.kind === 'pal') { if (set.tiles.indexOf(pr.key) >= 0) S.take(i, pr.key); else if (CKS.fits(set.tiles, pr.key)) S.insert(i, pr.key); }
                return true;
            }
            if (inR(CK.gridBox)) {
                // dropped on the cockpit: in front of the tile under the finger (or last)
                let at = overIdx();
                if (d.from === 'grid' && at != null && d.idx < at) at -= 1;
                S.insert(i, d.key, at);
            } else if (d.from === 'grid') S.take(i, d.key);        // dragged off the cockpit: taken away
            return true;
        });
        const render0 = render;
        render = async function () { holdCheck(); return render0(); };
        ctx.loop(SCREEN, 60, render);   // the most; render() paces itself (UI.frameFps)

        /* ---------- the home-screen widget (T45): the safe rev limit now, from m.warmup() ---------- */
        if (ctx.widget) {
            const wcan = {};
            ctx.widget.loop(1, (inst) => {
                const sw = ctx.spec.startWidget || {}, size = sw.size || [384, 256];
                const cells = WG.cells(m, inst.big);
                Object.keys(cells).forEach((k) => ctx.widget.set(inst.spawnId, k, cells[k][0], cells[k][1]));
                const key = size.join('x'), cv = (wcan[key] = wcan[key] || new ScaledCanvas(size[0], size[1], sw.scale || 1)).clear([0, 0, 0, 0]);
                return WG.draw(cv, m, size).canvas;
            });
            // a tap: the kit opens Datalog; it opens on the Warm-up page when this car has one
            ctx.widget.onTap(() => {
                if (P.tabsFor(m).indexOf('Warm-up') < 0) return;
                m.ui.view = 'main'; m.ui.page = 'Warm-up';
                UI.frameWake();
            });
        }
        log.info('Datalog started (' + (ctx.spec.version || '') + ')');
    },
});
