'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const CTPuzzles = new Function(`${require('./sections.cjs').puzzles}\nreturn CTPuzzles;`)();

test('all 504 chest codes contain three different digits from 1 to 9', () => {
    const codes = CTPuzzles.chestCandidates();
    assert.equal(codes.length, 504);
    assert.equal(new Set(codes).size, 504);
    assert.ok(codes.every(code => /^[1-9]{3}$/.test(code) && new Set(code).size === 3));
    codes.pop();
    assert.equal(CTPuzzles.chestCandidates().length, 504, 'returned arrays must not mutate the master codes');
});

test('chest feedback handles correct, displaced and absent digits', () => {
    assert.deepEqual(CTPuzzles.chestFeedback('159', '159'), ['green', 'green', 'green']);
    assert.deepEqual(CTPuzzles.chestFeedback('591', '159'), ['orange', 'orange', 'orange']);
    assert.deepEqual(CTPuzzles.chestFeedback('169', '159'), ['green', 'red', 'green']);
    assert.deepEqual(CTPuzzles.chestFeedback('246', '159'), ['red', 'red', 'red']);
    for (const input of ['112', '150', '12', '1234', '', 'abc']) {
        assert.throws(() => CTPuzzles.chestFeedback('159', input), /three different digits/);
    }
});

test('chest filtering validates all three results and reports contradictions without changing state', () => {
    const all = CTPuzzles.chestCandidates();
    const original = all.slice();
    assert.throws(() => CTPuzzles.filterChest(all, '159', ['red', null, 'green']), /each of the three/);
    assert.throws(() => CTPuzzles.filterChest(all, '115', ['red', 'red', 'red']), /different/);
    assert.deepEqual(CTPuzzles.filterChest(['159'], '159', ['red', 'red', 'red']), []);
    assert.deepEqual(CTPuzzles.filterChest(all, '159', ['green', 'green', 'green']), ['159']);
    assert.deepEqual(all, original);
    assert.equal(CTPuzzles.suggestChest([]), null);
    assert.equal(CTPuzzles.suggestChest(['159']), '159');
});

test('the chest strategy terminates for every possible secret, retaining the true code each turn', t => {
    const all = CTPuzzles.chestCandidates();
    let maximum = 0;
    let total = 0;
    const distribution = {};
    for (const secret of all) {
        let candidates = all;
        const history = [];
        let solved = false;
        for (let turn = 1; turn <= 9; turn += 1) {
            const guess = CTPuzzles.suggestChest(candidates, history, { maxAttempts: 9 });
            assert.ok(guess, `no guess for ${secret}`);
            assert.ok(!history.some(entry => entry.guess === guess), `repeated ${guess} for ${secret}`);
            const feedback = CTPuzzles.chestFeedback(secret, guess);
            const previousLength = candidates.length;
            candidates = CTPuzzles.filterChest(candidates, guess, feedback);
            assert.ok(candidates.includes(secret), `lost ${secret} after ${guess}`);
            history.push({ guess, feedback });
            if (guess === secret) {
                solved = true;
                maximum = Math.max(maximum, turn);
                total += turn;
                distribution[turn] = (distribution[turn] || 0) + 1;
                break;
            }
            assert.ok(candidates.length < previousLength || previousLength === 1, `no reduction for ${secret} on turn ${turn}`);
        }
        assert.ok(solved, `failed to finish ${secret}`);
    }
    assert.ok(maximum <= 5, `strategy required ${maximum} turns`);
    t.diagnostic(JSON.stringify({ cases: all.length, maximumTurns: maximum, averageTurns: total / all.length, distribution }));
});

test('four-attempt chest assistance always chooses a real candidate on the last turn', t => {
    const all = CTPuzzles.chestCandidates();
    let solved = 0;
    const distribution = {};
    for (const secret of all) {
        let candidates = all;
        const history = [];
        for (let turn = 1; turn <= 4; turn += 1) {
            const guess = CTPuzzles.suggestChest(candidates, history);
            assert.ok(guess);
            if (turn === 4) assert.ok(candidates.includes(guess), 'the last attempt must have a chance to open the chest');
            const feedback = CTPuzzles.chestFeedback(secret, guess);
            candidates = CTPuzzles.filterChest(candidates, guess, feedback);
            history.push({ guess, feedback });
            if (guess === secret) {
                solved += 1;
                distribution[turn] = (distribution[turn] || 0) + 1;
                break;
            }
        }
        if (history.length === 4) assert.equal(CTPuzzles.suggestChest(candidates, history), null, 'do not suggest an unavailable fifth attempt');
    }
    assert.equal(solved, 485, 'exhaustive coverage of the four-attempt policy');
    t.diagnostic(JSON.stringify({ cases: all.length, solvedWithinFour: solved, distribution, note: 'This is exhaustive model coverage, not a guarantee of a live-game win.' }));
});

