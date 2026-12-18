// ==UserScript==
// @name         Torn - Highlight Yourself Everywhere
// @namespace    https://www.torn.com/userscripts/snowmanyayo/highlight-myself
// @version      3.1.1
// @description  Highlight yourself in Torn lists. No API key required.
// @author       Snowmanyayo [4465060]
// @match        https://www.torn.com/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=torn.com
// @run-at       document-idle
// @noframes
// @connect      api.torn.com
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @license      MIT
// ==/UserScript==

/* Includes 20-100% background opacity, colour settings and page controls. Forums are off by default. 
 * Single-file replacement. No companion script or external library required.
 * Retains the published script name, namespace and smh2_configuration key.
 * New opacity values are percentages: 20, 30, ... 100; default 100.
 * Only the background is translucent. No CSS opacity is applied to row content.
 * No gameplay actions are performed. An OPTIONAL, user-requested API lookup
 * sends a key only to Torn's official API, in a header, and never saves it.
 * This is a replacement implementation, not a byte-for-byte patch of v3.0.2.
 * Disable the separate Compact Controls add-on before using this version.
 */
(function () {
    'use strict';

    const ROOT = document.documentElement;
    const INSTANCE = 'data-smh-integrated-version';
    if (!ROOT || ROOT.hasAttribute(INSTANCE)) return;
    ROOT.setAttribute(INSTANCE, '3.1.0');

    const STORAGE_KEY = 'smh2_configuration';
    const DISMISSED_KEY = 'smh2_setup_dismissed';
    const FALLBACK_KEY = 'smh31_configuration_fallback';
    const ADDON_OPACITY_KEY = 'smh31_highlight_opacity_percent';
    const ROW_CLASS = 'smh2-my-member-row';
    const PANEL_ID = 'smh2-preferences-panel';
    const DIALOG_ID = 'smh2-setup-overlay';
    const STYLE_ID = 'smh31-integrated-style';
    const AUTHOR_URL = 'https://www.torn.com/profiles.php?XID=4465060';
    const API_URL = 'https://api.torn.com/v2/user/basic';
    const STEPS = Object.freeze([20, 30, 40, 50, 60, 70, 80, 90, 100]);
    const GROUPS = Object.freeze({
        factionWar: 'Factions and ranked wars',
        rankingsSearch: 'Hall of Fame, player searches and racing',
        hospitalJail: 'Hospital and jail',
        forums: 'Forums (profile links only; never whole posts)',
        other: 'Other Torn pages'
    });
    const PROFILE_SELECTOR = 'a[href*="profiles.php" i]';
    const NAME_SELECTOR = 'a, img[alt], [class*="userName"], [class*="username"], '
        + '[class*="playerName"], [class*="memberName"], [class*="nameCell"], '
        + '[class*="name___"], [class*="Name___"], td, [role="cell"], li';
    const EXCLUDED = `#${PANEL_ID}, #${DIALOG_ID}, #${STYLE_ID}, nav, header, footer, aside, `
        + '#sidebar, #sidebarroot, #sidebarRoot, #header-root, #headerRoot, '
        + '#chatRoot, #chat-root, #chatWrapper, #chat-wrapper, [id^="chat-box"], '
        + '.chat-box, .chatBox, .chat-window, [class*="chatBox___"], '
        + 'script, style, textarea, input, select, button, [contenteditable="true"]';
    const POST_CONTENT = 'article, blockquote, .forum-post, .post-content, .post-body, '
        + '[class*="postContent"], [class*="postBody"], .message-body';
    let storageAvailable = true;

    function record(value) {
        return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {};
    }
    function localRead(key) {
        try { return localStorage.getItem(key); } catch (_) { return null; }
    }
    function gmRead(key, fallback) {
        try { return typeof GM_getValue === 'function' ? GM_getValue(key, fallback) : fallback; }
        catch (_) { return fallback; }
    }
    function validId(value) {
        const text = String(value == null ? '' : value).trim();
        return /^[1-9]\d{0,11}$/.test(text) ? text : '';
    }
    function validName(value) {
        const text = typeof value === 'string' ? value.trim() : '';
        return /^[\w-]{1,40}$/.test(text) ? text : '';
    }
    function validColour(value, fallback) {
        return typeof value === 'string' && /^#[a-f\d]{6}$/i.test(value) ? value.toLowerCase() : fallback;
    }
    function validOpacity(value) {
        if (typeof value !== 'number' && typeof value !== 'string') return 100;
        if (typeof value === 'string' && !/^\d{2,3}$/.test(value)) return 100;
        return STEPS.includes(Number(value)) ? Number(value) : 100;
    }
    function normalise(saved) {
        saved = record(saved);
        const all = saved.allLists !== false;
        const defaults = { factionWar: true, rankingsSearch: all, hospitalJail: all, forums: false, other: all };
        const pageSelection = {};
        for (const key of Object.keys(GROUPS)) {
            const value = record(saved.pageSelection)[key];
            pageSelection[key] = typeof value === 'boolean' ? value : defaults[key];
        }
        const pageOverrides = {};
        for (const [path, value] of Object.entries(record(saved.pageOverrides))) {
            if (/^\/[a-z0-9/_.-]+(?:\?sid=[a-z0-9_-]+)?$/i.test(path) && typeof value === 'boolean') {
                pageOverrides[path] = value;
            }
        }
        return {
            id: validId(saved.id), name: validName(saved.name),
            background: validColour(saved.background, validColour(localRead('highlight_bg'), '#00ff00')),
            text: validColour(saved.text, validColour(localRead('highlight_text'), '#ffffff')),
            opacity: validOpacity(saved.opacity === undefined ? localRead(ADDON_OPACITY_KEY) : saved.opacity),
            enabled: saved.enabled !== false, nameFallback: saved.nameFallback !== false,
            pageSelection, pageOverrides
        };
    }
    function loadConfiguration() {
        // A fallback exists only after a failed userscript-storage write. It is newer
        // than the old manager copy, so prefer it until the next successful write.
        let fallback = null;
        try { fallback = JSON.parse(localRead(FALLBACK_KEY) || 'null'); } catch (_) { /* Invalid fallback. */ }
        const saved = fallback && typeof fallback === 'object' && !Array.isArray(fallback)
            ? fallback : gmRead(STORAGE_KEY, null);
        return normalise(saved);
    }
    let config = loadConfiguration();
    let highlighted = new Set();
    let scanTimer = null;
    let dialogClose = null;

    function saveConfiguration(partial) {
        config = normalise({ ...config, ...partial });
        storageAvailable = false;
        try {
            if (typeof GM_setValue === 'function') {
                GM_setValue(STORAGE_KEY, config);
                storageAvailable = true;
            }
        } catch (_) { /* Try local fallback without interrupting highlighting. */ }
        if (!storageAvailable) {
            try {
                localStorage.setItem(FALLBACK_KEY, JSON.stringify(config));
                storageAvailable = true;
            } catch (_) { /* Current-page changes still work. */ }
        } else {
            try { localStorage.removeItem(FALLBACK_KEY); } catch (_) { /* Optional cleanup. */ }
        }
        applyColours();
        refreshPanel();
        scheduleScan();
        return storageAvailable;
    }
    function dismissSetup() {
        try {
            if (typeof GM_setValue === 'function') { GM_setValue(DISMISSED_KEY, true); return; }
        } catch (_) { /* Use local fallback. */ }
        try { localStorage.setItem(DISMISSED_KEY, 'true'); } catch (_) { /* No storage available. */ }
    }
    function tint() {
        const rgb = [1, 3, 5].map(start => parseInt(config.background.slice(start, start + 2), 16));
        return `rgba(${rgb.join(', ')}, ${config.opacity / 100})`;
    }
    function applyColours() {
        ROOT.style.setProperty('--smh2-highlight-bg', config.background);
        ROOT.style.setProperty('--smh2-highlight-text', config.text);
        ROOT.style.setProperty('--smh31-highlight-fill', tint());
    }
    const CSS = `
.${ROW_CLASS} {
    background-color: var(--smh31-highlight-fill) !important;
    background-image: none !important;
    color: var(--smh2-highlight-text) !important;
}
.${ROW_CLASS} :is(a, span, div, p, td, th) { color: var(--smh2-highlight-text) !important; }
/* Tint table cells, not both cells and their parent row: 50% must remain 50%. */
tr.${ROW_CLASS} { background-color: transparent !important; background-image: none !important; }
tr.${ROW_CLASS} > :is(td, th) {
    background-color: var(--smh31-highlight-fill) !important;
    background-image: none !important;
}
/* Defensive protection if another script duplicates a marked element. */
.${ROW_CLASS} .${ROW_CLASS} { background-color: transparent !important; background-image: none !important; }
#${PANEL_ID}, #${DIALOG_ID} .smh-dialog {
    box-sizing: border-box !important; background: #34383e !important; color: #fff !important;
    font: inherit !important; text-align: left !important; line-height: 1.35 !important;
}
#${PANEL_ID} {
    width: 50% !important; min-width: min(340px, 100%) !important; max-width: 100% !important;
    margin: 12px 0 !important; padding: 8px !important; border-radius: 5px;
    display: grid !important; gap: 4px !important; height: auto !important;
}
#${PANEL_ID} p, #${PANEL_ID} strong { margin: 0 !important; overflow-wrap: anywhere; }
#${PANEL_ID} .smh2-pref-controls, #${DIALOG_ID} .smh-colours {
    display: grid !important; grid-template-columns: 1.15fr 1fr .7fr !important;
    gap: 8px !important; align-items: end !important;
}
#${PANEL_ID} label, #${DIALOG_ID} label:not(.smh-check) {
    display: flex !important; flex-direction: column !important; align-items: flex-start !important;
    gap: 3px !important; min-width: 0 !important; color: #fff !important;
}
#${PANEL_ID} :is(button, input, select), #${DIALOG_ID} :is(button, input, select) {
    box-sizing: border-box !important; font: inherit !important; max-width: 100% !important;
}
#${PANEL_ID} input[type="color"], #${DIALOG_ID} input[type="color"] {
    width: 48px !important; height: 36px !important; min-width: 0 !important;
    padding: 2px !important; cursor: pointer;
}
#${PANEL_ID} select, #${DIALOG_ID} select {
    min-height: 36px !important; width: 100% !important; min-width: 0 !important;
    padding: 3px 5px !important; background: #242a30 !important; color: #fff !important;
    border: 1px solid #969da5 !important; border-radius: 4px;
}
#${PANEL_ID} button, #${DIALOG_ID} button {
    min-height: 36px !important; padding: 4px 10px !important; cursor: pointer !important;
    background: #485564 !important; color: #fff !important; border: 1px solid #a1aab3 !important;
    border-radius: 5px !important; white-space: normal !important;
}
#${PANEL_ID} .smh-actions, #${DIALOG_ID} .smh-actions {
    display: flex !important; flex-wrap: wrap !important; gap: 6px 12px !important; align-items: center !important;
}
#${PANEL_ID} a, #${DIALOG_ID} a {
    color: #fff !important; text-decoration: underline !important; min-height: 36px;
    display: inline-flex; align-items: center;
}
#${PANEL_ID} :is(button, select, input, a):focus-visible,
#${DIALOG_ID} :is(button, select, input, a, summary):focus-visible { outline: 2px solid #fff !important; outline-offset: 2px; }
#${PANEL_ID} .smh-save-status:empty { display: none; }
#${DIALOG_ID} {
    position: fixed !important; inset: 0 !important; z-index: 2147483646 !important;
    display: flex !important; align-items: center !important; justify-content: center !important;
    padding: 16px !important; box-sizing: border-box !important; background: rgba(0,0,0,.68) !important;
}
#${DIALOG_ID} .smh-dialog {
    width: 540px !important; max-width: 100% !important; max-height: 90vh !important;
    overflow-y: auto !important; overscroll-behavior: contain; padding: 16px !important; border-radius: 8px;
}
#${DIALOG_ID} form { display: grid !important; gap: 12px !important; margin: 0 !important; }
#${DIALOG_ID} :is(p, h2) { margin: 0 !important; font: inherit !important; }
#${DIALOG_ID} h2 { font-weight: bold !important; }
#${DIALOG_ID} .smh-check { display: flex !important; align-items: center !important; gap: 8px !important; color: #fff !important; }
#${DIALOG_ID} input[type="checkbox"] { width: 18px !important; height: 18px !important; flex: 0 0 auto; }
#${DIALOG_ID} input:is([type="text"], [type="password"]) {
    width: 100% !important; min-height: 36px !important; padding: 6px !important;
    background: #20262d !important; color: #fff !important; border: 1px solid #969da5 !important; border-radius: 4px;
}
#${DIALOG_ID} fieldset { min-width: 0; margin: 0 !important; padding: 8px !important; border: 1px solid #737d87 !important; display: grid; gap: 6px; }
#${DIALOG_ID} legend { color: #fff !important; padding: 0 4px; }
#${DIALOG_ID} details { display: grid; gap: 8px; }
#${DIALOG_ID} summary { cursor: pointer; margin-bottom: 8px; }
#${DIALOG_ID} [role="status"] { min-height: 1em; overflow-wrap: anywhere; }
#${DIALOG_ID} .smh-warning, #${PANEL_ID} .smh-warning { color: #ffe39e !important; }
#${DIALOG_ID} button:disabled { cursor: wait !important; opacity: .65; }
@media (max-width: 400px) {
    #${PANEL_ID} { width: 100% !important; min-width: 0 !important; }
    #${DIALOG_ID} { padding: 8px !important; }
    #${DIALOG_ID} .smh-dialog { padding: 12px !important; }
}
`;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    (document.head || ROOT).appendChild(style);
    applyColours();

    function pageDetails() {
        const url = new URL(location.href);
        const path = url.pathname.toLowerCase();
        const hash = new URLSearchParams(url.hash.replace(/^#\/?/, ''));
        const sid = String(url.searchParams.get('sid') || hash.get('sid') || '').toLowerCase();
        const key = path + (sid && /^[a-z0-9_-]+$/.test(sid) ? '?sid=' + sid : '');
        const route = path + ' ' + sid;
        let group = 'other';
        if (/forum/.test(route)) group = 'forums';
        else if (/faction|(?:^|\/)war\.php|rankedwar|rankwar/.test(route)) group = 'factionWar';
        else if (/hospital|jail/.test(route)) group = 'hospitalJail';
        else if (/halloffame|hof|search|userlist|racing|rankings/.test(route)) group = 'rankingsSearch';
        return { key, group };
    }
    function enabledHere() {
        if (!config.enabled || (!config.id && !config.name)) return false;
        const { key, group } = pageDetails();
        return Object.prototype.hasOwnProperty.call(config.pageOverrides, key)
            ? config.pageOverrides[key] : config.pageSelection[group];
    }
    function profileId(value) {
        try {
            const raw = value instanceof Element ? value.getAttribute('href') : value;
            const url = new URL(raw, location.origin);
            if (url.protocol !== 'https:' || !['www.torn.com', 'torn.com'].includes(url.hostname.toLowerCase())) return '';
            if (url.username || url.password || !/^\/profiles\.php$/i.test(url.pathname)) return '';
            const ids = [];
            for (const [key, item] of url.searchParams) if (key.toLowerCase() === 'xid') ids.push(validId(item));
            return ids.length === 1 ? ids[0] : '';
        } catch (_) { return ''; }
    }
    function normalText(value) { return String(value || '').replace(/\s+/g, ' ').trim().toLowerCase(); }
    function exactName(value) {
        if (!config.name) return false;
        const text = normalText(value);
        const own = config.name.toLowerCase();
        return text === own || (Boolean(config.id) && text === `${own} [${config.id}]`);
    }
    function excluded(node) { return !node.isConnected || Boolean(node.closest(EXCLUDED)); }
    function nameMatches(node) {
        if (!config.nameFallback || !config.name || excluded(node)) return false;
        const text = node.tagName === 'IMG' ? node.getAttribute('alt') : node.textContent;
        if (!text || text.length > 80 || !exactName(text)) return false;
        const link = node.closest('a[href]');
        // A link with a different ID always beats a matching displayed name.
        if (link && /profiles\.php/i.test(link.getAttribute('href') || '')) {
            const id = profileId(link);
            if (!id || (config.id && id !== config.id)) return false;
        }
        for (const childLink of node.querySelectorAll(PROFILE_SELECTOR)) {
            const id = profileId(childLink);
            if (!id || (config.id && id !== config.id)) return false;
        }
        return true;
    }
    function rowScore(node) {
        if (!(node instanceof HTMLElement) || node.matches('body, html, main, section, article, ul, ol, table, tbody, thead, tfoot')) return 0;
        if (node.matches('.members-list .table-body > li, .faction-info-wrap .table-body > li, .faction-war .enemy, .faction-war .your, .table-body > li')) return 120;
        if (node.matches('tr, [role="row"]')) return 115;
        const cls = Array.from(node.classList);
        if (node.tagName === 'LI' && cls.some(c => /^user\d+$/.test(c))) return 112;
        if (cls.some(c => /^(?:table-row|dataGridRow(?:___.*)?|tableRow(?:___.*)?|userRow(?:___.*)?|playerRow(?:___.*)?|memberRow(?:___.*)?|listRow(?:___.*)?|resultRow(?:___.*)?)$/i.test(c))) return 110;
        if (node.tagName === 'LI' && node.parentElement && node.parentElement.matches('ul, ol, [role="list"]')) {
            if (!/(?:icon|badge|status|action|button|indicator|social|tooltip)/i.test(node.parentElement.className)) return 95;
        }
        if (cls.some(c => /^(?:row|row___\S+|[\w-]+[-_]row|[\w-]+Row___\S+)$/.test(c))) return 84;
        if (cls.some(c => /^(?:(?:user|member|player|list|result|search)(?:Item|Entry|Card)(?:___\S+)?|list-item|user-item|player-item)$/i.test(c))) return 70;
        return 0;
    }
    function findRow(node) {
        let best = null, score = 0, steps = 0;
        for (let item = node; item && item !== document.body && steps < 8; item = item.parentElement, steps++) {
            if (item.matches(EXCLUDED) || item.matches(POST_CONTENT)) break;
            const candidate = rowScore(item);
            if (candidate > score) { best = item; score = candidate; }
            // Never ascend from one real row into an outer row or an enclosing table.
            if (item.matches('tr, [role="row"], .table-body > li')) break;
        }
        if (!best || best.textContent.length > 1800 || best.querySelector(POST_CONTENT)) return null;
        const ids = new Set(Array.from(best.querySelectorAll(PROFILE_SELECTOR), profileId).filter(Boolean));
        if (ids.size > 1) return null; // Mixed-player entries: highlight only the matching name.
        return best;
    }
    function targetFor(node) {
        if (excluded(node)) return null;
        const link = node.closest(PROFILE_SELECTOR);
        // Forum content is NEVER a full-row candidate, even with a page override.
        if (pageDetails().group === 'forums' || node.closest(POST_CONTENT)) return link || null;
        return findRow(node) || link || null;
    }
    function scan() {
        scanTimer = null;
        createPreferencesPanel();
        const next = new Set();
        if (enabledHere()) {
            for (const node of document.querySelectorAll(PROFILE_SELECTOR)) {
                if (config.id && profileId(node) === config.id) {
                    const target = targetFor(node);
                    if (target) next.add(target);
                }
            }
            if (config.nameFallback && config.name) {
                for (const node of document.querySelectorAll(NAME_SELECTOR)) {
                    if (!nameMatches(node)) continue;
                    const target = targetFor(node);
                    if (target) next.add(target);
                }
            }
        }
        // A name nested in a coloured row must not receive another translucent layer.
        for (const node of Array.from(next)) {
            for (let parent = node.parentElement; parent; parent = parent.parentElement) {
                if (next.has(parent)) { next.delete(node); break; }
            }
        }
        for (const node of highlighted) if (!next.has(node)) node.classList.remove(ROW_CLASS);
        for (const node of next) if (!node.classList.contains(ROW_CLASS)) node.classList.add(ROW_CLASS);
        highlighted = next;
    }
    function scheduleScan() {
        if (scanTimer === null) scanTimer = setTimeout(scan, 160);
    }
    function accountLabel() {
        if (config.name && config.id) return `${config.name} [${config.id}]`;
        return config.name || (config.id ? `Player ${config.id}` : 'Not set up');
    }
    function opacityOptions() { return STEPS.map(n => `<option value="${n}">${n}%</option>`).join(''); }
    function isPreferencesPage() { return /^\/preferences\.php$/i.test(location.pathname); }
    function addonPresent() { return Boolean(document.getElementById('smh31-compact-style')); }
    function refreshPanel() {
        const panel = document.getElementById(PANEL_ID);
        if (!panel) return;
        panel.querySelector('#smh2-prefs-account').textContent = accountLabel();
        panel.querySelector('#smh2-prefs-bg').value = config.background;
        panel.querySelector('#smh2-prefs-text').value = config.text;
        panel.querySelector('#smh31-opacity').value = String(config.opacity);
        const status = panel.querySelector('.smh-save-status');
        status.textContent = !storageAvailable ? 'Changes work now, but could not be saved on this device.'
            : addonPresent() ? 'Disable the old Compact Controls add-on and reload Torn.' : '';
    }
    function createPreferencesPanel() {
        const previous = document.getElementById(PANEL_ID);
        if (!isPreferencesPage()) { if (previous) previous.remove(); return; }
        if (previous) return;
        const preferences = document.querySelector('.preferences-container');
        const container = preferences || document.querySelector('#mainContainer .content-wrapper, #mainContainer, main');
        if (!container) return;
        const panel = document.createElement('section');
        panel.id = PANEL_ID;
        panel.innerHTML = `
            <strong>Highlight Myself Everywhere</strong>
            <p id="smh2-prefs-account"></p>
            <div class="smh2-pref-controls">
                <label for="smh2-prefs-bg">Background<input id="smh2-prefs-bg" type="color"></label>
                <label for="smh31-opacity">Opacity<select id="smh31-opacity" title="Background only. Changes save automatically.">${opacityOptions()}</select></label>
                <label for="smh2-prefs-text">Text<input id="smh2-prefs-text" type="color"></label>
            </div>
            <div class="smh-actions">
                <button type="button" id="smh2-prefs-configure">Settings</button>
                <a href="${AUTHOR_URL}" target="_blank" rel="noopener noreferrer" title="Opens Snowmanyayo's Torn profile. No automatic payment.">Tip author ↗</a>
            </div>
            <p class="smh-save-status smh-warning" role="status" aria-live="polite"></p>`;
        if (preferences) preferences.insertAdjacentElement('afterend', panel);
        else container.appendChild(panel);
        refreshPanel();
        for (const [id, key] of [['smh2-prefs-bg', 'background'], ['smh2-prefs-text', 'text'], ['smh31-opacity', 'opacity']]) {
            const input = panel.querySelector('#' + id);
            input.addEventListener(input.tagName === 'SELECT' ? 'change' : 'input', () => saveConfiguration({ [key]: input.value }));
        }
        panel.querySelector('#smh2-prefs-configure').addEventListener('click', () => openSettings());
    }
    function detectAccount() {
        // Only use account/sidebar context. Never assume the first player in a list is the user.
        const links = document.querySelectorAll('#sidebar a[href], #sidebarroot a[href], #sidebarRoot a[href], #header-root [class*="userName"] a[href], #headerRoot [class*="userName"] a[href]');
        const candidates = new Map();
        for (const link of links) {
            const id = profileId(link);
            if (!id) continue;
            const label = (link.querySelector('img[alt]')?.getAttribute('alt') || link.textContent || '').trim().replace(/\s*\[\d+\]$/, '');
            const name = /^(?:profile|my profile|view profile)$/i.test(label) ? '' : validName(label);
            if (!candidates.has(id) || name) candidates.set(id, { id, name });
        }
        return candidates.size === 1 ? candidates.values().next().value : null;
    }
    function openSettings() {
        if (document.getElementById(DIALOG_ID)) return;
        const beforeFocus = document.activeElement;
        const page = pageDetails();
        const overlay = document.createElement('div');
        overlay.id = DIALOG_ID;
        overlay.innerHTML = `
          <div class="smh-dialog" role="dialog" aria-modal="true" aria-labelledby="smh-title">
            <form id="smh-settings-form">
              <h2 id="smh-title">Highlight Myself Everywhere — Settings</h2>
              <label class="smh-check"><input id="smh-enabled" type="checkbox">Enable highlighting</label>
              <label for="smh-player">Your Torn player ID or profile link<input id="smh-player" type="text" autocomplete="off" spellcheck="false" placeholder="Player ID or Torn profile link"></label>
              <label for="smh-name">Username (optional; helps with name-only lists)<input id="smh-name" type="text" autocomplete="off" maxlength="40" spellcheck="false"></label>
              <div class="smh-actions"><button id="smh-detect" type="button">Detect my account</button></div>
              <div class="smh-colours">
                <label>Background<input id="smh-bg" type="color"></label>
                <label>Opacity<select id="smh-opacity">${opacityOptions()}</select></label>
                <label>Text<input id="smh-text" type="color"></label>
              </div>
              <p>Colour and opacity changes save immediately. Opacity affects the background only.</p>
              <fieldset><legend>Where to highlight</legend>${Object.entries(GROUPS).map(([key, label]) => `<label class="smh-check"><input id="smh-group-${key}" type="checkbox">${label}</label>`).join('')}</fieldset>
              <label for="smh-page">This page only: <span id="smh-page-key"></span><select id="smh-page"><option value="default">Use category setting</option><option value="on">Always highlight on this page</option><option value="off">Never highlight on this page</option></select></label>
              <label class="smh-check"><input id="smh-name-fallback" type="checkbox">Match exact usernames in lists without profile links</label>
              <details><summary>Optional: identify yourself with a Public API key</summary>
                <p>A key is not needed when using your player ID. A key entered here is sent only to Torn, used once, and never saved.</p>
                <label for="smh-api-key">Public API key<input id="smh-api-key" type="password" autocomplete="off" spellcheck="false"></label>
                <button id="smh-api-check" type="button">Look up my account</button>
              </details>
              <p id="smh-status" role="status" aria-live="polite"></p>
              <div class="smh-actions"><button type="submit">Save settings</button><button id="smh-close" type="button">Close</button></div>
            </form>
          </div>`;
        document.body.appendChild(overlay);
        const get = id => overlay.querySelector('#' + id);
        const status = (message, warning = false) => {
            if (!overlay.isConnected) return;
            get('smh-status').textContent = message;
            get('smh-status').classList.toggle('smh-warning', warning);
        };
        let pendingRequest = null;
        let closed = false;
        get('smh-enabled').checked = config.enabled;
        get('smh-player').value = config.id;
        get('smh-name').value = config.name;
        get('smh-bg').value = config.background;
        get('smh-opacity').value = String(config.opacity);
        get('smh-text').value = config.text;
        get('smh-name-fallback').checked = config.nameFallback;
        get('smh-page-key').textContent = page.key;
        get('smh-page').value = Object.prototype.hasOwnProperty.call(config.pageOverrides, page.key)
            ? (config.pageOverrides[page.key] ? 'on' : 'off') : 'default';
        for (const key of Object.keys(GROUPS)) get('smh-group-' + key).checked = config.pageSelection[key];
        if (addonPresent()) status('Disable the old Compact Controls add-on and reload Torn.', true);
        const close = () => {
            if (closed) return;
            closed = true;
            if (pendingRequest && typeof pendingRequest.abort === 'function') pendingRequest.abort();
            get('smh-api-key').value = '';
            overlay.remove();
            document.removeEventListener('keydown', keyboard, true);
            dismissSetup();
            dialogClose = null;
            if (beforeFocus instanceof HTMLElement && beforeFocus.isConnected) beforeFocus.focus();
        };
        const keyboard = event => {
            if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
            if (event.key !== 'Tab') return;
            const controls = Array.from(overlay.querySelectorAll('input, select, button, summary, a[href]'))
                .filter(node => !node.disabled && node.getClientRects().length);
            if (!controls.length) return;
            const first = controls[0], last = controls[controls.length - 1];
            if (event.shiftKey && (document.activeElement === first || !overlay.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && (document.activeElement === last || !overlay.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
        };
        dialogClose = close;
        document.addEventListener('keydown', keyboard, true);
        get('smh-close').addEventListener('click', close);
        for (const [id, key] of [['smh-bg', 'background'], ['smh-opacity', 'opacity'], ['smh-text', 'text']]) {
            const input = get(id);
            input.addEventListener(input.tagName === 'SELECT' ? 'change' : 'input', () => {
                const saved = saveConfiguration({ [key]: input.value });
                status(saved ? 'Appearance saved.' : 'Appearance changed, but storage is unavailable.', !saved);
            });
        }
        get('smh-detect').addEventListener('click', () => {
            const account = detectAccount();
            if (!account) { status('Could not identify your account safely. Paste your player ID or profile link instead.', true); return; }
            get('smh-player').value = account.id;
            get('smh-name').value = account.name;
            status('Account detected. Check the details, then choose Save settings.');
        });
        get('smh-settings-form').addEventListener('submit', event => {
            event.preventDefault();
            const input = get('smh-player').value.trim();
            const id = validId(input) || profileId(input);
            const enteredName = get('smh-name').value.trim();
            const name = validName(enteredName);
            if (input && !id) { status('Enter a valid Torn player ID or a Torn profile link containing XID.', true); return; }
            if (enteredName && !name) { status('Use your exact Torn username: letters, numbers, underscores or hyphens.', true); return; }
            if (!id && !name && get('smh-enabled').checked) { status('Enter a player ID or username before enabling highlighting.', true); return; }
            if (!id && name && !get('smh-name-fallback').checked && get('smh-enabled').checked) { status('A player ID is needed when username matching is switched off.', true); return; }
            const pageSelection = {};
            for (const key of Object.keys(GROUPS)) pageSelection[key] = get('smh-group-' + key).checked;
            const pageOverrides = { ...config.pageOverrides };
            const choice = get('smh-page').value;
            if (choice === 'default') delete pageOverrides[page.key];
            else pageOverrides[page.key] = choice === 'on';
            const saved = saveConfiguration({ id, name, enabled: get('smh-enabled').checked,
                nameFallback: get('smh-name-fallback').checked, pageSelection, pageOverrides });
            if (saved) close();
            else status('Settings applied to this page, but storage is unavailable. You can close this window.', true);
        });
        get('smh-api-check').addEventListener('click', () => {
            let key = get('smh-api-key').value.trim();
            get('smh-api-key').value = '';
            if (!/^[a-z0-9]{16}$/i.test(key)) { status('Enter a valid 16-character Torn API key, or use your player ID instead.', true); return; }
            if (typeof GM_xmlhttpRequest !== 'function') { key = ''; status('This userscript manager does not provide API requests. Use your profile link instead.', true); return; }
            get('smh-api-check').disabled = true;
            status('Looking up your account with Torn...');
            const finish = (message, warning) => {
                pendingRequest = null;
                if (closed) return;
                get('smh-api-check').disabled = false;
                status(message, warning);
            };
            try {
                pendingRequest = GM_xmlhttpRequest({
                    method: 'GET', url: API_URL + '?comment=highlight-myself-setup',
                    headers: { Authorization: 'ApiKey ' + key }, anonymous: true, timeout: 12000,
                    onload: response => {
                        if (closed) return;
                        let data;
                        try { data = JSON.parse(response.responseText); }
                        catch (_) { finish('Torn returned an unreadable response. Use your player ID or try again.', true); return; }
                        if (data && data.error) { finish('Torn rejected the API request. Check the key or use your player ID.', true); return; }
                        if (response.status < 200 || response.status >= 300) { finish('Torn could not complete the request (HTTP ' + response.status + ').', true); return; }
                        const profile = data && (data.profile || data);
                        const id = validId(profile && (profile.id || profile.player_id));
                        if (!id) { finish('No player ID was returned. Use your profile link instead.', true); return; }
                        get('smh-player').value = id;
                        get('smh-name').value = validName(profile.name || profile.playername);
                        finish('Account found. Check the details, then choose Save settings.', false);
                    },
                    onerror: () => finish('Could not reach Torn. Use your player ID or try again.', true),
                    ontimeout: () => finish('The Torn request timed out. Use your player ID or try again.', true),
                    onabort: () => finish('Lookup cancelled.', false)
                });
            } catch (_) { finish('The request could not start. Use your player ID instead.', true); }
            key = '';
        });
        get('smh-player').focus();
    }

    function insideUI(node) {
        const el = node instanceof Element ? node : node.parentElement;
        return Boolean(el && el.closest(`#${PANEL_ID}, #${DIALOG_ID}, #${STYLE_ID}`));
    }
    function classWithoutMarker(value) {
        return String(value || '').split(/\s+/).filter(c => c && c !== ROW_CLASS).sort().join(' ');
    }
    function start() {
        if (!document.body) return;
        // Remove markers left on the page by a previous injection of this highlighter.
        for (const node of document.querySelectorAll('.' + ROW_CLASS)) node.classList.remove(ROW_CLASS);
        scan();
        const observer = new MutationObserver(changes => {
            for (const change of changes) {
                if (insideUI(change.target)) continue;
                if (change.type === 'attributes') {
                    if (change.attributeName === 'class' && classWithoutMarker(change.oldValue) === classWithoutMarker(change.target.className)) continue;
                    scheduleScan(); break;
                }
                if (change.type === 'characterData') {
                    const el = change.target.parentElement;
                    if (el && (exactName(change.oldValue) || exactName(change.target.nodeValue) || el.closest('.' + ROW_CLASS))) { scheduleScan(); break; }
                } else if (Array.from(change.addedNodes).concat(Array.from(change.removedNodes)).some(node =>
                    !insideUI(node) && (node.nodeType === Node.ELEMENT_NODE || (node.nodeType === Node.TEXT_NODE && (exactName(node.nodeValue) || change.target.closest?.('.' + ROW_CLASS)))))) {
                    scheduleScan(); break;
                }
            }
        });
        observer.observe(document.body, { subtree: true, childList: true, attributes: true,
            attributeFilter: ['href', 'alt', 'class'], attributeOldValue: true, characterData: true, characterDataOldValue: true });
        let lastURL = location.href;
        function routeChanged() {
            if (location.href === lastURL) return;
            lastURL = location.href;
            if (dialogClose) dialogClose();
            scheduleScan();
        }
        window.addEventListener('hashchange', routeChanged);
        window.addEventListener('popstate', routeChanged);
        // Lightweight location check also catches history.pushState without patching Torn's functions.
        setInterval(routeChanged, 1000);
        if (typeof GM_registerMenuCommand === 'function') GM_registerMenuCommand('Highlight Myself — Settings', () => openSettings());
        const dismissed = gmRead(DISMISSED_KEY, false) || localRead(DISMISSED_KEY) === 'true';
        if (!config.id && !config.name && !dismissed) openSettings();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
})();
