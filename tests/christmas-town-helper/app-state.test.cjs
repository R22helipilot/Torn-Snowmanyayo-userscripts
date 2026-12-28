'use strict';

// Application-state integration tests. These execute the full built userscript
// in a Node VM with an intentionally absent DOM. They do not test rendering,
// Safari extension injection, iPad touch events, or an authenticated Torn game.
const test = require('node:test');
const { after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { performance } = require('node:perf_hooks');

const SCRIPT_PATH = path.join(__dirname, '../../christmas-town-helper.user.js');
const REPORT_PATH = path.join(__dirname, 'app-state-test-report.json');
const source = fs.readFileSync(SCRIPT_PATH, 'utf8');
const end = source.lastIndexOf('\n})();');
assert.ok(end > 0, 'expected the complete built userscript and its closing IIFE');
const instrumented = source.slice(0, end) + `
globalThis.__CT_TEST__ = {
    ctipState, ctipOnData, ctipRead, ctipWrite, ctipRestoreChest, ctipLoadPrices,
    ctipPrefs, ctipFinds, ctipHandleGame, ctipStopGame, ctipSolveGarland,
    ctipRefreshWordGame, ctipAllWords, ctipStop, CTPuzzles,
    storageOK: () => ctipStorageOK
};
` + source.slice(end);
const plain = value => JSON.parse(JSON.stringify(value));
const results = [];

function appTest(name, fn) {
    test(name, async t => {
        const started = performance.now();
        try {
            await fn(t);
            results.push({ name, status: 'passed', durationMs: Math.round((performance.now() - started) * 100) / 100 });
        } catch (error) {
            results.push({ name, status: 'failed', durationMs: Math.round((performance.now() - started) * 100) / 100, message: error.message });
            throw error;
        }
    });
}

after(() => {
    const report = {
        title: 'Christmas Town Helper application-state integration tests',
        scope: 'Full generated userscript executed in Node VM; document.body is null and DOM queries return no elements.',
        exclusions: ['Browser rendering', 'Teak/Tampermonkey userscript-manager injection', 'Real iPad touch behaviour', 'Authenticated Torn responses'],
        script: path.basename(SCRIPT_PATH),
        command: 'node app-state.test.cjs',
        total: results.length,
        passed: results.filter(result => result.status === 'passed').length,
        failed: results.filter(result => result.status === 'failed').length,
        results
    };
    if (process.env.CT_WRITE_REPORT === '1') fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2) + '\n');
});