test('anagrams ignore letter case and spaces while preserving all dictionary matches', () => {
    const words = ['holly and ivy', 'elf', 'HOLLY AND IVY', 'fir', 'evil', 'vile'];
    assert.deepEqual(CTPuzzles.matchAnagrams('YV IYLL OHDNA', words), ['HOLLY AND IVY']);
    assert.deepEqual(CTPuzzles.matchAnagrams('live', words), ['EVIL', 'VILE']);
    assert.deepEqual(CTPuzzles.matchAnagrams('zzzz', words), []);
    assert.deepEqual(CTPuzzles.matchAnagrams('  ', words), []);
});

test('Hangman enforces every repeated occurrence and exact word lengths', () => {
    const words = ['bells', 'belle', 'belts', 'holly', 'bells', 'holly and ivy', 'jolly and ivy'];
    assert.deepEqual(CTPuzzles.hangmanCandidates(words, [5], [{ letter: 'l', positions: [2, 3] }]), ['BELLS', 'BELLE', 'HOLLY']);
    assert.deepEqual(CTPuzzles.hangmanCandidates(words, [5], [{ letter: 'l', positions: [2] }]), ['BELTS']);
    assert.deepEqual(CTPuzzles.hangmanCandidates(words, [5], [{ letter: 'b', positions: [] }]), ['HOLLY']);
    assert.deepEqual(CTPuzzles.hangmanCandidates(words, [5, 3, 3], [{ letter: 'i', positions: [10] }]), ['HOLLY AND IVY', 'JOLLY AND IVY']);
    assert.deepEqual(CTPuzzles.hangmanCandidates(words, [5, 3, 3], [{ letter: 'i', positions: [9] }]), []);
    assert.throws(() => CTPuzzles.hangmanCandidates(words, [5], [{ letter: 'l', positions: [5] }]), /unexpected letter position/);
    assert.throws(() => CTPuzzles.hangmanCandidates(words, [5], [{ letter: 'l', positions: [2, 2] }]), /unexpected letter position/);
    assert.throws(() => CTPuzzles.hangmanCandidates(words, [0]), /positive whole/);
});

test('Hangman suggestions count dictionary words once and exclude guessed letters', () => {
    const suggestions = CTPuzzles.suggestLetters(['BELLS', 'BELLE', 'HOLLY'], new Set(['L', 'b']));
    assert.ok(suggestions.every(entry => !['L', 'B', ' '].includes(entry.letter)));
    assert.deepEqual(suggestions[0], { letter: 'E', count: 2, total: 3, fraction: 2 / 3 });
    assert.deepEqual(CTPuzzles.suggestLetters([]), []);
});

const DIRECTIONS = ['t', 'r', 'b', 'l'];
const DELTAS = { t: [-1, 0], r: [0, 1], b: [1, 0], l: [0, -1] };
const OPPOSITE = { t: 'b', b: 't', l: 'r', r: 'l' };

function blankGrid() {
    return { tails: Array.from({ length: 5 }, () => Array(5).fill(null)), ends: [] };
}

function piece(connections, turns = 0) {
    let name;
    let baseRotation;
    const key = [...connections].sort().join('');
    if (connections.length === 4) { name = 'garland-cross.png'; baseRotation = 0; }
    else if (key === 'lr') { name = 'garland-straight.png'; baseRotation = 0; }
    else if (key === 'bt') { name = 'garland-straight.png'; baseRotation = 90; }
    else {
        name = 'garland-angle.png';
        baseRotation = ({ rt: 0, br: 90, bl: 180, lt: 270 })[key];
        assert.notEqual(baseRotation, undefined);
    }
    return {
        imageName: name,
        rotation: (baseRotation + 90 * turns) % 360,
        connections: connections.map(direction => DIRECTIONS[(DIRECTIONS.indexOf(direction) + turns) % 4])
    };
}

