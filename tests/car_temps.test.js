// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
// Engine temperatures in kit/runtime/car.js (Datalog, HUD): raw minus 48 °C, and a reading outside -40 to 160 °C
// (oil 170) is no value, so a raw 0 (-48 °C, F285) or 254 (206 °C, F307) never replaces the last good reading.
//   node tests/car_temps.test.js
const assert = require('assert');
const Car = require('../kit/runtime/car');

const h = {};
const ctx = { log: { info() {}, warn() {} }, spec: {}, settings: { get: () => 'off' }, signals: { watch: (i, n, f) => { Object.assign(h, f); return Promise.resolve({ available: true }); } } };
const car = new Car(ctx, ['temps']);
const temps = (oil, coolant) => h.statusEngineTemperature({ temperatureEngineOilDrive: oil, temperatureEngineDrive: coolant });

temps(148, 138);
assert.strictEqual(car.data().oil, 100); assert.strictEqual(car.data().coolant, 90);
temps(0, 0);
assert.strictEqual(car.data().oil, 100, 'raw 0 oil (-48 °C) is no value, the last reading stays');
assert.strictEqual(car.data().coolant, 90, 'raw 0 coolant too');
temps(254, 254);
assert.strictEqual(car.data().oil, 100, 'raw 254 (206 °C) is no value'); assert.strictEqual(car.data().coolant, 90);
temps(255, 255);
assert.strictEqual(car.data().oil, 100); assert.strictEqual(car.data().coolant, 90);
temps(218, 208);
assert.strictEqual(car.data().oil, 170, 'oil up to 170 °C'); assert.strictEqual(car.data().coolant, 160, 'coolant up to 160 °C');
temps(219, 209);
assert.strictEqual(car.data().oil, 170); assert.strictEqual(car.data().coolant, 160);
temps(8, 8);
assert.strictEqual(car.data().oil, -40, 'a cold morning at -40 °C is a value'); assert.strictEqual(car.data().coolant, -40);
console.log('ok   engine temperatures: out of range is no value (F285)');
process.exit(0);