function loadApp({ seed = {}, failReads = false, failWrites = false } = {}) {
    const storage = new Map(Object.entries(seed));
    const timers = new Map();
    const documentListeners = new Map();
    const windowListeners = new Map();
    const logs = [];
    let nextTimer = 1;
    let networkCalls = 0;
    let focused = true;
    const add = (store, type, callback) => { if (!store.has(type)) store.set(type, new Set()); store.get(type).add(callback); };
    const remove = (store, type, callback) => store.get(type)?.delete(callback);
    const originalFetch = () => { networkCalls += 1; return Promise.resolve(new Response('{}')); };
    const document = {
        body: null,
        head: null,
        visibilityState: 'visible',
        hasFocus: () => focused,
        documentElement: { classList: { toggle() {}, remove() {}, add() {} } },
        querySelector: () => null,
        querySelectorAll: () => [],
        getElementById: () => null,
        createElement() { throw new Error('DOM creation is outside this application-state test harness.'); },
        addEventListener: (type, callback) => add(documentListeners, type, callback),
        removeEventListener: (type, callback) => remove(documentListeners, type, callback)
    };
    const sandbox = {
        document,
        location: new URL('https://www.torn.com/christmas_town.php'),
        innerWidth: 810,
        innerHeight: 1080,
        navigator: {},
        localStorage: {
            getItem(key) { if (failReads) throw new Error('storage blocked'); return storage.has(key) ? storage.get(key) : null; },
            setItem(key, value) { if (failWrites) throw new Error('storage quota'); storage.set(key, String(value)); },
            removeItem(key) { storage.delete(key); }
        },
        fetch: originalFetch,
        setTimeout(callback, delay) {
            const id = nextTimer++;
            timers.set(id, { callback, delay });
            // Permit only zero-delay solver continuations. Scheduled UI refreshes
            // remain inert, so this harness cannot accidentally mount a DOM.
            if (delay === 0) queueMicrotask(() => { if (timers.delete(id)) callback(); });
            return id;
        },
        clearTimeout(id) { timers.delete(id); },
        addEventListener: (type, callback) => add(windowListeners, type, callback),
        removeEventListener: (type, callback) => remove(windowListeners, type, callback),
        console: Object.fromEntries(['log', 'warn', 'error', 'info', 'debug'].map(method => [method, (...args) => logs.push({ method, args })])),
        URL, URLSearchParams, Request, Response, Headers, Blob, TextDecoder,
        AbortController, performance,
        Element: class Element {},
        MutationObserver: class MutationObserver { constructor() { throw new Error('No DOM observer should start without a body.'); } }
    };
    sandbox.window = sandbox;
    sandbox.self = sandbox;
    sandbox.top = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(instrumented, sandbox, { filename: SCRIPT_PATH, timeout: 5000 });
    assert.ok(sandbox.__CT_TEST__, 'test-only accessor must be available after startup');
    return {
        api: sandbox.__CT_TEST__, sandbox, storage, timers, documentListeners,
        networkCalls: () => networkCalls, originalFetch,
        setFocused(value) { focused = value; },
        rerun() { vm.runInContext(instrumented, sandbox, { filename: SCRIPT_PATH, timeout: 5000 }); }
    };
}

const mapItem = (x, y, image = '/images/v2/christmas_town/gifts/1.png') => ({ position: { x, y }, image: { url: image } });
const event = (seq, action, data, request = null) => ({ seq, action, data, request, transport: 'fetch' });
const startHangman = (api, seq = 10) => api.ctipOnData(event(seq, 'miniGameAction', { progress: { words: [5] } }, { gameType: 'gameHangman', action: 'start' }));

appTest('full userscript starts without GM APIs, makes no requests, and waits for a DOM body', () => {
    const h = loadApp();
    assert.equal(h.sandbox.GM_getValue, undefined);
    assert.equal(h.sandbox.unsafeWindow, undefined);
    assert.equal(h.api.ctipState.started, false);
    assert.equal(h.api.ctipState.root, null);
    assert.equal(h.api.ctipState.network.stats.fetchInstalled, true);
    assert.equal(h.networkCalls(), 0);
    assert.equal(h.documentListeners.get('DOMContentLoaded').size, 1);
    const instance = h.sandbox.__CT_HELPER_IPAD_V4__;
    h.rerun();
    assert.equal(h.sandbox.__CT_HELPER_IPAD_V4__, instance, 'duplicate load must keep one active instance');
    assert.equal(h.networkCalls(), 0);
});

appTest('corrupt preferences and malformed cached-price rows cannot break startup', () => {
    const h = loadApp({ seed: {
        'ctip:v4:prefs': '{bad json',
        'ctip:v4:prices': JSON.stringify({ items: [null, false, 4, [], ['7', 'Valid item', 23], ['8', 'Text price', '22']] }),
        'ctip:v4:finds': 'null'
    } });
    assert.equal(h.api.ctipState.prefs.items, true);
    assert.equal(h.api.ctipState.prefs.sound, false);
    assert.deepEqual(plain(h.api.ctipState.prices), { 7: { name: 'Valid item', value: 23 } });
    h.api.ctipLoadPrices({ items: [null] });
    assert.deepEqual(plain(h.api.ctipState.prices), {});
});