function lineGrid() {
    const grid = blankGrid();
    grid.tails[2] = Array.from({ length: 5 }, () => piece(['l', 'r'], 1));
    grid.ends = [{ position: [2, 0], side: 'l' }, { position: [2, 4], side: 'r' }];
    return grid;
}

function snakeGrid() {
    const grid = blankGrid();
    const route = [];
    for (let row = 0; row < 5; row += 1) {
        for (let offset = 0; offset < 5; offset += 1) route.push([row, row % 2 ? 4 - offset : offset]);
    }
    const directionTo = (from, to) => to[0] < from[0] ? 't' : to[0] > from[0] ? 'b' : to[1] < from[1] ? 'l' : 'r';
    route.forEach((position, index) => {
        const connections = [index === 0 ? 'l' : directionTo(position, route[index - 1]), index === route.length - 1 ? 'r' : directionTo(position, route[index + 1])];
        grid.tails[position[0]][position[1]] = piece(connections, (index * 7 + 1) % 4);
    });
    grid.ends = [{ position: route[0], side: 'l' }, { position: route[route.length - 1], side: 'r' }];
    return grid;
}

function verifySolution(grid) {
    const external = new Set(grid.ends.map(end => `${end.position.join(',')},${end.side}`));
    const foundExternal = new Set();
    const active = [];
    for (let row = 0; row < 5; row += 1) {
        for (let col = 0; col < 5; col += 1) {
            const cell = grid.tails[row][col];
            if (!cell) continue;
            active.push(`${row},${col}`);
            for (const direction of cell.connections) {
                const [dr, dc] = DELTAS[direction];
                const neighbour = grid.tails[row + dr] && grid.tails[row + dr][col + dc];
                if (neighbour) assert.ok(neighbour.connections.includes(OPPOSITE[direction]), `unmatched ${row},${col},${direction}`);
                else {
                    const key = `${row},${col},${direction}`;
                    assert.ok(external.has(key), `unexpected leak ${key}`);
                    foundExternal.add(key);
                }
            }
        }
    }
    assert.deepEqual(foundExternal, external, 'both exact external ends must be connected');
    const reached = new Set([active[0]]);
    const queue = [active[0]];
    while (queue.length) {
        const [row, col] = queue.shift().split(',').map(Number);
        for (const direction of grid.tails[row][col].connections) {
            const [dr, dc] = DELTAS[direction];
            const neighbour = grid.tails[row + dr] && grid.tails[row + dr][col + dc];
            const key = `${row + dr},${col + dc}`;
            if (neighbour && !reached.has(key)) { reached.add(key); queue.push(key); }
        }
    }
    assert.equal(reached.size, active.length, 'all tiles must be in the same connected network');
}

test('Garland solves a simple line with exact clockwise taps without mutating input', async () => {
    const grid = lineGrid();
    const snapshot = JSON.stringify(grid);
    const result = await CTPuzzles.solveGarland(grid);
    verifySolution(result.grid);
    assert.equal(result.clicks.length, 5);
    assert.ok(result.clicks.every(entry => entry.row === 2 && entry.clicks === 1));
    assert.equal(JSON.stringify(grid), snapshot);
    assert.notEqual(result.grid, grid);
    assert.ok(result.nodes >= 1);
});

test('Garland solves a scrambled 25-tile board and returns only necessary rotations', async () => {
    const grid = snakeGrid();
    const snapshot = JSON.stringify(grid);
    const result = await CTPuzzles.solveGarland(grid);
    verifySolution(result.grid);
    assert.equal(JSON.stringify(grid), snapshot);
    assert.ok(result.clicks.length > 0);
    assert.ok(result.clicks.every(entry => Number.isInteger(entry.clicks) && entry.clicks >= 1 && entry.clicks <= 3));
    for (const { row, col, clicks } of result.clicks) {
        const expected = grid.tails[row][col].connections.map(direction => DIRECTIONS[(DIRECTIONS.indexOf(direction) + clicks) % 4]).sort();
        assert.deepEqual([...result.grid.tails[row][col].connections].sort(), expected);
    }
});

