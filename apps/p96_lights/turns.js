// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 Danijel Markov (Paget96). Paget96 Garage. See NOTICE.
'use strict';
/**
 * turns.js: one request to the car at a time, for everything in Lights.
 *
 * The head unit's diagnostic transport takes one request and turns a second away while the first is under way. Lights has
 * several askers: the ambient colours, the search for the lights, a show, Lamps now, the coding read. Each on its own was
 * fine; together they refused each other, so a read came back empty and a show stopped at its first lamp.
 *
 *   const diag = turns(await new Diag(...).init());     diag.physical(...) and diag.functional(...) as before, in turn
 *
 * A request's own time starts when its turn comes. A request that fails lets the next one go.
 */
function turns(diag) {
    let last = Promise.resolve();
    const inTurn = (name) => {
        const own = diag[name];
        if (typeof own !== 'function') return;
        diag[name] = function () {
            const args = arguments, p = last.then(() => own.apply(diag, args));
            last = p.catch(() => {});
            return p;
        };
    };
    inTurn('physical'); inTurn('functional');
    return diag;
}

module.exports = { turns };