appTest('nearby-item coordinates reject null, blank, boolean and object values', () => {
    const { api } = loadApp();
    const invalid = [null, '', '  ', false, true, [], {}, NaN, Infinity, 'not a number'];
    api.ctipOnData(event(1, 'move', { mapData: { items: [
        ...invalid.map(value => mapItem(value, 5)),
        ...invalid.map(value => mapItem(5, value)),
        mapItem(0, 0), mapItem('12', '-4'), null, { position: { x: 1, y: 1 } }
    ] } }));
    assert.deepEqual(plain(api.ctipState.nearby.map(item => [item.x, item.y])), [[0, 0], [12, -4]]);
    assert.equal(api.ctipState.nearbyKnown, true);
});

appTest('empty map arrays clear previous nearby items and ornament bonuses', () => {
    const { api } = loadApp();
    api.ctipOnData(event(1, 'move', { mapData: {
        items: [mapItem(8, 9)],
        inventory: [{ category: 'ornaments', modifierType: 'itemSpawn', modifier: 5 }, { category: 'ornaments', modifierType: 'speed', modifier: '3' }]
    } }));
    assert.equal(api.ctipState.nearby.length, 1);
    assert.equal(api.ctipState.spawn, 5);
    assert.equal(api.ctipState.speed, 3);
    api.ctipOnData(event(2, 'move', { mapData: { items: [], inventory: [] } }));
    assert.deepEqual(plain(api.ctipState.nearby), []);
    assert.equal(api.ctipState.spawn, 0);
    assert.equal(api.ctipState.speed, 0);
});

appTest('older map responses cannot replace a newer map snapshot', () => {
    const { api } = loadApp();
    api.ctipOnData(event(20, 'move', { mapData: { items: [mapItem(20, 20)], inventory: [{ category: 'ornaments', modifierType: 'itemSpawn', modifier: 9 }] } }));
    api.ctipOnData(event(19, 'move', { mapData: { items: [mapItem(1, 1)], inventory: [] } }));
    assert.equal(api.ctipState.mapSeq, 20);
    assert.equal(api.ctipState.nearby[0].x, 20);
    assert.equal(api.ctipState.spawn, 9);
});

appTest('missing optional response fields remain harmless', () => {
    const { api } = loadApp();
    for (const [index, data] of [null, {}, { mapData: null }, { mapData: {} }, { mapData: { items: null, inventory: [null] } }].entries()) {
        assert.doesNotThrow(() => api.ctipOnData(event(index + 1, 'move', data)));
    }
    assert.doesNotThrow(() => api.ctipOnData(event(10, 'miniGameAction', { message: null }, { gameType: 'gameWordFixer', action: 'start' })));
    assert.match(api.ctipState.game.text, /No match|Start a new round/);
});

appTest('prize quantities are recorded once per observed response and missing metadata is allowed', () => {
    const { api } = loadApp();
    const prizes = [
        { category: 'tornItems', type: 10, quantity: 2 },
        { category: 'tornItems', type: 11, amount: 3 },
        { category: 'tornItems', type: 12, count: 4 },
        { category: 'tornItems', type: 13 },
        { category: 'tornItems', type: 14, quantity: 0 },
        { category: 'tornItems', type: 15, quantity: -1 },
        { category: 'tornItems', type: 16, quantity: 1000001 },
        { category: 'tornItems', type: 'not-an-id', quantity: 1 },
        { category: 'other', type: 18, quantity: 1 }, null
    ];
    const response = event(1, 'miniGameAction', { prizes });
    api.ctipOnData(response);api.ctipOnData(response);
    assert.deepEqual(plain(api.ctipState.finds.items), {
        10: { count: 2, name: '' }, 11: { count: 3, name: '' }, 12: { count: 4, name: '' }, 13: { count: 1, name: '' }
    });
    assert.deepEqual(plain(api.ctipState.prices), {});
});