test('Garland rejects a detached closed loop instead of reporting a false solution', async () => {
    const grid = lineGrid();
    grid.tails[0] = grid.tails[2];
    grid.tails[2] = Array(5).fill(null);
    grid.ends = [{ position: [0, 0], side: 'l' }, { position: [0, 4], side: 'r' }];
    grid.tails[3][1] = piece(['r', 'b']);
    grid.tails[3][2] = piece(['l', 'b']);
    grid.tails[4][1] = piece(['r', 't']);
    grid.tails[4][2] = piece(['l', 't']);
    await assert.rejects(() => CTPuzzles.solveGarland(grid), error => error.code === 'NO_SOLUTION');
});

test('Garland handles two ends at one tile and ends beside internal gaps', async () => {
    const grid = blankGrid();
    grid.tails[2][2] = piece(['t', 'l'], 2);
    grid.ends = [{ position: [2, 2], side: 't' }, { position: [2, 2], side: 'l' }];
    const result = await CTPuzzles.solveGarland(grid);
    verifySolution(result.grid);
    assert.deepEqual(result.clicks, [{ row: 2, col: 2, clicks: 2 }]);
});

test('Garland treats crosses as fully connected junctions', async () => {
    const grid = blankGrid();
    grid.tails[2][2] = piece(['t', 'r', 'b', 'l']);
    grid.tails[1][2] = piece(['b', 'r'], 1);
    grid.tails[1][3] = piece(['l', 'b'], 2);
    grid.tails[2][3] = piece(['t', 'l'], 3);
    grid.tails[2][1] = piece(['l', 'r'], 1);
    grid.tails[2][0] = piece(['l', 'r']);
    grid.tails[3][2] = piece(['t', 'b'], 1);
    grid.tails[4][2] = piece(['t', 'b']);
    grid.ends = [{ position: [2, 0], side: 'l' }, { position: [4, 2], side: 'b' }];
    const result = await CTPuzzles.solveGarland(grid);
    verifySolution(result.grid);
    assert.ok(!result.clicks.some(entry => entry.row === 2 && entry.col === 2));
});

test('Garland rejects a board that leaks through any non-end side', async () => {
    const grid = blankGrid();
    grid.tails[0][0] = piece(['t', 'r', 'b', 'l']);
    grid.ends = [{ position: [0, 0], side: 't' }, { position: [0, 0], side: 'l' }];
    await assert.rejects(() => CTPuzzles.solveGarland(grid), error => error.code === 'NO_SOLUTION');
});

test('Garland rejects unsupported and inconsistent response data explicitly', async () => {
    for (const mutate of [
        grid => { grid.tails[2][1].rotation = 45; },
        grid => { grid.tails[2][1].imageName = 'new-unknown-shape'; },
        grid => { grid.tails[2][1].connections = ['t', 'r']; },
        grid => { grid.ends[1] = grid.ends[0]; },
        grid => { grid.ends[0] = { position: [2, 0], side: 'r' }; },
        grid => { grid.tails[0].pop(); },
        grid => { grid.ends[0].position = [0, 0]; }
    ]) {
        const grid = lineGrid();
        mutate(grid);
        await assert.rejects(() => CTPuzzles.solveGarland(grid), error => error.code === 'INVALID_GRID');
    }
});

test('Garland supports cancellation and a bounded running time', async () => {
    const aborted = new AbortController();
    aborted.abort();
    await assert.rejects(() => CTPuzzles.solveGarland(lineGrid(), { signal: aborted.signal }), error => error.name === 'AbortError' && error.code === 'ABORTED');
    await assert.rejects(() => CTPuzzles.solveGarland(snakeGrid(), { budgetMs: 1e-12 }), error => error.code === 'TIME_LIMIT');
    const during = new AbortController();
    const timer = setTimeout(() => during.abort(), 0);
    try {
        await assert.rejects(() => CTPuzzles.solveGarland(snakeGrid(), { signal: during.signal, yieldEveryMs: 1e-12 }), error => error.code === 'ABORTED');
    } finally { clearTimeout(timer); }
});

test('Garland yields to the event loop instead of wrapping blocking work in a Promise', async () => {
    let timerRan = false;
    const timer = setTimeout(() => { timerRan = true; }, 0);
    try {
        await CTPuzzles.solveGarland(snakeGrid(), { yieldEveryMs: 1e-12 });
        assert.ok(timerRan);
    } finally { clearTimeout(timer); }
});
