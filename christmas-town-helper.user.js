// ==UserScript==
// @name         Christmas Town Helper — iPad & PC
// @namespace    steve.ct.helper.ipad
// @version      4.0.11
// @description  Torn Christmas Town key and chest highlights, colour-coded NPC alerts, Garland and word hints, snow globe guides and local finds. Manual play, no API key.
// @author       Snowmanyayo [4465060] (adaptation), Hardy [2131687], zstorm [2268511], St_Evil [295065] (original)
// @license      MIT
// @match        https://www.torn.com/christmas_town.php*
// @run-at       document-start
// @grant        unsafeWindow
// @inject-into  page
// @sandbox      raw
// @noframes
// @updateURL    https://raw.githubusercontent.com/R22helipilot/Torn-Snowmanyayo-userscripts/main/christmas-town-helper.user.js
// @downloadURL  https://raw.githubusercontent.com/R22helipilot/Torn-Snowmanyayo-userscripts/main/christmas-town-helper.user.js
// ==/UserScript==

/*
   Independent adaptation of Christmas Town Helper + v3.1.9.
   Retains its word list, guide references and visual-helper sprite prefixes.
   Adds touch panels, local storage, passive observation of game replies,
   map icon fallback, manual word tools and bounded puzzle searches.
   Users play manually. No API key, external code or telemetry.
   GitHub installs update from the maintained main branch. Greasy Fork
   supplies its own update metadata for installations made there.

MIT License

Original Christmas Town Helper + v3.1.9
Hardy [2131687], zstorm [2268511], St_Evil [295065]
https://greasyfork.org/en/scripts/559603-christmas-town-helper

Christmas Town Helper — iPad & PC
Copyright (c) 2026 Snowmanyayo [4465060] (adaptation)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
*/
(function () {
    'use strict';
    if (window.top !== window.self || location.hostname !== 'www.torn.com' || location.pathname !== '/christmas_town.php') return;
    if (window.__CT_HELPER_IPAD_V4__) return;



/* Pure, local puzzle assistance. No page access, network requests or game actions. */
const CTPuzzles = (() => {
    'use strict';

    const COLOURS = ['red', 'orange', 'green'];
    const ALL_CODES = [];
    for (let a = 1; a <= 9; a += 1) {
        for (let b = 1; b <= 9; b += 1) {
            for (let c = 1; c <= 9; c += 1) {
                if (a !== b && a !== c && b !== c) ALL_CODES.push(`${a}${b}${c}`);
            }
        }
    }
    const CODE_INDEX = new Map(ALL_CODES.map((code, index) => [code, index]));
    let feedbackTable = null;
    const recommendationCache = new Map();

    function codeValue(value, label = 'Code') {
        const text = String(value);
        if (!/^[1-9]{3}$/.test(text) || new Set(text).size !== 3) {
            throw new Error(`${label} must contain three different digits from 1 to 9.`);
        }
        return text;
    }

    function feedbackValue(value) {
        if (!Array.isArray(value) || value.length !== 3 || value.some(colour => !COLOURS.includes(colour))) {
            throw new Error('Choose a red, orange or green result for each of the three digits.');
        }
        return value;
    }

    function feedbackNumber(secret, guess) {
        let value = 0;
        for (let i = 0; i < 3; i += 1) {
            value = value * 3 + (secret[i] === guess[i] ? 2 : secret.includes(guess[i]) ? 1 : 0);
        }
        return value;
    }

    function chestCandidates() {
        return ALL_CODES.slice();
    }

    function chestFeedback(secret, guess) {
        secret = codeValue(secret, 'Secret');
        guess = codeValue(guess, 'Guess');
        return Array.from(guess, (digit, index) => secret[index] === digit ? 'green' : secret.includes(digit) ? 'orange' : 'red');
    }

    function filterChest(candidates, guess, feedback) {
        guess = codeValue(guess, 'Guess');
        feedback = feedbackValue(feedback);
        if (!Array.isArray(candidates)) throw new Error('The remaining chest codes must be a list.');
        const expected = feedback.reduce((number, colour) => number * 3 + COLOURS.indexOf(colour), 0);
        return Array.from(new Set(candidates.map(candidate => codeValue(candidate))))
            .filter(candidate => feedbackNumber(candidate, guess) === expected);
    }

    function getFeedbackTable() {
        if (feedbackTable) return feedbackTable;
        const size = ALL_CODES.length;
        feedbackTable = new Uint8Array(size * size);
        for (let guess = 0; guess < size; guess += 1) {
            for (let secret = 0; secret < size; secret += 1) {
                feedbackTable[guess * size + secret] = feedbackNumber(ALL_CODES[secret], ALL_CODES[guess]);
            }
        }
        return feedbackTable;
    }

    function suggestChest(candidates, history = [], options = {}) {
        if (!Array.isArray(candidates) || !Array.isArray(history)) throw new Error('Chest candidates and history must be lists.');
        const { maxAttempts = 4, candidatesOnly = false } = options;
        if (!Number.isInteger(maxAttempts) || maxAttempts < 1) throw new Error('The chest attempt limit must be a positive whole number.');
        const unique = Array.from(new Set(candidates.map(candidate => codeValue(candidate)))).sort();
        const attemptsLeft = maxAttempts - history.length;
        if (unique.length === 0 || attemptsLeft <= 0) return null;
        const used = new Set(history.map(entry => codeValue(typeof entry === 'string' ? entry : entry && entry.guess, 'Previous guess')));
        if (unique.length === ALL_CODES.length && used.size === 0) return '159';
        if (unique.length === 1 || attemptsLeft === 1) return unique.find(code => !used.has(code)) || null;
        if (!candidatesOnly && maxAttempts === 4 && history.length === 1 && unique.length > 2) {
            const firstGuess = Array.from(used)[0];
            const result = feedbackNumber(unique[0], firstGuess);
            const completeBranch = ALL_CODES.filter(code => feedbackNumber(code, firstGuess) === result);
            if (completeBranch.length === unique.length && completeBranch.every((code, index) => code === unique[index])) {
                // Exact finite-game lookahead was checked offline over all 504
                // secrets. For a standard first-result branch, testing three new
                // digits now maximises fourth-attempt coverage with this model.
                // The subsequent two-turn policy below adapts to both results.
                return '123456789'.split('').filter(digit => !firstGuess.includes(digit)).slice(0, 3).join('');
            }
        }
        const cacheKey = `${candidatesOnly}|${attemptsLeft}|${unique.join(',')}|${Array.from(used).sort().join(',')}`;
        if (recommendationCache.has(cacheKey)) return recommendationCache.get(cacheKey);
        const table = getFeedbackTable();
        const remaining = unique.map(code => CODE_INDEX.get(code));
        const remainingSet = new Set(unique);
        let best = null;
        let bestWorst = Infinity;
        let bestSquares = Infinity;
        let bestIsCandidate = false;
        let bestOutcomes = -1;
        for (let index = 0; index < ALL_CODES.length; index += 1) {
            const guess = ALL_CODES[index];
            if (used.has(guess) || (candidatesOnly && !remainingSet.has(guess))) continue;
            const buckets = new Uint16Array(27);
            let worst = 0;
            for (const secret of remaining) {
                const count = ++buckets[table[index * ALL_CODES.length + secret]];
                if (count > worst) worst = count;
            }
            let squares = 0;
            let outcomes = 0;
            for (const count of buckets) {
                squares += count * count;
                if (count) outcomes += 1;
            }
            const isCandidate = remainingSet.has(guess);
            // With two attempts left, each distinct response permits one final
            // candidate to be tried. This maximises coverage of equally weighted
            // remaining codes, rather than spending the last turn gathering clues.
            const betterCoverage = attemptsLeft === 2 && outcomes > bestOutcomes;
            const equalCoverage = attemptsLeft !== 2 || outcomes === bestOutcomes;
            if (betterCoverage || (equalCoverage && (worst < bestWorst ||
                (worst === bestWorst && squares < bestSquares) ||
                (worst === bestWorst && squares === bestSquares && isCandidate && !bestIsCandidate)))) {
                best = guess;
                bestWorst = worst;
                bestSquares = squares;
                bestIsCandidate = isCandidate;
                bestOutcomes = outcomes;
            }
        }
        // A contradictory external history must not make the local helper loop.
        if (!best) return null;
        if (recommendationCache.size >= 512) recommendationCache.clear();
        recommendationCache.set(cacheKey, best);
        return best;
    }

    // Keep possible answers separate from deliberate information-only guesses.
    // One remaining guess per feedback pattern is possible on the final turn.
    function chestAdvice(candidates, history = []) {
        const fixed = [0, 1, 2].map(i => candidates.length && candidates.every(code => code[i] === candidates[0][i])
            ? candidates[0][i] : '–').join(' ');
        const plan = suggestChest(candidates, history);
        if (!plan || candidates.includes(plan)) return {candidate: plan, probe: null, fixed};
        const candidate = suggestChest(candidates, history, {candidatesOnly: true});
        const patterns = guess => new Set(candidates.map(secret => feedbackNumber(secret, guess))).size;
        const direct = patterns(candidate);
        const test = patterns(plan);
        // With two moves left there is no reason to display an impossible code
        // unless it improves final coverage. Earlier, favour a useful split.
        const useful = test > direct || (history.length === 1 && test === direct && direct < candidates.length);
        return {candidate, probe: useful ? plan : null, fixed, direct, test};
    }

    function normaliseWord(word) {
        if (typeof word !== 'string') throw new Error('Words must be text.');
        return word.trim().replace(/\s+/g, ' ').toUpperCase();
    }

    function wordsFrom(wordList) {
        if (!Array.isArray(wordList)) throw new Error('The word list is unavailable.');
        return Array.from(new Set(wordList.map(normaliseWord).filter(Boolean)));
    }

    function matchAnagrams(text, wordList) {
        const signature = word => Array.from(normaliseWord(word).replace(/\s/g, '')).sort().join('');
        const target = signature(text);
        if (!target) return [];
        return wordsFrom(wordList).filter(word => signature(word) === target);
    }

    function hangmanCandidates(wordList, lengths, history = [], options = {}) {
        if (!Array.isArray(lengths) || lengths.length === 0 ||
            lengths.some(length => !Number.isInteger(length) || length < 1 || length > 100)) {
            throw new Error('Hangman word lengths must be positive whole numbers.');
        }
        if (!Array.isArray(history)) throw new Error('Hangman guesses must be a list.');
        const totalLength = lengths.reduce((total, length) => total + length, 0) + lengths.length - 1;
        const checkedHistory = history.map(entry => {
            if (!entry || typeof entry.letter !== 'string' || !/^[a-z]$/i.test(entry.letter) || !Array.isArray(entry.positions)) {
                throw new Error('Each Hangman result needs one letter and its revealed positions.');
            }
            const positions = entry.positions;
            if (new Set(positions).size !== positions.length || positions.some(position => !Number.isInteger(position) || position < 0 || position >= totalLength)) {
                throw new Error('Hangman returned an unexpected letter position.');
            }
            return { letter: entry.letter.toUpperCase(), positions: new Set(positions) };
        });
        return wordsFrom(wordList).filter(word => {
            // One row can include a blank cell for a space, or omit the
            // space entirely. Match positions in that row but keep the
            // original phrase for display. Explicit word groups are exact.
            let cells = word;
            if (options.singleRow && lengths.length === 1) {
                if (cells.length !== totalLength) cells = word.replace(/ /g, '');
                if (cells.length !== totalLength) return false;
            } else {
                const parts = word.split(' ');
                if (parts.length !== lengths.length || parts.some((part, index) => part.length !== lengths[index])) return false;
            }
            return checkedHistory.every(({ letter, positions }) => {
                for (let index = 0; index < cells.length; index += 1) {
                    if ((cells[index] === letter) !== positions.has(index)) return false;
                }
                return true;
            });
        });
    }

    function suggestLetters(candidates, usedLetters = []) {
        const words = wordsFrom(candidates);
        const used = new Set(Array.from(usedLetters, letter => String(letter).toUpperCase()));
        const counts = new Map();
        for (const word of words) {
            for (const letter of new Set(word)) {
                if (/^[A-Z]$/.test(letter) && !used.has(letter)) counts.set(letter, (counts.get(letter) || 0) + 1);
            }
        }
        return Array.from(counts, ([letter, count]) => ({ letter, count, total: words.length, fraction: count / words.length }))
            .sort((a, b) => b.count - a.count || a.letter.localeCompare(b.letter));
    }

    const DIRECTIONS = ['t', 'r', 'b', 'l'];
    const DR = [-1, 0, 1, 0];
    const DC = [0, 1, 0, -1];
    const now = () => typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();

    function puzzleError(message, code, name = 'Error') {
        const error = new Error(message);
        error.code = code;
        error.name = name;
        return error;
    }

    function checkGarland(grid) {
        const invalid = message => { throw puzzleError(`Garland data: ${message}`, 'INVALID_GRID'); };
        if (!grid || typeof grid !== 'object' || !Array.isArray(grid.tails) || grid.tails.length !== 5 ||
            grid.tails.some(row => !Array.isArray(row) || row.length !== 5)) invalid('expected a 5 × 5 board.');
        if (!Array.isArray(grid.ends) || grid.ends.length !== 2) invalid('expected exactly two ends.');
        const cells = [];
        const indexAt = Array(25).fill(-1);
        for (let row = 0; row < 5; row += 1) {
            for (let col = 0; col < 5; col += 1) {
                const cell = grid.tails[row][col];
                if (cell === null) continue;
                if (!cell || typeof cell !== 'object' || typeof cell.imageName !== 'string') invalid(`tile ${row + 1}, ${col + 1} has no recognised image name.`);
                const name = cell.imageName.toLowerCase();
                const shape = name.includes('cross') ? 'cross' : name.includes('straight') ? 'straight' : name.includes('angle') ? 'angle' : null;
                if (!shape) invalid(`tile ${row + 1}, ${col + 1} uses an unknown shape.`);
                if (typeof cell.rotation !== 'number' || !Number.isFinite(cell.rotation) || cell.rotation % 90 !== 0) invalid(`tile ${row + 1}, ${col + 1} has an unsupported rotation.`);
                if (!Array.isArray(cell.connections) || new Set(cell.connections).size !== cell.connections.length || cell.connections.some(direction => !DIRECTIONS.includes(direction))) {
                    invalid(`tile ${row + 1}, ${col + 1} has invalid connections.`);
                }
                const mask = cell.connections.reduce((value, direction) => value | (1 << DIRECTIONS.indexOf(direction)), 0);
                if ((shape === 'cross' && mask !== 15) ||
                    (shape === 'straight' && ![5, 10].includes(mask)) ||
                    (shape === 'angle' && ![3, 6, 12, 9].includes(mask))) {
                    invalid(`tile ${row + 1}, ${col + 1} has connections that do not match its shape.`);
                }
                const rotation = ((cell.rotation % 360) + 360) % 360;
                const id = cells.length;
                indexAt[row * 5 + col] = id;
                cells.push({ row, col, shape, mask, rotation, endMask: 0, neighbours: [] });
            }
        }
        if (!cells.length) invalid('the board contains no tiles.');
        for (const cell of cells) {
            for (let direction = 0; direction < 4; direction += 1) {
                const r = cell.row + DR[direction];
                const c = cell.col + DC[direction];
                cell.neighbours.push(r >= 0 && r < 5 && c >= 0 && c < 5 ? indexAt[r * 5 + c] : -1);
            }
        }
        const endIds = [];
        for (const end of grid.ends) {
            if (!end || !Array.isArray(end.position) || end.position.length !== 2 ||
                end.position.some(value => !Number.isInteger(value) || value < 0 || value > 4) || !DIRECTIONS.includes(end.side)) {
                invalid('an end has an invalid position or side.');
            }
            const [row, col] = end.position;
            const id = indexAt[row * 5 + col];
            if (id < 0) invalid('an end points to an empty tile.');
            const direction = DIRECTIONS.indexOf(end.side);
            const bit = 1 << direction;
            if ((cells[id].endMask & bit) !== 0) invalid('the two ends are identical.');
            if (cells[id].neighbours[direction] >= 0) invalid('an end points into another tile rather than outside the board or into a gap.');
            cells[id].endMask |= bit;
            endIds.push(id);
        }
        return { cells, endIds };
    }

    async function solveGarland(grid, options = {}) {
        const started = now();
        const { signal, budgetMs = 1800, yieldEveryMs = 8 } = options;
        if (!Number.isFinite(budgetMs) || budgetMs <= 0 || !Number.isFinite(yieldEveryMs) || yieldEveryMs <= 0) {
            throw puzzleError('Garland time limits must be positive numbers.', 'INVALID_OPTIONS');
        }
        let lastYield = started;
        let nodes = 0;
        const checkStop = () => {
            if (signal && signal.aborted) throw puzzleError('Garland solving was cancelled.', 'ABORTED', 'AbortError');
            if (now() - started >= budgetMs) throw puzzleError('Garland solving reached its time limit. Try again or play this board manually.', 'TIME_LIMIT', 'TimeoutError');
        };
        checkStop();
        const { cells, endIds } = checkGarland(grid);
        const domains = cells.map(cell => {
            const choices = [];
            const masks = new Set();
            let mask = cell.mask;
            for (let clicks = 0; clicks < 4; clicks += 1) {
                if (!masks.has(mask)) {
                    masks.add(mask);
                    let valid = true;
                    for (let direction = 0; direction < 4; direction += 1) {
                        if (cell.neighbours[direction] < 0 && Boolean(mask & (1 << direction)) !== Boolean(cell.endMask & (1 << direction))) valid = false;
                    }
                    if (valid) choices.push({ mask, clicks, rotation: (cell.rotation + clicks * 90) % 360 });
                }
                mask = ((mask << 1) & 15) | (mask >> 3);
            }
            return choices;
        });

        function propagate(current) {
            let changed = true;
            while (changed) {
                changed = false;
                for (let id = 0; id < cells.length; id += 1) {
                    if (!current[id].length) return false;
                    for (let direction = 0; direction < 4; direction += 1) {
                        const other = cells[id].neighbours[direction];
                        if (other < 0) continue;
                        const bit = 1 << direction;
                        const opposite = 1 << ((direction + 2) % 4);
                        const allowed = current[id].filter(choice => current[other].some(neighbour => Boolean(choice.mask & bit) === Boolean(neighbour.mask & opposite)));
                        if (!allowed.length) return false;
                        if (allowed.length !== current[id].length) {
                            current[id] = allowed;
                            changed = true;
                        }
                    }
                }
            }
            // Even a partial board must still be capable of joining every tile.
            const reached = new Set([endIds[0]]);
            const pending = [endIds[0]];
            while (pending.length) {
                const id = pending.pop();
                for (let direction = 0; direction < 4; direction += 1) {
                    const other = cells[id].neighbours[direction];
                    if (other < 0 || reached.has(other)) continue;
                    const bit = 1 << direction;
                    const opposite = 1 << ((direction + 2) % 4);
                    if (current[id].some(choice => choice.mask & bit) && current[other].some(choice => choice.mask & opposite)) {
                        reached.add(other);
                        pending.push(other);
                    }
                }
            }
            return reached.size === cells.length;
        }

        async function search(current) {
            nodes += 1;
            checkStop();
            if (now() - lastYield >= yieldEveryMs) {
                await new Promise(resolve => setTimeout(resolve, 0));
                lastYield = now();
                checkStop();
            }
            if (!propagate(current)) return null;
            let chosen = -1;
            let smallest = Infinity;
            let strongest = -1;
            for (let id = 0; id < current.length; id += 1) {
                const count = current[id].length;
                if (count <= 1) continue;
                const degree = cells[id].neighbours.filter(other => other >= 0 && current[other].length > 1).length;
                if (count < smallest || (count === smallest && degree > strongest)) {
                    chosen = id;
                    smallest = count;
                    strongest = degree;
                }
            }
            if (chosen < 0) return current;
            for (const choice of current[chosen]) {
                const next = current.map(domain => domain.slice());
                next[chosen] = [choice];
                const found = await search(next);
                if (found) return found;
            }
            return null;
        }

        const solved = await search(domains);
        checkStop();
        if (!solved) throw puzzleError('No Garland solution found with matching connections and all tiles joined to both ends.', 'NO_SOLUTION');
        const solutionGrid = {
            ...grid,
            ends: grid.ends.map(end => ({ ...end, position: end.position.slice() })),
            tails: grid.tails.map(row => row.map(cell => cell === null ? null : { ...cell, connections: cell.connections.slice() }))
        };
        const clicks = [];
        cells.forEach((cell, id) => {
            const choice = solved[id][0];
            const result = solutionGrid.tails[cell.row][cell.col];
            result.rotation = choice.rotation;
            result.connections = DIRECTIONS.filter((direction, index) => choice.mask & (1 << index));
            if (choice.clicks) clicks.push({ row: cell.row, col: cell.col, clicks: choice.clicks });
        });
        return { grid: solutionGrid, clicks, nodes, elapsedMs: Math.round((now() - started) * 10) / 10 };
    }

    return Object.freeze({
        chestCandidates, chestFeedback, filterChest, suggestChest, chestAdvice,
        matchAnagrams, hangmanCandidates, suggestLetters, solveGarland
    });
})();


/* Passive observation only: this module never starts a network request. */
const CTNetwork = (() => {
  'use strict';

  const ACTIONS = new Set(['move', 'initMap', 'miniGameAction', 'openChest']);
  const REQUEST_LIMIT = 65536;
  const RESPONSE_LIMIT = 2097152;

  function attach(options = {}) {
    let scope = window;
    // Use the page's own transports when a userscript manager supplies a
    // separate wrapper window. A missing bridge must not stop the visual UI.
    try {
      if (typeof unsafeWindow !== 'undefined' && unsafeWindow &&
          unsafeWindow.location.origin === window.location.origin &&
          typeof unsafeWindow.fetch === 'function') scope = unsafeWindow;
    } catch (_) { /* Use the current window. */ }
    const onData = typeof options.onData === 'function' ? options.onData : () => {};
    const onDiagnostic = typeof options.onDiagnostic === 'function' ? options.onDiagnostic : () => {};
    const isActive = typeof options.isActive === 'function' ? options.isActive : () => (
      document.visibilityState === 'visible' && document.hasFocus()
    );
    const stats = {
      fetchInstalled: false, xhrInstalled: false, observed: 0, skipped: 0,
      errors: 0, lastTransport: null, lastSeenAt: 0, mapReplies:0, gameReplies:0,
      pageBridge:scope !== window
    };
    let sequence = 0;
    let stopped = false;
    let fetchDepth = 0;
    const reported = new Set();
    const xhrInfo = new WeakMap();
    const xhrListeners = new WeakMap();
    const pendingXHR = new Set();
    const oldFetch = scope.fetch;
    const xhrPrototype = scope.XMLHttpRequest && scope.XMLHttpRequest.prototype;
    const oldOpen = xhrPrototype && xhrPrototype.open;
    const oldSend = xhrPrototype && xhrPrototype.send;

    function diagnostic(code, message) {
      stats.errors += 1;
      if (reported.has(code)) return;
      reported.add(code);
      try { onDiagnostic({ code, message }); } catch (_) { /* Never affect the game. */ }
    }

    function active() {
      if (stopped) return false;
      try { return Boolean(isActive()); } catch (_) { return false; }
    }

    function actionFor(input) {
      try {
        const raw = typeof input === 'string' ? input : (input && (input.url || input.href));
        if (typeof raw !== 'string') return null;
        const url = new URL(raw, scope.location.href);
        if (url.origin !== scope.location.origin || url.pathname !== '/christmas_town.php') return null;
        const action = url.searchParams.get('q');
        return ACTIONS.has(action) ? action : null;
      } catch (_) { return null; }
    }

    function jsonObject(text) {
      if (typeof text !== 'string' || text.length > REQUEST_LIMIT) return null;
      try {
        const result = JSON.parse(text);
        return result && typeof result === 'object' && !Array.isArray(result) ? result : null;
      } catch (_) { return null; }
    }

    function parseBodyText(text) {
      if (typeof text !== 'string' || !text || text.length > REQUEST_LIMIT) return null;
      const direct = jsonObject(text);
      if (direct) return direct;
      if (!text.includes('=') || /^\s*[\[{]/.test(text)) return null;
      const params = new URLSearchParams(text);
      const result = Object.create(null);
      let count = 0;
      for (const [key, value] of params) {
        if (++count > 128 || key.length > 256) return null;
        // Some clients place their JSON result inside a form field.
        result[key] = jsonObject(value) || value;
      }
      return result;
    }

    async function limitedText(source, limit) {
      if (!source) return null;
      // Streaming limits also cover responses without a Content-Length header.
      if (source.body && typeof source.body.getReader === 'function') {
        const reader = source.body.getReader();
        const decoder = new TextDecoder();
        let size = 0;
        let text = '';
        try {
          while (true) {
            const result = await reader.read();
            if (result.done) break;
            size += result.value.byteLength;
            if (size > limit) {
              // Do not await cancellation of one side of a tee: the original
              // response belongs to the game and may still be reading.
              try { Promise.resolve(reader.cancel()).catch(() => {}); } catch (_) {}
              return null;
            }
            text += decoder.decode(result.value, { stream: true });
          }
          return text + decoder.decode();
        } finally {
          try { reader.releaseLock(); } catch (_) {}
        }
      }
      if (typeof source.text !== 'function') return null;
      const text = await source.text();
      return typeof text === 'string' && text.length <= limit ? text : null;
    }

    function requestBody(input, init, action) {
      if (action !== 'miniGameAction') return Promise.resolve(null);
      try {
        const body = init && init.body;
        if (typeof body === 'string') return Promise.resolve(parseBodyText(body));
        if (body && Object.prototype.toString.call(body) === '[object URLSearchParams]') {
          return Promise.resolve(parseBodyText(body.toString()));
        }
        if (body && Object.prototype.toString.call(body) === '[object FormData]') {
          const result = Object.create(null);
          let size = 0;
          let count = 0;
          for (const [key, value] of body.entries()) {
            if (typeof value !== 'string' || ++count > 128) return Promise.resolve(null);
            size += key.length + value.length;
            if (size > REQUEST_LIMIT || key.length > 256) return Promise.resolve(null);
            result[key] = jsonObject(value) || value;
          }
          return Promise.resolve(result);
        }
        if (body && typeof body.text === 'function' && typeof body.size === 'number') {
          if (body.size > REQUEST_LIMIT) return Promise.resolve(null);
          return Promise.resolve(body.text()).then(parseBodyText).catch(() => null);
        }
        if (body != null) return Promise.resolve(null);
        if (input && typeof input.clone === 'function' && !input.bodyUsed) {
          // Clone synchronously, before fetch can consume a Request's body.
          const copy = input.clone();
          return limitedText(copy, REQUEST_LIMIT).then(parseBodyText).catch(() => null);
        }
      } catch (_) { /* Bodies are optional; the game request still proceeds. */ }
      return Promise.resolve(null);
    }

    function dispatch(context, request, data) {
      if (!context.wasActive || !active()) { stats.skipped += 1; return; }
      if (!data || typeof data !== 'object' || Array.isArray(data)) { stats.skipped += 1; return; }
      const completedAt = Date.now();
      stats.observed += 1;
      if (context.action === 'move' || context.action === 'initMap') stats.mapReplies++;
      if (context.action === 'miniGameAction') stats.gameReplies++;
      stats.lastTransport = context.transport;
      stats.lastSeenAt = completedAt;
      try {
        onData({
          action: context.action, request, data, transport: context.transport,
          seq: context.seq, startedAt: context.startedAt, completedAt
        });
      } catch (_) {
        diagnostic('consumer-error', 'The helper could not process a game response.');
      }
    }

    function makeContext(action, transport) {
      return { action, transport, seq: ++sequence, startedAt: Date.now(), wasActive: active() };
    }

    function observeResponse(response, context, bodyPromise) {
      if (!context.wasActive || !active()) { stats.skipped += 1; return; }
      try {
        if (!response || typeof response.clone !== 'function') { stats.skipped += 1; return; }
        const header = response.headers && response.headers.get('content-type');
        if (response.redirected || (response.url && actionFor(response) !== context.action)) {
          stats.skipped += 1;return;
        }
        // Some game responses are JSON with a plain-text or HTML MIME label.
        // Only consider HTML-labelled fetches at a verified final game URL.
        if (header && !/^(?:(?:application|text)\/(?:[\w.-]+\+)?json|text\/plain)\b/i.test(header)
            && !(response.url && /^text\/html\b/i.test(header))) {
          stats.skipped += 1;
          return;
        }
        const length = response.headers && Number(response.headers.get('content-length'));
        if (length > RESPONSE_LIMIT) { stats.skipped += 1; return; }
        const copy = response.clone();
        Promise.all([limitedText(copy, RESPONSE_LIMIT), bodyPromise]).then(([text, request]) => {
          if (text === null || !/^\s*\{/.test(text)) { stats.skipped += 1; return; }
          let data;
          try { data = JSON.parse(text); } catch (_) { stats.skipped += 1; return; }
          dispatch(context, request, data);
        }).catch(() => diagnostic('response-read', 'A game response could not be read by the helper.'));
      } catch (_) {
        diagnostic('response-clone', 'A game response could not be copied by the helper.');
      }
    }

    function fetchWrapper(input, init) {
      const action = actionFor(input);
      const context = action ? makeContext(action, 'fetch') : null;
      const bodyPromise = context && context.wasActive ? requestBody(input, init, action) : Promise.resolve(null);
      let result;
      // A few old fetch polyfills create an XHR synchronously. Ignore that XHR
      // to avoid recording the same result twice; native fetch needs no flag.
      fetchDepth += 1;
      try { result = Reflect.apply(oldFetch, this, arguments); }
      finally { fetchDepth -= 1; }
      if (context) {
        try {
          if (result && typeof result.then === 'function') {
            result.then(
              response => observeResponse(response, context, bodyPromise),
              () => { /* Preserve the original rejection without another rejection. */ }
            ).catch(() => diagnostic('fetch-observer', 'Fetch observation is unavailable.'));
          }
        } catch (_) { diagnostic('fetch-observer', 'Fetch observation is unavailable.'); }
      }
      return result;
    }

    function clearXHR(xhr) {
      const record = xhrListeners.get(xhr);
      if (!record) return;
      try { xhr.removeEventListener('loadend', record.listener); } catch (_) {}
      xhrListeners.delete(xhr);
      pendingXHR.delete(record);
    }

    function openWrapper(method, url) {
      clearXHR(this);
      const result = Reflect.apply(oldOpen, this, arguments);
      xhrInfo.set(this, { action: actionFor(url), fromFetch: fetchDepth > 0 });
      return result;
    }

    function sendWrapper(body) {
      const xhr = this;
      const info = xhrInfo.get(xhr);
      clearXHR(xhr);
      if (info && info.action && !info.fromFetch && !stopped) {
        const context = makeContext(info.action, 'xhr');
        const bodyPromise = context.wasActive ? requestBody(null, { body }, info.action) : Promise.resolve(null);
        const listener = () => {
          clearXHR(xhr);
          if (!context.wasActive || !active()) { stats.skipped += 1; return; }
          try {
            if (!xhr.status) { stats.skipped += 1; return; }
            const header = xhr.getResponseHeader('content-type');
            if (xhr.responseURL && actionFor(xhr.responseURL) !== context.action) { stats.skipped += 1;return; }
            if (header && !/^(?:(?:application|text)\/(?:[\w.-]+\+)?json|text\/(?:plain|html))\b/i.test(header)) {
              stats.skipped += 1;
              return;
            }
            let data;
            if (xhr.responseType === 'json') {
              // XHR exposes the same object to the game. Make a detached copy
              // so a helper consumer cannot accidentally change that object.
              const text = JSON.stringify(xhr.response);
              if (!text || text.length > RESPONSE_LIMIT) { stats.skipped += 1; return; }
              data = JSON.parse(text);
            } else if (!xhr.responseType || xhr.responseType === 'text') {
              const text = xhr.responseText;
              if (typeof text !== 'string' || text.length > RESPONSE_LIMIT) { stats.skipped += 1; return; }
              try { data = JSON.parse(text); } catch (_) { stats.skipped += 1; return; }
            } else { stats.skipped += 1; return; }
            bodyPromise.then(request => dispatch(context, request, data))
              .catch(() => diagnostic('xhr-body', 'An optional game request body could not be read.'));
          } catch (_) { diagnostic('xhr-response', 'An XMLHttpRequest response could not be read by the helper.'); }
        };
        const record = { xhr, listener };
        try {
          xhr.addEventListener('loadend', listener);
          xhrListeners.set(xhr, record);
          pendingXHR.add(record);
        } catch (_) { diagnostic('xhr-listener', 'XMLHttpRequest observation is unavailable.'); }
      }
      try { return Reflect.apply(oldSend, this, arguments); }
      catch (error) { clearXHR(xhr); throw error; }
    }

    if (typeof oldFetch === 'function') {
      try {
        scope.fetch = fetchWrapper;
        stats.fetchInstalled = scope.fetch === fetchWrapper;
        if (!stats.fetchInstalled) diagnostic('fetch-install', 'The page did not allow fetch observation.');
      } catch (_) { diagnostic('fetch-install', 'The page did not allow fetch observation.'); }
    }
    if (typeof oldOpen === 'function' && typeof oldSend === 'function') {
      try {
        xhrPrototype.open = openWrapper;
        xhrPrototype.send = sendWrapper;
        stats.xhrInstalled = xhrPrototype.open === openWrapper && xhrPrototype.send === sendWrapper;
        if (!stats.xhrInstalled) throw new Error('not-installed');
      } catch (_) {
        if (xhrPrototype.open === openWrapper) { try { xhrPrototype.open = oldOpen; } catch (_) {} }
        if (xhrPrototype.send === sendWrapper) { try { xhrPrototype.send = oldSend; } catch (_) {} }
        diagnostic('xhr-install', 'The page did not allow XMLHttpRequest observation.');
      }
    }

    function restore() {
      stopped = true;
      for (const record of Array.from(pendingXHR)) clearXHR(record.xhr);
      if (scope.fetch === fetchWrapper) { try { scope.fetch = oldFetch; } catch (_) {} }
      if (xhrPrototype && xhrPrototype.open === openWrapper) { try { xhrPrototype.open = oldOpen; } catch (_) {} }
      if (xhrPrototype && xhrPrototype.send === sendWrapper) { try { xhrPrototype.send = oldSend; } catch (_) {} }
      stats.fetchInstalled = false;
      stats.xhrInstalled = false;
    }

    return { restore, stats };
  }

  return { attach };
})();


// Word list and guide destinations supplied in the user's v3.1.9 source.
// These guide/map references are retained, not independently certified current.
const CT_WORDS = ['holly and ivy','elf','eve','fir','ham','icy','ivy','joy','pie','toy','gift','gold','list','love','nice','sled','star','wish','wrap','xmas','yule','angel','bells','cider','elves','goose','holly','jesus','merry','myrrh','party','skate','visit','candle','creche','cookie','eggnog','family','frosty','icicle','joyful','manger','season','spirit','tinsel','turkey','unwrap','wonder','winter','wreath','charity','chimney','festive','holiday','krampus','mittens','naughty','package','pageant','rejoice','rudolph','scrooge','snowman','sweater','tidings','firewood','nativity','reindeer','shopping','snowball','stocking','toboggan','trimming','vacation','wise men','workshop','yuletide','chestnuts','christmas','fruitcake','greetings','mince pie','mistletoe','ornaments','snowflake','tradition','candy cane','decoration','ice skates','jack frost','north pole','nutcracker','saint nick','yule log','card','jolly','hope','scarf','candy','sleigh','parade','snowy','wassail','blizzard','noel','partridge','give','carols','tree','fireplace','socks','lights','kings','goodwill','sugarplum','bonus','coal','snow','happy','presents','pinecone'];
const ctForum = t => 'https://www.torn.com/forums.php#/p=threads&f=61&t=' + t + '&b=0&a=0';
const ctTenGlobes = {name:'10 Globes walkthrough',url:ctForum(16201437)};
const CT_GUIDES = [
 {globe:'Candy Cane',map:'Christmas Town',id:'5be8379b241ebe455993a48e',guides:[{name:'Bunnyphobia (2026)',url:ctForum(16631792)}]},
 {globe:'Labyrinth',map:'Chedburn Towers',id:'5ddbf72d9b1c9ed5a02db96b',guides:[ctTenGlobes]},
 {globe:'Car',map:'Kiss My Festivus 19',id:'5dcad3790bbda5818177f67a',guides:[ctTenGlobes]},
 {globe:'Gravestone',map:'Holiday Terror',id:'5db1c849a86d0d10433ff89d',guides:[{name:'Video walkthrough',url:'https://www.youtube.com/watch?v=b8_vZjgJhAE&t=2275s'}]},
 {globe:'Sawmill',map:'Stanley Hotel',id:'5dd407720bbda57f1c26faa9',guides:[ctTenGlobes]},
 {globe:'House',map:'Pokemon CT v2.0',id:'5f8db38fb7015a05a01b9312',guides:[ctTenGlobes,{name:'Long Way / Maltese / Pokemon / CT',url:ctForum(16254516)}]},
 {globe:'Ship Wheel',map:'Among Us in Torn',id:'5fadac5ca3778521ed06d5bb',guides:[ctTenGlobes]},
 {globe:'Gargoyle',map:'DoggoQuest',id:'5fe73b1684282e491c4c917e',guides:[ctTenGlobes]},
 {globe:'Skates',map:'Winter in Gatlin',id:'5db19d3b0bbda5ba2672c0db',guides:[{name:'Picture guide',url:ctForum(16310684)}]},
 {globe:'Puzzle',map:'Kidnapped Santa',id:'5f8f1fce15d0f81cb74d138d',guides:[ctTenGlobes]},
 {globe:'Fairground',map:'Maltese Snow Globe',id:'5fff933ec57728037c0d6f79',guides:[{name:'Picture walkthrough',url:ctForum(16254804)},{name:'Long Way / Maltese / Pokemon / CT',url:ctForum(16254516)}]},
 {globe:'Jail',map:'Long Way From Home',id:null,guides:[],note:'The supplied script marked this map closed. Current availability is unverified.'},
 {globe:'Twinkle',map:'Police Navidad',id:'61c618fdde77a73e6f726897',guides:[{name:'Police Navidad guide',url:ctForum(16373921)}]},
 {globe:'Industrial',map:'Goblin King Quest',id:'61c9b5b6afb19d541f0746f8',guides:[{name:'Walkthrough',url:ctForum(16310364)}]},
 {globe:'Scarecrow',map:'Rickmas Torn',id:'61e05a61dfbf5c4f5d177792',guides:[{name:'Picture guide',url:ctForum(16310708)}]},
 {globe:'Ambulance',map:'Christmystery Town',id:'6508e6b190cd280ff30ba4ba',guides:[{name:'Walkthrough',url:ctForum(16439037)}]},
 {globe:'Seraphim',map:'Legend of Torn',id:'5fe0f7b0b77f506cf56dddda',guides:[{name:'Written guide (Penetration)',url:ctForum(16439435)},{name:'Yenna video',url:'https://www.youtube.com/watch?v=puyZvpI0K5c&t=1s'}]},
 {globe:'Tinselwood',map:'Tinseltown',id:'6949702ba97d1e63b80ac10e',guides:[{name:'Scarlet-Omerta (2026)',url:ctForum(16631933)}]},
 {globe:'Teddy',map:'Christmas Mountain',id:'69502aeef99cf3b9d20b91c4',guides:[{name:'Potator (2026)',url:ctForum(16631782)}]},
 {globe:'Tree',map:'No map listed',id:null,guides:[],note:'The supplied script described this as a random drop in 2026. Not independently verified.'}
];
// Exact sprite prefixes from the supplied source. Unknown sprites are left intact.
const CT_CLAW_PREFIXES = ['AAADAFBMVEUAAADuy','AAADAFBMVEUAAADu4','AAADAFBMVEUAAADms','AAADAFBMVEUAAADjr','AAADAFBMVEUAAADj4','AAADAFBMVEUAAADSx','AAADAFBMVEUAAADPy','AAADAFBMVEUAAADOx','AAADAFBMVEUAAADLx','AAADAFBMVEUAAADKq','AAADAFBMVEUAAADCS','AAADAFBMVEUAAAD03','AAADAFBMVEUAAACun','AAADAFBMVEUAAACnk','AAADAFBMVEUAAACmg','AAADAFBMVEUAAACSe','AAADAFBMVEUAAACGL','AAADAFBMVEUAAAC1U','AAADAFBMVEUAAAC0w','AAADAFBMVEUAAAByX','AAADAFBMVEUAAABsX','AAADAFBMVEUAAAB7g','AAACzVBMVEUAAACTM','AAAC9FBMVEUAAADlw','AAAC9FBMVEUAAAD67','AAAC9FBMVEUAAACnR','AAAC91BMVEUAAADy2','AAAC91BMVEUAAADrw','AAAC91BMVEUAAADlt','AAAC91BMVEUAAADl5','AAAC91BMVEUAAADgp','AAAC91BMVEUAAADgo','AAAC91BMVEUAAADak','AAAC91BMVEUAAADKx','AAAC91BMVEUAAADJn','AAAC91BMVEUAAAD9+','AAAC91BMVEUAAAD57','AAAC91BMVEUAAAD16','AAAC91BMVEUAAAClR','AAAC91BMVEUAAACdN','AAAC91BMVEUAAAC0R','AAAC91BMVEUAAABxW','AAAC8VBMVEUAAADKe','AAAC8VBMVEUAAADKc','AAAC7lBMVEUAAACXN','AAAC/VBMVEUAAADy1','AAAC/VBMVEUAAADw7','AAAC/VBMVEUAAADvz','AAAC/VBMVEUAAADu6','AAAC/VBMVEUAAADsx','AAAC/VBMVEUAAADrx','AAAC/VBMVEUAAADr1','AAAC/VBMVEUAAADpv','AAAC/VBMVEUAAADnt','AAAC/VBMVEUAAADe6','AAAC/VBMVEUAAADc2','AAAC/VBMVEUAAADVg','AAAC/VBMVEUAAADOv','AAAC/VBMVEUAAADLh','AAAC/VBMVEUAAADFV','AAAC/VBMVEUAAADEx','AAAC/VBMVEUAAAD68','AAAC/VBMVEUAAAD28','AAAC/VBMVEUAAACup','AAAC/VBMVEUAAACQN','AAAC/VBMVEUAAAC0p','AAAC/VBMVEUAAAC0l','AAAC/VBMVEUAAABsX','AAAC/VBMVEUAAABpe','AAAC/VBMVEUAAAB2V','AAAC/VBMVEUAAAB/e','AAAC+lBMVEUAAADy1','AAAC+lBMVEUAAADt5','AAAC+lBMVEUAAADj4','AAAC+lBMVEUAAADf0','AAAC+lBMVEUAAADcr','AAAC+lBMVEUAAADal','AAAC+lBMVEUAAADLv','AAAC+lBMVEUAAADJx','AAAC+lBMVEUAAAD9+','AAAC+lBMVEUAAACnl','AAAC+lBMVEUAAACWM','AAAC+lBMVEUAAACMh','AAAC+lBMVEUAAAC+Y'];


const CT_CSS = `#ctip-root, #ctip-panel { --ctip-bg:#172431;--ctip-card:#213342;--ctip-text:#f2f6fa;--ctip-muted:#b7c9d8;--ctip-line:#476070;--ctip-accent:#78d4ec; color:var(--ctip-text);background:var(--ctip-bg);font:14px/1.45 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;box-sizing:border-box;isolation:isolate;color-scheme:dark;text-align:left; }
#ctip-root *, #ctip-panel * { box-sizing:border-box; }
#ctip-root [hidden], #ctip-panel [hidden] { display:none !important; }
#ctip-root { border:1px solid var(--ctip-line);border-radius:12px;margin:6px 0;max-width:100%;padding:0; }
#ctip-root.ctip-fallback { position:relative;margin:6px 10px;z-index:9999; }
#ctip-root .ctip-toolbar { display:flex;flex-wrap:nowrap;align-items:center;gap:4px;min-width:0;padding:1px 4px 1px 12px;background:linear-gradient(#4e565c,#243b49);border-radius:11px 11px 0 0; }
#ctip-root .ctip-toolbar strong { color:#f6fbff;-webkit-text-fill-color:currentColor;text-shadow:0 1px 2px #0009;font-weight:600;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;margin-right:auto; }
#ctip-root .ctip-toolbar small { color:#d0dee8;font-weight:400;font-size:12px; }
#ctip-root .ctip-tools { display:flex;flex:0 1 auto;min-width:0;align-items:center;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:thin; }
#ctip-root .ctip-tools button { display:inline-flex;position:relative;align-items:center;justify-content:center;flex:0 0 44px;width:44px;height:44px;min-height:44px;padding:0;border:0;background:transparent;color:#f4fbff;-webkit-text-fill-color:currentColor;font:22px/1 'Apple Color Emoji','Segoe UI Emoji',sans-serif;white-space:nowrap; }
#ctip-root .ctip-tools button:focus-visible { outline-offset:-3px; }
#ctip-root .ctip-tools button:active,#ctip-root .ctip-tools button[aria-pressed=true],#ctip-root .ctip-tools button[aria-expanded=true][aria-haspopup=dialog] { background:#0e3040;box-shadow:inset 0 -3px #82e1ff; }
#ctip-root .ctip-tools [data-action=details] span { display:block;width:11px;height:11px;border-top:2px solid currentColor;border-left:2px solid currentColor;transform:translateY(3px) rotate(45deg); }
#ctip-root .ctip-tools [data-action=details][aria-expanded=false] span { transform:translateY(-3px) rotate(225deg); }
#ctip-root [data-find-count] { position:absolute;right:0;top:1px;background:#bdf4db;color:#0d3026;-webkit-text-fill-color:currentColor;box-shadow:0 0 0 1px #172431;border-radius:9px;min-width:17px;padding:0 3px;text-align:center;font:700 11px/17px -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif; }
@media (max-width:580px) { #ctip-root .ctip-toolbar small { display:none; } }
@media (max-width:470px) { #ctip-root .ctip-toolbar strong { display:none; } #ctip-root .ctip-toolbar { padding:1px 3px; } #ctip-root .ctip-tools { margin:auto; } }
#ctip-root button, #ctip-panel button, #ctip-panel .ctip-link { appearance:none;-webkit-appearance:none;min-height:44px;min-width:44px;border:1px solid var(--ctip-line);border-radius:8px;background:var(--ctip-card);color:var(--ctip-text);font:inherit;padding:9px 12px;cursor:pointer;touch-action:manipulation;margin:0;box-shadow:none;text-shadow:none; }
#ctip-root button[aria-pressed=true], #ctip-panel .ctip-primary { background:#14566b;border-color:#78d4ec; }
#ctip-root button:focus-visible, #ctip-panel :focus-visible { outline:3px solid #ffd566;outline-offset:2px; }
#ctip-panel button:disabled { opacity:.5;cursor:default; }
#ctip-panel a { color:#8ce1f4;overflow-wrap:anywhere; }
#ctip-panel .ctip-link { display:inline-flex;align-items:center;text-decoration:none; }
#ctip-panel { position:fixed;z-index:2147483000;top:max(12px,env(safe-area-inset-top));right:max(12px,env(safe-area-inset-right));width:min(390px,calc(100vw - 24px));max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);overflow:hidden;border:1px solid var(--ctip-line);border-radius:14px;box-shadow:0 12px 40px #0007;display:flex;flex-direction:column; }
#ctip-panel.ctip-compact .ctip-body { display:none; }
#ctip-panel .ctip-head { display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid var(--ctip-line);flex-shrink:0; }
#ctip-panel .ctip-drag { flex:1;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none;font-weight:700;min-height:44px;display:flex;align-items:center; }
#ctip-panel .ctip-body { padding:12px;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch; }
#ctip-panel h3 { font-size:17px;line-height:1.3;margin:0 0 10px;color:var(--ctip-text); }
#ctip-panel h4 { font-size:15px;margin:16px 0 6px;color:var(--ctip-accent); }
#ctip-panel p { margin:8px 0; }
#ctip-panel .ctip-row { display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:10px 0; }
#ctip-panel .ctip-row > button { flex:1; }
#ctip-panel input[type=text], #ctip-panel input[type=number], #ctip-panel select, #ctip-panel textarea { display:block;width:100%;font:16px/1.4 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:var(--ctip-text);background:#0d1a25;border:1px solid var(--ctip-line);border-radius:8px;padding:10px;min-height:44px; }
#ctip-panel input[type=checkbox] { width:24px;height:24px;accent-color:#78d4ec;margin:0;flex-shrink:0; }
#ctip-panel input[type=color] { width:48px;height:40px;flex-shrink:0;border:1px solid var(--ctip-line);background:transparent; }
#ctip-panel .ctip-setting { display:flex;align-items:center;gap:10px;min-height:48px;border-bottom:1px solid #47607066;padding:6px 0; }
#ctip-panel .ctip-setting > label { flex:1; }
#ctip-panel .ctip-muted, #ctip-root .ctip-muted { color:var(--ctip-muted);font-size:12px; }
#ctip-panel .ctip-notice, #ctip-root .ctip-notice { color:#ffe39b; }
#ctip-panel .ctip-error { color:#ffb6b6; }
#ctip-panel .ctip-success { color:#adf0bc; }
#ctip-panel .ctip-feedback { display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:12px 0; }
#ctip-panel .ctip-feedback button { min-height:60px;white-space:normal;padding:6px;font-size:13px; }
#ctip-panel [data-feedback=red] { background:#872f35;color:#fff; }
#ctip-panel [data-feedback=orange] { background:#8a590b;color:#fff; }
#ctip-panel [data-feedback=green] { background:#226738;color:#fff; }
#ctip-panel .ctip-suggestion { width:100%;font-size:20px;font-weight:700;color:#b6f3cf;margin:8px 0; }
#ctip-panel [data-chest-probe] { width:100%;color:#ffe39b;white-space:normal; }
#ctip-panel [data-chest-check] { font-weight:bold; }
#ctip-panel [data-chest-message]:empty, #ctip-panel [data-chest-sync]:empty { display:none; }
#ctip-panel #ctip-chest-input { font-size:20px;letter-spacing:8px;font-weight:bold;text-align:center;padding:6px; }
#ctip-panel [data-chest-read] { width:100%; }
#ctip-panel .ctip-history { max-height:200px;overflow:auto;padding-left:24px; }
#ctip-panel .ctip-history li { padding:5px 0; }
#ctip-panel .ctip-chip { display:inline-block;min-width:30px;text-align:center;padding:5px 7px;border-radius:5px;margin-right:4px; }
/* Tint only the marker's coloured artwork. Leave the original SVG attributes,
   transparent areas and dark outlines intact so a redraw can be classified again. */
.npc[data-ctip-highlight][data-ctip-npc] [data-ctip-ink] { fill:var(--ctip-highlight) !important; }
.npc[data-ctip-highlight][data-ctip-npc]::after { content:'';position:absolute;left:var(--ctip-npc-x,15px);top:var(--ctip-npc-y,15px);width:30px;height:30px;box-sizing:border-box;margin:-15px 0 0 -15px;border-radius:50%;border:3px solid var(--ctip-highlight);outline:1px solid #102332;box-shadow:0 0 6px var(--ctip-highlight);pointer-events:none;z-index:15; }
.ctip-pulse .npc[data-ctip-npc]::after { animation:ctip-ring 2s ease-in-out infinite; }
#ctip-root .ctip-npcs {max-height:106px;overflow:auto;color:var(--ctip-muted);font-size:13px; }
#ctip-npc-toast { pointer-events:none !important;position:fixed;z-index:2147482999;top:max(12px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);width:min(480px,calc(100vw - 28px));display:grid;gap:4px;box-sizing:border-box;font:15px/1.35 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;box-shadow:0 4px 18px #0006;border-radius:10px; }
#ctip-npc-toast * { pointer-events:none !important;box-sizing:border-box; }
#ctip-root .ctip-npc-line,#ctip-npc-toast .ctip-npc-line { --signal:#ffd26a;--ring:#ffb52e;display:flex;gap:4px 9px;align-items:center;flex-wrap:wrap;padding:7px 10px;background:#2e2a20;color:#fff;border-left:4px solid var(--ring);border-radius:8px;text-shadow:none;overflow-wrap:anywhere; }
#ctip-root .ctip-npc-line + .ctip-npc-line { margin-top:4px; }
#ctip-root [data-advice="approach"],#ctip-npc-toast [data-advice="approach"] { --signal:#86f0b0;--ring:#25e687;background:#12382d; }
#ctip-root [data-advice="avoid"],#ctip-npc-toast [data-advice="avoid"] { --signal:#ffabb0;--ring:#ff4055;background:#4b1d29; }
#ctip-root .ctip-npc-line *,#ctip-npc-toast .ctip-npc-line * { -webkit-text-fill-color:currentColor !important; }
#ctip-root .ctip-npc-line span,#ctip-npc-toast .ctip-npc-line span { color:#fff !important; }
#ctip-root .ctip-npc-line b,#ctip-npc-toast .ctip-npc-line b { color:var(--signal) !important;text-transform:uppercase;letter-spacing:.04em;font-weight:750; }
#ctip-root .ctip-npc-line small,#ctip-npc-toast .ctip-npc-line small { color:#e1e7ed;font-size:12px; }
#ctip-npc-toast .ctip-npc-line span { font-weight:600; }
#ctip-root .ctip-nearby { display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;padding:5px; }
#ctip-root .ctip-nearby > section { background:var(--ctip-card);border-radius:7px;padding:4px 8px;min-width:0;line-height:1.35; }
#ctip-root .ctip-nearby ul { padding:0;list-style:none;max-height:90px;overflow:auto;margin:1px 0 0; }
#ctip-root .ctip-nearby li { color:var(--ctip-text);background:none;list-style:none;padding:0;margin:0;overflow-wrap:anywhere; }
#ctip-root .ctip-status { padding:5px 9px;color:#ffdf8b; }
#ctip-root .ctip-game { border-top:1px solid var(--ctip-line);padding:6px 9px;max-height:230px;overflow:auto; }
#ctip-root .ctip-npcs { margin:5px 5px 0; }
/* Torn's table rules can set black text on individual cells on iPad.
   Keep both the foreground and the WebKit fill explicit on our table. */
#ctip-panel[data-kind="finds"] .ctip-table-wrap table { font-variant-numeric:tabular-nums;border-spacing:0; }
#ctip-panel[data-kind="finds"] .ctip-table-wrap table tr > th,
#ctip-panel[data-kind="finds"] .ctip-table-wrap table tr > td {
  color:#f4f9ff !important;-webkit-text-fill-color:currentColor !important;background:#192b39 !important;
  opacity:1 !important;text-shadow:none !important;padding:7px 5px;vertical-align:middle;
}
#ctip-panel[data-kind="finds"] .ctip-table-wrap table tr:nth-child(even) > td { background:#223949 !important; }
#ctip-panel[data-kind="finds"] .ctip-table-wrap table tr > th { color:#abe9ff !important;background:#0d1e2b !important; }
#ctip-panel[data-kind="finds"] .ctip-table-wrap table tr > td:last-child { color:#b2f9d9 !important;font-weight:600; }
#ctip-panel[data-kind="finds"] .ctip-table-wrap tr > :not(:first-child) { text-align:right; }
#ctip-panel[data-kind="finds"] .ctip-table-wrap tr > :first-child { overflow-wrap:anywhere; }
#ctip-root .ctip-game h4 { margin:0 0 6px;font-size:15px;color:var(--ctip-accent); }
#ctip-root .ctip-game p { margin:4px 0; }
#ctip-root .ctip-phrase { display:inline-block;padding:5px 8px;margin:3px;border:1px solid #78d4ec;border-radius:6px;white-space:pre-wrap; }
#ctip-panel .ctip-table-wrap { overflow:auto; }
#ctip-panel[data-kind="finds"] summary { line-height:44px;cursor:pointer;color:var(--ctip-muted); }
#ctip-panel table { width:100%;border-collapse:collapse;font:inherit; }
#ctip-panel th,#ctip-panel td { text-align:left;padding:8px 5px;border-bottom:1px solid var(--ctip-line);white-space:nowrap; }
#ctip-panel th:first-child,#ctip-panel td:first-child { white-space:normal;min-width:105px; }
#ctip-panel .ctip-guides { display:grid;gap:8px;margin:12px 0; }
.items-layer .ct-item[data-ctip-highlight]::after { content:'';position:absolute;inset:-4px;border:3px solid var(--ctip-highlight,#ffe779);border-radius:50%;box-shadow:0 0 8px var(--ctip-highlight,#ffe779);pointer-events:none;z-index:15; }
.ctip-pulse .items-layer .ct-item[data-ctip-highlight]:not([data-ctip-highlight$="_chest"])::after { animation:ctip-ring 2s ease-in-out infinite; }
/* Only the halo moves. The chest and its tap target stay in place. */
.items-layer .ct-item[data-ctip-highlight][data-ctip-ready]::after {
  outline:2px solid #112b32;border-color:#fff;box-shadow:0 0 0 5px #17d4b3,0 0 0 7px #103039;
  animation:ctip-chest-ready 1.45s ease-in-out infinite;
}
@keyframes ctip-chest-ready {
  50% { border-color:#61ffda;box-shadow:0 0 0 2px #103039,0 0 0 8px #54ffdebb,0 0 14px 10px #17d4b388; }
}
@media (prefers-reduced-motion:reduce) { .items-layer .ct-item[data-ctip-ready]::after { animation:none !important; } }
#ctip-root .ctip-nearby .ctip-ready { color:#afffe7 !important;-webkit-text-fill-color:currentColor !important;font-weight:650; }
@keyframes ctip-ring { 50% { box-shadow:0 0 14px 4px var(--ctip-highlight,#ffe779); } }
[data-ctip-ginger] { touch-action:none !important;touch-action:pinch-zoom !important;overscroll-behavior:contain;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none; }
[data-ctip-ginger] img { -webkit-user-drag:none; }
.ctip-wreath img[alt='christmas wreath'], .ctip-snowball div[class^='moving-block'] img[alt^='santa'] { opacity:.08 !important; }
/* Keep the actual controls clickable. The inset outline stays visible if the
   game's tile artwork covers its background or clips its children. */
[data-ctip-garland] { outline:3px solid #ffda38 !important;outline-offset:-3px !important; }
.ctip-garland-anchor { position:relative !important; }
[data-ctip-garland] > .ctip-garland-badge {
  position:absolute !important;inset:0 !important;z-index:35 !important;box-sizing:border-box !important;
  display:flex !important;align-items:flex-start !important;justify-content:flex-end !important;
  background:rgba(255,210,0,.18) !important;box-shadow:inset 0 0 0 3px #ffdf38,inset 0 0 0 4px #503700 !important;
  pointer-events:none !important;user-select:none !important;-webkit-user-select:none !important;
}
[data-ctip-garland] > .ctip-garland-badge > span {
  display:grid !important;place-items:center !important;box-sizing:border-box !important;
  min-width:22px !important;min-height:22px !important;padding:1px 4px !important;
  border:1px solid #352900 !important;border-radius:0 0 0 7px !important;
  background:#ffdf38 !important;color:#171b23 !important;text-shadow:none !important;
  font:800 16px/1 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif !important;pointer-events:none !important;
}
#ctip-root .ctip-garland-plan { display:grid;grid-template-columns:repeat(5,25px);gap:2px;margin:5px auto;width:max-content; }
#ctip-root .ctip-garland-plan > span { display:grid;place-items:center;height:25px;border-radius:4px;background:#354959; }
#ctip-root .ctip-garland-plan > [data-turns] { background:#ffdf38;color:#171b23;font-weight:800; }
.ctip-map-frame { pointer-events:none;position:absolute;inset:0;z-index:30;border-style:solid;border-color:#c1d4e8ee;box-sizing:border-box; }
@media (prefers-reduced-motion:reduce) { .ctip-pulse [data-ctip-highlight]::after { animation:none !important; } }
#ctip-panel .ctip-word-result { overflow-wrap:anywhere; }
#ctip-panel .ctip-word-suggest { color:var(--ctip-accent);font-weight:600; }
#ctip-panel[data-kind="hangman"] label, #ctip-panel[data-kind="fixer"] label { display:block;margin:8px 0; }
#ctip-panel[data-kind="hangman"] input, #ctip-panel[data-kind="fixer"] input { margin-top:4px;letter-spacing:2px;text-transform:uppercase; }
`;


// Best-effort readers for visible puzzle boards. Only use rendered text within
// a recognised game. No application state, answers in attributes or hidden text.
const CT_BOARD_WRAP = '[class*="ctMiniGameWrapper"]';
const CT_BOARD_KEYS = '[class*="alphabet___"]';
const CT_BOARD_GROUPS = '[class*="word___"],[class*="wordRow___"],[class*="word-row___"],[class*="maskedWord___"],[class*="wordLetters___"]';
function ctipBoardView(doc) {
  const cache=new WeakMap();
  function visible(el) {
    if (!el) return false;
    if (cache.has(el)) return cache.get(el);
    const css=doc.defaultView?.getComputedStyle(el);
    const ok=!el.matches('[hidden],[aria-hidden="true"],#ctip-root,#ctip-panel') &&
      (!css || (css.display!=='none' && css.visibility!=='hidden' && css.visibility!=='collapse' && css.opacity!=='0')) &&
      (!el.parentElement || visible(el.parentElement));
    cache.set(el,ok);return ok;
  }
  const shown=el=>visible(el) && (!el.getClientRects || el.getClientRects().length>0);
  const select=(root,query)=>Array.from(root.querySelectorAll(query)).filter(shown);
  const read=node=>String(node.innerText ?? '').trim().toUpperCase();
  const innermost=list=>list.filter(node=>!list.some(other=>node!==other && node.contains(other)));
  return {shown,select,read,innermost};
}
function ctipReadHangmanBoard(doc=document) {
  const {shown,select,read,innermost}=ctipBoardView(doc);
  const keys=select(doc,CT_BOARD_KEYS);
  if (keys.length>1) return null;
  const alphabet=keys[0];
  const named=select(doc,'.status-title').some(t=>/\bHANGMAN\b/.test(read(t)));
  let root=alphabet?.closest(CT_BOARD_WRAP+',[class*="hangman___"]');
  if (!root && named) root=select(doc,CT_BOARD_WRAP)[0] || alphabet?.closest('.status-area-container');
  if (!root || (alphabet && !root.contains(alphabet))) return null;
  const groups=select(root,CT_BOARD_GROUPS).filter(node=>!alphabet || (!alphabet.contains(node)&&!node.contains(alphabet)));
  const words=[];
  for (const group of innermost(groups)) {
    const cells=Array.from(group.children).filter(shown);
    let word='';
    if (cells.length && cells.every(c=>/^[A-Z_?–—-]?$/.test(read(c)))) {
      word=cells.map(c=>/^[A-Z]$/.test(read(c))?read(c):'_').join('');
    } else word=read(group).replace(/[?–—-]/g,'_').replace(/\s/g,'');
    if (!/^[A-Z_]{1,60}$/.test(word)) return null;
    words.push(word);
  }
  const pattern=words.join(' ');
  if (pattern.length<3 || pattern.length>120 || !pattern.includes('_')) return null;
  const used=selector=>alphabet?select(alphabet,selector).map(read).filter(s=>/^[A-Z]$/.test(s)):[];
  const misses=[...new Set(used('[class*="wrong-letter___"]'))].join('');
  if (misses.length>=6 || [...misses].some(c=>pattern.includes(c)) ||
      used('[class*="correct-letter___"]').some(c=>!pattern.includes(c))) return null;
  return {pattern,misses};
}
function ctipReadWordBoard(doc=document) {
  const {select,read,innermost}=ctipBoardView(doc);
  const named=select(doc,'.status-title').some(t=>/\bWORD\s*FIXER\b/.test(read(t)));
  const roots=select(doc,named?CT_BOARD_WRAP+',[class*="wordFixer___"]':'[class*="wordFixer___"]');
  const candidates=new Set();
  for (const root of innermost(roots)) {
    if (select(root,CT_BOARD_KEYS).length) continue;
    const groups=innermost(select(root,CT_BOARD_GROUPS+',[class*="scrambledWord___"],[class*="jumbledWord___"]'));
    const letters=[];
    for (const area of groups.length ? groups : [root]) {
      const cells=select(area,'span,div,button,li').filter(el=>!el.childElementCount && /^[A-Z]$/.test(read(el)));
      if (cells.length) letters.push(...cells.map(read));
      else if (groups.length && /^[A-Z\s]{3,60}$/.test(read(area))) letters.push(read(area).replace(/\s/g,''));
    }
    const word=letters.join('');
    if (word.length>=3 && word.length<=60 && !word.includes('ABCDEFGHIJKLMNOPQRSTUVWXYZ')) candidates.add(word);
  }
  return candidates.size===1?[...candidates][0]:null;
}


// Word tools never write to a Torn form. They use the same dictionary and
// candidate rules for the page, the server response and manual entry.
function ctipHangmanResult(lengths,history) {
  const candidates = CTPuzzles.hangmanCandidates(ctipAllWords(),lengths,history,{singleRow:true});
  const letters = CTPuzzles.suggestLetters(candidates,history.map(h => h.letter)).slice(0,5);
  const words = candidates.filter(word => !word.includes(' '));
  const phrases = candidates.filter(word => word.includes(' '));
  const answers = [];
  if (words.length) answers.push('Possible words ('+words.length+') · '+words.join(', '));
  if (phrases.length) {
    let hint = '';
    if (lengths.length===1 && phrases.length===1) {
      const phrase = phrases[0];
      if (phrase.length!==lengths[0]) hint = ' (letters only)';
      else if (phrase.indexOf(' ')===phrase.lastIndexOf(' ')) hint = ' (space in box '+(phrase.indexOf(' ')+1)+')';
    }
    answers.push((phrases.length===1?'Possible phrase':'Possible phrases')+' · '+phrases.join(', ')+hint);
  }
  return {
    text:answers.join(' · ') || 'No saved word fits. Check the pattern and misses, or add a word in Settings.',
    detail:letters.length ? 'Suggested letters: '+letters.map(x => x.letter+' ('+x.count+'/'+x.total+' candidates)').join(' · ') : ''
  };
}
function ctipPattern(raw,wrong='') {
  let pattern = raw.trim().toUpperCase().replace(/\s+/g,' ').replace(/[?*.\-–—]/g,'_');
  if (/^\d+(?: \d+)*$/.test(pattern)) {
    const sizes = pattern.split(' ').map(Number);
    if (sizes.length > 12 || sizes.some(n => n < 1 || n > 60)) throw new Error('Use word lengths from 1 to 60.');
    pattern = sizes.map(n => '_'.repeat(n)).join(' ');
  }
  if (pattern.length > 120 || !/^[A-Z_]+(?: [A-Z_]+)*$/.test(pattern)) throw new Error('Enter letters and blanks, or a word length such as 5.');
  const misses = [...new Set(wrong.toUpperCase().replace(/[\s,]+/g,''))].join('');
  if (/[^A-Z]/.test(misses)) throw new Error('Enter letters only for misses.');
  const positions = new Map();
  for (let i=0;i<pattern.length;i++) {
    const ch = pattern[i];if (!/[A-Z]/.test(ch)) continue;
    if (!positions.has(ch)) positions.set(ch,[]);
    positions.get(ch).push(i);
  }
  for (const ch of misses) {
    if (positions.has(ch)) throw new Error(ch+' is in the word. Remove it from misses.');
    positions.set(ch,[]);
  }
  const history = Array.from(positions,([letter,positions]) => ({letter,positions}));
  const lengths = pattern.split(' ').map(word => word.length);
  return {pattern,misses,lengths,history};
}
function ctipHangmanPattern(game) {
  if (game.pattern) return {pattern:game.pattern,misses:game.misses || ''};
  if (!game.lengths?.length) return null;
  const mask = game.lengths.map(n => '_'.repeat(n)).join(' ').split('');
  let misses = '';
  for (const {letter,positions} of game.history) {
    if (!positions.length) misses += letter;
    for (const i of positions) {
      if (i >= mask.length || (mask[i] !== '_' && mask[i] !== letter)) return null;
      mask[i]=letter;
    }
  }
  return {pattern:mask.join(''),misses};
}
function ctipFixWord(input) {
  const matches = CTPuzzles.matchAnagrams(input,ctipAllWords());
  return matches.length ? matches.join(' · ') : 'No match in the saved dictionary'+(input ? ' for “'+input+'”. Check the letters or add the answer in Settings.' : '. Tap Word Fixer to enter the letters.');
}
function ctipDisplayedGame() {
  const board = ctipState.boardClue, game = ctipState.game;
  if (!board) return game;
  if (!game || game.type !== board.type) return board;
  if (game.type === 'gameHangman') {
    const reply = ctipHangmanPattern(game);
    if (!reply || game.text.startsWith('Unable') || game.text.startsWith('This Hangman')) return board;
    // A server reply can contain misses that a board does not show.
    if (reply.pattern === board.pattern && reply.misses.length >= board.misses.length) return game;
    if (board.pattern.replace(/[_ ]/g,'').length > reply.pattern.replace(/[_ ]/g,'').length ||
        board.misses.length > reply.misses.length) return board;
  }
  if (game.type === 'gameWordFixer' && !game.word) return board;
  return game;
}
// Let Torn receive the player's own drag. Only the Gingerbread play area
// guards against page panning. Never cancel touchstart or stop propagation.
let ctipGingerBoard=null;
function ctipGingerMove(event) {
  const board=ctipGingerBoard;
  if (!board || !ctipState.prefs.gingerDrag || !ctipActive() || event.touches?.length!==1 ||
      event.target?.closest?.('button,a,input,select,textarea,[role="button"],[contenteditable]')) return;
  if (event.cancelable) event.preventDefault();
  // Optional help for a desktop layout that only listens for mouse movement.
  // Exactly one real finger movement in the board, at the same coordinates.
  if (!ctipState.prefs.gingerMouse || !event.isTrusted) return;
  const {clientX,clientY}=event.touches[0],bounds=board.getBoundingClientRect();
  if (!(clientX>=bounds.left && clientX<=bounds.right && clientY>=bounds.top && clientY<=bounds.bottom)) return;
  window.dispatchEvent(new MouseEvent('mousemove',{view:window,clientX,clientY}));
}
function ctipBindGinger(board) {
  if (board===ctipGingerBoard) return;
  if (ctipGingerBoard) {
    ctipGingerBoard.removeEventListener('touchmove',ctipGingerMove,true);
    ctipGingerBoard.removeAttribute('data-ctip-ginger');
  }
  ctipGingerBoard=board;
  if (!board) return;
  board.setAttribute('data-ctip-ginger','');
  board.addEventListener('touchmove',ctipGingerMove,{capture:true,passive:false});
}
function ctipSyncGinger() {
  if (!ctipState.prefs.gingerDrag || !ctipActive()) {ctipBindGinger(null);return;}
  const title=document.querySelector('.status-title')?.textContent || '';
  const named=/\bginger\s*bread\s*(?:m[ae]n)?\b/i.test(title);
  const {select}=ctipBoardView(document);
  const wrappers=select(document,CT_BOARD_WRAP+',.status-area-container')
    .filter(node=>node.closest('#christmastownroot,#ct-wrap,.ct-wrap'));
  // Prefer the inner game over the surrounding status area.
  let match=null;
  for (const node of wrappers) {
    const layer=node.querySelector('[class*="cookies-layer"]');
    const basket=node.querySelector('[class*="basket-top"]');
    if (!(layer && basket) && !(named && (layer || basket || node.matches(CT_BOARD_WRAP)))) continue;
    if (!match || match.contains(node)) match=node;
  }
  ctipBindGinger(match);
}
function ctipSyncBoards() {
  if (!document.body || !ctipActive()) return;
  ctipSyncGinger();
  let clue = null;
  try {
    const board = ctipState.prefs.hangman && ctipReadHangmanBoard(document);
    if (board) {
      const parsed = ctipPattern(board.pattern,board.misses);
      clue = {type:'gameHangman',title:'Hangman',...parsed,...ctipHangmanResult(parsed.lengths,parsed.history)};
    }
  } catch (_) { /* Optional board layouts may be unavailable during a redraw. */ }
  if (!clue && ctipState.prefs.word_fixer) {
    try {
      const word = ctipReadWordBoard(document);
      if (word) clue = {type:'gameWordFixer',title:'Word Fixer',word,text:ctipFixWord(word)};
    } catch (_) { /* A manual tool remains available. */ }
  }
  ctipState.boardClue = clue;
}
function ctipHangmanPanel(body) { ctipWordToolsPanel(body,true); }
function ctipWordFixerPanel(body) { ctipWordToolsPanel(body,false); }
function ctipWordToolsPanel(body,hangman) {
  const type = hangman ? 'gameHangman' : 'gameWordFixer';
  const input = (label,placeholder) => ctipEl('input',{type:'text','aria-label':label,placeholder,
    maxlength:120,autocomplete:'off',spellcheck:'false',autocapitalize:'characters',autocorrect:'off'});
  const main = input(hangman?'Word pattern or lengths':'Scrambled letters',hangman?'_ELL_ or 5':'e.g. FLE');
  const wrong = input('Missed letters','e.g. XZ');
  const help = ctipEl('p',{class:'ctip-muted'},hangman?
    'Type a dash for each blank or enter lengths such as 5 or 4 3. A single row also checks phrases. Use spaces for known word breaks.':
    'Enter the letters in any order. Spaces are optional.');
  const stateKey = hangman ? 'manualPattern' : 'manualWord';
  main.value = ctipState[stateKey] || '';wrong.value = hangman ? ctipState.manualMisses : '';
  let auto = !main.value && !wrong.value;
  const label = ctipEl('p',{class:'ctip-muted'});
  const result = ctipEl('div',{'aria-live':'polite',class:'ctip-word-result'});
  const suggestion = ctipEl('p',{class:'ctip-word-suggest'}),answer = ctipEl('p');
  result.append(suggestion,answer);
  function render() {
    let value = main.value.trim(),misses = wrong.value.trim(),from = 'Manual entry';
    if (auto) {
      const live = ctipDisplayedGame();
      if (live?.type === type) {
        if (hangman) {
          const key = ctipHangmanPattern(live);
          if (key) {value=key.pattern;misses=key.misses;}
        } else value = live.word || '';
        from = live === ctipState.boardClue ? 'Reading board' : 'Game reply';
      }
      if (!value) from = 'Enter letters below or tap Read game.';
    }
    ctipText(label,from+(auto && value?' · '+value+(misses?' · Misses '+misses:''):''));
    let text='',detail='';
    try {
      if (value && hangman) {
        const parsed = ctipPattern(value,misses);
        ({text,detail}=ctipHangmanResult(parsed.lengths,parsed.history));
      } else if (value) {
        text = /^[a-z\s]+$/i.test(value) ? ctipFixWord(value) : 'Use letters and spaces only.';
      }
    } catch (error) { text=error.message; }
    ctipText(suggestion,detail);ctipText(answer,text);
  }
  function edit() {
    auto = false;ctipState[stateKey]=main.value;
    if (hangman) ctipState.manualMisses=wrong.value;
    render();
  }
  function reset(read) {
    main.value='';wrong.value='';edit();auto=read;
    if (read) {ctipSyncBoards();ctipRenderGame();}
    render();
  }
  for (const node of [main,wrong]) {
    node.addEventListener('input',edit);
    for (const event of ['keydown','keyup','keypress']) node.addEventListener(event,e => {
      if (e.key !== 'Escape') e.stopPropagation();
      if (e.key === 'Enter') {e.preventDefault();node.blur();}
    });
  }
  body.append(label,help,ctipEl('label',{},hangman?'Word pattern or lengths':'Scrambled letters',main));
  if (hangman) body.append(ctipEl('label',{},'Missed letters',wrong));
  body.append(ctipEl('div',{class:'ctip-row'},ctipButton('Read game',()=>reset(true)),ctipButton('Clear',()=>reset(false))),result);
  ctipState.wordPanelRefresh = () => {if (auto) render();};
  ctipSyncBoards();render();
}


const CT_VERSION = '4.0.11';
const CT_PREFIX = 'ctip:v4:';
const CT_SETTING_DEFS = [
 ['items','Highlight items','#ffe779'],['gold_chest','Highlight gold chests','#ffe779'],
 ['silver_chest','Highlight silver chests','#c8ddf3'],['bronze_chest','Highlight bronze chests','#eab47b'],
 ['combo_chest','Highlight combination chests','#dfb4ff'],['chest_keys','Highlight keys','#a8ecb6'],
 ['chestPulse','Pulse combination chests and chests with a matching key'],
 ['highlight_santa','Highlight Santa','#ff884e'],['highlight_npc','Highlight other NPCs','#ff884e'],
 ['npcAlerts','Nearby NPC alerts'],['npcSound','NPC alert sound'],
 ['gingerDrag','Keep Gingerbread drags on the board'],['gingerMouse','Mirror finger movement to desktop basket controls'],
 ['wreath','Wreath visual helper'],['snowball_shooter','Snowball visual helper'],['santa_clawz','Santa Claws visual helper'],
 ['word_fixer','Word Fixer suggestions'],['hangman','Hangman suggestions'],['typoGame','Typocalypse word display'],
 ['garland','Garland Assembly highlights'],['pulse','Animate items, keys and NPCs'],['sound','Item alert sound'],
 ['expanded','Larger map (experimental)'],['extraMask','Extra mask removal'],['frame','Mask the expanded map edges']
];
const CT_DEFAULTS = Object.fromEntries(CT_SETTING_DEFS.map(([key]) => [key,!['pulse','sound','npcSound','gingerMouse','expanded','extraMask','frame'].includes(key)]));
CT_DEFAULTS.colours = Object.fromEntries(CT_SETTING_DEFS.filter(x => x[2]).map(([key,,colour]) => [key,colour]));
CT_DEFAULTS.npcRange = 5;
CT_DEFAULTS.guide = 0;
CT_DEFAULTS.customWords = [];
let ctipStorageOK = true;
const ctipMemory = new Map();
function ctipRead(key, fallback) {
  if (ctipMemory.has(key)) return ctipMemory.get(key);
  let raw;
  try {
    raw = localStorage.getItem(key);
  } catch (_) { ctipStorageOK = false;return fallback; }
  if (raw === null || raw.length > 2000000) return fallback;
  try { return JSON.parse(raw); } catch (_) {return fallback;}
}
function ctipWrite(key,value) {
  ctipMemory.set(key,value);
  try { localStorage.setItem(key,JSON.stringify(value)); }
  catch (_) { ctipStorageOK = false; }
}
function ctipPrefs(raw) {
  const result = {...CT_DEFAULTS,colours:{...CT_DEFAULTS.colours},customWords:[]};
  if (!raw || typeof raw !== 'object') return result;
  for (const [key] of CT_SETTING_DEFS) if (typeof raw[key] === 'boolean') result[key] = raw[key];
  for (const key of Object.keys(result.colours)) {
    if (/^#[0-9a-f]{6}$/i.test(raw.colours?.[key] || '')) result.colours[key] = raw.colours[key];
  }
  if ([0,3,5,7].includes(raw.npcRange)) result.npcRange = raw.npcRange;
  if (Number.isInteger(raw.guide) && CT_GUIDES[raw.guide]) result.guide = raw.guide;
  if (Array.isArray(raw.customWords)) result.customWords = [...new Set(raw.customWords.filter(x => typeof x === 'string' && /^[a-z]+(?: [a-z]+)*$/i.test(x) && x.length <= 60).map(x => x.toLowerCase()))].slice(0,500);
  return result;
}
function ctipNameKey(name) {
  if (typeof name!=='string' || !name.trim() || name.length>120 || /[\x00-\x1f<>]/.test(name)) return '';
  return 'name:'+name.trim().replace(/\s+/g,' ').toLowerCase();
}
function ctipFinds(raw) {
  const out = {items:{},updatedAt:null};
  if (!raw || typeof raw.items !== 'object' || raw.items === null || Array.isArray(raw.items)) return out;
  for (const [id,value] of Object.entries(raw.items).slice(0,10000)) {
    const count = typeof value === 'number' ? value : value?.count;
    if ((!/^\d{1,9}$/.test(id) && (!id || id!==ctipNameKey(value?.name))) || !Number.isSafeInteger(count) || count < 1 || count > 1000000000) continue;
    out.items[id] = {count,name:typeof value?.name === 'string' ? value.name.slice(0,120) : ''};
  }
  if (typeof raw.updatedAt === 'string') out.updatedAt = raw.updatedAt.slice(0,40);
  return out;
}
const ctipState = {
  prefs:ctipPrefs(ctipRead(CT_PREFIX+'prefs',null)),
  finds:ctipFinds(ctipRead(CT_PREFIX+'finds',null) || ctipRead('ctHelperFound',null)),
  prices:{},nearby:[],nearbyKnown:false,nearbySource:'',iconSnapshot:null,nearbyRender:'',spawn:0,speed:0,game:null,
  mapSeq:0,gameSeq:0,seen:new Set(),seenAwards:[],panel:null,root:null,
  observer:null,network:null,refreshTimer:null,resizeTimer:null,started:false,stopped:false,
  audio:null,audioReady:false,lastAlert:0,oldNearby:new Set(),lastDiagnostic:'',
  garlandController:null,garlandToken:0,garlandHints:null,garlandDismissed:null,mapNode:null,mapWorld:null,expandedActive:false,
  chestPanelRefresh:null,chestReport:null,chestConflict:false,chestManual:false,chestAdvice:null,
  chestHistory:[],chestCandidates:CTPuzzles.chestCandidates(),suggestion:'159',feedback:[null,null,null],
  boardClue:null,manualWord:'',manualPattern:'',manualMisses:'',wordPanelRefresh:null,
  lastStatus:'',lastGameRender:'',mapMessage:'',panelCleanup:null
};
ctipLoadPrices(ctipRead(CT_PREFIX+'prices',null) || ctipRead('ctHelperItemInfo',null));
function ctipLoadPrices(raw) {
  const entries = Array.isArray(raw?.items) ? raw.items.filter(row => Array.isArray(row) && row.length >= 3).map(row => [String(row[0]),{name:row[1],value:row[2]}]) : Object.entries(raw?.items && typeof raw.items === 'object' ? raw.items : {});
  const result = {};
  for (const [id,value] of entries.slice(0,10000)) {
    if (/^\d{1,9}$/.test(id) && value && typeof value.name === 'string' && Number.isFinite(value.value) && value.value >= 0) {
      result[id] = {name:value.name.slice(0,120),value:value.value};
    }
  }
  ctipState.prices = result;
}
function ctipActive() { return !ctipState.stopped && document.visibilityState === 'visible' && document.hasFocus(); }
function ctipSavePrefs() { ctipWrite(CT_PREFIX+'prefs',ctipState.prefs); }
function ctipEl(tag,attributes={},...children) {
  const node = document.createElement(tag);
  for (const [key,value] of Object.entries(attributes)) {
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2),value);
    else if (value !== null && value !== false) node.setAttribute(key,value === true ? '' : String(value));
  }
  for (const child of children.flat()) if (child !== null && child !== undefined) node.append(child.nodeType ? child : document.createTextNode(String(child)));
  return node;
}
function ctipText(node,text) { if (node && node.textContent !== String(text)) node.textContent = String(text); }
function ctipButton(text,callback,attributes={}) { return ctipEl('button',{type:'button',...attributes,onclick:callback},text); }
function ctipAllWords() { return [...new Set([...CT_WORDS,...ctipState.prefs.customWords])]; }
// Only a CT inventory snapshot or the inventory strip may establish ownership.
// Never count a loose key in .items-layer, a pickup message or a saved find.
const CT_KEY_NAMES = {gold_chest:'Gold',silver_chest:'Silver',bronze_chest:'Bronze'};
const CT_KEY_BARS = '#christmastownroot .items-container, #ct-wrap .items-container, .ct-wrap .items-container, #christmastownroot [class*="inventory___"], #ct-wrap [class*="inventory___"]';
const CT_KEY_SKIP = '[hidden],[aria-hidden="true"],.items-layer,#map,#world,.map-overview,#ctip-root,#ctip-panel,[class*="chat" i],[class*="ctMiniGameWrapper"]';
const ctipKeys = {seq:-1,held:{},source:'',screen:null,decreased:{}};
function ctipKeyImage(src) {
  if (typeof src!=='string' || !/\/keys\//i.test(src)) return '';
  let path;
  try {path=new URL(src,location.href).pathname.toLowerCase();} catch (_) {return '';}
  const match = path.match(/\/keys\/([^/]+)$/);
  if (!match) return '';
  // Torn's CT inventory artwork uses keys-91.png through keys-93.png.
  const numbered=match[1].match(/^keys-(9[123])\.(?:png|webp|gif)$/);
  if (numbered) return {91:'bronze_chest',92:'silver_chest',93:'gold_chest'}[numbered[1]];
  const metal=match[1].match(/(?:^|[-_.])(?:keys?)?(gold(?:en)?|silver|bronze)(?:keys?)?(?:[-_.]|$)/);
  return metal ? metal[1].replace('golden','gold')+'_chest' : '';
}
function ctipKeyName(raw,category=false) {
  if (typeof raw!=='string' || raw.length>120) return '';
  const text=raw.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]/g,' ').toLowerCase().trim()
    .replace(/\s*(?:[×x]\s*\d+|\(\d+\))$/,'').trim();
  const match=text.match(/^(gold(?:en)?|silver|bronze)\s*(?:chest\s*)?keys?$/) ||
    (category && text.match(/^(gold(?:en)?|silver|bronze)$/));
  return match ? match[1].replace('golden','gold')+'_chest' : '';
}
function ctipLabelCount(labels) {
  for (const text of labels) {
    if (typeof text!=='string') continue;
    const qty=text.match(/(?:[×x]\s*|\()(\d+)\)?\s*$/i);
    if (qty) return qty[1];
  }
}
function ctipKeyCount(value) {
  if (value==null) return 1;
  const n=String(value).trim().match(/^[x×]?\s*(\d{1,7})\s*[x×]?$/i);
  return n ? Number(n[1]) : 0;
}
function ctipKeyRows(rows) {
  const held={};
  for (const item of rows) {
    if (!item || typeof item!=='object' || item.disabled===true || item.owned===false) continue;
    const image=ctipKeyImage(item.image?.url || item.image?.src || item.image || item.url);
    const category=/^(?:chest[_ -]?)?keys?$/i.test(item.category);
    const kinds=new Set([image,...[item.name,item.title,item.type].map(t=>ctipKeyName(t,category))].filter(Boolean));
    if (kinds.size!==1) continue;
    const [key]=kinds;
    const n=ctipKeyCount(item.quantity ?? item.qty ?? item.amount ?? item.count ?? ctipLabelCount([item.name,item.title]));
    if (n) held[key]=(held[key] || 0)+n;
  }
  return held;
}
function ctipReadKeyBar() {
  const bars=document.querySelectorAll(CT_KEY_BARS);
  const seen=new Set(),held={};
  let found=false;
  for (const bar of bars) {
    if (bar.closest(CT_KEY_SKIP) || (bar.getClientRects && !bar.getClientRects().length)) continue;
    found=true;
    for (const el of bar.querySelectorAll('img,[data-item-name],[data-key-type],[title],[aria-label],[style*="/keys/"]')) {
      if (el.closest(CT_KEY_SKIP) || (el.getClientRects && !el.getClientRects().length)) continue;
      let slot=el.closest('li,button,[data-item-id],[data-quantity],[data-count],[data-qty],[data-amount],.item,[class*="item___"],[class*="itemWrapper___"]');
      if (!slot && el.parentElement && el.parentElement!==bar && el.parentElement.querySelectorAll('img').length===1) slot=el.parentElement;
      const owner=slot && slot!==bar && bar.contains(slot) ? slot : el;
      if (seen.has(owner) || el.closest('[disabled],[aria-disabled="true"],.disabled,.empty,[class*="empty___"],[class*="disabled___"]')) continue;
      const src=el.getAttribute('src') || el.currentSrc || el.style?.backgroundImage?.match(/url\(["']?([^"')]+)["']?\)/)?.[1];
      const kinds=new Set();let raw=null;
      const image=ctipKeyImage(src);if (image) kinds.add(image);
      const labels=[];
      for (const node of new Set([el,owner])) {
        for (const attr of ['data-quantity','data-count','data-qty','data-amount']) raw=raw ?? node.getAttribute(attr);
        for (const attr of ['data-key-type','data-item-name','alt','title','aria-label']) {
          const text=node.getAttribute(attr);
          if (text) labels.push(text);
          const kind=ctipKeyName(text,attr==='data-key-type');if (kind) kinds.add(kind);
        }
      }
      if (kinds.size!==1) continue;
      const [key]=kinds;
      const badge=owner.querySelector('[class*="quantity" i],[class*="amount" i],[class*="count" i],.qty');
      raw=raw ?? badge?.textContent ?? ctipLabelCount(labels);
      const n=ctipKeyCount(raw);
      seen.add(owner);
      if (n) held[key]=Math.max(held[key] || 0,n);
    }
  }
  return found ? held : null;
}
function ctipKeyStatus() {
  const names=Object.keys(CT_KEY_NAMES).filter(k=>ctipKeys.held[k]).map(k=>CT_KEY_NAMES[k]);
  return 'Keys detected · '+(names.join(', ') || 'None confirmed')+(ctipKeys.source?' · '+ctipKeys.source:'');
}
function ctipStoreKeys(held,source) {
  ctipKeys.source=source;ctipKeys.held=held;
  if (ctipState.panel?.dataset.kind==='settings') ctipText(ctipState.panel.querySelector('[data-key-status]'),ctipKeyStatus());
  ctipRenderNearby();
}
function ctipSameKeys(a,b) {
  return a===b || Boolean(a && b && Object.keys(CT_KEY_NAMES).every(k=>a[k]===b[k]));
}
function ctipSyncKeys() {
  const bar=ctipReadKeyBar(),before=ctipKeys.screen;
  if (ctipSameKeys(bar,before)) return;
  ctipKeys.screen=bar;
  if (!bar) {
    if (ctipKeys.source==='Inventory bar') ctipStoreKeys({},'');
    return;
  }
  // An empty or paged strip first mounting cannot disprove a server count.
  if (before===null && !Object.keys(bar).length && ctipKeys.source==='Game reply') return;
  const held={...ctipKeys.held};
  for (const key of Object.keys(CT_KEY_NAMES)) {
    if (bar[key]===before?.[key]) continue;
    if ((bar[key] || 0)<before?.[key]) ctipKeys.decreased[key]=Date.now();
    if (bar[key]) held[key]=bar[key];else delete held[key];
  }
  ctipStoreKeys(held,'Inventory bar');
}
function ctipKeyReply(action,payload,seq,startedAt) {
  // A move can finish before initMap. Sequence the inventory independently.
  if (seq<ctipKeys.seq || !['initMap','move','openChest'].includes(action)) return;
  const layers=[payload.data,payload].filter(v=>v && typeof v==='object');
  if (layers.some(v=>v.error || v.success===false || /^(?:fail(?:ed|ure)?|error|denied)$/i.test(v.status))) return;
  const rows=layers.flatMap(v=>[v.mapData?.inventory,v.inventory]).find(Array.isArray);
  if (rows) {
    ctipKeys.seq=seq;ctipKeys.screen=ctipReadKeyBar();ctipKeys.decreased={};
    ctipStoreKeys(ctipKeyRows(rows),'Game reply');
  } else if (action==='initMap') {
    ctipKeys.seq=seq;ctipKeys.screen=null;ctipKeys.decreased={};ctipStoreKeys({},'');ctipSyncKeys();
  } else if (action==='openChest' && layers.some(v=>v.success===true || v.status==='success')) {
    ctipKeys.seq=seq;
    // Do not light a second chest with a spent key. If the reply has no
    // inventory, use an updated bar or wait for the next confirmation.
    ctipSyncKeys();
    const p=ctipNpcPlayer();
    const chest=p && ctipState.nearby.find(row=>row.chest && row.x===p.x && row.y===p.y);
    const key=chest?.key;
    if (key==='combo_chest') return;
    const held={...ctipKeys.held};
    const changed=Object.keys(ctipKeys.decreased).filter(k=>ctipKeys.decreased[k]>=startedAt);
    if (changed.includes(key) || (!CT_KEY_NAMES[key] && changed.length)) return;
    if (!CT_KEY_NAMES[key]) {ctipStoreKeys({},'Waiting for inventory');return;}
    if (held[key]>1) held[key]--;else delete held[key];
    ctipStoreKeys(held,'Chest opened');
  }
}
function ctipChestReady(key) {
  return key==='combo_chest' || Boolean(CT_KEY_NAMES[key] && ctipKeys.held[key]);
}
function ctipChestPulse(node,key) {
  const ready=ctipState.prefs.chestPulse && ctipState.prefs[key] && ctipChestReady(key);
  if (ready && !node.hasAttribute('data-ctip-ready')) node.setAttribute('data-ctip-ready','');
  else if (!ready && node.hasAttribute('data-ctip-ready')) node.removeAttribute('data-ctip-ready');
}
function ctipDescribeImage(src) {
  let path;
  try { path = new URL(src,location.href).pathname.toLowerCase(); } catch (_) { return {key:'items',name:'Mystery gift',rank:9}; }
  if (path.includes('/combinationchest/')) return {key:'combo_chest',name:'Combination chest',rank:2};
  if (path.includes('/chests/')) {
    if (/\/1\.gif$/.test(path)) return {key:'gold_chest',name:'Gold chest',rank:0};
    if (/\/2\.gif$/.test(path)) return {key:'silver_chest',name:'Silver chest',rank:1};
    if (/\/3\.gif$/.test(path)) return {key:'bronze_chest',name:'Bronze chest',rank:3};
    return {key:null,name:'Chest (type unknown)',rank:4};
  }
  if (path.includes('/keys/')) {
    const metal=CT_KEY_NAMES[ctipKeyImage(path)];
    return {key:'chest_keys',name:metal?metal+' key':'Key',rank:7};
  }
  return {key:'items',name:'Mystery gift',rank:8};
}
function ctipSetHighlight(node,key,override) {
  if (key && ctipState.prefs[key]) {
    if (node.getAttribute('data-ctip-highlight') !== key) node.setAttribute('data-ctip-highlight',key);
    const colour = override || ctipState.prefs.colours[key];
    if (node.style.getPropertyValue('--ctip-highlight') !== colour) node.style.setProperty('--ctip-highlight',colour);
  } else if (node.hasAttribute('data-ctip-highlight')) {
    node.removeAttribute('data-ctip-highlight');node.style.removeProperty('--ctip-highlight');
  }
}
// Derive positions only from complete coordinate pairs. On the classic map,
// the icon layer uses 30 CSS pixels per step, with positive Y pointing up.
function ctipIconPosition(node,img) {
  for (const element of [node,img]) {
    for (const prefix of ['data-grid-','data-']) {
      const x=element.getAttribute(prefix+'x'),y=element.getAttribute(prefix+'y');
      if (/^-?\d{1,7}$/.test(x) && /^-?\d{1,7}$/.test(y)) return {x:Number(x),y:Number(y)};
    }
  }
  const {left,top,transform} = node.style;
  if (transform && transform !== 'none') return {};
  const pixels = /^-?\d+(?:\.0+)?px$/;
  if (!pixels.test(left) || !pixels.test(top)) return {};
  const x = parseFloat(left)/30, y = -parseFloat(top)/30;
  return Number.isSafeInteger(x) && Number.isSafeInteger(y) ? {x,y,estimated:true} : {};
}
function ctipSaveNearby(rows,source) {
  ctipState.nearby = rows.sort((a,b) => a.rank-b.rank);
  ctipState.nearbySource = source;ctipState.nearbyKnown = Boolean(source);
  ctipRenderNearby();ctipMaybeAlert(rows);
}
function ctipSyncIcons(rows,hasLayer) {
  // Keep a complete reply until the icons change. A repeated repaint or a
  // preference change must never replace good coordinates with estimates.
  const key = hasLayer ? JSON.stringify(rows) : null;
  if (key === ctipState.iconSnapshot) return;
  const previous = ctipState.iconSnapshot;
  ctipState.iconSnapshot = key;
  if (ctipState.nearbySource === 'response') {
    const pool = ctipState.nearby.slice();
    const matches = pool.length === rows.length && rows.every(icon => {
      const index = pool.findIndex(entry => icon.name === entry.name &&
        (icon.x == null || (icon.x === entry.x && icon.y === entry.y)));
      if (index < 0) return false;
      pool.splice(index,1);return true;
    });
    if (matches || (previous === null && !rows.length)) return;
  }
  ctipSaveNearby(rows,hasLayer ? 'icons' : '');
}
function ctipHighlight() {
  ctipSyncKeys();
  const icons = [];
  document.querySelectorAll('.items-layer .ct-item').forEach(node => {
    const img = node.querySelector('img');
    const src = img?.getAttribute('src') || img?.currentSrc || '';
    const info = src ? ctipDescribeImage(src) : null;
    ctipSetHighlight(node,info?.key);ctipChestPulse(node,info?.key);
    if (!info || node.closest('[hidden]') || node.style.display === 'none' || node.style.visibility === 'hidden') return;
    icons.push({...info,...ctipIconPosition(node,img),chest:info.rank <= 4});
  });
  ctipSyncIcons(icons,icons.length > 0 || Boolean(document.querySelector('.items-layer') || document.querySelector('.map-overview #world')));
  ctipScanNpcs();
}
// NPC advice is limited to markers on the visible CT map. A map reply may
// clarify the position or name of a marker but cannot create an alert alone.
const CT_NPC_SELECTOR = '.ct-user.npc, .users-layer .npc';
const CT_NPC_IGNORE = '[hidden],[aria-hidden="true"],#ctip-root,#ctip-panel,[class*="ctMiniGameWrapper"],.items-layer,[class*="chat" i]';
const CT_NPC_LABELS = {avoid:'Avoid',approach:'Approach',check:'Caution'};
const CT_NPC_COLOURS = {avoid:'#ff4055',approach:'#25e687',check:'#ffb52e'};
const CT_NPC_ORDER = {avoid:0,approach:1,check:2};
const ctipNpcs = {
  player:null,map:'',details:[],nearby:[],signature:'',present:new Set(),alerts:new Map(),
  toast:null,timer:null,toastKeys:new Set(),lastTone:0,observed:0,emptySantaDay:''
};
function ctipNpcGrid(x,y,estimated=false) {
  const valid = v => (typeof v==='number' || typeof v==='string') && /^-?\d{1,7}$/.test(String(v));
  return valid(x) && valid(y) ? {x:Number(x),y:Number(y),estimated} : null;
}
function ctipNpcPosition(node) {
  for (const prefix of ['data-grid-','data-']) {
    const grid = ctipNpcGrid(node.getAttribute(prefix+'x'),node.getAttribute(prefix+'y'));
    if (grid) return grid;
  }
  const transform = (node.style?.transform || '').trim();
  if (!transform || transform==='none') {
    const icon = ctipIconPosition(node,node);
    return ctipNpcGrid(icon.x,icon.y,true);
  }
  const move = transform.match(/^translate(3d)?\(\s*(-?\d+(?:\.\d+)?)px\s*,\s*(-?\d+(?:\.\d+)?)px\s*(,\s*0(?:px)?\s*)?\)$/i);
  const matrix = transform.match(/^matrix\(\s*1\s*,\s*0\s*,\s*0\s*,\s*1\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)$/i);
  if (!matrix && (!move || Boolean(move[1])!==Boolean(move[4]))) return null;
  const x = Number(matrix ? matrix[1] : move[2])/30;
  const y = -Number(matrix ? matrix[2] : move[3])/30;
  // Intermediate animation positions are unreliable.
  return ctipNpcGrid(x,y,true);
}
function ctipNpcPlayer() {
  for (const node of document.querySelectorAll('#christmastownroot span[class*="position___"], #ct-wrap span[class*="position___"], .ct-wrap span[class*="position___"]')) {
    if (node.closest(CT_NPC_IGNORE) || (node.getClientRects && !node.getClientRects().length)) continue;
    const m = node.textContent?.trim().match(/^\[?\s*(-?\d+)\s*,\s*(-?\d+)\s*\]?$/);
    if (m) return ctipNpcGrid(m[1],m[2]);
  }
  return ctipNpcs.player;
}
function ctipNpcKey(value) {
  if (typeof value!=='string' || value.length>100) return '';
  return value.replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().trim()
    .replace(/[_-]+/g,' ').replace(/\s+/g,' ').replace(/^(?:(?:npc|character|icon|avatar|talk to|speak to|interact with|the)[: ]+\s*)+/,'')
    .replace(/ (?:npc|icon|avatar|sprite|idle|walking|left|right|front|back|up|down|\d+)$/,'').trim();
}
function ctipNpcMap(map,init) {
  const s = ctipNpcs;
  if (init) {
    s.alerts.clear();s.present.clear();s.signature='';s.map='';ctipNpcDismiss();
  }
  const p = map?.position || map?.user?.position || map?.player?.position;
  s.player = ctipNpcGrid(p?.x,p?.y);
  const name = map?.mapName || map?.map?.name;
  const id = map?.mapID || map?.mapId || map?.map?.id;
  if (name || id) s.map = id==='61c618fdde77a73e6f726897' ? 'police navidad' : ctipNpcKey(name);
  s.details = [];
  for (const list of [map?.npcs,map?.users]) {
    if (!Array.isArray(list)) continue;
    for (const entry of list.slice(0,500)) {
      if (!entry || typeof entry!=='object') continue;
      if (list===map.users && !(entry.isNPC===true || entry.isNpc===true || entry.npc===true ||
          [entry.type,entry.role,entry.userType].some(v=>typeof v==='string' && /^npc$/i.test(v)))) continue;
      const id = entry.npcId ?? entry.id;
      const pos = ctipNpcGrid(entry.position?.x,entry.position?.y);
      s.details.push({id:id==null?'':String(id),pos,labels:[entry.name,entry.npcName,entry.npcType,entry.type,entry.playername,entry.playerName,entry.username],
        flags:[entry.interactive,entry.isInteractive,entry.canInteract,entry.interactable]});
    }
  }
}
function ctipNpcMatch(id,pos) {
  if (!id && !pos) return null;
  const matches = ctipNpcs.details.filter(row => id && row.id ? id===row.id :
    pos && row.pos && pos.x===row.pos.x && pos.y===row.pos.y);
  return matches.length===1 ? matches[0] : null;
}
// On some CT maps the marker is only a zero-size origin. Centre the ring
// on its actual artwork in local CSS pixels, including on a scaled map.
function ctipNpcAnchor(node) {
  const box = node.getBoundingClientRect?.();
  const art = node.querySelector('img,svg')?.getBoundingClientRect?.();
  const hasArt = art && art.width>0 && art.height>0;
  let x = (node.clientWidth || 30)/2, y = (node.clientHeight || 30)/2;
  if (hasArt && box) {
    let parent = node;
    while (parent && !(parent.offsetWidth && parent.offsetHeight)) parent = parent.offsetParent;
    const rect = parent?.getBoundingClientRect?.();
    const sx = rect?.width ? rect.width/parent.offsetWidth : 1;
    const sy = rect?.height ? rect.height/parent.offsetHeight : 1;
    x = (art.left-box.left+art.width/2)/sx-(node.clientLeft || 0);
    y = (art.top-box.top+art.height/2)/sy-(node.clientTop || 0);
  }
  return {x:Math.round(x),y:Math.round(y),box:hasArt?art:box};
}
function ctipClearNpcRing(node) {
  if (!node.hasAttribute('data-ctip-npc')) return;
  node.removeAttribute('data-ctip-npc');
  for (const el of node.querySelectorAll('[data-ctip-ink]')) el.removeAttribute('data-ctip-ink');
  node.style.removeProperty('--ctip-npc-x');node.style.removeProperty('--ctip-npc-y');
}
function ctipNpcRing(node,key,action,anchor,inks) {
  ctipSetHighlight(node,key,CT_NPC_COLOURS[action]);
  if (!ctipState.prefs[key]) {ctipClearNpcRing(node);return;}
  if (node.getAttribute('data-ctip-npc')!==action) node.setAttribute('data-ctip-npc',action);
  for (const el of node.querySelectorAll('[data-ctip-ink]')) {
    if (!inks.has(el)) el.removeAttribute('data-ctip-ink');
  }
  for (const el of inks) if (!el.hasAttribute('data-ctip-ink')) el.setAttribute('data-ctip-ink','');
  for (const axis of ['x','y']) {
    const prop = '--ctip-npc-'+axis, value = anchor[axis]+'px';
    if (node.style.getPropertyValue(prop)!==value) node.style.setProperty(prop,value);
  }
}
function ctipNpcVisible(node,box) {
  if (node.closest(CT_NPC_IGNORE) || node.closest('.npc .npc') || node.getClientRects?.().length===0) return false;
  const style = document.defaultView?.getComputedStyle(node) || node.style;
  if (style?.display==='none' || style?.visibility==='hidden' || style?.opacity==='0') return false;
  const map = node.closest('.map-overview, .user-map-container');
  const bounds = map?.getBoundingClientRect?.();
  if (bounds && box && bounds.width && bounds.height && box.width && box.height &&
      (box.right<=bounds.left || box.bottom<=bounds.top || box.left>=bounds.right || box.top>=bounds.bottom)) return false;
  return true;
}
// Read the original SVG value, never the colour applied by this helper.
function ctipNpcFill(raw) {
  const fill=(raw || '').trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(fill)) return fill;
  const rgb=fill.match(/^rgba?\(\s*(\d{1,3})[,\s]+(\d{1,3})[,\s]+(\d{1,3})(?:\s*[,/]\s*1(?:\.0+)?)?\s*\)$/);
  if (!rgb || rgb.slice(1).some(n=>Number(n)>255)) return '';
  return '#'+rgb.slice(1).map(n=>Number(n).toString(16).padStart(2,'0')).join('');
}
function ctipNpcArtwork(node) {
  const inks=new Set(),fills=new Set(),primary=new Set();
  for (const el of node.querySelectorAll('svg[fill],svg [fill],svg[style],svg [style]')) {
    const fill=ctipNpcFill(el.style?.fill || el.getAttribute('fill'));
    if (!fill) continue;
    const [r,g,b]=fill.slice(1).match(/../g).map(n=>parseInt(n,16));
    if (Math.max(r,g,b)-Math.min(r,g,b)<22) continue;
    fills.add(fill);inks.add(el);
    if (el.tagName?.toLowerCase()==='svg' && fill==='#fa5b27') primary.add(el);
  }
  // Keep the original Santa signal when an SVG also has coloured details.
  if (primary.size===1 && fills.size>1) return {inks:primary,fill:'#fa5b27'};
  // Other multicolour illustrations have no reliable single-colour identity.
  return {inks:fills.size===1?inks:new Set(),fill:fills.size===1?[...fills][0]:''};
}
function ctipGrinchIcon(fill) {
  if (!fill) return false;
  if (fill==='#4b8b3b' || fill==='#58a55c') return true;
  // Only on Torzen Chests, flag a close match to the dark teal figure
  // pictured next to the Grinch tent as a possibility, never a named match.
  const title=ctipNpcKey(document.querySelector('.status-title')?.textContent);
  if ((title || ctipNpcs.map)!=='torzen chests') return false;
  const [r,g,b]=fill.slice(1).match(/../g).map(n=>parseInt(n,16));
  return Math.abs(r-57)<=12 && Math.abs(g-125)<=12 && Math.abs(b-103)<=12;
}
function ctipNpcIdentity(node,details) {
  const labels = [...(details?.labels || [])], assets = [], flags = [...(details?.flags || [])];
  const parts = [node,...node.querySelectorAll('img,svg,title,use,button,[role="button"],[class],[title],[aria-label],[data-name],[data-npc-name],[data-npc-type],[data-interactive],[data-can-interact],[data-interactable],[style*="url("]')];
  for (const el of parts.slice(0,45)) {
    const attr = key => el.getAttribute(key);
    labels.push(attr('data-npc-name'),attr('data-npc-type'),attr('data-name'),attr('title'),attr('aria-label'),attr('alt'));
    if (el.tagName?.toLowerCase()==='title') labels.push(el.textContent);
    flags.push(attr('data-interactive'),attr('data-can-interact'),attr('data-interactable'));
    if (el.tagName?.toLowerCase()==='button' || attr('role')==='button') {
      flags.push(!el.hasAttribute('disabled') && attr('aria-disabled')!=='true');
    }
    const classes = (attr('class') || '').split(/\s+/);
    for (const cls of classes) assets.push(cls.split('___')[0]);
    for (const raw of [attr('src'),attr('href'),attr('xlink:href'),el.style?.backgroundImage]) {
      if (!raw || raw.length>500 || raw.startsWith('data:')) continue;
      const path = raw.replace(/^url\(["']?|["']?\)$/g,'').split('?')[0];
      assets.push(path.split(/[/#]/).pop().replace(/\.(?:png|svg|gif|webp|jpe?g)$/i,''));
      const folder = path.match(/\/(?:npcs?|characters?)\/([^/]+)\//i);
      if (folder) assets.push(folder[1]);
    }
  }
  const label = node.querySelector('[class*="npcName"],[class*="npc-name"],[class^="name___"]')?.textContent;
  if (label) labels.push(label);
  // Some map versions put the name in a plain span without a title.
  const plain = node.textContent?.trim();
  if (plain && plain.length<=48 && !node.querySelector('script,style')) labels.push(plain);
  const named = labels.map(ctipNpcKey).filter(Boolean);
  const keys = new Set([...named,...assets.map(ctipNpcKey)].filter(Boolean));
  const has = pattern => [...keys].some(key => pattern.test(key));
  const santa = has(/^(?:santa|santa claus|father christmas)$/);
  const grinch = has(/^(?:evil )?grinch$/);
  const police = has(/^(?:(?:elf|christmas|north pole) )?(?:police(?: navidad)? (?:officers?|elf|man|woman|patrol)|police|policeman|policewoman|cop|patrol officer)$/) ||
    (ctipNpcs.map==='police navidad' && has(/^officer$/));
  const twinkle = ctipNpcs.map==='police navidad' && has(/^twinkle(?: toes)?$/);
  const {fill,inks}=ctipNpcArtwork(node);
  const unnamed=!named.some(k=>!/^(?:npc|character|unknown|interact|talk|speak|\d+)$/.test(k));
  const misleading=has(/^(?:evil|bad|fake|dark|kidnapped|anti) santa\b|^santa (?:claws|clawz|trap|statue|workshop)\b/);
  // The classic Santa icon is orange in Torn. Name and danger signals
  // take priority, including on maps which reuse that colour.
  const isSanta=!grinch && !police && !twinkle && !misleading && (santa || (unnamed && fill==='#fa5b27'));
  const possibleGrinch=!grinch && !police && !isSanta && !twinkle && !misleading && unnamed && ctipGrinchIcon(fill);
  const inactive = flags.some(f => /^(?:false|0)$/i.test(String(f))) || node.matches('[aria-disabled="true"],[disabled]');
  const confirmed = flags.some(f => /^(?:true|1)$/i.test(String(f)));
  const highlight=isSanta?'highlight_santa':'highlight_npc';
  // Identity sets the map colour. Availability only controls notifications.
  const signal=grinch || police || possibleGrinch ? 'avoid' : isSanta || twinkle ? 'approach' : 'check';
  let advice = null;
  if (!inactive) {
    if (grinch) advice = [signal,'Grinch','Protect keys and tickets'];
    else if (police) advice = [signal,'Police','Keep clear'];
    else if (possibleGrinch) advice = [signal,'Possible Grinch','Icon colour only'];
    else if (isSanta) {
      if (ctipNpcs.emptySantaDay!==new Date().toISOString().slice(0,10)) advice = [signal,'Santa','Daily gift if available'];
    } else if (twinkle) advice = [signal,'Twinkle Toes','Quest character'];
    else if (confirmed) {
      const name = labels.find(text => typeof text==='string' && text.trim() && text.length<=40 && !/^(?:npc|character|interact|talk|speak)$/i.test(text.trim()));
      advice = [signal,name?.trim() || 'NPC','Check the prompt'];
    }
  }
  return {highlight,signal,inks,advice,confirmed};
}
function ctipNpcLocation(player,pos,range) {
  if (!pos) return {text:'In view',distance:Infinity};
  const approx = pos.estimated?'≈ ':'';
  if (!player) return {text:'In view · '+approx+pos.x+', '+pos.y,distance:Infinity};
  const dx = pos.x-player.x, dy = pos.y-player.y, distance = Math.max(Math.abs(dx),Math.abs(dy));
  if (range && distance>range) return null;
  const parts = [];
  if (dx) parts.push(Math.abs(dx)+(dx>0?' east':' west'));
  if (dy) parts.push(Math.abs(dy)+(dy>0?' north':' south'));
  return {distance,text:approx+(parts.join(', ') || 'Your square')};
}
function ctipNpcDismiss() {
  clearTimeout(ctipNpcs.timer);ctipNpcs.timer = null;
  ctipNpcs.toastKeys.clear();
  ctipNpcs.toast?.remove();ctipNpcs.toast = null;
}
function ctipNpcLine(row) {
  return ctipEl('div',{class:'ctip-npc-line','data-advice':row.action},
    ctipEl('b',{},CT_NPC_LABELS[row.action]),ctipEl('span',{},row.name+' · '+row.location),
    ctipEl('small',{},row.reason));
}
function ctipNpcAnnounce(rows) {
  const s = ctipNpcs, now = Date.now(), keys = new Set(rows.map(row => row.key));
  const fresh = rows.filter(row => !s.present.has(row.key) && (s.alerts.get(row.key) || 0)<=now);
  s.present = keys;
  for (const [key,end] of s.alerts) if (end<=now) s.alerts.delete(key);
  if (!rows.length) {ctipNpcDismiss();return;}
  if (fresh.length) {
    for (const row of fresh) s.alerts.set(row.key,now+12000);
    ctipNpcDismiss();
    // Always put an existing danger ahead of a new friendly arrival.
    const show = [...new Set([rows[0],...fresh])].slice(0,2);
    s.toastKeys = new Set(show.map(row => row.key));
    s.toast = ctipEl('aside',{id:'ctip-npc-toast',role:'status','aria-live':'polite','aria-atomic':'true'});
    document.body.append(s.toast);
    s.timer = setTimeout(ctipNpcDismiss,5200);
    if (ctipState.prefs.npcSound && ctipState.audioReady && now-s.lastTone>1800) {
      ctipBeep(rows[0].action==='avoid'?430:1000);s.lastTone = now;
    }
  }
  if (s.toast) {
    const shown = rows.filter(row => s.toastKeys.has(row.key));
    if (!shown.length) ctipNpcDismiss();
    else {
      // A moving character updates visually without a new voice announcement on each step.
      if (!fresh.length) s.toast.setAttribute('aria-live','off');
      s.toast.replaceChildren(...shown.map(ctipNpcLine));
    }
  }
}
function ctipScanNpcs() {
  const s = ctipNpcs, prefs = ctipState.prefs;
  const area = ctipState.root?.querySelector('.ctip-npcs');
  const enabled = prefs.npcAlerts && area && document.body && !ctipState.root.hidden && ctipActive();
  const inGame = enabled && ctipGameActive(false);
  const watch = enabled && !inGame;
  const rows = [], keys = new Set(), counts = new Map();
  const markers = document.querySelectorAll(CT_NPC_SELECTOR);
  s.observed = markers.length;
  const player = watch && markers.length ? ctipNpcPlayer() : null;
  if (watch && /no more presents for you today/i.test(document.querySelector('[class*="santaMessageWrapper"] .paragraph')?.textContent || '')) {
    s.emptySantaDay = new Date().toISOString().slice(0,10);
  }
  for (const node of markers) {
    const id = node.getAttribute('data-npc-id') || node.getAttribute('data-id') || node.id?.match(/^ct(?:User|Npc)(\d+)$/i)?.[1] || '';
    const pos = ctipNpcPosition(node);
    const details = ctipNpcMatch(id,pos);
    const {highlight,signal,inks,advice,confirmed} = ctipNpcIdentity(node,details);
    const anchor = ctipNpcAnchor(node);
    ctipNpcRing(node,highlight,signal,anchor,inks);
    if (!watch || !advice || !ctipNpcVisible(node,anchor.box)) continue;
    const actual = pos || details?.pos;
    const where = ctipNpcLocation(player,actual,prefs.npcRange);
    if (!where) continue;
    const [action,name,reason] = advice;
    const group = action+'|'+name;
    const marker = group+'|'+(id || (actual && actual.x+','+actual.y) || rows.length);
    if (keys.has(marker)) continue;
    keys.add(marker);
    const index = (counts.get(group) || 0)+1;counts.set(group,index);
    // Position changes must not sound like a new encounter.
    rows.push({key:group+'|'+(id?'id'+id:index),action,name,reason:confirmed && action!=='avoid'?'Interaction shown':reason,
      location:where.text,distance:where.distance});
  }
  if (!area) return;
  area.hidden = !watch || !rows.length;
  rows.sort((a,b) => CT_NPC_ORDER[a.action]-CT_NPC_ORDER[b.action] || a.distance-b.distance || a.name.localeCompare(b.name));
  s.nearby = rows;
  const signature = JSON.stringify([Boolean(watch),prefs.npcRange,rows]);
  if (s.signature===signature && (!watch || area.textContent)) return;
  s.signature = signature;
  if (!watch) {ctipNpcDismiss();s.present.clear();return;}
  if (rows.length) area.replaceChildren(...rows.map(ctipNpcLine));
  else ctipText(area,'NPC alerts · '+(prefs.npcRange?'Range '+prefs.npcRange+' squares':'Visible map')+' · No current alerts');
  ctipNpcAnnounce(rows);
}

function ctipNpcEnableOnTap(event) {
  if (!event.isTrusted || !ctipState.prefs.npcAlerts || !ctipState.prefs.npcSound || !ctipActive() ||
      ctipState.audio?.state==='running' || !event.target?.closest?.('#ct-wrap,.ct-wrap,#christmastownroot') ||
      event.target.closest('#ctip-panel,#ctip-root')) return;
  ctipEnableAudio(false);
}
function ctipAddStyles() {
  if (document.getElementById('ctip-style')) return;
  const style = ctipEl('style',{id:'ctip-style'});
  style.textContent = CT_CSS + '\n' + CT_CLAW_PREFIXES.map(p => '.ctip-claws [class^="cell"] img[src^="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGQAAABkCAMAAABHPGVm'+p+'"]' ).join(',')+'{opacity:.08 !important;}';
  (document.head || document.documentElement).append(style);
}
function ctipApplyPrefs() {
  for (const [key,cls] of [['pulse','ctip-pulse'],['wreath','ctip-wreath'],['snowball_shooter','ctip-snowball'],['santa_clawz','ctip-claws']]) document.documentElement.classList.toggle(cls,ctipState.prefs[key]);
  ctipHighlight();
  const gameKey = {gameWordFixer:'word_fixer',gameHangman:'hangman',gameTypocalypse:'typoGame',gameGarlandAssemble:'garland'}[ctipState.game?.type];
  if (gameKey && !ctipState.prefs[gameKey]) ctipStopGame();
  ctipSyncBoards();ctipMarkGarland();ctipRenderGame();ctipResizeMap();ctipUpdateStatus();
  ctipState.root?.querySelector('[data-action="map"]')?.setAttribute('aria-pressed',String(ctipState.prefs.expanded));
}
function ctipTool(key,icon,name,callback,attributes={}) {
  return ctipButton(ctipEl('span',{'aria-hidden':'true'},icon),callback,
    {'data-action':key,title:name,'aria-label':name,...attributes});
}
function ctipToolbar(root) {
  const tools = ctipEl('div',{class:'ctip-tools',role:'group','aria-label':'Helper tools'});
  const heading = ctipEl('strong',{title:'CT Helper · v'+CT_VERSION},'CT Helper',ctipEl('small',{},' · v'+CT_VERSION));
  const panel = (key,icon,name) => {
    const button = ctipTool(key,icon,name,() => ctipOpenPanel(key),{'aria-haspopup':'dialog','aria-expanded':'false'});
    if (key==='finds') button.append(ctipEl('span',{'data-find-count':true,'aria-hidden':'true',hidden:true}));
    tools.append(button);
  };
  panel('chest','🗃️','Combination chest');
  panel('hangman','🪢','Hangman');
  panel('fixer','🔤','Word Fixer');
  panel('guides','📖','Snow globe guides');
  tools.append(ctipTool('map','🏞️','Larger map',() => {
    ctipState.prefs.expanded = !ctipState.prefs.expanded;ctipSavePrefs();ctipApplyPrefs();
  },{'aria-pressed':String(ctipState.prefs.expanded)}));
  panel('finds','📦','Finds');
  panel('settings','⚙️','Settings');
  tools.append(ctipTool('details','','Hide details',event => {
    const section = root.querySelector('.ctip-nearby'),button = event.currentTarget;
    section.hidden = !section.hidden;
    const label = section.hidden?'Show details':'Hide details';
    button.title = label;button.setAttribute('aria-label',label);
    button.setAttribute('aria-expanded',String(!section.hidden));
  },{'aria-controls':'ctip-nearby','aria-expanded':'true'}));
  return ctipEl('div',{class:'ctip-toolbar'},heading,tools);
}
function ctipRoot() {
  if (!document.body || ctipState.stopped) return;
  const container = document.querySelector('#christmastownroot [class^="appCTContainer"], #christmastownroot, #ct-wrap, .ct-wrap');
  if (!ctipState.root) {
    const root = ctipEl('section',{id:'ctip-root','aria-label':'Christmas Town Helper'});
    const bar = ctipToolbar(root);
    root.append(bar,ctipEl('div',{class:'ctip-status ctip-muted',role:'status'}),ctipEl('div',{class:'ctip-npcs',hidden:true,'aria-label':'Nearby NPCs'}),ctipEl('div',{class:'ctip-nearby',id:'ctip-nearby'}),ctipEl('div',{class:'ctip-game',hidden:true,'aria-live':'polite'}));
    ctipState.root = root;
    ctipPaintFinds();ctipRenderNearby();ctipRenderGame();
  }
  const root = ctipState.root;
  if (container && root.parentNode !== container) {
    container.prepend(root);root.classList.remove('ctip-fallback');
  } else if (!container && !root.isConnected) {
    document.body.prepend(root);root.classList.add('ctip-fallback');
  }
  root.hidden = /mapeditor|parametereditor|mymaps/i.test(location.search+' '+location.hash);
  ctipUpdateStatus();
}
function ctipUpdateStatus() {
  if (!ctipState.root) return;
  let status;
  if (window.hardyScriptLoaded || document.querySelector('.hardyCTBox')) status = 'Earlier CT Helper detected. Disable it and reload to avoid conflicting changes.';
  else if (!ctipActive()) status = 'Paused while this page is not active.';
  else if (ctipLedger.checked && !ctipLedger.local && !ctipLedger.backup && !ctipLedger.busy && !ctipLedger.opening) status = 'Finds are in this tab only. Export a backup before closing.';
  else if (!ctipStorageOK) status = 'Some settings may last only for this tab. Check Finds for its save status.';
  else if (ctipState.network?.stats.observed) status = 'Connected · '+ctipState.network.stats.lastTransport.toUpperCase()+' · spawn bonus '+ctipState.spawn+'% · speed bonus '+ctipState.speed+'%';
  else status = 'Ready';
  const routine = status === 'Ready' || status.startsWith('Connected');
  if (ctipState.nearbySource === 'icons') status += ' · Reading map icons · '+ctipState.nearby.length+' nearby';
  if (ctipState.nearby.some(item => item.estimated)) status += ' · ≈ estimated position';
  if (ctipState.mapMessage) status += ' · '+ctipState.mapMessage;
  const line = ctipState.root.querySelector('.ctip-status');
  if (line) {
    const hide = routine && !ctipState.mapMessage;
    if (line.hidden!==hide) line.hidden = hide;
    ctipText(line,routine ? ctipState.mapMessage : status);
  }
  ctipState.lastStatus = status;
  if (ctipState.panel?.dataset.kind==='settings') ctipText(ctipState.panel.querySelector('[data-map-status]'),status);
  if (ctipState.panel?.dataset.kind==='finds') ctipText(ctipState.panel.querySelector('[data-find-diagnostic]'),ctipFindDiagnostic());
}
function ctipRenderNearby() {
  const area = ctipState.root?.querySelector('.ctip-nearby');if (!area) return;
  const signature = JSON.stringify([ctipState.nearbySource,ctipState.nearby,ctipKeys.held]);
  if (ctipState.nearbyRender === signature && area.childElementCount === 2) return;
  ctipState.nearbyRender = signature;
  area.replaceChildren();
  for (const [label,isChest] of [['Nearby items / keys',false],['Nearby chests',true]]) {
    const matching = ctipState.nearby.filter(x => Boolean(x.chest) === isChest);
    const list = ctipEl('ul');
    if (!matching.length) list.append(ctipEl('li',{class:'ctip-muted'},ctipState.nearbyKnown ? 'None nearby.' : 'Open a map to see nearby items.'));
    for (const item of matching) {
      const position = Number.isFinite(item.x) && Number.isFinite(item.y)
        ? (item.estimated ? ' ≈ ' : ' at ')+item.x+', '+item.y : '';
      const ready=isChest && ctipChestReady(item.key);
      const suffix=ready ? (item.key==='combo_chest' ? ' · Code' : ' · Key held') : '';
      list.append(ctipEl('li',{class:ready?'ctip-ready':''},item.name+position+suffix));
    }
    area.append(ctipEl('section',{},ctipEl('b',{},label),list));
  }
}
function ctipOpenPanel(kind) {
  const same = ctipState.panel?.dataset.kind === kind;
  ctipClosePanel();if (same) return;
  const titles = {chest:'Combination chest',hangman:'Hangman',fixer:'Word Fixer',guides:'Snow globe guides',finds:'Items found',settings:'Helper settings'};
  const panel = ctipEl('section',{id:'ctip-panel','data-kind':kind,role:'dialog','aria-label':titles[kind]});
  const head = ctipEl('div',{class:'ctip-head'});
  head.append(ctipEl('div',{class:'ctip-drag',title:'Drag to move the panel'},titles[kind]),ctipButton('−',() => {
    const compact = panel.classList.toggle('ctip-compact');
    head.querySelector('[data-minimise]').setAttribute('aria-expanded',String(!compact));
    ctipClampPanel();
  },{'aria-label':'Collapse or expand panel','aria-expanded':'true','data-minimise':true}),ctipButton('×',ctipClosePanel,{'aria-label':'Close panel'}));
  panel.append(head,ctipEl('div',{class:'ctip-body'}));document.body.append(panel);ctipState.panel = panel;
  ctipState.root?.querySelector('[data-action="'+kind+'"]')?.setAttribute('aria-expanded','true');
  ctipState.panelCleanup = ctipDraggable(panel,head.querySelector('.ctip-drag'));
  ({chest:ctipChestPanel,hangman:ctipHangmanPanel,fixer:ctipWordFixerPanel,guides:ctipGuidePanel,finds:ctipFindsPanel,settings:ctipSettingsPanel})[kind](panel.querySelector('.ctip-body'));
  ctipClampPanel();head.querySelector('button').focus({preventScroll:true});
}
function ctipClosePanel() {
  ctipState.chestPanelRefresh = null;
  ctipState.wordPanelRefresh = null;
  const kind = ctipState.panel?.dataset.kind;
  ctipState.panelCleanup?.();ctipState.panelCleanup = null;
  ctipState.panel?.remove();ctipState.panel = null;
  if (kind) {
    const button = ctipState.root?.querySelector('[data-action="'+kind+'"]');
    button?.setAttribute('aria-expanded','false');button?.focus({preventScroll:true});
  }
}
function ctipViewport() {
  const view = window.visualViewport;
  return {x:view?.offsetLeft || 0,y:view?.offsetTop || 0,w:view?.width || innerWidth,h:view?.height || innerHeight};
}
function ctipClampPanel() {
  const panel = ctipState.panel;if (!panel) return;
  const view = ctipViewport();
  panel.style.width = Math.max(0,Math.min(390,view.w-20))+'px';
  panel.style.maxHeight = Math.max(90,view.h-20)+'px';
  const r = panel.getBoundingClientRect();
  const left = Math.max(view.x+10,Math.min(r.left,view.x+view.w-r.width-10));
  const top = Math.max(view.y+10,Math.min(r.top,view.y+view.h-r.height-10));
  panel.style.left = left+'px';panel.style.top = top+'px';panel.style.right = 'auto';
}
function ctipDraggable(panel,handle) {
  let drag = null;
  const down = event => {
    if (event.button !== undefined && event.button !== 0) return;
    const r = panel.getBoundingClientRect();drag = {id:event.pointerId,x:event.clientX,y:event.clientY,left:r.left,top:r.top};
    try { handle.setPointerCapture(event.pointerId); } catch (_) {}
    event.preventDefault();
  };
  const move = event => {
    if (!drag || drag.id !== event.pointerId) return;
    panel.style.left = drag.left+event.clientX-drag.x+'px';panel.style.top = drag.top+event.clientY-drag.y+'px';panel.style.right = 'auto';ctipClampPanel();
  };
  const up = event => { if (drag?.id === event.pointerId) { drag = null;ctipClampPanel(); } };
  handle.addEventListener('pointerdown',down);handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',up);handle.addEventListener('pointercancel',up);handle.addEventListener('lostpointercapture',up);
  return () => { handle.removeEventListener('pointerdown',down);handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',up);handle.removeEventListener('pointercancel',up);handle.removeEventListener('lostpointercapture',up); };
}
function ctipRestoreChest() {
  let candidates = CTPuzzles.chestCandidates();const valid = [];
  const history = ctipRead(CT_PREFIX+'chest',[]);
  if (Array.isArray(history)) for (const row of history.slice(0,4)) {
    try {
      const filtered = CTPuzzles.filterChest(candidates,row.guess,row.feedback);
      if (!filtered.length) break;
      valid.push({guess:String(row.guess),feedback:row.feedback.slice()});candidates = filtered;
      if (row.feedback.every(colour => colour === 'green')) break;
    } catch (_) { break; }
  }
  ctipState.chestHistory = valid;ctipState.chestCandidates = candidates;
  ctipState.chestAdvice = CTPuzzles.chestAdvice(candidates,valid);
  ctipState.suggestion = ctipState.chestAdvice.candidate || '';
}
// Read only displayed dials and feedback in a recognisable chest. Turning a
// dial can change a visible digit, so a screen reading always needs review.
function ctipReadChestBoard(doc = document) {
  const {select,read,innermost} = ctipBoardView(doc);
  const counter = /\b([0-4])\s*attempts?\s+(?:remaining|left)\b/i;
  const areas = select(doc,'.status-area-container, [class*="combinationChest" i], [class*="ctMiniGameWrapper"]');
  const matches = innermost(areas.filter(area => {
    const text = read(area).replace(/\s+/g,' ');
    return counter.test(text) && (/combination.{0,50}chest/i.test(text) ||
      (/\bunlock\b/i.test(text) && select(area,'.swiper-slide-active').length === 3));
  }));
  if (matches.length !== 1) return null;
  const area = matches[0];
  const counts = read(area).match(/\b[0-4]\s*attempts?\s+(?:remaining|left)\b/gi);
  if (counts?.length !== 1) return null;
  const used = 4 - Number(counts[0].match(counter)[1]);
  const ordered = query => select(area,query).sort((a,b) =>
    (a.getBoundingClientRect?.().left || 0) - (b.getBoundingClientRect?.().left || 0));
  const digits = ordered('.swiper-slide-active').map(read);
  const guess = digits.length === 3 && digits.every(d => /^[1-9]$/.test(d)) && new Set(digits).size === 3
    ? digits.join('') : '';
  const feedback = ordered('[class*="overlay___"], .overlay').map(el => {
    const classes = String(el.className).split(/\s+/).map(name => name.split('___')[0].toLowerCase());
    const hits = ['wrong','exist','correct'].filter(key => classes.includes(key));
    return hits.length === 1 ? ({wrong:'red',exist:'orange',correct:'green'})[hits[0]] : null;
  });
  return {used,guess:used ? guess : '',feedback:used && guess && feedback.length === 3 && feedback.every(Boolean) ? feedback : null};
}
function ctipSaveChestRow(guess,feedback) {
  const rows = ctipState.chestHistory;
  if (rows.length >= 4 || rows.at(-1)?.feedback.every(x => x === 'green')) return false;
  const candidates = CTPuzzles.filterChest(ctipState.chestCandidates,guess,feedback);
  if (!candidates.length) return false;
  ctipWrite(CT_PREFIX+'chest',[...rows,{guess,feedback:feedback.slice()}]);
  ctipRestoreChest();
  return true;
}
// A submitted result can be recorded even with the panel closed. Require an
// explicit, sequential attempt number, never infer a submission from a tap.
function ctipObserveChest(request,data) {
  if (request.action === 'start') {
    ctipState.chestReport = null;
    if (!ctipState.chestManual && ctipState.chestHistory.length && data.attempt !== ctipState.chestHistory.length) {
      ctipState.chestConflict = true;
    }
    return;
  }
  if (request.action !== 'complete' || ctipState.chestManual || data.error || data.status === 'error') return;
  const raw = request.result?.combination;
  const digits = typeof raw === 'string' ? raw.split('') : raw;
  const used = data.attempt;
  if (!Number.isInteger(used) || used < 1 || used > 4 || !Array.isArray(digits) || digits.length !== 3 ||
      !digits.every(d => ['number','string'].includes(typeof d) && /^[1-9]$/.test(String(d)))) return;
  const guess = digits.join('');
  if (new Set(guess).size !== 3) return;
  const check = data.success === true ? [2,2,2] : data.check;
  if (!Array.isArray(check) || check.length !== 3 || !check.every(n => [0,1,2].includes(n)) ||
      (data.success === false && check.every(n => n === 2))) return;
  const feedback = check.map(n => ['red','orange','green'][n]);
  const last = ctipState.chestReport;
  if (last && last.used === used && last.guess === guess && last.feedback.join() === feedback.join()) return;
  ctipState.chestReport = {used,guess,feedback};
  const prior = ctipState.chestHistory[used-1];
  if (prior && (prior.guess !== guess || prior.feedback.join() !== feedback.join())) ctipState.chestConflict = true;
  const recorded = !ctipState.chestConflict && used === ctipState.chestHistory.length + 1 && ctipSaveChestRow(guess,feedback);
  ctipState.chestPanelRefresh?.(recorded ? guess : '');
}
function ctipChestPanel(body) {
  const state = ctipState;
  let board = null, signature = '', edited = false, previous = '';
  let copiedAt = null, filledAt = null;
  const count = ctipEl('p',{'data-chest-count':true});
  const sync = ctipEl('p',{class:'ctip-notice',role:'status','data-chest-sync':true});
  const fixed = ctipEl('p',{class:'ctip-success','data-chest-fixed':true});
  const suggestion = ctipButton('',() => copy(state.suggestion),{class:'ctip-suggestion','data-chest-suggestion':true});
  const probe = ctipButton('',() => copy(state.chestAdvice.probe),{'data-chest-probe':true});
  const explanation = ctipEl('p',{class:'ctip-muted','data-chest-explain':true});
  const input = ctipEl('input',{type:'text',id:'ctip-chest-input',inputmode:'numeric',pattern:'[1-9]{3}',maxlength:3,autocomplete:'off',autocorrect:'off',spellcheck:'false','aria-label':'Three digits actually tried in Torn'});
  const feedbackBox = ctipEl('div',{class:'ctip-feedback'});
  const names = {red:'Red',orange:'Amber',green:'Green'};
  const next = {red:'orange',orange:'green',green:'red'};
  const position = ['Left','Middle','Right'];
  state.feedback = [null,null,null];
  const feedbackButtons = position.map((label,i) => {
    const button = ctipButton('',() => {
      edited = true;state.feedback[i] = next[state.feedback[i]] || 'red';ctipText(message,'');refresh();
    },{'data-slot':i});
    feedbackBox.append(button);return button;
  });
  const message = ctipEl('p',{class:'ctip-notice',role:'status','data-chest-message':true});
  const history = ctipEl('ol',{class:'ctip-history','aria-label':'Previous chest results'});
  const check = ctipButton('Check result',() => {
    if (check.disabled) return;
    try {
      const guess = input.value;
      if (!ctipSaveChestRow(guess,state.feedback)) {
        ctipText(message,'That conflicts with earlier results. Check the digits and colours or tap Undo. Your history is unchanged.');return;
      }
      clearDraft();
      ctipText(message,'Saved '+guess+'.');
      update();
    } catch (error) {ctipText(message,error.message);}
  },{class:'ctip-primary','data-chest-check':true});
  const undo = ctipButton('Undo',() => {
    const last = state.chestHistory.at(-1);if (!last) return;
    ctipWrite(CT_PREFIX+'chest',state.chestHistory.slice(0,-1));ctipRestoreChest();
    if (state.chestReport?.used === state.chestHistory.length+1) state.chestConflict = false;
    setDraft(last.guess,last.feedback);edited = true;copiedAt = filledAt = null;
    ctipText(message,'Last result removed. Correct it and tap Check result.');update();
  },{'data-chest-undo':true});
  const reset = ctipButton('New chest',() => {
    ctipWrite(CT_PREFIX+'chest',[]);ctipRestoreChest();
    if (!state.chestConflict) state.chestReport = null;
    state.chestConflict = false;
    clearDraft();ctipText(message,'Chest history cleared.');update();
  },{'data-chest-reset':true});
  const manual = ctipButton('',() => {
    state.chestManual = !state.chestManual;
    if (state.chestManual) {state.chestReport = null;state.chestConflict = false;}
    ctipText(message,state.chestManual ? 'Enter each result yourself, in order.' : 'Game reading enabled.');update();
  },{'data-chest-manual':true});
  const reread = ctipButton('Read chest',() => {
    update();
    if (!board?.guess || board.used !== state.chestHistory.length+1) {
      ctipText(message,'No single missing result could be read. Enter it by hand.');return;
    }
    clearDraft();update();
  },{'data-chest-read':true});
  function setDraft(guess,feedback) {
    previous = input.value = guess;
    state.feedback = feedback ? feedback.slice() : position.map((_,i) =>
      guess[i] && state.chestHistory.some(row => row.guess[i] === guess[i] && row.feedback[i] === 'green') ? 'green' : null);
  }
  function clearDraft() {setDraft('');edited = false;copiedAt = filledAt = null;}
  function copy(code) {
    if (!code) return;
    edited = false;copiedAt = state.chestHistory.length;filledAt = null;setDraft(code);
    ctipText(message,'Copied here only. Try the digits in Torn first, then record its colours.');refresh();
  }
  function refresh() {
    const rows = state.chestHistory, total = state.chestCandidates.length, last = rows.at(-1);
    const solved = last?.feedback.every(colour => colour === 'green');
    const used = board?.used ?? rows.length;
    const gap = used - rows.length;
    const finished = solved || rows.length >= 4;
    const mismatch = state.chestConflict;
    const canSuggest = !finished && gap === 0 && !mismatch && state.suggestion;
    const remaining = 4-used;
    const label = state.chestManual ? 'Manual' : board || state.chestReport?.used === rows.length ? 'Torn' : 'Helper';
    ctipText(count,label+' · '+remaining+' attempt'+(remaining===1?'':'s')+' left · '+rows.length+'/4 recorded');
    let warning = '';
    if (mismatch) warning = 'This chest may differ from your saved history. Tap New chest to start fresh or Manual mode to keep it.';
    else if (gap < 0) warning = 'Torn shows fewer tries used. If this is a different chest, tap New chest.';
    else if (gap > 0) warning = gap+' result'+(gap===1?'':'s')+' missing. Record attempt '+(rows.length+1)+' before trying again.';
    else if (solved) warning = 'Opened with '+last.guess+'. Tap New chest for the next lock.';
    else if (finished) warning = 'Four attempts used. Tap New chest for the next lock.';
    ctipText(sync,warning);
    const advice = state.chestAdvice;
    fixed.hidden = !canSuggest;
    ctipText(fixed,canSuggest ? total+' possible code'+(total===1?'':'s')+(advice.fixed==='– – –'?'':' · Fixed '+advice.fixed) : '');
    suggestion.hidden = suggestion.disabled = !canSuggest;
    const title = total===1 ? 'Only code' : remaining===1 ? 'Final guess' : 'Possible code';
    ctipText(suggestion,canSuggest ? title+' · '+state.suggestion.split('').join(' ') : '');
    const showTest = canSuggest && advice.probe && remaining > 1;
    probe.hidden = probe.disabled = explanation.hidden = !showTest;
    ctipText(probe,showTest ? 'Clue only · '+advice.probe.split('').join(' ') : '');
    ctipText(explanation,!showTest ? '' : 'The clue uses a try and cannot open this chest. '+
      (remaining === 2 ? 'Including the final guess, it covers '+advice.test+' of '+total+' codes versus '+advice.direct+' for '+state.suggestion+'.'
       : 'It tests three other digits. Keep the green positions for the answer.'));
    feedbackButtons.forEach((button,i) => {
      const colour = state.feedback[i];button.dataset.feedback = colour || 'unset';
      ctipText(button,(input.value[i] || position[i])+' · '+(names[colour] || 'Set colour'));
      button.setAttribute('aria-label',position[i]+' '+(input.value[i] || '')+' · '+(names[colour] || 'not set')+'. Tap to change.');
      button.disabled = finished;
    });
    input.disabled = finished;
    check.disabled = finished || mismatch || (board !== null && gap <= 0) || !/^[1-9]{3}$/.test(input.value) ||
      new Set(input.value).size !== 3 || state.feedback.some(x => !x);
    check.hidden = Boolean(finished);
    ctipText(check,board && gap <= 0 ? 'Awaiting result' : 'Check result');
    undo.disabled = !rows.length;
    reread.hidden = state.chestManual || mismatch || gap !== 1;
    ctipText(manual,state.chestManual ? 'Read game again' : 'Manual mode');
    manual.setAttribute('aria-pressed',String(state.chestManual));
    history.replaceChildren(...rows.map(row => ctipEl('li',{},row.guess.split('').map((digit,i) =>
      ctipEl('span',{class:'ctip-chip','data-feedback':row.feedback[i],title:names[row.feedback[i]]},digit+' '+names[row.feedback[i]][0])))));
  }
  function update(recorded = '',onlyChange = false) {
    const visible = state.chestManual ? null : ctipReadChestBoard();
    // A previous reply supplies missing results. It is not a live counter:
    // if no board can be read, the next result can still be entered by hand.
    const report = !state.chestManual && state.chestReport?.used >= state.chestHistory.length
      ? state.chestReport : null;
    if (visible?.used === 0 && state.chestHistory.length && !report) state.chestConflict = true;
    // The visible counter takes precedence once it is rendered. Ignore a
    // transient old counter immediately after a confirmed reply.
    let current = visible;
    if (report && (recorded || visible?.used === report.used || (!visible && report.used > state.chestHistory.length))) {
      current = report;
    }
    if (!visible && current?.used === state.chestHistory.length) current = null;
    const key = JSON.stringify([current,state.chestManual,state.chestConflict,state.chestHistory.length]);
    if (onlyChange && key === signature && !recorded) return;
    signature = key;board = current;
    if (recorded) {
      clearDraft();ctipText(message,'Recorded '+recorded+' from Torn. Check the colours below.');
    }
    if (!edited && !state.chestConflict && board && board.used === state.chestHistory.length+1 && board.guess) {
      // Freeze this reading while the player moves the dials for their next
      // guess. A fresh reply can replace the draft. Hand edits always win.
      if (filledAt !== board.used || board === report || (input.value === board.guess && board.feedback && state.feedback.some(x => !x))) {
        setDraft(board.guess,board.feedback);copiedAt = null;filledAt = board.used;
        ctipText(message,'Check these digits and colours against Torn before saving.');
      }
    } else if (!edited && input.value && copiedAt === null && filledAt !== board?.used) {
      clearDraft();ctipText(message,'');
    }
    refresh();
  }
  input.addEventListener('input',() => {
    edited = true;
    const digits = input.value.replace(/[^1-9]/g,'').slice(0,3);
    const keep = state.feedback.slice(), old = previous;
    setDraft(digits);
    state.feedback = state.feedback.map((value,i) => digits[i] && digits[i] === old[i] ? keep[i] : value);
    ctipText(message,new Set(digits).size !== digits.length ? 'Use three different digits.' : '');refresh();
  });
  input.addEventListener('keydown',event => {if (event.key === 'Enter' && !check.disabled) {event.preventDefault();check.click();}});
  body.replaceChildren(count,sync,fixed,suggestion,probe,explanation,ctipEl('label',{for:'ctip-chest-input'},'Digits tried in Torn'),input,
    feedbackBox,ctipEl('p',{class:'ctip-muted'},'Tap a colour to change it. Red is absent, amber is misplaced and green is correct.'),
    message,ctipEl('div',{class:'ctip-row'},check,manual),reread,ctipEl('div',{class:'ctip-row'},undo,reset),history);
  state.chestPanelRefresh = recorded => update(recorded,true);
  update();
}
function ctipGuidePanel(body) {
  body.append(ctipEl('p',{class:'ctip-muted'},'Links retained from your supplied script. Map availability and guide accuracy have not been rechecked.'));
  const select = ctipEl('select',{'aria-label':'Snow globe and map'});
  CT_GUIDES.forEach((g,index) => select.append(ctipEl('option',{value:index},g.globe+' — '+g.map)));
  select.value = String(ctipState.prefs.guide);
  const info = ctipEl('div');
  const render = () => {
    const g = CT_GUIDES[Number(select.value)];ctipState.prefs.guide = Number(select.value);ctipSavePrefs();info.replaceChildren();
    if (g.note) info.append(ctipEl('p',{class:'ctip-notice'},g.note));
    const links = ctipEl('div',{class:'ctip-guides'});
    g.guides.forEach(guide => links.append(ctipEl('a',{href:guide.url,target:'_blank',rel:'noopener noreferrer',class:'ctip-link'},guide.name)));
    if (!g.guides.length) links.append(ctipEl('p',{},'No guide was supplied for this globe.'));
    info.append(links);
    if (g.id) info.append(ctipEl('a',{href:'/christmas_town.php?q=joinToMapHUD&mapID='+encodeURIComponent(g.id),class:'ctip-link'},'Go to map'));
  };
  select.addEventListener('change',render);body.append(select,info);render();
}
// The table is a running total. Never use the per-tab preferences cache as its
// source of truth. Old v4 exports and the original numeric counts still load.
const CT_FIND_KEY = CT_PREFIX+'finds';
const ctipLedger = {
  base:ctipState.finds, ops:[], db:null, opening:false, busy:false, sync:false,
  local:false, backup:false, checked:false, last:'', request:undefined
};
function ctipDecodeFinds(raw) {
  try {
    if (typeof raw !== 'string' || raw.length>2000000) return null;
    const parsed = JSON.parse(raw);
    return parsed?.items && typeof parsed.items==='object' && !Array.isArray(parsed.items) ? ctipFinds(parsed) : null;
  } catch (_) { return null; }
}
function ctipFindTime(finds) {
  const ms = Date.parse(finds?.updatedAt);
  return Number.isFinite(ms) && ms>0 && ms<8640000000000000-100000 ? ms : 0;
}
function ctipNewerFinds(a,b) {
  if (!b) return a;
  if (!a || ctipFindTime(b)>ctipFindTime(a)) return b;
  return a;
}
function ctipAddToFinds(finds,op) {
  if (op.replace) finds.items = ctipFinds(op.replace).items;
  for (const {id,quantity,name} of op.awards || []) {
    const named = ctipNameKey(name);
    const knownID = named && named===id && Object.keys(finds.items).find(key =>
      !key.startsWith('name:') && ctipNameKey(finds.items[key].name)===named);
    const key = knownID || id;
    const item = finds.items[key] || {count:0,name:''};
    const merge = named && key!==named && finds.items[named];
    const total = item.count+quantity+(merge?.count || 0);
    if (total>1000000000) continue;
    if (merge) delete finds.items[named];
    item.count = total;
    if (name) item.name = name;
    if (item.count) finds.items[key] = item;
  }
  finds.updatedAt = new Date(Math.max(Date.now(),ctipFindTime(finds)+1)).toISOString();
}
function ctipFindStatus() {
  const s = ctipLedger;
  if (s.ops.length || (s.busy && s.checked)) return 'Saving finds…';
  if (s.opening || s.busy) return 'Checking saved finds…';
  if (s.local && s.backup) return 'Saved in this browser · Both copies checked';
  if (s.local) return 'Saved in this browser · Site storage checked';
  if (s.backup) return 'Saved in this browser · Database checked';
  if (s.checked) return 'Session only · Export a backup before closing this tab.';
  return 'Ready · Waiting for a confirmed pickup';
}
function ctipPaintFinds(table=false) {
  if (ctipState.stopped) return;
  const count = Object.values(ctipState.finds.items).reduce((sum,item) => sum+item.count,0);
  const button = ctipState.root?.querySelector('[data-action="finds"]');
  if (button) {
    const label = 'Finds'+(count?' ('+count+')':'');
    button.setAttribute('aria-label',label);button.setAttribute('title',label);
    const badge = button.querySelector('[data-find-count]');
    if (badge) {badge.hidden = !count;ctipText(badge,count>99?'99+':count);}
  }
  const panel = ctipState.panel;
  if (panel?.dataset.kind==='finds') {
    const body = panel.querySelector('.ctip-body');
    if (table && body) ctipFindsPanel(body);
    ctipText(panel.querySelector('[data-find-status]'),ctipFindStatus());
  }
  ctipUpdateStatus();
}
// Each transaction reads both copies before applying *deltas*, not the
// stale total from when the tab opened. Equal snapshots are never added.
function ctipFlushFinds(store=null,raw=null) {
  const s = ctipLedger;
  let local = null, readable = false;
  try { local = localStorage.getItem(CT_FIND_KEY);readable = true; } catch (_) {}
  const prior = ctipNewerFinds(ctipNewerFinds(s.base,ctipDecodeFinds(local)),ctipDecodeFinds(raw));
  const next = ctipFinds(prior);
  for (const op of s.ops) ctipAddToFinds(next,op);
  const changed = JSON.stringify(ctipState.finds.items)!==JSON.stringify(next.items);
  s.base = next;s.ops.length = 0;ctipState.finds = ctipFinds(next);
  const json = JSON.stringify(next);
  s.checked = !!next.updatedAt || Object.keys(next.items).length>0;
  s.local = false;s.backup = false;
  if (s.checked && readable) {
    try {
      if (local!==json) localStorage.setItem(CT_FIND_KEY,json);
      s.local = localStorage.getItem(CT_FIND_KEY)===json;
    } catch (_) {}
  }
  if (changed) ctipPaintFinds(true);
  if (store && s.checked) {
    if (raw!==json) store.put(json,CT_FIND_KEY);
    return json;
  }
  return null;
}
function ctipSyncFinds() {
  const s = ctipLedger;
  if (s.opening || s.busy) { s.sync = true;return; }
  s.sync = false;
  if (!s.db) { ctipFlushFinds();ctipPaintFinds();return; }
  let tx, timer, verified = false, done = false;
  s.busy = true;
  const finish = ok => {
    if (done) return;
    done = true;clearTimeout(timer);s.busy = false;
    s.backup = ok && verified;
    if (!ok) {
      try {s.db?.close();} catch (_) {}
      s.db = null;
      ctipFlushFinds();
    }
    if (!ctipState.stopped && (s.sync || s.ops.length)) ctipSyncFinds();
    else ctipPaintFinds();
  };
  try {
    tx = s.db.transaction('totals','readwrite');
    tx.onabort = tx.onerror = () => finish(false);
    tx.oncomplete = () => finish(true);
    timer = setTimeout(() => {try {tx.abort();} catch (_) {} finish(false);},3000);
    const store = tx.objectStore('totals');
    const read = store.get(CT_FIND_KEY);
    read.onsuccess = () => {
      if (done) return;
      try {
        const expected = ctipFlushFinds(store,read.result);
        if (expected===null) return;
        const check = store.get(CT_FIND_KEY);
        check.onsuccess = () => {verified = check.result===expected;};
      } catch (_) {try {tx.abort();} catch (_) {} finish(false);}
    };
  } catch (_) {finish(false);}
}
function ctipOpenFinds() {
  const s = ctipLedger;
  if (s.opening || s.busy || s.db) {ctipSyncFinds();return;}
  let request,timer;
  const ready = db => {
    if (!s.opening || s.request!==request || ctipState.stopped) {db?.close();return;}
    clearTimeout(timer);s.opening = false;s.db = db;
    if (db) db.onversionchange = () => {db.close();if (s.db===db) s.db = null;};
    ctipSyncFinds();
  };
  s.opening = true;s.request = undefined;
  try {
    if (!window.indexedDB) {ready(null);return;}
    s.request = request = window.indexedDB.open('ctip-v4-finds',1);
    timer = setTimeout(() => ready(null),3000);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('totals')) db.createObjectStore('totals');
    };
    request.onblocked = request.onerror = () => ready(null);
    request.onsuccess = () => ready(request.result);
  } catch (_) {ready(null);}
}
function ctipQueueFinds(op) {
  ctipLedger.ops.push(op);
  ctipState.finds = ctipFinds(ctipState.finds);
  ctipAddToFinds(ctipState.finds,op);
  ctipSyncFinds();
  ctipPaintFinds(true);
}
function ctipReplaceFinds(next) {
  ctipLedger.last = '';
  ctipState.seenAwards = [];
  for (const row of ctipVisibleAwards.values()) row.baseline = true;
  ctipQueueFinds({replace:ctipFinds(next)});
}
function ctipFindsStorage(event) {
  if (event.key===CT_FIND_KEY && event.newValue && !ctipState.stopped) ctipSyncFinds();
}
function ctipLeaveFinds() {
  // A tab may be suspended before its pending database read completes.
  // Only flush synchronously when the last full read established that
  // local storage has our baseline. Otherwise keep the database read and
  // pending changes together so a stale tab cannot erase earlier finds.
  const s = ctipLedger;
  if (!s.ops.length || s.opening || !s.local) return;
  try {
    if (localStorage.getItem(CT_FIND_KEY)===JSON.stringify(s.base)) {
      ctipFlushFinds();
      if (s.busy) s.sync = true;
    }
  } catch (_) {}
}

function ctipFindDiagnostic() {
  const stats = ctipState.network?.stats;
  return 'Map replies '+(stats?.mapReplies || 0)+' · Game replies '+(stats?.gameReplies || 0)+
    ' · Pickup check '+(ctipAwardsArmed?'active':'waiting for play');
}
function ctipFindsPanel(body) {
  const showChecks = Boolean(body.querySelector?.('details[open]'));
  body.replaceChildren(ctipEl('strong',{role:'status','data-find-status':true},ctipFindStatus()),
    ctipEl('p',{class:'ctip-muted'},ctipLedger.last || 'Waiting for a confirmed pickup.'),
    ctipEl('p',{class:'ctip-muted'},'Prices are cached estimates.'));
  const entries = Object.entries(ctipState.finds.items).map(([id,item]) => {
    const metadata = ctipState.prices[id];return {id,name:item.name || metadata?.name || 'Item '+id,count:item.count,value:metadata?.value};
  }).sort((a,b) => ((b.value ?? -1)*b.count)-((a.value ?? -1)*a.count) || a.name.localeCompare(b.name));
  let total = 0,pricedCount = 0,count = 0;
  const table = ctipEl('table',{},ctipEl('thead',{},ctipEl('tr',{},['Item','Qty','Each','Total'].map(text => ctipEl('th',{scope:'col'},text)))));
  const tbody = ctipEl('tbody');
  for (const item of entries) {
    count += item.count;const priced = Number.isFinite(item.value);
    if (priced) {total += item.value*item.count;pricedCount += item.count;}
    tbody.append(ctipEl('tr',{},ctipEl('td',{},item.name),ctipEl('td',{},item.count),ctipEl('td',{},priced?'$'+item.value.toLocaleString('en-GB'):'Unknown'),ctipEl('td',{},priced?'$'+(item.count*item.value).toLocaleString('en-GB'):'Unknown')));
  }
  table.append(tbody);
  if (entries.length) body.append(ctipEl('div',{class:'ctip-table-wrap'},table),ctipEl('p',{},count+' items · '+pricedCount+' with cached prices'),ctipEl('p',{},'Known-price subtotal: $'+total.toLocaleString('en-GB')));
  else body.append(ctipEl('p',{},'No items recorded yet.'));
  body.append(ctipEl('details',{open:showChecks},ctipEl('summary',{},'Pickup details'),
    ctipEl('p',{class:'ctip-muted','data-find-diagnostic':true},ctipFindDiagnostic())));
  const msg = ctipEl('p',{role:'status'});
  const name = ctipEl('input',{type:'text',placeholder:'Item name',maxlength:120,'aria-label':'Missed item name',autocomplete:'off'});
  const qty = ctipEl('input',{type:'number',min:1,max:1000000,step:1,value:1,inputmode:'numeric','aria-label':'Quantity'});
  const manual = ctipEl('div',{hidden:true},ctipEl('p',{class:'ctip-muted'},'Only add items missing from the table. This changes your local record.'),name,
    ctipEl('label',{},'Quantity',qty),ctipButton('Add to finds',() => {
      const label = name.value.trim().replace(/\s+/g,' '), key = ctipNameKey(label);
      if (!key || !/^[1-9]\d{0,6}$/.test(qty.value) || +qty.value>1000000) {
        ctipText(msg,'Enter an item name and a positive whole quantity up to 1,000,000.');return;
      }
      const id = Object.keys(ctipState.prices).find(k => ctipNameKey(ctipState.prices[k].name)===key) || key;
      ctipLedger.last = 'Added by hand · '+label+' × '+qty.value;
      ctipQueueFinds({awards:[{id,name:label,quantity:+qty.value}]});
    },{class:'ctip-primary'}));
  body.append(ctipButton('Add missed find',() => {manual.hidden = !manual.hidden;if (!manual.hidden) name.focus();}),manual);
  const resetBox = ctipEl('div',{hidden:true},ctipEl('p',{class:'ctip-notice'},'Clear this browser’s recorded finds? Export a backup first if you need them.'));
  resetBox.append(ctipButton('Clear finds',() => {ctipReplaceFinds({items:{}});}),ctipButton('Keep finds',() => {resetBox.hidden = true;}));
  body.append(ctipEl('div',{class:'ctip-row'},ctipButton('Export backup',ctipExport),ctipButton('Recheck storage',ctipOpenFinds),ctipButton('Reset finds',() => {resetBox.hidden = false;})),resetBox,msg);
}
function ctipSettingsPanel(body) {
  body.replaceChildren(ctipEl('p',{class:'ctip-muted'},'🗃️ Chest · 🪢 Hangman · 🔤 Word Fixer · 📖 Guides · 🏞️ Larger map · 📦 Finds · ⚙️ Settings. Changes apply immediately.'));
  for (const [key,label,colour] of CT_SETTING_DEFS) {
    const input = ctipEl('input',{type:'checkbox','aria-label':label});input.checked = ctipState.prefs[key];
    const labelID = 'ctip-pref-'+key;
    input.id = labelID;
    const row = ctipEl('div',{class:'ctip-setting'},input,ctipEl('label',{for:labelID},label));
    if (colour && key!=='highlight_santa' && key!=='highlight_npc') {
      const picker = ctipEl('input',{type:'color',value:ctipState.prefs.colours[key],'aria-label':label+' colour'});
      picker.addEventListener('input',() => {ctipState.prefs.colours[key] = picker.value;ctipSavePrefs();ctipApplyPrefs();});row.append(picker);
    }
    input.addEventListener('change',() => {
      ctipState.prefs[key] = input.checked;ctipSavePrefs();ctipApplyPrefs();
      if (key === 'expanded' || key === 'extraMask' || key === 'frame') ctipText(mapCheck,ctipMapCheck());
      if ((key === 'sound' || key === 'npcSound') && input.checked) ctipEnableAudio();
    });body.append(row);
    if (key==='chestPulse') {
      body.append(ctipEl('p',{class:'ctip-muted','data-key-status':true},ctipKeyStatus()));
    }
    if (key==='gingerMouse') {
      body.append(ctipEl('p',{class:'ctip-muted'},'Leave mirroring off unless the page stays still but the basket ignores your finger. It mirrors each drag as a mouse move inside Gingerbread only.'));
    }
    if (key==='npcSound') {
      const range = ctipEl('select',{'aria-label':'NPC alert range'});
      for (const n of [3,5,7,0]) range.append(ctipEl('option',{value:n},n?n+' squares in each direction':'All visible NPCs'));
      range.value = String(ctipState.prefs.npcRange);
      range.addEventListener('change',() => {
        ctipState.prefs.npcRange = Number(range.value);ctipSavePrefs();ctipScanNpcs();
      });
      body.append(ctipEl('label',{},'NPC alert range',range),
        ctipEl('p',{class:'ctip-muted'},'🔴 Avoid · 🟢 Approach · 🟠 Caution. Santa stays green after a visit. The colour identifies him even when no gift is available.'),
        ctipEl('p',{class:'ctip-muted'},'Map markers seen at last check · '+ctipNpcs.observed+' NPCs · '+ctipNpcs.nearby.length+' alert'+(ctipNpcs.nearby.length===1?'':'s')));
    }
  }
  const mapCheck = ctipEl('p',{class:'ctip-muted',role:'status','data-map-check':true},ctipMapCheck());
  body.append(ctipEl('p',{class:'ctip-muted'},'If a circle remains on the larger map, turn on Extra mask removal. Leave Mask the expanded map edges off for a clear view.'),mapCheck,
    ctipButton('Check map layers',() => ctipText(mapCheck,ctipMapCheck())));
  const soundStatus = ctipEl('p',{class:'ctip-muted',role:'status'});
  body.append(ctipButton('Test / enable sound',() => {ctipEnableAudio().then(ok => ctipText(soundStatus,ok?'Sound ready for this page session.':'Audio was blocked. Tap again after returning to this tab.'));}),soundStatus);
  const words = ctipEl('textarea',{rows:3,'aria-label':'Extra Christmas words, one per line'});words.value = ctipState.prefs.customWords.join('\n');
  body.append(ctipEl('h4',{},'Add missing words'),ctipEl('p',{class:'ctip-muted'},'One word or phrase per line. Suggestions are limited to this dictionary.'),words,ctipButton('Save extra words',() => {
    ctipState.prefs = ctipPrefs({...ctipState.prefs,customWords:words.value.split(/\r?\n/).map(x => x.trim()).filter(Boolean)});
    ctipSavePrefs();ctipText(soundStatus,ctipState.prefs.customWords.length+' extra words saved.');ctipRefreshWordGame();
  }));
  const file = ctipEl('input',{type:'file',accept:'.json,application/json','aria-label':'Import helper backup or item-price JSON'});
  const importStatus = ctipEl('p',{role:'status'});
  const pending = ctipEl('div');
  file.addEventListener('change',async () => {
    pending.replaceChildren();const selected = file.files?.[0];if (!selected) return;
    try {
      if (selected.size > 2000000) throw new Error('Choose a JSON file smaller than 2 MB.');
      const data = JSON.parse(await selected.text());
      if (data.format === 'ct-helper-ipad' && data.version === 1 && data.finds?.items && data.preferences) {
        const finds = ctipFinds(data.finds);const prefs = ctipPrefs(data.preferences);
        ctipText(importStatus,'Backup contains '+Object.keys(finds.items).length+' item types. Import replaces this browser’s helper settings and finds.');
        pending.append(ctipButton('Replace from backup',() => {
          ctipReplaceFinds(finds);ctipState.prefs = prefs;ctipLoadPrices(data.prices || {});
          ctipSavePrefs();ctipWrite(CT_PREFIX+'prices',{items:ctipState.prices});
          ctipApplyPrefs();ctipSettingsPanel(body);
        }),ctipButton('Cancel import',() => {pending.replaceChildren();ctipText(importStatus,'Import cancelled.');}));
      } else if (data.items && (Array.isArray(data.items) || typeof data.items === 'object')) {
        const old = ctipState.prices;ctipLoadPrices(data);const parsed = ctipState.prices;ctipState.prices = old;
        if (!Object.keys(parsed).length) throw new Error('No valid item prices were found.');
        ctipText(importStatus,Object.keys(parsed).length+' cached prices ready to import.');
        pending.append(ctipButton('Import these prices',() => {ctipState.prices = parsed;ctipWrite(CT_PREFIX+'prices',{items:parsed});pending.replaceChildren();ctipText(importStatus,'Prices imported. Values are labelled as cached.');}));
      } else throw new Error('This is not a recognised helper backup or item-price file.');
    } catch (error) {ctipText(importStatus,'Import failed: '+error.message);}
  });
  body.append(ctipEl('h4',{},'Backup and transfer'),ctipButton('Export settings and finds',ctipExport),ctipEl('p',{class:'ctip-muted'},'You can import the JSON backup into another browser. Chest history is kept locally but is not transferred.'),file,importStatus,pending);
  const stats = ctipState.network?.stats;
  body.append(ctipEl('p',{class:'ctip-muted'},'Nearby list · '+(ctipState.nearbySource || 'no map')+' · '+ctipState.nearby.length+' items · Map replies '+(stats?.mapReplies || 0)+' · Game replies '+(stats?.gameReplies || 0)+' · Skipped '+(stats?.skipped || 0)));
  body.append(ctipEl('h4',{},'Status'),ctipEl('p',{class:'ctip-muted','data-map-status':true},ctipState.lastStatus),ctipEl('p',{class:'ctip-muted'},'Version '+CT_VERSION+' · fetch hook '+(stats?.fetchInstalled?'ready':'unavailable')+' · XHR hook '+(stats?.xhrInstalled?'ready':'unavailable')+' · responses seen '+(stats?.observed || 0)),ctipEl('p',{class:'ctip-muted'},ctipState.lastDiagnostic || 'No observer errors recorded.'),ctipButton('Reset panel position',() => {
    if (!ctipState.panel) return;
    ctipState.panel.style.left = Math.max(10,innerWidth-402)+'px';ctipState.panel.style.top = '12px';ctipClampPanel();
  }));
}
function ctipExport() {
  const data = {format:'ct-helper-ipad',version:1,scriptVersion:CT_VERSION,exportedAt:new Date().toISOString(),preferences:ctipState.prefs,finds:ctipState.finds,prices:{items:ctipState.prices}};
  const blob = new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const url = URL.createObjectURL(blob);
  const link = ctipEl('a',{href:url,download:'Christmas_Town_Helper_Backup.json'});document.body.append(link);link.click();link.remove();setTimeout(() => URL.revokeObjectURL(url),30000);
}
async function ctipEnableAudio(playTest=true) {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return false;
    if (!ctipState.audio || ctipState.audio.state === 'closed') ctipState.audio = new AudioContext();
    await ctipState.audio.resume();ctipState.audioReady = ctipState.audio.state === 'running';
    if (playTest && ctipState.audioReady) ctipBeep();return ctipState.audioReady;
  } catch (_) {ctipState.audioReady = false;return false;}
}
function ctipBeep(frequency=880) {
  if (!ctipActive() || !ctipState.audioReady || ctipState.audio?.state !== 'running') return;
  try {
    const context = ctipState.audio,oscillator = context.createOscillator(),gain = context.createGain(),t = context.currentTime;
    oscillator.type = 'sine';oscillator.frequency.setValueAtTime(frequency,t);gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(.06,t+.012);gain.gain.exponentialRampToValueAtTime(.001,t+.13);
    oscillator.connect(gain);gain.connect(context.destination);oscillator.start(t);oscillator.stop(t+.15);oscillator.onended = () => {oscillator.disconnect();gain.disconnect();};
  } catch (_) {}
}
function ctipMaybeAlert(items) {
  const nowSet = new Set(items.filter(x => x.key && ctipState.prefs[x.key]).map(x => x.key+':'+x.x+','+x.y));
  const isNew = [...nowSet].some(key => !ctipState.oldNearby.has(key));ctipState.oldNearby = nowSet;
  if (isNew && ctipState.prefs.sound && Date.now()-ctipState.lastAlert >= 60000 && ctipState.audioReady) {ctipBeep();ctipState.lastAlert = Date.now();}
}
// Look for confirmations, never inventory changes or nearby map icons.
function ctipPickupMessage(message) {
  if (typeof message!=='string' || message.length>1500) return false;
  const text = message.replace(/<[^>]*>|&nbsp;/gi,' ').replace(/\s+/g,' ').trim();
  return /\byou(?:['’]ve| have| just| successfully| also)* (?:find|found|pick(?:ed)? up|received?|won|win|collect(?:ed)?|obtain(?:ed)?|were awarded)\b/i.test(text)
    && !/\b(?:if|when|unless|nothing|no more|not|couldn['’]t|unable|failed|already)\b/i.test(text);
}
// A compact status message can contain only the item name. Accept a
// complete pickup sentence, never a substring of a chat or activity log.
function ctipNamedPickup(value) {
  if (!ctipPickupMessage(value)) return null;
  const text = value.replace(/<[^>]*>|&nbsp;/gi,' ').replace(/\s+/g,' ').trim();
  const hit = text.match(/^(?:congratulations[!,]\s*)?you(?:['’]ve| have| just| successfully| also)* (?:find|found|pick(?:ed)? up|received?|won|win|collect(?:ed)?|obtain(?:ed)?|were awarded)\s*:?\s+(?:(?:an?|some)\s+)?(?:(?:(\d+)\s*[×x]|[×x]\s*(\d+))\s+)?(.+?)(?: in (?:Christmas Town|the present|the gift|the chest))?[.!]*$/i);
  if (!hit) return null;
  const name = hit[3].trim();
  if (name.length>100 || !/^[A-Z0-9][A-Za-z0-9&'’+/ -]*$/.test(name) ||
      /\b(?:gifts?|presents?|chests?|keys?|coupons?|tickets?|tokens?|ornaments?|snow ?globes?|points?|dollars?|cash|money|energy|items?|nothing|prizes?|map|door|stairs?|path|room|road|way|entrance|exit|clue|sign|letter|note|Santa Claus)\b/i.test(name) ||
      !name.split(/\s+/).every(word => /^(?:[A-Z0-9&+]|of$|the$|and$|in$|on$|a$|to$|-$)/.test(word))) return null;
  const key = ctipNameKey(name);
  const id = Object.keys(ctipState.prices).find(k => ctipNameKey(ctipState.prices[k].name)===key) || key;
  const quantity = Number(hit[1] || hit[2] || 1);
  return id && quantity>=1 && quantity<=1000000 ? {id,quantity,name} : null;
}
function ctipItemID(value) {
  return ['string','number'].includes(typeof value) && /^[1-9]\d{0,8}$/.test(String(value)) ? String(value) : '';
}
function ctipItemImageID(value) {
  if (typeof value!=='string' || value.length>3000) return '';
  try {
    const url = new URL(value,location.href);
    if (!/^https?:$/.test(url.protocol) || !/(^|\.)torn\.com$/i.test(url.hostname)) return '';
    return ctipItemID(url.pathname.match(/\/items\/(\d{1,9})(?:\/|\.(?:gif|webp|png|jpe?g)$|$)/i)?.[1]);
  } catch (_) { return ''; }
}
function ctipPrize(item,confirmed=false) {
  if (!item || typeof item!=='object' || Array.isArray(item)) return null;
  const category = String(item.category ?? '').trim().toLowerCase();
  const tornItem = /^torn[_ -]?items?$/.test(category);
  if (category && !tornItem && !/^items?$/.test(category) && !(confirmed && /^(?:gifts?|presents?)$/.test(category))) return null;
  const src = item.image?.url || item.image?.src || item.image || item.url;
  let id = ctipItemImageID(src) || ctipItemID(item.itemId ?? item.itemID ?? item.item_id) ||
    ((tornItem || /^items?$/.test(category) || confirmed && !src && !category) && (ctipItemID(item.type) || ctipItemID(item.id)));
  const raw = item.quantity ?? item.amount ?? item.count ?? item.qty ?? 1;
  if (!['number','string'].includes(typeof raw) || !/^\d+$/.test(String(raw)) || +raw<1 || +raw>1000000) return null;
  const label = item.name || item.itemName || item.image?.alt || item.title;
  const name = typeof label==='string'?label.replace(/\s+/g,' ').trim().slice(0,120):'';
  if (!id && (tornItem || confirmed && !src && !category) && !item.type && !item.id && !item.itemId &&
      !/^(?:mystery gift|present|gift|key|item|chest)$|\b(?:coupons?|tickets?|ornaments?|snow globes?|tokens?)\b/i.test(name)) {
    id = ctipNameKey(name);
  }
  return id ? {id,quantity:+raw,name} : null;
}
function ctipCombinePrizes(groups) {
  const all = new Map(), known = new Map();
  for (const row of groups.flat()) {
    if (row?.name && !row.id.startsWith('name:')) known.set(ctipNameKey(row.name),row.id);
  }
  for (const group of groups) {
    const sums = new Map();
    for (const prize of group) {
      if (!prize) continue;
      if (known.has(prize.id)) prize.id = known.get(prize.id);
      const prev = sums.get(prize.id);
      sums.set(prize.id,{...prize,name:prize.name || prev?.name || '',quantity:prize.quantity+(prev?.quantity || 0)});
    }
    // Repeated rows in one list are separate. A trigger and a prize list
    // describing the same pickup are alternate views of the same award.
    for (const [id,row] of sums) {
      const old = all.get(id);
      all.set(id,{id,name:row.name || old?.name || '',quantity:Math.max(row.quantity,old?.quantity || 0)});
    }
  }
  return [...all.values()];
}
function ctipAcceptAwards(rows,source,visible=null) {
  if (!rows.length) return;
  const now = Date.now(), delta = [];
  const recent = ctipState.seenAwards.filter(row => now-row.time<5000);
  for (const row of rows) {
    // The game can render one prize card, then fill in its quantity later.
    // Keep one running maximum across that display and its matching reply.
    let record = visible && (ctipVisibleAwards.get(row.id) || ctipVisibleAwards.get(ctipNameKey(row.name)));
    if (!record) {
      let match = recent.findIndex(other => other.source!==source &&
        (other.id===row.id || other.id===ctipNameKey(row.name) || row.id===ctipNameKey(other.name)));
      // Some replies supply only a number and the matching display only
      // a name. Pair these only for a single fresh, unambiguous pickup.
      if (match<0 && rows.length===1 && recent.length===1) {
        const other = recent[0];
        if (other.source!==source && now-other.time<1500 &&
            ((!other.name && row.id.startsWith('name:')) || (!row.name && other.id.startsWith('name:')))) match = 0;
      }
      if (match>=0) record = recent.splice(match,1)[0];
      else {
        record = {id:row.id,name:row.name,quantity:0,time:now,source};
        recent.push(record);
      }
    }
    if (visible) visible.set(row.id,record);
    if (record.baseline) continue;
    const quantity = Math.max(0,row.quantity-record.quantity);
    const improve = (!record.name && row.name) || (record.id.startsWith('name:') && !row.id.startsWith('name:'));
    if (record.id.startsWith('name:')) record.id = row.id;
    record.quantity += quantity;
    record.name ||= row.name;
    if (quantity || improve) delta.push({id:record.id,name:record.name,quantity});
  }
  ctipState.seenAwards = recent.slice(-80);
  if (!delta.length) return;
  if (delta.some(row => row.quantity)) ctipLedger.last = (source==='screen'?'On screen':'Game reply')+' · '+delta.filter(row => row.quantity).map(row =>
    (row.name || ctipState.prices[row.id]?.name || 'Item '+row.id)+' × '+row.quantity).join(', ');
  ctipQueueFinds({awards:delta});
}
function ctipRecordPrizes(payload,action) {
  // Opening or reloading the map can replay a previous pickup.
  if (!['move','miniGameAction','openChest'].includes(action)) return;
  const layers = [payload,payload?.data].filter(x => x && typeof x==='object' && !Array.isArray(x));
  if (layers.some(x => x.error || x.success===false || /^(?:error|fail(?:ed|ure)?|denied)$/i.test(x.status))) return;
  if (action==='openChest' && !layers.some(x => x.success===true || x.status==='success')) return;
  const groups = [];
  const prizes = list => {if (Array.isArray(list)) groups.push(list.map(p => ctipPrize(p)));};
  for (const layer of layers) {
    prizes(layer.prizes);
    if (action==='miniGameAction') prizes(layer.progress?.prizes);
    if (action!=='move') continue;
    const map = layer.mapData;
    prizes(map?.cellEvent?.prizes);
    const trigger = map?.trigger;
    if (!trigger || ![trigger.message,trigger.text].some(ctipPickupMessage)) continue;
    prizes(trigger.prizes);
    const named = ctipNamedPickup(trigger.message) || ctipNamedPickup(trigger.text);
    const details = [trigger.item,...(Array.isArray(trigger.items)?trigger.items:[])].filter(Boolean);
    const getItem = item => {
      const row = ctipPrize(item,true);
      if (row && named && details.length===1) {
        row.name ||= named.name;
        if (item.quantity==null && item.amount==null && item.count==null && item.qty==null) row.quantity = named.quantity;
      }
      return row;
    };
    if (trigger.item) groups.push([getItem(trigger.item)]);
    if (Array.isArray(trigger.items)) groups.push(trigger.items.map(getItem));
    if (named && !details.length && !groups.some(group => group.some(Boolean))) groups.push([named]);
  }
  ctipAcceptAwards(ctipCombinePrizes(groups),'reply');
}
const CT_AWARD_NODES = [
  '.status-area-container .paragraph','.status-area-container .text-container','.status-area-container .chest-dialog',
  '.status-area-container [role="status"]','.status-area-container [class*="message" i]',
  '.status-area-container [class*="santaMessageWrapper"]','[class*="score-board"] [class*="prizesRow"] [class*="prize___"]',
  '.chest-dialog [class*="prize___"]'
].join(',');
function ctipScreenPrizes(doc=document) {
  const root = doc.querySelector('#christmastownroot, #ct-wrap, .ct-wrap');
  if (!root) return [];
  const messages = [], cards = [], seen = new Set();
  for (const node of root.querySelectorAll(CT_AWARD_NODES)) {
    if (node.closest('[hidden],[aria-hidden="true"],#ctip-root,#ctip-panel,.items-layer,[class*="chat" i],[class*="inventory" i]') ||
        (node.getClientRects && !node.getClientRects().length)) continue;
    const style = doc.defaultView?.getComputedStyle(node);
    if (style?.visibility==='hidden' || style?.opacity==='0' || style?.display==='none') continue;
    const card = node.matches('[class*="prize___"]');
    const text = node.innerText || node.textContent || '';
    if (!card && !ctipPickupMessage(text)) continue;
    const named = card ? null : ctipNamedPickup(text);
    const icons = [...node.querySelectorAll('img,[data-item-id],[data-item-name]')];
    if (!icons.length && node.matches('.paragraph')) {
      const siblings = node.closest('.status-area-container')?.querySelectorAll('img[src*="/items/"]') || [];
      if (siblings.length===1 && !siblings[0].closest('[class*="prize___"]')) icons.push(siblings[0]);
    }
    if (node.hasAttribute('data-item-id') || node.hasAttribute('data-item-name')) icons.unshift(node);
    const group = [];
    const owners = new Set(icons.map(icon => icon.closest('[data-item-id],[data-item-name]') || icon));
    const qty = (node.querySelector('[class*="quantity"]')?.textContent || '').trim();
    for (const owner of owners) {
      if (seen.has(owner) || owner.closest('[hidden],[aria-hidden="true"],.items-layer,[class*="chat" i],[class*="inventory" i]')) continue;
      if (!card && owner.closest('[class*="prize___"]')) continue;
      const img = owner.matches('img') ? owner : owner.querySelector('img');
      const quantity = owner.getAttribute('data-quantity') || (owners.size===1 &&
        (qty.match(/^(?:[x×]\s*)?(\d+)(?:\s*[x×])?$/i)?.[1] || text.match(/(?:^|\s)(?:[x×]\s*(\d+)|(\d+)\s*[x×])(?=\s|$|[.!])/i)?.slice(1).find(Boolean))) || 1;
      const row = ctipPrize({image:img?.currentSrc || img?.src,itemId:owner.getAttribute('data-item-id'),
        category:owner.hasAttribute('data-item-name')?'tornItems':'',
        name:img?.alt || img?.title || owner.getAttribute('data-item-name') || (card && (node.title || node.getAttribute('aria-label'))),quantity});
      if (!row) continue;
      if (named && owners.size===1) row.name ||= named.name;
      seen.add(owner);
      if (card) cards.push(row);else group.push(row);
    }
    if (!icons.length && named) group.push(named);
    if (group.length) messages.push(group);
  }
  return ctipCombinePrizes([...messages,cards]);
}
let ctipAwardsArmed = false, ctipVisibleAwards = new Map();
function ctipScanAwards(baseline=false) {
  if (!ctipActive() || (!baseline && !ctipAwardsArmed)) return;
  const rows = ctipScreenPrizes();
  const current = new Map();
  if (baseline) {
    for (const row of rows) current.set(row.id,{baseline:true});
  } else ctipAcceptAwards(rows,'screen',current);
  ctipVisibleAwards = current;
}
function ctipArmAwards(event) {
  if (ctipAwardsArmed || !event.isTrusted || !ctipActive() ||
      event.target?.closest?.('#ctip-root,#ctip-panel,input,textarea,[contenteditable="true"]')) return;
  if (event.type==='keydown' && !/^(?:Arrow(?:Left|Right|Up|Down)|[wasd]|Enter| )$/i.test(event.key)) return;
  if (event.type!=='keydown' && !event.target?.closest?.('#christmastownroot, #ct-wrap, .ct-wrap')) return;
  ctipScanAwards(true);ctipAwardsArmed = true;
}

function ctipOnData(event) {
  if (!ctipActive() || !event.data || typeof event.data !== 'object') return;
  if (ctipState.seen.has(event.seq)) return;
  ctipState.seen.add(event.seq);if (ctipState.seen.size > 300) ctipState.seen.delete(ctipState.seen.values().next().value);
  const {request,action,seq} = event;
  const inner = event.data.data;
  const data = inner && typeof inner === 'object' && !Array.isArray(inner) &&
    (inner.mapData || inner.progress || inner.tails || inner.tiles || inner.grid || Array.isArray(inner.positions)) ? {...event.data,...inner} : event.data;
  ctipRecordPrizes(event.data,action);
  ctipKeyReply(action,event.data,seq,event.startedAt);
  if (action === 'move' || action === 'initMap') {
    if (seq < ctipState.mapSeq) {if (seq===ctipKeys.seq) ctipScheduleRefresh();return;}
    ctipState.mapSeq = seq;
    if (action==='initMap') ctipAwardsArmed = false;
    ctipNpcMap(data.mapData,action==='initMap');
    if (seq >= ctipState.gameSeq) {ctipState.gameSeq = seq;ctipState.chestReport = null;ctipStopGame(true);}
    const map = data.mapData;
    if (map && typeof map === 'object') {
      if (Array.isArray(map.items)) {
        const nearby = [];
        for (const item of map.items) {
          const rawX = item?.position?.x,rawY = item?.position?.y;
          const coordinate = value => typeof value === 'number' || (typeof value === 'string' && value.trim() !== '');
          if (!coordinate(rawX) || !coordinate(rawY)) continue;
          const x = Number(rawX),y = Number(rawY);
          if (!Number.isFinite(x) || !Number.isFinite(y) || typeof item?.image?.url !== 'string') continue;
          const info = ctipDescribeImage(item.image.url);nearby.push({...info,x,y,chest:info.name.toLowerCase().includes('chest')});
        }
        if (nearby.length < map.items.length && document.querySelector('.items-layer .ct-item')) {
          ctipState.iconSnapshot = null;ctipState.nearbySource = '';ctipHighlight();
        } else ctipSaveNearby(nearby,'response');
      }
      if (Array.isArray(map.inventory)) {
        ctipState.spawn = 0;ctipState.speed = 0;
        for (const item of map.inventory) if (item?.category === 'ornaments' && Number.isFinite(Number(item.modifier))) {
          if (item.modifierType === 'itemSpawn') ctipState.spawn += Number(item.modifier);
          if (item.modifierType === 'speed') ctipState.speed += Number(item.modifier);
        }
      }
    }
  } else if (action === 'miniGameAction') {
    if (seq < ctipState.mapSeq) return;
    const hangmanInSameRound = ctipState.game?.type === 'gameHangman' &&
      (!request?.gameType || request.gameType === 'gameHangman') && request?.action !== 'start' &&
      seq >= ctipState.game.startSeq;
    if (seq < ctipState.gameSeq && !hangmanInSameRound) return;
    ctipState.gameSeq = Math.max(ctipState.gameSeq,seq);
    if (request?.gameType === 'gameCombinationChest') {
      const reply = inner && typeof inner === 'object' && ('check' in inner || 'attempt' in inner) ? inner : data;
      ctipObserveChest(request,reply);
    }
    ctipHandleGame(data,request,seq);
  }
  ctipScheduleRefresh();ctipUpdateStatus();
}
function ctipStopGame(finished=false) {
  if (finished && ctipState.game?.garlandRoot) ctipState.garlandDismissed = {root:ctipState.game.garlandRoot,layout:ctipState.game.layout};
  ctipState.garlandController?.abort();ctipState.garlandController = null;ctipState.garlandToken++;
  ctipState.game = null;ctipState.garlandHints = null;ctipClearGarland();ctipRenderGame();
}
function ctipHandleGame(data,request,seq) {
  const inferred = typeof data.progress?.word === 'string' ? 'gameWordFixer'
    : Array.isArray(data.progress?.words) ? 'gameHangman' : null;
  const grid = ctipGarlandReply(data);
  const reported = request?.gameType || data.gameType;
  const type = grid || /^gameGarlandAssembl(?:e|y)$/i.test(reported || '') ? 'gameGarlandAssemble'
    : reported || inferred || ctipState.game?.type;
  if (!type) return;
  if (data.finished === true || data.mistakes >= 6 || (typeof data.message === 'string' && /^congratulations/i.test(data.message))) {ctipStopGame(true);return;}
  const key = {gameWordFixer:'word_fixer',gameHangman:'hangman',gameTypocalypse:'typoGame',gameGarlandAssemble:'garland'}[type];
  if (!key || !ctipState.prefs[key]) {ctipStopGame();return;}
  if (request?.action === 'start' || ctipState.game?.type !== type) {
    ctipStopGame();ctipState.game = {type,startSeq:seq,title:{gameWordFixer:'Word Fixer',gameHangman:'Hangman',gameTypocalypse:'Typocalypse',gameGarlandAssemble:'Garland Assembly'}[type],text:'Waiting for game data.',history:[],lengths:[],word:'',phrases:[]};
  }
  const game = ctipState.game;if (!game) return;
  if (type === 'gameWordFixer') {
    if (typeof data.progress?.word === 'string') game.word = data.progress.word.slice(0,80);
    ctipRefreshWordGame();
  } else if (type === 'gameHangman') {
    const sizes = data.progress?.words;
    if (Array.isArray(sizes) && sizes.length > 0 && sizes.length <= 12 && sizes.every(n => /^(?:[1-9]|[1-5][0-9]|60)$/.test(String(n)) && ['number','string'].includes(typeof n))) game.lengths = sizes.map(Number);
    const letter = request?.result?.character ?? request?.['result[character]'] ?? request?.character ?? data.character;
    const positions = data.positions ?? data.progress?.positions;
    if (typeof letter === 'string' && /^[a-z]$/i.test(letter) && Array.isArray(positions) && positions.every(n => (typeof n === 'number' || typeof n === 'string') && /^\d{1,4}$/.test(String(n)))) {
      const previous = game.history.find(h => h.letter === letter.toUpperCase());
      if (!previous || seq >= previous.seq) {
        game.history = game.history.filter(h => h.letter !== letter.toUpperCase());game.history.push({letter:letter.toUpperCase(),positions:positions.map(Number),seq});
      }
    } else if (letter != null) {
      game.text = 'This Hangman response did not include recognised letter positions. Earlier clues are saved, but these suggestions cannot be updated.';
      game.detail = '';ctipRenderGame();return;
    }
    ctipRefreshWordGame();
  } else if (type === 'gameTypocalypse') ctipReadTyping();
  else if (type === 'gameGarlandAssemble') {
    ctipState.garlandDismissed = null;
    if (grid) ctipSolveGarland(grid);
    else if (request?.action === 'start') game.text = 'Looking for the 5 × 5 Garland board…';
  }
  ctipRenderGame();ctipResizeMap();
}
function ctipRefreshWordGame() {
  const game = ctipState.game;if (!game) return;
  try {
    if (game.type === 'gameWordFixer') {
      game.text = ctipFixWord(game.word);
    } else if (game.type === 'gameHangman') {
      if (!game.lengths.length) {game.text = 'Tap Hangman on the toolbar to enter the blanks and revealed letters.';game.detail='';ctipRenderGame();return;}
      Object.assign(game,ctipHangmanResult(game.lengths,game.history));
    }
  } catch (error) {game.text = 'Unable to interpret this round: '+error.message;game.detail = '';}
  ctipRenderGame();
}
function ctipReadTyping() {
  const game = ctipState.game;if (game?.type !== 'gameTypocalypse' || !ctipActive()) return;
  const nodes = document.querySelectorAll('div[class^="game"] div[class^="board"] div[class^="gift"]');
  game.phrases = [...nodes].map(node => node.textContent.trim()).filter(Boolean).map(text => text.slice(0,120)).reverse();
  game.text = game.phrases.length ? 'Read the phrases below; type them in the game.' : 'Waiting for the word tiles to appear.';
}
function ctipRenderGame() {
  const box = ctipState.root?.querySelector('.ctip-game');if (!box) return;
  const game = ctipDisplayedGame();
  ctipState.wordPanelRefresh?.();
  const signature = game ? JSON.stringify([game.title,game.text,game.detail,game.phrases,game === ctipState.boardClue]) : '';
  if (signature === ctipState.lastGameRender && box.hidden === !game) return;
  ctipState.lastGameRender = signature;box.hidden = !game;box.replaceChildren();if (!game) return;
  box.append(ctipEl('h4',{},game.title+' helper'+(game === ctipState.boardClue ? ' · Reading board' : '')));
  if (game.detail && game.type==='gameGarlandAssemble' && game.plan) box.append(ctipGarlandOverview(game));
  else if (game.detail) box.append(ctipEl('p',{class:'ctip-muted'},game.detail));
  box.append(ctipEl('p',{},game.text || ''));
  if (game.phrases?.length) box.append(ctipEl('div',{},game.phrases.map(phrase => ctipEl('span',{class:'ctip-phrase'},phrase))));
}
// Decode each tile using the sprite orientation. Some replies supply the
// original connection list even after a piece has been rotated.
const CT_GARLAND_SIDES = 'trbl';
const CT_GARLAND_SHAPES = {straight:'lr',angle:'tr',cross:'trbl'};
function ctipGarlandName(value) {
  const file = String(value || '').split(/[?#]/)[0].split('/').pop().toLowerCase();
  return file.match(/(?:^|[-_])(straight|angle|cross|entrance)(?=$|[-_.0-9])/)?.[1] || '';
}
function ctipGarlandPiece(name,rotation) {
  const base = CT_GARLAND_SHAPES[name];
  if (typeof base !== 'string' || !Number.isFinite(rotation) || rotation%90 !== 0) return null;
  const degrees = ((rotation%360)+360)%360;
  return {imageName:name,rotation:degrees,connections:Array.from(base,s=>CT_GARLAND_SIDES[(CT_GARLAND_SIDES.indexOf(s)+degrees/90)%4])};
}
function ctipGarlandReply(data) {
  for (const outer of [data,data?.data]) {
    for (const grid of [outer,outer?.progress,outer?.grid,outer?.board,outer?.progress?.grid,outer?.progress?.board]) {
      const tiles = grid?.tails ?? grid?.tiles;
      if (!Array.isArray(tiles) || tiles.length !== 5 || tiles.some(row=>!Array.isArray(row) || row.length!==5) ||
          !Array.isArray(grid.ends) || grid.ends.length !== 2) continue;
      let valid = true;
      const tails = tiles.map(row=>row.map(cell=>{
        if (cell === null) return null;
        const name = ctipGarlandName(cell?.imageName);
        let rotation = cell?.rotation;
        if (typeof rotation === 'string' && /^-?\d+(?:\.0+)?$/.test(rotation)) rotation = Number(rotation);
        const part = ctipGarlandPiece(name,rotation);
        if (!part) valid = false;
        return part;
      }));
      if (valid) return {tails,ends:grid.ends};
    }
  }
  return null;
}
function ctipGarlandKey(grid) {
  // The solution stays fixed while individual tile orientations change.
  return JSON.stringify([grid.tails.flat().map(cell=>cell?.imageName || ''),
    grid.ends.map(end=>[end?.position,end?.side]).sort()]);
}
function ctipGarlandTurn(el) {
  // Use the destination angle on the image during a transition. A matrix
  // between two quarter turns is deferred until the transition finishes.
  const inline = el.style || {};
  let transform = inline.transform || inline.webkitTransform;
  let rotate = inline.rotate;
  if (!transform && !rotate) {
    const css = el.ownerDocument?.defaultView?.getComputedStyle(el);
    transform = css?.transform;rotate = css?.rotate;
  }
  let degrees = 0, known = false;
  if (rotate && rotate !== 'none') {
    const raw = rotate.match(/^(?:z\s+)?([+-]?[\d.]+)deg$/i);
    if (!raw) return null;
    degrees += Number(raw[1]);known = true;
  }
  if (transform && transform !== 'none') {
    const angle = transform.match(/rotate(?:Z)?\(\s*([+-]?[\d.]+)\s*deg\s*\)/i);
    const matrix = transform.match(/^matrix(3d)?\(([^)]+)\)$/i);
    if (angle) {degrees += Number(angle[1]);known = true;}
    else if (matrix) {
      const values = matrix[2].split(',').map(Number);
      if (values.length !== (matrix[1] ? 16 : 6) || !values.every(Number.isFinite) || (!values[0] && !values[1])) return null;
      degrees += Math.atan2(values[1],values[0])*180/Math.PI;known = true;
    } else if (/rotate|matrix|var\(/i.test(transform)) return null;
  }
  if (!known) return undefined;
  const quarter = Math.round(degrees/90);
  if (!Number.isFinite(quarter) || Math.abs(quarter*90-degrees)>0.5) return null;
  return ((quarter%4)+4)%4;
}
function ctipGarlandBoard(doc=document) {
  const groups = new Map();
  const visible = el => {
    if (el.closest('[hidden],#ctip-root,#ctip-panel') || (el.getClientRects && !el.getClientRects().length)) return false;
    const css = doc.defaultView?.getComputedStyle(el);
    return !css || (css.display !== 'none' && css.visibility !== 'hidden' && css.opacity !== '0');
  };
  for (const row of doc.querySelectorAll('[class*="tileRow"]')) {
    if (!/(?:^|\s)tileRow(?:$|\s|[-_])/.test(String(row.className)) || !visible(row)) continue;
    const root = row.closest('[class*="fixedSizeBoard"]') || row.parentElement;
    if (!root) continue;
    if (!groups.has(root)) groups.set(root,[]);
    groups.get(root).push(row);
  }
  const boards = [...groups].filter(([,rows])=>rows.length===5);
  if (boards.length !== 1) return null;
  const [root,rows] = boards[0],tiles = [];
  const isCell = n=>/(?:^|\s)tile(?:$|\s|___|[-_])/.test(String(n.className));
  for (const row of rows) {
    const children = Array.from(row.children);
    let cells = children.filter(isCell);
    if (cells.length !== 5 && children.length === 5 && children.every(n=>isCell(n) ||
        /(?:^|\s)(?:empty|blank|gap|placeholder)/i.test(String(n.className)))) cells = children;
    if (cells.length !== 5) cells = Array.from(row.querySelectorAll('[class*="tile"]')).filter(n=>isCell(n) && visible(n));
    if (cells.length !== 5 || cells.some(n=>!visible(n))) return null;
    tiles.push(...cells);
  }
  const ends = [],pieces = [],turns = [];
  let moving = false, recognised = 0, explicit = false;
  for (const [index,tile] of tiles.entries()) {
    let piece = null;
    const parentTurn = ctipGarlandTurn(tile);
    let turn = parentTurn;
    for (const img of tile.querySelectorAll('img')) {
      const name = ctipGarlandName(img.currentSrc || img.getAttribute('src') || img.src);
      if (!name || !visible(img)) continue;
      const own = ctipGarlandTurn(img);
      if (own === null || parentTurn === null) {moving = true;continue;}
      const angle = ((own ?? 0)+(parentTurn ?? 0))%4;
      if (name === 'entrance') {
        ends.push({position:[Math.floor(index/5),index%5],side:'ltrb'[angle]});
      } else {
        if (piece) return null;
        explicit ||= own !== undefined || parentTurn !== undefined;
        turn = angle;piece = ctipGarlandPiece(name,90*angle);recognised++;
      }
    }
    pieces.push(piece);turns.push(turn);
  }
  const tails = rows.map((_,r)=>pieces.slice(r*5,r*5+5));
  const grid = !moving && ends.length===2 && recognised ? {tails,ends} : null;
  return {root,tiles,turns,grid,moving,explicit,pieces,recognised};
}
function ctipGarlandOverview(game) {
  const plan = ctipEl('div',{class:'ctip-garland-plan',role:'img','aria-label':game.detail});
  for (let i=0;i<25;i++) {
    const n = game.plan[i]?.remaining || 0;
    plan.append(ctipEl('span',{'data-turns':n || null},n || ''));
  }
  return plan;
}
async function ctipSolveGarland(grid) {
  ctipState.garlandController?.abort();const controller = new AbortController();ctipState.garlandController = controller;
  const token = ++ctipState.garlandToken,game = ctipState.game;
  ctipState.garlandHints = null;ctipClearGarland();
  game.grid = grid;game.layout = ctipGarlandKey(grid);game.plan = null;game.pausedGarland = false;
  game.detail = '';game.text = 'Finding rotations…';ctipRenderGame();
  try {
    const solution = await CTPuzzles.solveGarland(grid,{signal:controller.signal,budgetMs:1800});
    if (controller.signal.aborted || token !== ctipState.garlandToken || !ctipActive() || ctipState.game!==game) return;
    // Keep all playable tiles, even those already aligned. An extra tap on
    // one of them must bring its marker back.
    game.plan = solution.grid.tails.flat().map((cell,index)=>{
      if (!cell) return null;
      const row = Math.floor(index/5),col = index%5;
      const period = cell.imageName.includes('cross') ? 1 : cell.imageName.includes('straight') ? 2 : 4;
      const goal = (cell.rotation/90)%period;
      const remaining = (goal - grid.tails[row][col].rotation/90%period + period)%period;
      return {row,col,period,goal,remaining};
    });
    ctipMarkGarland();
  } catch (error) {
    if (controller.signal.aborted || token !== ctipState.garlandToken) return;
    if (ctipState.game===game) {game.text = 'No reliable rotation hints. '+error.message;ctipRenderGame();}
  } finally {if (token === ctipState.garlandToken) ctipState.garlandController = null;}
}
function ctipUnmarkGarland(tile) {
  if (tile.hasAttribute('data-ctip-garland')) tile.removeAttribute('data-ctip-garland');
  if (tile.classList.contains('ctip-garland-anchor')) tile.classList.remove('ctip-garland-anchor');
  tile.querySelector('.ctip-garland-badge')?.remove();
}
function ctipClearGarland() {
  document.querySelectorAll('[data-ctip-garland],.ctip-garland-anchor').forEach(ctipUnmarkGarland);
  document.querySelectorAll('.ctip-garland-badge').forEach(node=>node.remove());
}
function ctipPaintGarland(tile,hint) {
  if (!hint?.remaining) {ctipUnmarkGarland(tile);return;}
  if (getComputedStyle(tile).position==='static' && !tile.classList.contains('ctip-garland-anchor')) tile.classList.add('ctip-garland-anchor');
  const key = hint.row+','+hint.col;
  if (tile.getAttribute('data-ctip-garland') !== key) tile.setAttribute('data-ctip-garland',key);
  let badge = tile.querySelector('.ctip-garland-badge');
  if (!badge?.firstElementChild) {
    badge?.remove();
    badge = ctipEl('span',{class:'ctip-garland-badge','aria-hidden':'true'},ctipEl('span',{},hint.remaining));
    tile.append(badge);
  } else ctipText(badge.firstElementChild,hint.remaining);
}
function ctipMarkGarland() {
  const state = ctipState;
  if (!state.prefs.garland || !ctipActive() || state.stopped) return;
  let game = state.game;
  const board = ctipGarlandBoard();
  if (game && game.type !== 'gameGarlandAssemble') {
    // A missed start reply can leave the previous mini-game in memory.
    if (!board?.grid || !/garland assembl[ey]/i.test(document.querySelector('.status-title')?.textContent || '')) return;
    ctipStopGame();game = null;
  }
  if (!board) state.garlandDismissed = null;
  if (board && state.garlandDismissed?.root === board.root && !game) {
    if (!board.grid || state.garlandDismissed.layout === ctipGarlandKey(board.grid)) return;
    state.garlandDismissed = null;
  }
  if (board?.moving) return;
  if (board?.grid && !game) {
    game = state.game = {type:'gameGarlandAssemble',title:'Garland Assembly',fromBoard:true};
    game.garlandRoot = board.root;
  }
  if (!game) return;
  if (board?.grid && ctipGarlandKey(board.grid) !== game.layout) {
    game.garlandRoot = board.root;game.hasAngles = board.explicit;
    ctipSolveGarland(board.grid);return;
  }
  if (!board && game.garlandRoot) {
    if (game.fromBoard) {ctipStopGame();return;}
    ctipClearGarland();game.garlandRoot = null;
  }
  if (!game.plan) return;
  // Never shift hints across gaps or put them on another puzzle. The reply
  // can provide a fallback plan when we cannot safely align all 25 cells.
  const matches = board && (!board.recognised || board.pieces.every((piece,i)=>
    (piece?.imageName || '') === (game.grid.tails[Math.floor(i/5)][i%5]?.imageName || '')));
  const tiles = matches ? board.tiles : null;
  if (game.tiles && (!tiles || tiles.some((tile,i)=>tile!==game.tiles[i]))) ctipClearGarland();
  game.tiles = tiles;
  if (tiles) {
    game.garlandRoot = board.root;
    // A return to 0° can remove the final inline transform entirely.
    game.hasAngles ||= board.explicit;
  }
  game.trackTaps = new Set();
  if (tiles) tiles.forEach((tile,i)=>{
    const hint = game.plan[i];
    if (hint && hint.period > 1) {
      const turn = board.turns[i];
      if (Number.isInteger(turn) && (game.hasAngles || game.fromBoard || !board.recognised)) {
        hint.remaining = (hint.goal-turn%hint.period+hint.period)%hint.period;
      } else game.trackTaps.add(i);
    }
    ctipPaintGarland(tile,hint);
  });
  const hints = state.garlandHints = game.plan.filter(tile=>tile?.remaining);
  const total = hints.reduce((n,tile)=>n+tile.remaining,0);
  game.text = total ? hints.length+' square'+(hints.length===1?'':'s')+' · '+total+' clockwise tap'+(total===1?'':'s')+' left. '+
    (tiles ? 'Tap each yellow square the number shown.' : 'Follow the matching positions on this guide.') :
    'No more turns indicated. Check the garland in Torn.';
  game.detail = !tiles && total ? hints.map(h=>'Row '+(h.row+1)+', column '+(h.col+1)+', '+h.remaining+' turns').join('. ') : '';
  if (game.trackTaps.size) game.text += ' Some counts are estimated from taps.';
  ctipRenderGame();
}
function ctipGarlandClick(event) {
  const game = ctipState.game;
  if (!event.isTrusted || !ctipActive() || !game?.tiles || !game.plan) return;
  const i = game.tiles.findIndex(tile=>tile.contains(event.target));
  if (i<0) return;
  const hint = game.plan[i];
  // Only use taps as a fallback for layouts with no readable tile angle.
  if (hint && game.trackTaps.has(i)) hint.remaining = (hint.remaining+hint.period-1)%hint.period;
  ctipScheduleRefresh();
}
function ctipGarlandTransition(event) {
  if (ctipState.prefs.garland && event.target?.closest?.('[class*="tileRow"]')) ctipScheduleRefresh();
}
function ctipIsMiniGame() { return ctipGameActive(true); }
function ctipGameActive(includeStatusArea) {
  const title = document.querySelector('.status-title')?.textContent?.toLowerCase() || '';
  return Boolean(ctipState.game || ctipState.boardClue) || ['christmas wreath','gingerbread men','hangman','present pick','santa claws','santa clawz','snowball shooter','word fixer','garland assemble','garland assembly','spin the wheel','typocalypse','coupon exchange','gift shop','status area','pick your present'].some(name => (includeStatusArea || name!=='status area') && title.includes(name));
}
const CT_OVERVIEW = '#ct-wrap .map-overview, .ct-wrap .map-overview';
const CT_MAP_FACES = [
  '.user-map', '#user-map', '.ct-user-wrap .user-map', '.user-map-container .user-map',
  '.d .user-map-container .user-map', '#ct-wrap .user-map-container .user-map',
  '#christmastownroot #ct-wrap .user-map', '#ct-wrap #user-map', '#christmastownroot #user-map'
];
const CT_MAP_SHELLS = ['.ct-user-wrap', '.user-map-container', '.map-overview', '#map'];
const CT_COMPASS_GUARD = 'button,a,input,select,textarea,[tabindex],[onclick],[ontouchstart],[role="button"],[role="link"],[contenteditable],#map,#world,.user-map,#user-map,.map-overview,.ct-item,.ct-user,.items-layer,canvas';
function ctipMapMaskCSS(extra) {
  // Torn can give the same node both the wrap ID and the user-wrap class.
  // Target the face directly, with more specific variants for theme rules.
  const faces = CT_MAP_FACES.slice();
  if (extra) {
    for (const shell of CT_MAP_SHELLS) faces.push('#ct-wrap '+shell, '.ct-wrap '+shell, '#christmastownroot '+shell);
  }
  const pseudo = faces.flatMap(face => [face+'::before',face+'::after']).join(',\n');
  let css = pseudo+'{content:none!important;display:none!important;background:none!important;box-shadow:none!important;pointer-events:none!important;}\n';
  css += '.map-directions[data-ctip-compass],#ct-wrap .map-directions[data-ctip-compass]{display:none!important;}\n';
  if (extra) {
    // Only clear graphical effects on the viewing surface. Never hide a map
    // container, change its pointer events, or clear the actual tile artwork.
    css += CT_MAP_FACES.join(',')+'{background-image:none!important;box-shadow:none!important;-webkit-mask-image:none!important;mask-image:none!important;clip-path:none!important;}\n';
  }
  return css;
}
function ctipCompass(on) {
  const compass = document.querySelectorAll('.map-directions,[data-ctip-compass]');
  for (const node of compass) {
    // Do not hide a directions widget that includes controls or the game itself.
    const decorative = on && node.matches('.map-directions') &&
      !node.matches(CT_COMPASS_GUARD) && !node.querySelector(CT_COMPASS_GUARD) &&
      /^(?:north|south|east|west|[nsew\s↑→↓←↗↘↙↖])*$/i.test(node.textContent || '');
    if (decorative) {
      if (!node.hasAttribute('data-ctip-compass')) node.setAttribute('data-ctip-compass','');
    } else node.removeAttribute('data-ctip-compass');
  }
}
function ctipMapCheck() {
  const mode = ctipState.expandedActive ? (ctipState.prefs.extraMask ? 'large + extra' : 'large') : 'normal';
  const hosts = [...document.querySelectorAll('.user-map,#user-map,.ct-user-wrap,.user-map-container,.map-overview,#map,.map-directions')];
  const painted = [];
  for (const host of hosts) {
    const name = ['.user-map','#user-map',...CT_MAP_SHELLS,'.map-directions'].find(key => host.matches(key));
    const rect = host.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    for (const part of ['::before','::after']) {
      const rule = getComputedStyle(host,part);
      if (!rule || rule.display === 'none' || rule.visibility === 'hidden' || rule.opacity === '0' ||
          !rule.content || rule.content === 'none' || rule.content === 'normal') continue;
      painted.push(name+part+' '+rule.width+' × '+rule.height);
    }
    const rule = getComputedStyle(host);
    if (rule.backgroundImage && rule.backgroundImage !== 'none') painted.push(name+' background');
    if (rule.boxShadow && rule.boxShadow !== 'none') painted.push(name+' shadow');
  }
  return 'Map check · v'+CT_VERSION+' · '+mode+' · map faces '+hosts.filter(n => n.matches('.user-map,#user-map')).length+
    ' · compass hidden '+document.querySelectorAll('[data-ctip-compass]').length+' · '+(painted.join(', ') || 'No visible decorations detected on checked layers.');
}
function ctipClearMap(message) {
  const sheet = document.getElementById('ctip-map-style');
  if (sheet?.textContent) sheet.textContent = '';
  document.querySelectorAll('.ctip-map-frame').forEach(node => node.remove());
  ctipCompass(false);
  ctipState.mapNode = null;ctipState.mapWorld = null;
  ctipState.expandedActive = false;ctipState.mapMessage = message;
}
function ctipResizeMap() {
  if (!document.body) return;
  const oldStyle = document.getElementById('ctip-map-style');
  const overview = document.querySelector(CT_OVERVIEW);
  const world = overview?.querySelector('#world');
  const eligible = ctipState.prefs.expanded && !ctipIsMiniGame() && ctipActive();
  if (!eligible || !overview || !world) {
    ctipClearMap(eligible ? 'Larger map waiting for the map layout' : '');return;
  }
  // Clear the previous dimensions before measuring. This prevents successive
  // redraws and iPad rotations from shifting the player away from the centre.
  if (oldStyle?.textContent) oldStyle.textContent = '';
  const box = overview.getBoundingClientRect(),worldStyle = getComputedStyle(world);
  const left = parseFloat(worldStyle.left),top = parseFloat(worldStyle.top);
  const parent = overview.closest('.content-wrapper') || overview.parentElement;
  if (box.width <= 0 || box.height <= 0 || !Number.isFinite(left) || !Number.isFinite(top)) {
    ctipClearMap('Waiting for the original map dimensions');return;
  }
  const width = Math.max(box.width,Math.min(784,innerWidth-24,parent?.clientWidth || innerWidth-24));
  const height = Math.max(box.height,Math.min(600,Math.round((window.visualViewport?.height || innerHeight)*.62)));
  const dx = (width-box.width)/2,dy = (height-box.height)/2;
  const css = ctipMapMaskCSS(ctipState.prefs.extraMask)+
    '#ct-wrap .user-map-container, .ct-wrap .user-map-container, #ct-wrap .map-overview, .ct-wrap .map-overview{width:'+width+'px !important;height:'+height+'px !important;}\n'+
    '#ct-wrap,.ct-wrap{display:flex !important;flex-direction:column !important;}\n'+
    '#ct-wrap .map-overview #world,.ct-wrap .map-overview #world{left:'+(left+dx)+'px !important;top:'+(top+dy)+'px !important;}';
  const style = oldStyle || ctipEl('style',{id:'ctip-map-style'});style.textContent = css;if (!style.isConnected) (document.head || document.documentElement).append(style);
  ctipCompass(true);
  let frame = overview.querySelector('.ctip-map-frame');
  if (ctipState.prefs.frame && (dx || dy)) {
    if (!frame) {frame = ctipEl('div',{class:'ctip-map-frame','aria-hidden':'true'});overview.append(frame);}
    frame.style.borderWidth = dy+'px '+dx+'px';
  } else frame?.remove();
  ctipState.mapNode = overview;ctipState.mapWorld = world;
  ctipState.expandedActive = true;ctipState.mapMessage = '';
}
function ctipSyncMap() {
  if (!ctipState.prefs.expanded && !ctipState.expandedActive) return;
  if (!ctipState.prefs.expanded || ctipIsMiniGame()) {
    if (ctipState.expandedActive) ctipClearMap('');
    return;
  }
  const overview = document.querySelector(CT_OVERVIEW);
  if (!ctipState.expandedActive || overview !== ctipState.mapNode ||
      overview?.querySelector('#world') !== ctipState.mapWorld ||
      !document.getElementById('ctip-map-style')?.textContent) ctipResizeMap();
  else ctipCompass(true);
}
function ctipScheduleRefresh() {
  if (ctipState.refreshTimer || !ctipActive()) return;
  ctipState.refreshTimer = setTimeout(() => {
    ctipState.refreshTimer = null;if (!ctipActive()) return;
    ctipRoot();ctipHighlight();ctipScanAwards();ctipReadTyping();ctipSyncBoards();ctipRenderGame();ctipMarkGarland();
    ctipState.chestPanelRefresh?.();ctipSyncMap();ctipUpdateStatus();
  },100);
}
function ctipMutations(records) {
  if (ctipState.started && !ctipState.stopped && ctipState.root && !ctipState.root.isConnected) {ctipScheduleRefresh();return;}
  for (const record of records) {
    const node = record.target.nodeType === 1 ? record.target : record.target.parentElement;
    if (record.attributeName === 'style' && !node?.matches('.items-layer .ct-item') && !node?.closest('.npc') && !node?.closest(CT_KEY_BARS) &&
        !(ctipState.prefs.garland && node?.closest('[class*="tileRow"],[class*="fixedSizeBoard"]'))) continue;
    if (node?.closest('#ctip-root, #ctip-panel, #ctip-npc-toast, .ctip-garland-badge, #ctip-style, #ctip-map-style')) continue;
    const nodes = [...record.addedNodes,...record.removedNodes];
    if (nodes.length && nodes.every(n => n.nodeType === 1 && (n.matches?.('#ctip-root,#ctip-panel,#ctip-npc-toast,.ctip-garland-badge,.ctip-map-frame,#ctip-map-style') || n.closest?.('#ctip-root,#ctip-panel')))) continue;
    ctipScheduleRefresh();break;
  }
}
function ctipVisibility() {
  if (!ctipActive()) {
    ctipBindGinger(null);ctipNpcDismiss();ctipNpcs.player = null;ctipNpcs.details = [];
    ctipAwardsArmed = false;
    clearTimeout(ctipState.refreshTimer);ctipState.refreshTimer = null;
    if (ctipState.garlandController) {
      ctipState.garlandController.abort();
      if (ctipState.game?.type === 'gameGarlandAssemble') {ctipState.game.pausedGarland = true;ctipState.game.text = 'Solving paused until this page is active.';ctipRenderGame();}
    }
  } else {
    ctipOpenFinds();
    if (ctipState.game?.pausedGarland && ctipState.game.grid) ctipSolveGarland(ctipState.game.grid);
    ctipScheduleRefresh();ctipResizeMap();
  }
  ctipUpdateStatus();
}
function ctipResize() {
  clearTimeout(ctipState.resizeTimer);ctipState.resizeTimer = setTimeout(() => {ctipClampPanel();if (ctipActive()) {ctipResizeMap();ctipScanNpcs();ctipUpdateStatus();}},160);
}
function ctipStartDOM() {
  if (ctipState.stopped || ctipState.started || !document.body) return;ctipState.started = true;
  ctipAddStyles();ctipRoot();ctipApplyPrefs();
  ctipState.observer = new MutationObserver(ctipMutations);
  ctipState.observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['src','fill','class','style','hidden','alt','title','role','href','xlink:href','aria-label','aria-hidden','data-name','data-id','data-npc-id','data-npc-name','data-npc-type','data-interactive','data-can-interact','data-interactable','data-count','data-quantity','data-qty','data-amount','data-key-type','data-item-name','disabled','aria-disabled','data-x','data-y','data-grid-x','data-grid-y','data-item-id','data-item-name','data-quantity','disabled','aria-disabled','aria-pressed']});
  document.addEventListener('click',ctipNpcEnableOnTap,true);
  document.addEventListener('pointerdown',ctipArmAwards,true);document.addEventListener('keydown',ctipArmAwards,true);
  window.addEventListener('storage',ctipFindsStorage);window.addEventListener('pagehide',ctipLeaveFinds);
  document.addEventListener('click',ctipGarlandClick,true);
  document.addEventListener('transitionend',ctipGarlandTransition,true);
  document.addEventListener('animationend',ctipGarlandTransition,true);
  document.addEventListener('visibilitychange',ctipVisibility);window.addEventListener('focus',ctipVisibility);window.addEventListener('blur',ctipVisibility);
  window.addEventListener('resize',ctipResize);window.addEventListener('orientationchange',ctipResize);
  window.visualViewport?.addEventListener('resize',ctipResize);window.visualViewport?.addEventListener('scroll',ctipClampPanel);
  window.addEventListener('hashchange',ctipScheduleRefresh);
  document.addEventListener('keydown',ctipKeydown);
}
function ctipKeydown(event) {if (event.key === 'Escape' && ctipState.panel) ctipClosePanel();}
function ctipStop() {
  ctipBindGinger(null);ctipNpcDismiss();
  ctipState.stopped = true;ctipState.network?.restore();ctipState.observer?.disconnect();
  clearTimeout(ctipState.refreshTimer);clearTimeout(ctipState.resizeTimer);ctipStopGame();ctipClosePanel();ctipState.root?.remove();
  ctipClearMap('');
  for (const id of ['ctip-style','ctip-map-style']) document.getElementById(id)?.remove();
  document.querySelectorAll('[data-ctip-highlight]').forEach(node => {ctipClearNpcRing(node);node.removeAttribute('data-ctip-ready');node.removeAttribute('data-ctip-highlight');node.style.removeProperty('--ctip-highlight');});
  for (const cls of ['ctip-pulse','ctip-wreath','ctip-snowball','ctip-claws']) document.documentElement.classList.remove(cls);
  document.removeEventListener('click',ctipNpcEnableOnTap,true);
  document.removeEventListener('pointerdown',ctipArmAwards,true);document.removeEventListener('keydown',ctipArmAwards,true);
  window.removeEventListener('storage',ctipFindsStorage);window.removeEventListener('pagehide',ctipLeaveFinds);
  ctipLeaveFinds();ctipLedger.db?.close();
  document.removeEventListener('transitionend',ctipGarlandTransition,true);
  document.removeEventListener('animationend',ctipGarlandTransition,true);
  document.removeEventListener('click',ctipGarlandClick,true);document.removeEventListener('visibilitychange',ctipVisibility);document.removeEventListener('keydown',ctipKeydown);
  window.removeEventListener('focus',ctipVisibility);window.removeEventListener('blur',ctipVisibility);window.removeEventListener('resize',ctipResize);window.removeEventListener('orientationchange',ctipResize);window.removeEventListener('hashchange',ctipScheduleRefresh);
  window.visualViewport?.removeEventListener('resize',ctipResize);window.visualViewport?.removeEventListener('scroll',ctipClampPanel);
  ctipState.audio?.close().catch(() => {});delete window.__CT_HELPER_IPAD_V4__;
}
ctipRestoreChest();
ctipOpenFinds();
ctipState.network = CTNetwork.attach({isActive:ctipActive,onData:ctipOnData,onDiagnostic:info => {ctipState.lastDiagnostic = info.message;}});
window.__CT_HELPER_IPAD_V4__ = {version:CT_VERSION,stop:ctipStop,show:() => {ctipRoot();ctipState.root?.scrollIntoView({block:'nearest'});}};
if (document.body) ctipStartDOM();
else document.addEventListener('DOMContentLoaded',ctipStartDOM,{once:true});



})();