appTest('a pickup represented as both trigger and cell prize is counted only once', () => {
    const { api } = loadApp();
    api.ctipOnData(event(1, 'move', { mapData: {
        cellEvent: { prizes: [{ category: 'tornItems', type: 25, quantity: 3 }] },
        trigger: { message: 'You find a present', item: { image: { url: '/images/items/25/large.png' }, quantity: 3 } }
    } }));
    assert.equal(api.ctipState.finds.items[25].count, 3);
    api.ctipOnData(event(2, 'move', { mapData: {
        cellEvent: { prizes: [{ category: 'tornItems', type: 26, quantity: 2 }] },
        trigger: { message: 'You find a present', item: { image: { url: '/images/items/25/large.png' }, quantity: 1 } }
    } }));
    assert.equal(api.ctipState.finds.items[25].count, 4);
    assert.equal(api.ctipState.finds.items[26].count, 2);
});

appTest('a malformed entry beside a valid cell prize cannot break pickup deduplication', () => {
    const { api } = loadApp();
    assert.doesNotThrow(() => api.ctipOnData(event(1, 'move', { mapData: {
        cellEvent: { prizes: [null, { category: 'tornItems', type: 25, quantity: 3 }] },
        trigger: { message: 'You find a present', item: { image: { url: '/images/items/25/large.png' }, quantity: 3 } }
    } })));
    assert.equal(api.ctipState.finds.items[25].count, 3);
});

appTest('initMap replay and failed chest responses do not add prizes', () => {
    const { api } = loadApp();
    const mapData = { trigger: { message: 'You find a present', item: { image: { url: '/images/items/40/large.png' } } } };
    api.ctipOnData(event(1, 'move', { mapData }));
    api.ctipOnData(event(2, 'initMap', { mapData }));
    api.ctipOnData(event(3, 'openChest', { status: 'error', prizes: [{ category: 'tornItems', type: 40, quantity: 99 }] }));
    assert.equal(api.ctipState.finds.items[40].count, 1);
    api.ctipOnData(event(4, 'openChest', { status: 'success', prizes: [{ category: 'tornItems', type: 40, quantity: 2 }] }));
    assert.equal(api.ctipState.finds.items[40].count, 3);
});

appTest('settings and finds sanitisation reject unsupported values and preserve valid data', () => {
    const { api } = loadApp();
    const prefs = api.ctipPrefs({ items: false, sound: 'yes', expanded: true, guide: 999, colours: { items: '#123abc', gold_chest: 'url(x)' }, customWords: ['New Word', 'new word', '<script>', null, 'a'.repeat(61)] });
    assert.equal(prefs.items, false);
    assert.equal(prefs.sound, false);
    assert.equal(prefs.expanded, true);
    assert.equal(prefs.guide, 0);
    assert.equal(prefs.colours.items, '#123abc');
    assert.match(prefs.colours.gold_chest, /^#[a-f0-9]{6}$/i);
    assert.deepEqual(plain(prefs.customWords), ['new word']);
    assert.deepEqual(plain(api.ctipFinds({ items: { 1: 2, 2: { count: 3, name: 'Gift' }, 3: -1, 4: '4', 5: { count: Infinity }, 6: null, bad: 2 } }).items), { 1: { count: 2, name: '' }, 2: { count: 3, name: 'Gift' } });
    assert.deepEqual(plain(api.ctipFinds({ items: [3, 4] }).items), {});
});

appTest('failed persistent writes retain new values in session memory and chest restoration', () => {
    const h = loadApp({ failWrites: true, seed: { 'ctip:v4:chest': '[]', 'test:key': JSON.stringify({ old: true }) } });
    h.api.ctipWrite('test:key', { updated: true });
    assert.deepEqual(plain(h.api.ctipRead('test:key', null)), { updated: true });
    assert.equal(h.storage.get('test:key'), '{"old":true}');
    h.api.ctipWrite('ctip:v4:chest', [{ guess: '159', feedback: ['red', 'red', 'red'] }]);
    h.api.ctipRestoreChest();
    assert.equal(h.api.ctipState.chestHistory.length, 1);
    assert.equal(h.api.ctipState.chestCandidates.length, 120);
    assert.equal(h.api.ctipState.suggestion, '234');
    assert.equal(h.api.storageOK(), false);
});

appTest('blocked storage reads fall back safely and accept later session-only writes', () => {
    const { api } = loadApp({ failReads: true, failWrites: true });
    assert.equal(api.ctipState.prefs.items, true);
    assert.equal(api.storageOK(), false);
    api.ctipWrite('new', [1, 2, 3]);
    assert.deepEqual(plain(api.ctipRead('new', [])), [1, 2, 3]);
});

appTest('restored chest history is limited to four, coerces numeric guesses and stops after success', () => {
    const { api } = loadApp({ seed: { 'ctip:v4:chest': JSON.stringify(Array.from({ length: 6 }, () => ({ guess: 159, feedback: ['red', 'red', 'red'] }))) } });
    assert.equal(api.ctipState.chestHistory.length, 4);
    assert.equal(api.ctipState.chestHistory[0].guess, '159');
    assert.equal(api.ctipState.suggestion, '');
    api.ctipWrite('ctip:v4:chest', [{ guess: 159, feedback: ['green', 'green', 'green'] }, { guess: 159, feedback: ['green', 'green', 'green'] }]);
    api.ctipRestoreChest();
    assert.equal(api.ctipState.chestHistory.length, 1);
    assert.deepEqual(plain(api.ctipState.chestCandidates), ['159']);
    api.ctipWrite('ctip:v4:chest', [{ guess: '159', feedback: ['red', 'red', 'red'] }, { guess: '159', feedback: ['green', 'green', 'green'] }]);
    api.ctipRestoreChest();
    assert.equal(api.ctipState.chestHistory.length, 1, 'contradictory saved results must not destroy the valid prefix');
});

appTest('Hangman integrates repeated-letter clues that arrive out of order within the same round', () => {
    const { api } = loadApp();
    api.ctipState.prefs.customWords = ['belle', 'belts'];
    startHangman(api);
    api.ctipOnData(event(12, 'miniGameAction', { positions: [2, 3] }, { result: { character: 'l' } }));
    api.ctipOnData(event(11, 'miniGameAction', { positions: [0] }, { result: { character: 'b' } }));
    assert.equal(api.ctipState.gameSeq, 12);
    assert.equal(api.ctipState.game.history.length, 2);
    assert.match(api.ctipState.game.text, /BELLS/);
    assert.match(api.ctipState.game.text, /BELLE/);
    assert.doesNotMatch(api.ctipState.game.text, /BELTS/);
    assert.doesNotMatch(api.ctipState.game.detail, /L \(/);
    api.ctipOnData(event(14, 'miniGameAction', { positions: [2, 3] }, { result: { character: 'l' } }));
    api.ctipOnData(event(13, 'miniGameAction', { positions: [] }, { result: { character: 'l' } }));
    assert.deepEqual(plain(api.ctipState.game.history.find(clue => clue.letter === 'L').positions), [2, 3]);
    assert.equal(api.ctipState.game.history.find(clue => clue.letter === 'L').seq, 14);
});

appTest('unrecognised Hangman positions clear stale suggestions and preserve earlier clues', () => {
    const { api } = loadApp();
    startHangman(api);
    api.ctipOnData(event(11, 'miniGameAction', { positions: [2, 3] }, { result: { character: 'l' } }));
    assert.ok(api.ctipState.game.detail);
    api.ctipOnData(event(12, 'miniGameAction', {}, { result: { character: 'a' } }));
    assert.match(api.ctipState.game.text, /cannot be updated/);
    assert.equal(api.ctipState.game.detail, '');
    assert.equal(api.ctipState.game.history.length, 1);
    api.ctipOnData(event(13, 'miniGameAction', { positions: [99] }, { result: { character: 'b' } }));
    assert.match(api.ctipState.game.text, /Unable to interpret/);
    assert.equal(api.ctipState.game.detail, '');
});

appTest('late events cannot revive an earlier game after completion or a newer map', () => {
    const { api } = loadApp();
    startHangman(api, 10);
    api.ctipOnData(event(20, 'miniGameAction', { finished: true }, { gameType: 'gameHangman', action: 'guess' }));
    assert.equal(api.ctipState.game, null);
    api.ctipOnData(event(19, 'miniGameAction', { positions: [] }, { gameType: 'gameHangman', result: { character: 'z' } }));
    assert.equal(api.ctipState.game, null);
    api.ctipOnData(event(30, 'move', { mapData: { items: [] } }));
    api.ctipOnData(event(25, 'miniGameAction', { progress: { words: [5] } }, { gameType: 'gameHangman', action: 'start' }));
    assert.equal(api.ctipState.game, null);
    startHangman(api, 40);
    api.ctipOnData(event(35, 'miniGameAction', { finished: true }, { gameType: 'gameHangman', action: 'guess' }));
    assert.equal(api.ctipState.game.startSeq, 40);
});

function garlandLine(row = 2, rotation = 90) {
    const grid = { tails: Array.from({ length: 5 }, () => Array(5).fill(null)), ends: [{ position: [row, 0], side: 'l' }, { position: [row, 4], side: 'r' }] };
    grid.tails[row] = Array.from({ length: 5 }, () => ({ imageName: 'straight.png', rotation, connections: rotation % 180 ? ['t', 'b'] : ['l', 'r'] }));
    return grid;
}

appTest('a stale Garland solve cannot overwrite a newer game', async () => {
    const { api } = loadApp();
    api.ctipState.game = { type: 'gameGarlandAssemble', title: 'Garland Assemble', text: '' };
    const pending = api.ctipSolveGarland(garlandLine());
    const oldToken = api.ctipState.garlandToken;
    api.ctipOnData(event(10, 'move', { mapData: { items: [] } }));
    api.ctipOnData(event(11, 'miniGameAction', { progress: { word: 'fle' } }, { gameType: 'gameWordFixer', action: 'start' }));
    await pending;
    assert.ok(api.ctipState.garlandToken > oldToken);
    assert.equal(api.ctipState.game.type, 'gameWordFixer');
    assert.equal(api.ctipState.game.text, 'ELF');
    assert.equal(api.ctipState.garlandHints, null);
});

appTest('only the newest overlapping Garland solve may publish its hints', async () => {
    const { api } = loadApp();
    api.ctipState.game = { type: 'gameGarlandAssemble', title: 'Garland Assemble', text: '' };
    const first = api.ctipSolveGarland(garlandLine(2));
    const second = api.ctipSolveGarland(garlandLine(0));
    await Promise.all([first, second]);
    assert.equal(api.ctipState.garlandHints.length, 5);
    assert.ok(api.ctipState.garlandHints.every(hint => hint.row === 0 && hint.remaining === 1));
    assert.equal(api.ctipState.garlandController, null);
});

appTest('hidden or unfocused pages ignore new application events', () => {
    const h = loadApp();
    h.sandbox.document.visibilityState = 'hidden';
    h.api.ctipOnData(event(1, 'move', { mapData: { items: [mapItem(1, 1)] } }));
    assert.equal(h.api.ctipState.nearby.length, 0);
    h.sandbox.document.visibilityState = 'visible';h.setFocused(false);
    h.api.ctipOnData(event(2, 'move', { mapData: { items: [mapItem(2, 2)] } }));
    assert.equal(h.api.ctipState.nearby.length, 0);
});

appTest('stop restores the original fetch and prevents later state updates', () => {
    const h = loadApp();
    h.api.ctipOnData(event(1, 'move', { mapData: { items: [mapItem(1, 1)] } }));
    assert.ok(h.timers.size > 0);
    h.api.ctipStop();
    assert.equal(h.sandbox.fetch, h.originalFetch);
    assert.equal(h.api.ctipState.stopped, true);
    assert.equal(h.timers.size, 0);
    assert.equal(h.sandbox.__CT_HELPER_IPAD_V4__, undefined);
    h.api.ctipOnData(event(2, 'move', { mapData: { items: [] } }));
    assert.equal(h.api.ctipState.nearby.length, 1);
});
