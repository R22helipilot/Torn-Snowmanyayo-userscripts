// ==UserScript==
// @name         Torn - City Finds Enhanced
// @namespace    https://www.torn.com/userscripts/snowmanyayo/city-finds-enhanced
// @version      1.3.2
// @description  Automatic city-map panel, clear item highlights, a minute countdown and optional finds summary. Local API-key storage; manual collection only.
// @author       Snowmanyayo [4465060]
// @license      MIT
// @match        https://www.torn.com/city.php*
// @match        https://torn.com/city.php*
// @match        https://www.torn.com/preferences.php*
// @match        https://torn.com/preferences.php*
// @run-at       document-idle
// @grant        unsafeWindow
// @grant        GM_addElement
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        GM.deleteValue
// @grant        GM_addStyle
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @connect      api.torn.com
// @noframes
// ==/UserScript==

(() => {
    'use strict';

    /*
     * Copyright (c) 2026 Snowmanyayo. MIT licence.
     * Reads the City Map only while it is visible and focused.
     * No automatic collection, synthetic clicks, map refreshes or external libraries.
     * Optional, explicitly requested API reads go ONLY to https://api.torn.com.
     * Save & load stores the entered API key in this browser's userscript storage.
     * A labelled site-localStorage fallback is used only if manager storage is absent.
     * The key is sent ONLY to Torn API, never to the map-access bridge or another service.
     * Finds history and prices remain in page memory, never persisted by this script.
     * Appearance preferences and the summary open/closed state use localStorage.
     * A page-context bridge reads only the already-loaded map; it makes no requests.
     * Official references: https://wiki.torn.com/wiki/Awareness
     * https://wiki.torn.com/wiki/TC_Time
     * https://www.torn.com/swagger.php and https://www.torn.com/rules.php
     */

    const page = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    const STORAGE = 'city-finds-enhanced.highlight.v1';
    const PANEL_ID = 'cfe-panel';
    const SETTINGS_STORAGE = 'city-finds-enhanced.settings.v1';
    const AUTHOR_URL = 'https://www.torn.com/profiles.php?XID=4465060';
    const IS_PREFERENCES = location.pathname === '/preferences.php';
    if (!IS_PREFERENCES && location.pathname !== '/city.php') return;
    const INTERVAL = 800;
    const INSTANCE = 'data-city-finds-enhanced-running';
    if (document.documentElement.hasAttribute(INSTANCE) || document.getElementById(PANEL_ID)) return;
    document.documentElement.setAttribute(INSTANCE, '1.3.2');

    let highlight = true;
    try { highlight = localStorage.getItem(STORAGE) !== 'off'; } catch (_) {}

    const DEFAULT_SETTINGS = Object.freeze({
        ringColour: '#9dff3d', selectedColour: '#ffdf41', accentColour: '#a8ff72',
        historyOpen: false
    });
    function normaliseSettings(value) {
        const saved = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
        const clean = {};
        for (const [key, fallback] of Object.entries(DEFAULT_SETTINGS)) {
            clean[key] = typeof fallback === 'boolean'
                ? (typeof saved[key] === 'boolean' ? saved[key] : fallback)
                : (typeof saved[key] === 'string' && /^#[0-9a-f]{6}$/i.test(saved[key])
                    ? saved[key].toLowerCase() : fallback);
        }
        return clean;
    }
    function loadSettings() {
        try { return normaliseSettings(JSON.parse(localStorage.getItem(SETTINGS_STORAGE) || '{}')); }
        catch (_) { return normaliseSettings(null); }
    }
    let settings = loadSettings();
    let settingsSaved = true;
    let onSettingsChanged = () => {};
    const settingsViews = new Set();

    function applyAppearance() {
        const html = document.documentElement;
        html.style.setProperty('--cfe-ring-colour', settings.ringColour);
        html.style.setProperty('--cfe-selected-colour', settings.selectedColour);
        html.style.setProperty('--cfe-accent-colour', settings.accentColour);
        html.classList.remove('cfe-plain-status');
        html.classList.add('cfe-no-motion');
    }
    function refreshSettingsViews() {
        for (const view of settingsViews) {
            for (const control of view.querySelectorAll('[data-cfe-setting]')) {
                const key = control.dataset.cfeSetting;
                if (control.type === 'checkbox') control.checked = key === 'highlight' ? highlight : settings[key];
                else control.value = settings[key];
            }
            const message = view.querySelector('.cfe-save-status');
            if (message) {
                message.hidden = settingsSaved;
                message.textContent = settingsSaved ? ''
                    : 'Changes apply here, but browser storage is unavailable; they may not survive a reload.';
            }
        }
    }
    function saveSettings(patch = {}, nextHighlight = highlight) {
        settings = normaliseSettings({ ...settings, ...patch });
        highlight = Boolean(nextHighlight);
        settingsSaved = true;
        try {
            localStorage.setItem(SETTINGS_STORAGE, JSON.stringify(settings));
            localStorage.setItem(STORAGE, highlight ? 'on' : 'off');
        } catch (_) { settingsSaved = false; }
        applyAppearance();
        refreshSettingsViews();
        onSettingsChanged();
    }
    window.addEventListener('storage', event => {
        if (event.key !== null && event.key !== SETTINGS_STORAGE && event.key !== STORAGE) return;
        settings = loadSettings();
        try { highlight = localStorage.getItem(STORAGE) !== 'off'; } catch (_) {}
        applyAppearance();
        refreshSettingsViews();
        onSettingsChanged();
    });
    applyAppearance();

    const css = `
        #cfe-panel { box-sizing:border-box; width:100%; margin:5px 0 8px;
            padding:9px 11px; background:#222; color:#eee; border:1px solid #666;
            border-radius:6px; font:13px/1.4 Arial,sans-serif; }
        #cfe-panel *, #cfe-panel *::before, #cfe-panel *::after { box-sizing:border-box; }
        #cfe-panel[hidden], #cfe-panel [hidden] { display:none !important; }
        #cfe-panel .cfe-top, #cfe-panel .cfe-controls { display:flex; flex-wrap:wrap;
            gap:8px; align-items:center; justify-content:space-between; }
        #cfe-panel .cfe-controls { justify-content:flex-end; }
        #cfe-panel .cfe-title { font-size:14px; font-weight:bold; color:var(--cfe-accent-colour,#a8ff72); }
        #cfe-panel button { appearance:none; min-height:29px; padding:4px 9px;
            color:#fff; background:#414141; border:1px solid #777; border-radius:4px;
            font:inherit; cursor:pointer; }
        #cfe-panel button:hover:not(:disabled), #cfe-panel button:focus-visible {
            background:#555; outline:2px solid var(--cfe-accent-colour,#a8ff72); outline-offset:1px; }
        #cfe-panel button:disabled { opacity:.55; cursor:default; }
        #cfe-panel label { display:inline-flex; gap:5px; align-items:center; cursor:pointer; }
        #cfe-panel input { accent-color:var(--cfe-accent-colour,#a8ff72); }
        #cfe-panel .cfe-status { margin:5px 0 0; color:#ccc; overflow-wrap:anywhere; }
        #cfe-panel .cfe-note { margin-top:4px; color:#ffe09a; overflow-wrap:anywhere; }
        #cfe-panel .cfe-list { max-height:184px; overflow:auto; margin:7px 0 0;
            padding:0; list-style:none; }
        #cfe-panel .cfe-row { display:flex; justify-content:space-between; align-items:center;
            gap:8px; padding:5px 2px; border-top:1px solid #444; }
        #cfe-panel .cfe-row.cfe-active { color:#ffe09a; }
        #cfe-panel .cfe-label { min-width:0; overflow-wrap:anywhere; }
        #cfe-panel .cfe-summary, #cfe-panel .cfe-api { margin-top:7px; padding-top:7px;
            border-top:1px solid #555; overflow-wrap:anywhere; }
        #cfe-panel .cfe-summary-line { margin:3px 0; }
        #cfe-panel .cfe-muted { color:#ccc; }
        #cfe-panel .cfe-api summary { cursor:pointer; padding:3px 0; }
        #cfe-panel .cfe-api form { margin:7px 0 0; display:flex; gap:7px;
            flex-wrap:wrap; align-items:center; }
        #cfe-panel .cfe-api input[type="password"], #cfe-panel .cfe-api select {
            box-sizing:border-box; min-height:32px; max-width:100%; min-width:0;
            padding:5px 7px; border:1px solid #777; border-radius:4px;
            background:#333; color:#fff; font:inherit; }
        #cfe-panel .cfe-api input[type="password"] { width:180px; }
        #cfe-panel .cfe-api select { flex:1 1 220px; }
        #cfe-panel .cfe-api a { color:var(--cfe-accent-colour,#a8ff72); }
        #cfe-panel .cfe-api-help { margin:6px 0 0; }
        @media (max-width:600px) {
            #cfe-panel .cfe-controls { justify-content:flex-start; }
            #cfe-panel button { min-height:40px; }
            #cfe-panel .cfe-api input[type="password"] { flex:1 1 160px; }
        }
        .cfe-ring, .cfe-ring * { pointer-events:none !important; }
        .cfe-ring { background:transparent !important; border:3px solid var(--cfe-ring-colour,#9dff3d) !important;
            border-radius:50% !important; box-shadow:0 0 0 3px #111, 0 0 15px 4px var(--cfe-ring-colour,#9dff3d);
            box-sizing:border-box !important; }
        .cfe-ring.cfe-selected { border-color:var(--cfe-selected-colour,#ffdf41) !important;
            box-shadow:0 0 0 4px #111, 0 0 17px 6px var(--cfe-selected-colour,#ffdf41); }
        .cfe-ring .cfe-number { position:absolute; top:-9px; right:-9px; min-width:20px;
            padding:2px 4px; border-radius:9px; background:#111; border:1px solid var(--cfe-ring-colour,#9dff3d);
            color:#fff; text-align:center; font:bold 11px/1.2 Arial,sans-serif; }
        .cfe-native-glow { outline:3px solid var(--cfe-ring-colour,#9dff3d) !important; outline-offset:5px !important;
            box-shadow:0 0 0 8px #111, 0 0 14px 12px var(--cfe-ring-colour,#9dff3d) !important;
            border-radius:50% !important; }
        .cfe-native-selected { outline:3px solid var(--cfe-selected-colour,#ffdf41) !important; outline-offset:6px !important;
            box-shadow:0 0 0 9px #111, 0 0 17px 13px var(--cfe-selected-colour,#ffdf41) !important;
            border-radius:50% !important; }

        /* Status changes are text updates, not rebuilt widgets or flashing banners. */
        #cfe-panel .cfe-map-status { margin-top:8px; padding:8px 10px; border:1px solid #42634c;
            border-left:3px solid var(--cfe-accent-colour,#a8ff72); border-radius:5px;
            background:linear-gradient(110deg,rgba(100,180,70,.13),rgba(63,160,211,.09)); color:#eee; }
        #cfe-panel .cfe-status-top, #cfe-panel .cfe-spawn-row { display:flex; flex-wrap:wrap;
            gap:6px 10px; align-items:center; }
        #cfe-panel .cfe-state-tag { display:inline-flex; align-items:center; gap:6px; flex-shrink:0;
            padding:2px 8px; border-radius:12px; border:1px solid #648258;
            color:var(--cfe-accent-colour,#a8ff72); font-weight:bold; }
        #cfe-panel .cfe-live-dot { width:6px; height:6px; border-radius:50%; background:currentColor;
            animation:none; }
        #cfe-panel .cfe-status-message { min-width:0; }
        #cfe-panel .cfe-spawn-row { margin-top:7px; justify-content:space-between; }
        #cfe-panel .cfe-spawn-time { color:#95d6ff; }
        #cfe-panel .cfe-countdown { display:inline-flex; gap:6px; flex-wrap:wrap; align-items:center;
            border:1px solid #897449; border-radius:4px; padding:3px 8px; background:rgba(255,202,81,.08);
            color:#ffe09a; font-variant-numeric:tabular-nums; }
        #cfe-panel .cfe-countdown strong { font:inherit; font-weight:bold; }
        #cfe-panel .cfe-progress { height:4px; margin-top:8px; overflow:hidden; border-radius:3px;
            background:#384447; }
        #cfe-panel .cfe-progress-fill { display:block; width:0; height:100%;
            background:linear-gradient(90deg,var(--cfe-accent-colour,#a8ff72),#78c9ff);
            transition:none; }
        #cfe-panel .cfe-status-footnote, #cfe-panel .cfe-status-warnings { margin-top:5px; color:#c9d1d5; }
        #cfe-panel .cfe-status-warnings { color:#ffe09a; }
        #cfe-panel .cfe-map-status[data-state="unknown"], #cfe-panel .cfe-map-status[data-state="rollover"],
        #cfe-panel .cfe-map-status[data-state="error"] { border-color:#8b784f;
            background:linear-gradient(110deg,rgba(255,190,60,.12),rgba(63,160,211,.06)); }
        #cfe-panel .cfe-map-status[data-state="unknown"] .cfe-state-tag,
        #cfe-panel .cfe-map-status[data-state="rollover"] .cfe-state-tag,
        #cfe-panel .cfe-map-status[data-state="error"] .cfe-state-tag { color:#ffe09a; border-color:#8b784f; }
        #cfe-panel .cfe-map-value { display:flex; flex-wrap:wrap; align-items:center; gap:4px 9px; margin-top:7px; }
        #cfe-panel .cfe-value-chip { padding:3px 8px; border:1px solid #4c6a55; border-radius:4px;
            background:rgba(110,190,100,.08); color:#d5f3d1; }
        #cfe-panel .cfe-value-chip strong { color:var(--cfe-accent-colour,#a8ff72); }
        #cfe-panel .cfe-price-stamp { color:#b8c3ca; }
        #cfe-panel .cfe-summary > summary, #cfe-panel .cfe-settings > summary,
        #cfe-panel .cfe-api > summary { cursor:pointer; padding:5px 0; color:#e5edf2; }
        #cfe-panel .cfe-summary > summary::marker, #cfe-panel .cfe-settings > summary::marker,
        #cfe-panel .cfe-api > summary::marker { color:var(--cfe-accent-colour,#a8ff72); }
        #cfe-panel summary:focus-visible { outline:2px solid var(--cfe-accent-colour,#a8ff72); outline-offset:2px; }
        #cfe-panel .cfe-summary-body { padding:4px 0; }
        #cfe-panel .cfe-tabs { display:flex; flex-wrap:wrap; gap:0 14px; align-items:flex-start; }
        #cfe-panel .cfe-tabs > details { min-width:0; flex:1 1 290px; }
        #cfe-panel .cfe-settings { margin-top:7px; padding-top:7px; border-top:1px solid #555; }
        #cfe-panel .cfe-settings-content, #cfe-preferences-card .cfe-settings-content {
            display:grid; gap:8px; padding-top:6px; min-width:0; }
        #cfe-panel .cfe-settings-colours, #cfe-preferences-card .cfe-settings-colours {
            display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; align-items:end; }
        #cfe-panel .cfe-colour-label, #cfe-preferences-card .cfe-colour-label {
            display:flex; flex-direction:column; align-items:flex-start; gap:4px; min-width:0; }
        #cfe-panel .cfe-settings-content input[type="color"], #cfe-preferences-card input[type="color"] {
            width:48px; height:36px; padding:2px; cursor:pointer; background:#eee; border:1px solid #777; }
        #cfe-panel .cfe-settings-check, #cfe-preferences-card .cfe-settings-check {
            display:flex; align-items:center; justify-content:flex-start; gap:6px; cursor:pointer; }
        #cfe-panel .cfe-settings-check input, #cfe-preferences-card .cfe-settings-check input {
            margin:0; flex:0 0 auto; accent-color:var(--cfe-accent-colour,#a8ff72); }
        #cfe-panel .cfe-settings-actions, #cfe-preferences-card .cfe-settings-actions {
            display:flex; gap:7px 12px; align-items:center; flex-wrap:wrap; }
        #cfe-panel .cfe-settings a { color:var(--cfe-accent-colour,#a8ff72); text-decoration:underline; }
        #cfe-panel .cfe-save-status, #cfe-preferences-card .cfe-save-status {
            margin:0; color:#ced5da; overflow-wrap:anywhere; }
        #cfe-panel .cfe-save-status[hidden], #cfe-preferences-card .cfe-save-status[hidden] {
            display:none !important; }
        #cfe-preferences-row { display:flex; flex-wrap:wrap; gap:0 12px; align-items:flex-start;
            width:100%; min-width:0; box-sizing:border-box; clear:both; }
        #cfe-preferences-card { flex:0 1 calc(50% - 12px); width:calc(50% - 12px);
            min-width:min(340px,100%); max-width:100%; margin:12px 0; padding:8px;
            border-radius:5px; background:#34383e; color:#fff; box-sizing:border-box;
            font:inherit; text-align:left; line-height:1.35; display:grid; gap:5px; }
        #cfe-preferences-card *, #cfe-preferences-card *::before, #cfe-preferences-card *::after { box-sizing:border-box; }
        #cfe-preferences-card p, #cfe-preferences-card strong { margin:0; overflow-wrap:anywhere; }
        #cfe-preferences-card button, #cfe-preferences-card input { font:inherit; max-width:100%; }
        #cfe-preferences-card button { min-height:36px; padding:4px 10px; cursor:pointer;
            background:#485564; color:#fff; border:1px solid #a1aab3; border-radius:5px; white-space:normal; }
        #cfe-preferences-card a { color:#fff; text-decoration:underline; min-height:36px;
            display:inline-flex; align-items:center; }
        /* Keep the support link readable when a separate player-highlighting tool marks it. */
        #cfe-preferences-card .cfe-tip-author, #cfe-panel .cfe-tip-author {
            background:transparent !important; background-image:none !important; }
        #cfe-preferences-card .cfe-tip-author { color:#fff !important; }
        #cfe-panel .cfe-tip-author { color:var(--cfe-accent-colour,#a8ff72) !important; }
        #cfe-preferences-card summary { cursor:pointer; padding:5px 0; color:#fff; }
        #cfe-preferences-card summary::marker { color:var(--cfe-accent-colour,#a8ff72); }
        #cfe-preferences-card :is(button,input,a,summary):focus-visible { outline:2px solid #fff; outline-offset:2px; }
        #cfe-preferences-card .cfe-preferences-intro { color:#d0d7dc; }
        #cfe-panel .cfe-api-privacy { font-size:11px; line-height:1.45; }
        #cfe-panel.cfe-fullscreen-panel { position:absolute !important; top:8px; left:8px;
            right:56px; width:auto; max-height:45%; overflow:auto; z-index:1100; margin:0; }
        @media (max-width:600px) {
            #cfe-panel .cfe-summary > summary, #cfe-panel .cfe-settings > summary,
            #cfe-panel .cfe-api > summary, #cfe-preferences-card summary { min-height:40px; display:list-item; padding:9px 0; }
            #cfe-preferences-card { flex-basis:100%; width:100%; }
            #cfe-preferences-card button { min-height:40px; }
        }
    `;
    let styled = false;
    try {
        if (typeof GM_addStyle === 'function') { GM_addStyle(css); styled = true; }
    } catch (_) { /* Use a native style element when the manager rejects styling. */ }
    if (!styled) {
        const style = document.createElement('style');
        style.textContent = css;
        (document.head || document.documentElement).appendChild(style);
    }

    const make = (tag, className, text) => {
        const el = document.createElement(tag);
        if (className) el.className = className;
        if (text !== undefined) el.textContent = text;
        return el;
    };
    const button = text => {
        const el = make('button', '', text);
        el.type = 'button';
        return el;
    };

    function tipLink() {
        const link = make('a', 'cfe-tip-author', 'Tip author ↗');
        link.href = AUTHOR_URL;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.title = "Opens Snowmanyayo's Torn profile. Any tip is optional and must be sent manually.";
        return link;
    }

    function buildSettings(prefix, includeTip = true) {
        const content = make('div', 'cfe-settings-content');
        const colours = make('div', 'cfe-settings-colours');
        for (const [key, title] of [['ringColour', 'Map highlights'], ['selectedColour', 'Selected item'], ['accentColour', 'Status accent']]) {
            const label = make('label', 'cfe-colour-label', title);
            const input = make('input');
            input.type = 'color'; input.id = `${prefix}-${key}`; input.dataset.cfeSetting = key;
            label.htmlFor = input.id;
            input.value = settings[key];
            input.addEventListener('input', () => saveSettings({ [key]:input.value }));
            label.appendChild(input); colours.appendChild(label);
        }
        content.appendChild(colours);
        for (const [key, title] of [
            ['highlight', 'Highlight all map items']
        ]) {
            const label = make('label', 'cfe-settings-check');
            const input = make('input');
            input.type = 'checkbox'; input.id = `${prefix}-${key}`; input.dataset.cfeSetting = key;
            input.checked = key === 'highlight' ? highlight : settings[key];
            input.addEventListener('change', () => key === 'highlight'
                ? saveSettings({}, input.checked) : saveSettings({ [key]:input.checked }));
            label.append(input, document.createTextNode(title)); content.appendChild(label);
        }
        const actions = make('div', 'cfe-settings-actions');
        const reset = button('Reset appearance');
        reset.addEventListener('click', () => saveSettings(DEFAULT_SETTINGS, true));
        actions.appendChild(reset);
        if (includeTip) actions.appendChild(tipLink());
        content.appendChild(actions);
        const saveStatus = make('p', 'cfe-save-status');
        saveStatus.setAttribute('role', 'status');
        content.appendChild(saveStatus);
        settingsViews.add(content);
        refreshSettingsViews();
        return content;
    }

    function initialisePreferences() {
        const card = make('section');
        card.id = 'cfe-preferences-card';
        card.setAttribute('aria-label', 'City Finds Enhanced settings');
        card.append(make('strong', '', 'City Finds Enhanced'),
            make('p', '', 'Snowmanyayo [4465060]'),
            make('p', 'cfe-preferences-intro', 'Map colours and item highlights. The map panel starts automatically.'));
        const details = make('details', 'cfe-preferences-settings');
        details.append(make('summary', '', 'Settings'), buildSettings('cfe-prefs', false));
        const actions = make('div', 'cfe-settings-actions');
        actions.appendChild(tipLink());
        const mapLink = make('a', '', 'Open City Map ↗');
        mapLink.href = '/city.php'; mapLink.target = '_blank'; mapLink.rel = 'noopener noreferrer';
        actions.appendChild(mapLink);
        card.append(details, actions);
        const row = make('div');
        row.id = 'cfe-preferences-row';
        let scheduled = false;
        function mount() {
            scheduled = false;
            // This exact, stable ID is supplied by the user's existing preferences card.
            // Moving its DOM node preserves its controls and listeners; its CSS/font is not changed.
            const companion = document.getElementById('smh2-preferences-panel');
            const preferences = document.querySelector('.preferences-container');
            const host = document.querySelector('#mainContainer .content-wrapper, #mainContainer, main');
            if (!row.isConnected) {
                if (companion?.isConnected && companion.parentElement !== row) companion.before(row);
                else if (preferences?.isConnected) preferences.after(row);
                else if (host) host.appendChild(row);
                else return;
            }
            const previousCompanion = row.querySelector('#smh2-preferences-panel');
            if (companion && previousCompanion && companion !== previousCompanion) previousCompanion.remove();
            if (companion?.isConnected && companion.parentElement !== row && !companion.contains(row)) row.prepend(companion);
            if (card.parentElement !== row) row.appendChild(card);
        }
        const observer = new MutationObserver(() => {
            if (scheduled) return;
            scheduled = true;
            window.setTimeout(mount, 100);
        });
        observer.observe(document.body || document.documentElement, { childList:true, subtree:true });
        window.addEventListener('pagehide', event => { if (!event.persisted) observer.disconnect(); });
        mount();
    }
    if (IS_PREFERENCES) {
        initialisePreferences();
        return; // No map scans, API controls or API requests on the settings page.
    }

    // History stays in page memory. A key is saved only when Save & load is pressed.
    const panel = make('section');
    panel.id = PANEL_ID;
    panel.setAttribute('aria-label', 'City Finds Enhanced');
    panel.hidden = true;
    const top = make('div', 'cfe-top');
    const heading = make('div', 'cfe-title', 'City Finds Enhanced');
    const controls = make('div', 'cfe-controls');
    const checkbox = make('input');
    checkbox.type = 'checkbox';
    checkbox.checked = highlight;
    const label = make('label');
    label.append(checkbox, document.createTextNode('Highlight all'));
    const scanButton = button('Scan now');
    const listButton = button('Hide list');
    listButton.setAttribute('aria-expanded', 'true');
    controls.append(label, scanButton, listButton);
    top.append(heading, controls);
    const status = make('div', 'cfe-status cfe-map-status');
    const statusTop = make('div', 'cfe-status-top');
    const stateTag = make('span', 'cfe-state-tag');
    const liveDot = make('span', 'cfe-live-dot');
    liveDot.setAttribute('aria-hidden', 'true');
    const stateLabel = make('span');
    stateTag.append(liveDot, stateLabel);
    const statusMessage = make('span', 'cfe-status-message');
    statusTop.append(stateTag, statusMessage);
    const spawnRow = make('div', 'cfe-spawn-row');
    const spawnTime = make('span', 'cfe-spawn-time');
    const countdown = make('span', 'cfe-countdown');
    countdown.appendChild(document.createTextNode('Next chance in '));
    const countdownValue = make('strong', 'cfe-countdown-value');
    countdown.appendChild(countdownValue);
    spawnRow.append(spawnTime, countdown);
    const progress = make('div', 'cfe-progress');
    progress.setAttribute('role', 'progressbar');
    progress.setAttribute('aria-label', 'Time elapsed towards the next normal daily spawn chance; not a probability');
    progress.setAttribute('aria-valuemin', '0'); progress.setAttribute('aria-valuemax', '100');
    progress.title = 'Time elapsed in this Torn day. This is not an item-spawn probability.';
    const progressFill = make('span', 'cfe-progress-fill');
    progress.appendChild(progressFill);
    const statusFootnote = make('div', 'cfe-status-footnote');
    const statusWarnings = make('div', 'cfe-status-warnings');
    status.append(statusTop, spawnRow, progress, statusFootnote, statusWarnings);
    const note = make('div', 'cfe-note');
    note.setAttribute('role', 'status');
    note.hidden = true;
    const list = make('ul', 'cfe-list');
    list.id = 'cfe-list';
    listButton.setAttribute('aria-controls', list.id);
    const mapValue = make('div', 'cfe-status cfe-map-value');
    const valueChip = make('span', 'cfe-value-chip');
    const valueLabel = make('span');
    const valueAmount = make('strong');
    valueChip.append(valueLabel, valueAmount);
    const priceStamp = make('span', 'cfe-price-stamp');
    mapValue.append(valueChip, priceStamp);
    mapValue.hidden = true;
    const historyBox = make('details', 'cfe-summary');
    historyBox.open = settings.historyOpen;
    const historyHeading = make('summary', '', 'Recent finds — API summary');
    const historyBody = make('div', 'cfe-summary-body');
    historyBox.append(historyHeading, historyBody);
    historyBox.hidden = true;
    historyBox.setAttribute('aria-label', 'Recent city finds summary');
    const apiDetails = make('details', 'cfe-api');
    const apiHeading = make('summary', '', 'Finds summary / prices (optional API)');
    const apiHelp = make('p', 'cfe-api-help cfe-muted',
        'Highlighting needs no key. For prices, a Public key is enough. For history, use a Custom key with user:log (City find only), torn:logtypes and torn:items, or a Full Access key.');
    const apiForm = make('form');
    const apiKey = make('input');
    apiKey.type = 'password';
    apiKey.placeholder = 'Your Torn API key';
    apiKey.setAttribute('aria-label', 'Your Torn API key; saved locally when you press Save & load');
    apiKey.autocomplete = 'off';
    apiKey.spellcheck = false;
    apiKey.setAttribute('autocapitalize', 'none');
    apiKey.maxLength = 16;
    const apiMode = make('select');
    apiMode.setAttribute('aria-label', 'API summary mode');
    for (const [value, title] of [
        ['history', '30-day finds summary + prices'],
        ['prices', 'Item prices only (Public key)']
    ]) {
        const option = make('option', '', title);
        option.value = value;
        apiMode.appendChild(option);
    }
    const apiLoad = button('Save & load');
    apiLoad.type = 'submit';
    const apiCancel = button('Cancel');
    apiCancel.hidden = true;
    const apiClear = button('Clear summary');
    const apiForget = button('Forget key');
    apiForget.hidden = true;
    apiForm.append(apiKey, apiMode, apiLoad, apiCancel, apiClear, apiForget);
    const apiMessage = make('div', 'cfe-status');
    apiMessage.setAttribute('role', 'status');
    const apiPrivacy = make('p', 'cfe-api-help cfe-muted cfe-api-privacy');
    const privacyText = make('span');
    const storageWarning = make('span');
    const apiDocs = make('a', '', 'Torn API / Custom Key Builder');
    apiDocs.href = 'https://www.torn.com/api.html';
    apiDocs.target = '_blank';
    apiDocs.rel = 'noopener noreferrer';
    apiPrivacy.append(privacyText, storageWarning, document.createTextNode(' '), apiDocs);
    apiDetails.append(apiHeading, apiHelp, apiForm, apiMessage, apiPrivacy);
    const settingsDetails = make('details', 'cfe-settings');
    settingsDetails.append(make('summary', '', 'Settings'), buildSettings('cfe-map'));
    const tabs = make('div', 'cfe-tabs');
    tabs.append(apiDetails, settingsDetails);
    panel.append(top, status, note, mapValue, list, historyBox, tabs);

    const DAY_MS = 86400000;
    const API_BASE = 'https://api.torn.com/v2/';
    const MAX_LOG_PAGES = 20; // At most 2,000 records per user-requested refresh.
    const API_GAP_MS = 1100; // At most one request per 1.1 seconds from this script.
    let catalogue = new Map();
    let catalogueAt = 0;
    let historySnapshot = null;
    let apiJob = null;
    let lastApiRequestAt = -API_GAP_MS;
    let lastApiStartAt = 0;
    let historySignature = '';
    let mapDay = null;
    let emptySince = null;
    let emptySamples = 0;



    let root = null;
    let map = null;
    let entries = [];
    let selectedKey = null;
    let renderSignature = '';
    let overlayMap = null;
    const overlays = new Map();
    const marked = new Set();
    const nativeKeys = new WeakMap();
    let nextNativeKey = 0;
    let previousError = '';
    let windowActive = true;
    const touchEnvironment = (navigator.maxTouchPoints || 0) > 0 ||
        (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
    let bridgeSnapshot = null;
    let usingBridge = false;
    let readerStarted = performance.now();


    function isActive() {
        if (location.pathname !== '/city.php' || document.visibilityState === 'hidden' || !windowActive) return false;
        // Some touch WebViews report no DOM focus until the first tap. Visibility plus
        // explicit blur/pagehide tracking avoids making a tap a prerequisite to startup.
        return typeof document.hasFocus !== 'function' || document.hasFocus() || touchEnvironment;
    }

    function isVisible(el) {
        if (!el || !el.isConnected || !el.getClientRects().length) return false;
        const rect = el.getBoundingClientRect();
        const style = window.getComputedStyle(el);
        return rect.width > 0 && rect.height > 0 &&
            style.visibility !== 'hidden' && style.display !== 'none' && !el.closest('[hidden]');
    }

    function getContext() {
        let runtime = null;
        let candidateMap = null;
        let container = null;
        // Read every supported realm independently: an inaccessible unsafeWindow must
        // not prevent the ordinary page window or Firefox's wrapper from being tried.
        for (const getRuntime of [
            () => page.torn, () => page.wrappedJSObject?.torn,
            () => window.torn, () => window.wrappedJSObject?.torn,
            () => typeof torn !== 'undefined' ? torn : null
        ]) {
            try { const value = getRuntime(); if (value?.model || value?.map) { runtime = value; break; } } catch (_) {}
        }
        try {
            candidateMap = runtime?.map?.lmap || null;
            container = candidateMap?.getContainer?.() || null;
        } catch (_) {}
        if (!isVisible(container)) {
            container = [...document.querySelectorAll('#map.leaflet-container, #map-cont .leaflet-container, .leaflet-container, #map')]
                .find(isVisible) || null;
        }
        if (!isVisible(container)) return null;
        try {
            const actual = candidateMap?.getContainer?.();
            if (actual && actual !== container && !container.contains(actual)) candidateMap = null;
            if (!candidateMap) candidateMap = container._leaflet_map || null;
        } catch (_) { candidateMap = null; }
        return { runtime, map:candidateMap, root:container };
    }

    function mountPanel(container) {
        // Do not put our panel in Torn's hideable map-control UI. In full-map mode,
        // keep it inside the visible fullscreen host; otherwise use the visible wrapper.
        let fullHost = document.fullscreenElement;
        if (!fullHost) {
            for (let el = container; el && el !== document.body; el = el.parentElement) {
                const style = getComputedStyle(el);
                const rect = el.getBoundingClientRect();
                if (style.position === 'fixed' && rect.width >= innerWidth * .8 && rect.height >= innerHeight * .8) {
                    fullHost = el; break;
                }
            }
        }
        const full = fullHost && fullHost.contains(container);
        panel.classList.toggle('cfe-fullscreen-panel', Boolean(full));
        if (full) {
            if (panel.parentElement !== fullHost) fullHost.appendChild(panel);
        } else {
            const wrapper = container.closest('#map-cont');
            const anchor = wrapper && isVisible(wrapper) ? wrapper : container;
            if (!panel.isConnected || panel.nextElementSibling !== anchor) anchor.before(panel);
        }
        panel.hidden = false;
    }

    function text(value) {
        return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
    }
    function number(value) {
        if (typeof value === 'number') return Number.isFinite(value) ? value : null;
        if (typeof value !== 'string' || !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(value.trim())) return null;
        const n = Number(value);
        return Number.isFinite(n) ? n : null;
    }
    function coordinate(value, compact = false) {
        if (compact && typeof value === 'string') {
            if (!/^[+-]?[0-9a-z]+$/i.test(value.trim())) return null;
            const decoded = parseInt(value.trim(), 36);
            return Number.isSafeInteger(decoded) ? decoded : null;
        }
        const decimal = number(value);
        if (decimal !== null) return decimal;
        // Some map records use base-36 text. Require a complete, valid token.
        if (typeof value !== 'string' || !/^[+-]?[0-9a-z]+$/i.test(value.trim()) || !/[a-z]/i.test(value)) return null;
        const n = parseInt(value, 36);
        return Number.isSafeInteger(n) ? n : null;
    }
    function itemId(value) {
        const n = number(value);
        return Number.isSafeInteger(n) && n > 0 ? String(n) : '';
    }
    function compactItemId(value) {
        if (typeof value === 'number') return itemId(value);
        if (typeof value !== 'string' || !/^[0-9a-z]+$/i.test(value.trim())) return '';
        return itemId(parseInt(value, 36));
    }
    function latLng(value) {
        if (Array.isArray(value) && Number.isFinite(value[0]) && Number.isFinite(value[1])) {
            return { lat: value[0], lng: value[1] };
        }
        return value && Number.isFinite(value.lat) && Number.isFinite(value.lng) ? value : null;
    }

    function getLeaflet() {
        for (const getValue of [() => page.L, () => page.wrappedJSObject?.L,
            () => window.L, () => typeof L !== 'undefined' ? L : null]) {
            try { const value = getValue(); if (value?.CRS || value?.marker) return value; } catch (_) {}
        }
        return null;
    }

    // Uses Torn's existing coordinate converter. Do not invent positions if it is missing.
    function modelLocation(runtime, x, y) {
        if (x === null || y === null) return null;
        try {
            const tmap = runtime?.map;
            const crs = getLeaflet()?.CRS?.EPSG3857;
            if (typeof tmap?.getLPoint !== 'function' || typeof crs?.pointToLatLng !== 'function' ||
                !Number.isFinite(tmap.minZoom)) return null;
            return latLng(crs.pointToLatLng(tmap.getLPoint([x / 2, y / 2]), tmap.minZoom));
        } catch (_) { return null; }
    }

    function readModel(runtime) {
        const model = runtime?.model;
        if (!model) return null;
        let raw = null;
        let found = false;
        // Prefer an explicitly named collection. Some Torn model.get implementations
        // ignore their argument and return the WHOLE model, not the requested field.
        const candidates = [
            () => model.get?.()?.territoryUserItems,
            () => {
                const value = model.get?.('territoryUserItems');
                return value && !Array.isArray(value) && typeof value === 'object' &&
                    Object.prototype.hasOwnProperty.call(value, 'territoryUserItems')
                    ? value.territoryUserItems : value;
            },
            () => model.attributes?.territoryUserItems,
            () => model.territoryUserItems
        ];
        for (const read of candidates) {
            let value;
            try { value = read(); } catch (_) { continue; }
            if (typeof value === 'string') {
                try { value = JSON.parse(value); } catch (_) { continue; }
            }
            if (Array.isArray(value)) { raw = value; found = true; break; }
            // Nonempty dictionaries are supported only when every value looks like
            // an item record. Unrelated model objects must NEVER become an empty map.
            if (value && typeof value === 'object') {
                const rows = Object.values(value);
                if (rows.length && rows.every(row => row && typeof row === 'object' &&
                    ['coordinates','c','itemId','itemID','item_id','item','ID','d'].some(key => key in row))) {
                    raw = rows; found = true; break;
                }
            }
        }
        if (!found || !Array.isArray(raw)) return null;
        if (raw.length > 10000) return null; // Malformed or implausibly large input.
        const results = [];
        const keys = new Map();
        let skipped = 0;
        for (const record of raw) {
            if (!record || typeof record !== 'object') { skipped++; continue; }
            const pair = record.coordinates ?? record.c;
            const compact = record.coordinates == null && record.c != null;
            const x = coordinate(Array.isArray(pair) ? pair[0] : pair?.x ?? record.x, compact);
            const y = coordinate(Array.isArray(pair) ? pair[1] : pair?.y ?? record.y, compact);
            const id = itemId(record.itemId ?? record.itemID ?? record.item_id ?? record.item ?? record.ID) || compactItemId(record.d);
            const title = text(record.title) || text(record.name);
            if ((!title && !id) && (x === null || y === null)) { skipped++; continue; }
            const rowId = record.rowId ?? record.row_id ?? record.id ?? '';
            const base = JSON.stringify(['model', String(rowId), id, x, y, title]);
            const occurrence = (keys.get(base) || 0) + 1;
            keys.set(base, occurrence);
            results.push({ key: `${base}:${occurrence}`, id,
                title: title || (id ? `Item #${id}` : 'Unnamed city find'),
                category: text(record.category) || text(record.type),
                position: modelLocation(runtime, x, y), element: null });
        }
        return { entries: results, skipped, rawCount: raw.length };
    }

    function imageId(el) {
        const img = el.tagName === 'IMG' ? el : el.querySelector('img[src*="/images/items/"]');
        const src = img?.getAttribute('src') || '';
        return src.match(/\/images\/items\/(\d+)(?:\/|$)/i)?.[1] || '';
    }

    function markerTitle(el, id) {
        const img = el.tagName === 'IMG' ? el : el.querySelector('img');
        const title = text(el.getAttribute('title')) || text(el.getAttribute('aria-label')) ||
            text(img?.getAttribute('title')) || text(img?.getAttribute('alt'));
        return title || (id ? `Item #${id}` : 'Unnamed city find');
    }

    function nativeLocation(lmap, el) {
        if (!lmap) return null;
        try {
            let result = null;
            lmap.eachLayer?.(layer => {
                const layerEl = layer.getElement?.();
                if (layerEl && (layerEl === el || layerEl.contains(el))) result = latLng(layer.getLatLng?.());
            });
            if (result) return result;
            if (el._leaflet_pos && typeof lmap.layerPointToLatLng === 'function') {
                return latLng(lmap.layerPointToLatLng(el._leaflet_pos));
            }
        } catch (_) {}
        return null;
    }

    function readNative(container, lmap) {
        const markers = new Set();
        const selector = '.user-item-pinpoint, .leaflet-marker-pane img[src*="/images/items/"], ' +
            '.leaflet-marker-icon img[src*="/images/items/"], img.leaflet-marker-icon[src*="/images/items/"], ' +
            'img[src*="/images/items/"]';
        const hasMarkerPane = Boolean(container.querySelector('.leaflet-marker-pane'));
        for (const el of container.querySelectorAll(selector)) {
            if (el.closest('#cfe-panel, .cfe-ring, .leaflet-popup, .leaflet-tooltip, .leaflet-control')) continue;
            // Prefer explicit item markers; accept image pins within the map for older layouts.
            const marker = el.closest('.user-item-pinpoint, .leaflet-marker-icon') || el;
            if (!marker.classList.contains('user-item-pinpoint') && !imageId(marker)) continue;
            if (hasMarkerPane && !marker.closest('.user-item-pinpoint, .leaflet-marker-pane, .leaflet-marker-icon')) continue;
            markers.add(marker);
        }
        return [...markers].map(el => {
            if (!nativeKeys.has(el)) nativeKeys.set(el, `native:${++nextNativeKey}`);
            const id = imageId(el);
            return { key: nativeKeys.get(el), id, title: markerTitle(el, id), category: '',
                position: nativeLocation(lmap, el), element: el };
        });
    }

    // Recover a missing model position only when a native pin can be matched
    // unambiguously by item ID or an exact name. Never merge the two counts.
    function recoverNativePositions(modelItems, nativeItems) {
        const matches = (a, b) => {
            if (a.id && b.id) return a.id === b.id;
            return a.title !== 'Unnamed city find' && a.title === b.title;
        };
        for (const item of modelItems) {
            if (item.position) continue;
            const candidates = nativeItems.filter(pin => matches(item, pin));
            if (candidates.length !== 1 || modelItems.filter(other => matches(other, candidates[0])).length !== 1) continue;
            item.element = candidates[0].element;
            item.position = candidates[0].position;
        }
    }

    function clearNative() {
        for (const el of marked) el.classList.remove('cfe-native-glow', 'cfe-native-selected');
        marked.clear();
    }

    function updateNative(items) {
        const wanted = new Map();
        for (const item of items) {
            if (item.element && (highlight || item.key === selectedKey)) {
                wanted.set(item.element, item.key === selectedKey);
            }
        }
        for (const el of marked) {
            if (!wanted.has(el)) {
                el.classList.remove('cfe-native-glow', 'cfe-native-selected');
                marked.delete(el);
            }
        }
        for (const [el, selected] of wanted) {
            el.classList.toggle('cfe-native-glow', highlight && !selected);
            el.classList.toggle('cfe-native-selected', selected);
            marked.add(el);
        }
    }

    function removeOverlay(record) {
        try { record.layer.remove(); }
        catch (_) { try { overlayMap?.removeLayer?.(record.layer); } catch (_) {} }
    }
    function clearOverlays() {
        for (const record of overlays.values()) removeOverlay(record);
        overlays.clear();
        overlayMap = null;
    }

    function updateOverlays(items, lmap) {
        if (overlayMap !== lmap) { clearOverlays(); overlayMap = lmap; }
        const leaflet = getLeaflet();
        const canDraw = lmap && typeof leaflet?.marker === 'function' && typeof leaflet?.divIcon === 'function';
        const wanted = new Set();
        if (canDraw) {
            items.forEach((item, index) => {
                if (!item.position || item.element || (!highlight && item.key !== selectedKey)) return;
                wanted.add(item.key);
                let record = overlays.get(item.key);
                try {
                    if (!record) {
                        const icon = leaflet.divIcon({ className: 'cfe-ring', html: '<span class="cfe-number"></span>',
                            iconSize: [44, 44], iconAnchor: [22, 22] });
                        const layer = leaflet.marker(item.position, { icon, interactive: false,
                            keyboard: false, bubblingMouseEvents: false, zIndexOffset: 1800 });
                        layer.addTo(lmap);
                        record = { layer, lat: item.position.lat, lng: item.position.lng };
                        overlays.set(item.key, record);
                    } else if (record.lat !== item.position.lat || record.lng !== item.position.lng) {
                        record.layer.setLatLng(item.position);
                        record.lat = item.position.lat;
                        record.lng = item.position.lng;
                    }
                    const el = record.layer.getElement?.();
                    if (el) {
                        el.classList.toggle('cfe-selected', selectedKey === item.key);
                        const badge = el.querySelector('.cfe-number');
                        if (badge && badge.textContent !== String(index + 1)) badge.textContent = String(index + 1);
                    }
                } catch (_) {
                    if (record) removeOverlay(record);
                    overlays.delete(item.key);
                }
            });
        }
        for (const [key, record] of overlays) {
            if (!wanted.has(key)) { removeOverlay(record); overlays.delete(key); }
        }
        return overlays.size;
    }

    // The page bridge has no API functions, credentials, history, timers or network
    // hooks. DOM events carry only current-map data and display/locate commands.
    // This accommodates userscript hosts whose GM APIs live in an isolated world.
    let bridgeChannel = null;
    let bridgeSequence = 0;
    let bridgeAttempted = false;
    const bridgeId = 'cfe-map-access-' + Math.random().toString(36).slice(2);
    const bridgeEvent = bridgeId + '-request';

    function installMapBridge(config) {
        const channel = document.getElementById(config.id);
        if (!channel || channel.getAttribute('data-ready') === 'yes') return;
        let active = true;
        let currentRoot = null;
        let rootCount = 0;
        const touch = (navigator.maxTouchPoints || 0) > 0 ||
            (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
        function allowed() {
            return location.pathname === '/city.php' && active && document.visibilityState !== 'hidden' &&
                (typeof document.hasFocus !== 'function' || document.hasFocus() || touch);
        }
        function runtimeNow() {
            try { if (window.torn?.model || window.torn?.map) return window.torn; } catch (_) {}
            try { if (typeof torn !== 'undefined') return torn; } catch (_) {}
            return null;
        }
        function respond(event) {
            if (event.target !== channel) return;
            let request;
            try {
                const raw = channel.getAttribute('data-request') || '';
                if (raw.length > 16000) return;
                request = JSON.parse(raw);
            } catch (_) { return; }
            const answer = { sequence:request.sequence };
            try {
                if (request.type === 'clear') { clearOverlays(); answer.cleared = true; }
                else if (!allowed()) { clearOverlays(); answer.paused = true; }
                else {
                    const runtime = runtimeNow();
                    const lmap = runtime?.map?.lmap;
                    const container = lmap?.getContainer?.();
                    if (!container?.isConnected || !container.getClientRects().length) {
                        clearOverlays(); answer.waiting = true;
                    } else {
                        if (container !== currentRoot) {
                            clearOverlays(); currentRoot = container; rootCount++;
                            container.setAttribute('data-cfe-map-instance', config.id + '-' + rootCount);
                        }
                        const model = readModel(runtime);
                        if (request.type === 'locate') {
                            // Only allow a key from the CURRENT model, not arbitrary coordinates.
                            const item = model?.entries.find(row => row.key === request.key);
                            if (item?.position && typeof lmap.setView === 'function') {
                                const min = lmap.getMinZoom?.(); const max = lmap.getMaxZoom?.();
                                const zoomNow = lmap.getZoom?.();
                                let zoom = Math.max(Number.isFinite(zoomNow) ? zoomNow : 0, 6);
                                if (Number.isFinite(min)) zoom = Math.max(zoom, min);
                                if (Number.isFinite(max)) zoom = Math.min(zoom, max);
                                selectedKey = item.key;
                                lmap.setView(item.position, zoom, { animate:false });
                                answer.located = true;
                            } else answer.located = false;
                        } else if (request.type === 'sync') {
                            highlight = request.highlight !== false;
                            selectedKey = typeof request.selectedKey === 'string' && request.selectedKey.length < 4000
                                ? request.selectedKey : null;
                            answer.model = model;
                            answer.loaded = lmap._loaded !== false;
                            answer.rootToken = container.getAttribute('data-cfe-map-instance');
                            answer.ringCount = updateOverlays(model?.entries || [], lmap);
                        }
                    }
                }
            } catch (_) { answer.unavailable = true; clearOverlays(); }
            // JSON-only values avoid cross-world object/CustomEvent restrictions.
            channel.setAttribute('data-response', JSON.stringify(answer));
        }
        channel.addEventListener(config.event, respond);
        window.addEventListener('blur', () => { active = false; clearOverlays(); });
        window.addEventListener('focus', () => { active = true; });
        window.addEventListener('pageshow', () => { active = true; });
        document.addEventListener('pointerup', event => { if (event.isTrusted) active = true; }, { passive:true });
        document.addEventListener('visibilitychange', () => {
            active = document.visibilityState !== 'hidden';
            if (!active) clearOverlays();
        });
        window.addEventListener('pagehide', () => { active = false; clearOverlays(); });
        channel.setAttribute('data-ready', 'yes');
    }

    function ensureMapBridge() {
        if (bridgeAttempted) return;
        bridgeAttempted = true;
        bridgeChannel = document.createElement('span');
        bridgeChannel.id = bridgeId;
        bridgeChannel.hidden = true;
        (document.body || document.documentElement).appendChild(bridgeChannel);
        // These are this file's own source functions, not downloaded or user-supplied code.
        const helpers = [text, number, coordinate, itemId, compactItemId, latLng,
            getLeaflet, modelLocation, readModel, removeOverlay, clearOverlays, updateOverlays];
        const source = `(() => { 'use strict'; const page=window;
            let overlayMap=null, selectedKey=null, highlight=true; const overlays=new Map();
            ${helpers.map(fn => fn.toString()).join('\n')}
            (${installMapBridge.toString()})(${JSON.stringify({ id:bridgeId, event:bridgeEvent })});
        })();`;
        try {
            const script = document.createElement('script');
            const nonce = document.querySelector('script[nonce]')?.nonce;
            if (nonce) script.nonce = nonce;
            script.textContent = source;
            (document.head || document.documentElement).appendChild(script);
            script.remove();
        } catch (_) { /* A restrictive host may disallow a page script. */ }
        if (bridgeChannel.getAttribute('data-ready') !== 'yes' && typeof GM_addElement === 'function') {
            try {
                const result = GM_addElement('script', { textContent:source });
                if (result && typeof result.then === 'function') result.then(el => el?.remove()).catch(() => {});
                else result?.remove();
            } catch (_) { /* Native-pin fallback remains available. */ }
        }
    }

    function callMapBridge(type, values = {}) {
        if (type !== 'clear' && !isActive()) return null;
        if (type === 'clear' && !bridgeChannel) return null;
        ensureMapBridge();
        if (bridgeChannel.getAttribute('data-ready') !== 'yes') return null;
        const sequence = ++bridgeSequence;
        bridgeChannel.removeAttribute('data-response');
        bridgeChannel.setAttribute('data-request', JSON.stringify({ type, sequence, ...values }));
        try {
            bridgeChannel.dispatchEvent(new Event(bridgeEvent));
            const raw = bridgeChannel.getAttribute('data-response');
            if (!raw || raw.length > 6000000) return null;
            const response = JSON.parse(raw);
            if (response.sequence !== sequence) return null;
            if (response.model) {
                const model = response.model;
                if (!Array.isArray(model.entries) || !Number.isSafeInteger(model.rawCount) ||
                    !Number.isSafeInteger(model.skipped) || model.rawCount < 0 || model.skipped < 0 ||
                    model.entries.length > 10000 || !model.entries.every(item =>
                        typeof item.key === 'string' && typeof item.title === 'string' &&
                        typeof item.id === 'string' && (!item.position || latLng(item.position)))) return null;
            }
            return response;
        } catch (_) { return null; }
        finally {
            bridgeChannel.removeAttribute('data-request');
            bridgeChannel.removeAttribute('data-response');
        }
    }

    function showNote(message = '') {
        note.textContent = message;
        note.hidden = !message;
    }

    function utcDay(ms = Date.now()) {
        return Math.floor(ms / DAY_MS) * DAY_MS;
    }

    function utcStamp(ms) {
        const date = new Date(ms);
        if (!Number.isFinite(date.getTime())) return 'time unavailable';
        return date.toLocaleString('en-GB', { timeZone:'UTC', day:'2-digit', month:'short',
            year:'numeric', hour:'2-digit', minute:'2-digit' }) + ' TCT';
    }

    function setText(el, value) {
        if (el.textContent !== value) el.textContent = value;
    }

    function renderStatus(items, source, skipped, ringCount, conflict, waiting) {
        const count = items.length;
        const complete = source === 'model' && !skipped && !conflict;
        const empty = complete && count === 0 && !waiting;
        const now = Date.now();
        const day = utcDay(now);
        const stale = mapDay !== null && mapDay < day;
        let state = 'items';
        let badge = count === 1 ? '1 item listed' : `${count} items listed`;
        let message = `Already-loaded map • ${ringCount} numbered ${ringCount === 1 ? 'ring' : 'rings'}.`;
        if (waiting) {
            state = 'loading'; badge = 'Checking map'; message = 'Allow the map to finish loading…';
        } else if (empty) {
            state = 'empty'; badge = 'Map clear'; message = 'No items currently listed on the loaded map.';
        } else if (!complete) {
            state = 'unknown'; badge = count ? 'Partial map view' : 'Map not confirmed';
            message = count ? 'Visible map pins or recognised records only • count may be incomplete.'
                : (performance.now() - readerStarted < 15000
                    ? 'Connecting to the loaded map automatically… No map-options tap is needed.'
                    : 'The map data is not accessible in this script environment. This does not mean the map is empty. Reload City after checking script permissions. Open Settings for the reader status.');
        }
        const warnings = [];
        const unlocated = items.filter(i => !i.position && !i.element).length;
        if (unlocated) warnings.push(`${unlocated} without usable coordinates; zoom manually.`);
        if (skipped) warnings.push(`${skipped} unrecognised ${skipped === 1 ? 'record' : 'records'} omitted; count is incomplete.`);
        if (conflict) warnings.push('Map data and pins disagree; showing the pins until they agree.');
        if (!highlight) warnings.push('Highlight all is off.');
        if (stale) {
            state = 'rollover'; badge = 'New Torn day';
            warnings.unshift('Reload the City Map manually to check for new items. New items are not guaranteed.');
        }
        status.dataset.state = state;
        setText(stateLabel, badge);
        setText(statusMessage, message);
        const showCountdown = empty && !stale;
        spawnRow.hidden = !showCountdown;
        progress.hidden = !showCountdown;
        statusFootnote.hidden = !showCountdown;
        if (showCountdown) {
            const next = day + DAY_MS;
            const seconds = Math.max(1, Math.ceil((next - now) / 1000));
            const totalMinutes = Math.ceil(seconds / 60);
            const duration = `${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m`;
            const date = new Date(next).toLocaleDateString('en-GB', { timeZone:'UTC', day:'2-digit', month:'short' });
            setText(spawnTime, `Check again after 00:00 TCT (UTC) on ${date}`);
            setText(countdownValue, duration);
            countdown.title = 'Device-clock estimate of the next normal daily spawn chance. Not a guarantee of new items.';
            const percent = Math.min(100, Math.max(0, (now - day) / DAY_MS * 100));
            const width = percent.toFixed(2) + '%';
            if (progressFill.style.width !== width) progressFill.style.width = width;
            progress.setAttribute('aria-valuenow', String(Math.floor(percent)));
            progress.setAttribute('aria-valuetext', `${duration} until the next normal daily spawn chance; new items are not guaranteed`);
            setText(statusFootnote, 'New items are not guaranteed. Be active during the preceding 24 hours.');
        }
        setText(statusWarnings, warnings.join(' '));
        statusWarnings.hidden = warnings.length === 0;
    }

    function displayTitle(item) {
        const known = catalogue.get(item.id);
        return known?.name || item.title;
    }

    function money(amount) {
        return Number.isFinite(amount) ? '$' + Math.round(amount).toLocaleString('en-GB') : 'unavailable';
    }

    function estimate(items) {
        let total = 0;
        let missing = 0;
        let best = null;
        for (const item of items) {
            const info = catalogue.get(item.id);
            const price = info?.price;
            const quantity = item.quantity ?? 1;
            if (!Number.isSafeInteger(price) || price <= 0 ||
                !Number.isSafeInteger(quantity) || quantity <= 0 ||
                !Number.isSafeInteger(total + price * quantity)) { missing++; continue; }
            total += price * quantity;
            if (!best || price > best.price) best = { name:info.name || item.title, price };
        }
        return { total, missing, best };
    }

    function renderMapValue(items, uncertain) {
        mapValue.hidden = !catalogueAt || (uncertain && items.length === 0);
        if (mapValue.hidden) return;
        const values = estimate(items);
        const label = values.missing || uncertain ? 'Known map value (partial)' : 'Estimated map value';
        setText(valueLabel, `${label}: `);
        setText(valueAmount, money(values.total));
        setText(priceStamp, (values.missing ? `${values.missing} without a usable price • ` : '') +
            `prices loaded ${utcStamp(catalogueAt)}.`);
    }

    function render(items, source, skipped, ringCount, conflict) {
        const count = items.length;
        const confirmedEmpty = source === 'model' && !skipped && !conflict;
        const waiting = confirmedEmpty && count === 0 &&
            (emptySince === null || performance.now() - emptySince < 1600 || emptySamples < 3 || map?._loaded === false || (usingBridge && bridgeSnapshot?.loaded === false));
        heading.textContent = waiting ? 'City Finds Enhanced — checking map…' :
            (count === 0 && source !== 'model' ? 'City Finds Enhanced — map data unavailable' :
                `City Finds Enhanced — ${count} ${count === 1 ? 'item' : 'items'}`);
        renderStatus(items, source, skipped, ringCount, conflict, waiting);
        renderMapValue(items, waiting || source !== 'model' || Boolean(skipped) || conflict);
        const signature = JSON.stringify(items.map(i => [i.key, displayTitle(i), i.category,
            Boolean(i.position), Boolean(i.element), i.key === selectedKey]));
        if (signature !== renderSignature) {
            renderSignature = signature;
            const fragment = document.createDocumentFragment();
            items.forEach((item, i) => {
                const row = make('li', `cfe-row${item.key === selectedKey ? ' cfe-active' : ''}`);
                const info = make('span', 'cfe-label', `${i + 1}. ${displayTitle(item)}${item.category ? ` · ${item.category}` : ''}`);
                const locateButton = button('Locate');
                locateButton.dataset.key = item.key;
                locateButton.disabled = !item.position && !item.element;
                if (locateButton.disabled) locateButton.title = 'Torn has not provided usable map coordinates for this item.';
                row.append(info, locateButton);
                fragment.appendChild(row);
            });
            list.replaceChildren(fragment);
        }
        listButton.disabled = count === 0;
        list.hidden = count === 0 || listButton.getAttribute('aria-expanded') === 'false';
        if (!count) showNote();
        renderHistory();
    }

    function resetMapState() {
        clearOverlays();
        clearNative();
        root = null;
        map = null;
        entries = [];
        selectedKey = null;
        renderSignature = '';
        emptySince = null;
        emptySamples = 0;
        mapDay = null;
        if (usingBridge) callMapBridge('clear');
        usingBridge = false;
        bridgeSnapshot = null;
        showNote();
        panel.hidden = true;
    }

    function scan(manual = false) {
        if (!isActive()) return;
        try {
            const context = getContext();
            if (!context) { if (root) resetMapState(); return; }
            if (root !== context.root || map !== context.map) {
                resetMapState();
                root = context.root;
                map = context.map;
                mapDay = utcDay();
            }
            mountPanel(root);
            let model = readModel(context.runtime);
            usingBridge = false;
            bridgeSnapshot = null;
            if (model === null || !map) {
                bridgeSnapshot = callMapBridge('sync', { highlight, selectedKey });
                if (bridgeSnapshot?.model && bridgeSnapshot.rootToken === root.getAttribute('data-cfe-map-instance')) {
                    model = bridgeSnapshot.model;
                    usingBridge = true;
                }
            } else if (bridgeChannel) callMapBridge('clear');
            const native = readNative(root, map);
            // Never add model and DOM counts together (they can represent the same item).
            // Use native pins if the model is missing or cannot be understood at all.
            const conflict = Boolean(model && model.rawCount === 0 && native.length > 0);
            const useModel = model !== null && !conflict && (model.rawCount === 0 || model.entries.length > 0);
            entries = useModel ? model.entries : native;
            if (useModel && model.rawCount === 0 && !conflict) {
                if (emptySince === null) emptySince = performance.now();
                emptySamples++;
            } else { emptySince = null; emptySamples = 0; }
            if (useModel) recoverNativePositions(entries, native);
            if (selectedKey && !entries.some(i => i.key === selectedKey)) {
                selectedKey = null;
                showNote();
            }
            const ringCount = usingBridge ? (bridgeSnapshot.ringCount || 0) : updateOverlays(entries, map);
            // Highlight actual pins as a fallback if there are no drawable model rings.
            if (useModel) {
                const recovered = entries.filter(item => item.element);
                const elements = new Set(recovered.map(item => item.element));
                // Native pin fallback when Leaflet cannot create any of our rings.
                updateNative(ringCount === 0 && highlight ? [...recovered, ...native.filter(pin => !elements.has(pin.element))] : recovered);
            } else updateNative(native);
            render(entries, useModel ? 'model' : 'native', model?.skipped || 0, ringCount, conflict);
            if (manual) showNote(entries.length ? 'Map checked.' : '');
            previousError = '';
        } catch (err) {
            const message = String(err?.message || err);
            if (message !== previousError) console.warn('[City Finds Enhanced]', err);
            previousError = message;
            if (root) {
                heading.textContent = 'City Finds Enhanced — scan unavailable';
                status.dataset.state = 'error';
                setText(stateLabel, 'Scan unavailable');
                setText(statusMessage, 'The map could not be read. Try Scan now after the map has loaded.');
                spawnRow.hidden = true; progress.hidden = true; statusFootnote.hidden = true; statusWarnings.hidden = true;
                mapValue.hidden = true;
                showNote(message);
                clearNative(); clearOverlays();
                entries = []; selectedKey = null; renderSignature = '';
                list.replaceChildren(); list.hidden = true; listButton.disabled = true;
            }
        }
    }

    function locate(key) {
        if (!isActive()) return;
        scan(); // Resolve a fresh entry; never pan to a stale, collected item.
        const item = entries.find(i => i.key === key);
        if (!item) { showNote('This item is no longer listed.'); return; }
        selectedKey = key;
        if (usingBridge && item.position) {
            const result = callMapBridge('locate', { key:item.key });
            root.scrollIntoView({ block:'center', inline:'nearest' });
            showNote(result?.located ? `Located: ${displayTitle(item)}.` : 'Automatic centring is unavailable. Pan and zoom manually.');
        } else if (item.position && typeof map?.setView === 'function') {
            try {
                const min = map.getMinZoom?.();
                const max = map.getMaxZoom?.();
                const current = map.getZoom?.();
                // Zoom for inspection, without changing any item or triggering pickup.
                let zoom = Math.max(Number.isFinite(current) ? current : 0, 6);
                if (Number.isFinite(min)) zoom = Math.max(zoom, min);
                if (Number.isFinite(max)) zoom = Math.min(zoom, max);
                map.setView(item.position, zoom, { animate: false });
                root.scrollIntoView({ block: 'center', inline: 'nearest' });
                showNote(`Located: ${displayTitle(item)}.`);
            } catch (_) { showNote('Automatic centring is unavailable. Use the highlighted map pin and zoom manually.'); }
        } else if (item.element) {
            root.scrollIntoView({ block: 'center', inline: 'nearest' });
            showNote('Automatic centring is unavailable. Look for the selected-item highlight; pan and zoom manually.');
        } else showNote('Torn did not provide usable coordinates for this item.');
        scan();
    }

    // ---------------------------------------------------------------------
    // Optional API summary. No polling; each batch begins with a form submit.
    // ---------------------------------------------------------------------

    const KEY_STORAGE = 'city-finds-enhanced.api-key.v1';
    let savedApiKey = '';
    let keyBusy = false;
    let keyStorageError = false;
    // Prefer manager storage, rather than exposing the key to other site scripts.
    // Never silently fall back to site storage if an available manager API fails.
    const keyStore = (() => {
        if (typeof GM_getValue === 'function' && typeof GM_setValue === 'function' && typeof GM_deleteValue === 'function') {
            return { kind:'manager', get:() => GM_getValue(KEY_STORAGE, ''),
                set:key => GM_setValue(KEY_STORAGE, key), remove:() => GM_deleteValue(KEY_STORAGE) };
        }
        if (typeof GM !== 'undefined' && typeof GM.getValue === 'function' &&
            typeof GM.setValue === 'function' && typeof GM.deleteValue === 'function') {
            return { kind:'manager', get:() => GM.getValue(KEY_STORAGE, ''),
                set:key => GM.setValue(KEY_STORAGE, key), remove:() => GM.deleteValue(KEY_STORAGE) };
        }
        return { kind:'site', get:() => localStorage.getItem(KEY_STORAGE),
            set:key => localStorage.setItem(KEY_STORAGE, key), remove:() => localStorage.removeItem(KEY_STORAGE) };
    })();

    function updateKeyNotice() {
        const replacing = Boolean(apiKey.value.trim());
        apiKey.placeholder = savedApiKey ? 'Key saved — enter here to replace' : 'Your Torn API key';
        apiLoad.textContent = !savedApiKey || replacing ? 'Save & load' :
            apiMode.value === 'prices' ? 'Load prices' : 'Load summary';
        apiForget.hidden = !savedApiKey;
        const state = savedApiKey
            ? 'Your API key is saved only in this browser and sent only to Torn. Finds history is never saved or shared by this script.'
            : keyStorageError
                ? 'API-key storage is unavailable. Your entered key is used only for this request and sent only to Torn. Finds history is never saved or shared by this script.'
                : 'Save & load saves your API key only in this browser and sends it only to Torn. Finds history is never saved or shared by this script.';
        privacyText.textContent = state;
        storageWarning.textContent = keyStore.kind === 'site'
            ? ' This host uses Torn site storage, which other scripts on Torn can read. Use a restricted key.' : '';
    }

    async function restoreApiKey() {
        keyBusy = true;
        setApiBusy(true);
        try {
            const value = await keyStore.get();
            savedApiKey = typeof value === 'string' && /^[a-z0-9]{16}$/i.test(value) ? value : '';
        } catch (_) { savedApiKey = ''; keyStorageError = true; }
        finally { keyBusy = false; setApiBusy(false); updateKeyNotice(); }
    }

    async function storeApiKey(key) {
        if (key === savedApiKey) return true;
        try {
            await keyStore.set(key);
            if (await keyStore.get() !== key) throw new Error('Storage did not confirm the write.');
            savedApiKey = key;
            keyStorageError = false;
            return true;
        } catch (_) { keyStorageError = true; return false; }
    }

    async function forgetApiKey() {
        if (apiJob || keyBusy) return;
        keyBusy = true;
        setApiBusy(true);
        try {
            await keyStore.remove();
            if (await keyStore.get()) throw new Error('Storage did not confirm deletion.');
            savedApiKey = ''; apiKey.value = ''; keyStorageError = false;
            catalogue.clear(); catalogueAt = 0; historySnapshot = null; historySignature = '';
            historyBody.replaceChildren(); historyBox.hidden = true; mapValue.hidden = true;
            apiMessage.textContent = 'Saved key removed from this browser. Summary and prices cleared from this page.';
        } catch (_) { apiMessage.textContent = 'The browser did not confirm deletion. Remove the saved key in your userscript manager or site-storage settings.'; }
        finally { keyBusy = false; setApiBusy(false); updateKeyNotice(); }
    }

    function setApiBusy(busy) {
        apiLoad.disabled = busy;
        apiKey.disabled = busy;
        apiMode.disabled = busy;
        apiForget.disabled = busy;
        apiCancel.hidden = !busy;
    }

    function cancelApi(message) {
        if (!apiJob) return;
        const job = apiJob;
        job.cancelled = true;
        job.key = '';
        if (job.abort) job.abort();
        apiJob = null;
        apiKey.value = '';
        setApiBusy(false);
        apiMessage.textContent = message || 'Summary loading cancelled.';
    }

    function checkJob(job) {
        if (job.cancelled || job !== apiJob || !isActive()) {
            throw new Error('Loading stopped. Keep the City Map visible and focused, then load again.');
        }
    }

    function apiError(code) {
        const messages = {
            1:'No API key was accepted.',
            2:'The API key is incorrect.',
            5:'Torn API request limit reached. Wait before trying again.',
            6:'Torn API rejected an incorrect ID.',
            7:'Torn API rejected a private selection for the requested entity.',
            8:'Torn has temporarily blocked API requests from this IP address.',
            9:'Torn API is currently disabled.',
            10:'This key cannot be used because its owner is in federal jail.',
            13:'This key is temporarily disabled because its owner has been inactive.',
            14:'The API daily record-read limit has been reached.',
            18:'This API key has been paused by its owner.',
            16:'This API key does not have the required access. History needs user:log access; prices alone need a Public key.'
        };
        return messages[code] || `Torn API returned error ${Number.isInteger(code) ? code : '(unknown)'}. Check your key permissions or try later.`;
    }

    async function apiRead(path, params, job) {
        checkJob(job);
        if (!['torn/items', 'torn/logtypes', 'user/log'].includes(path)) {
            throw new Error('Unsupported API selection.');
        }
        const wait = API_GAP_MS - (performance.now() - lastApiRequestAt);
        if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
        checkJob(job);
        lastApiRequestAt = performance.now();
        const url = new URL(path, API_BASE);
        for (const [name, value] of Object.entries(params || {})) url.searchParams.set(name, String(value));
        url.searchParams.set('comment', 'city-finds-enhanced');
        // Keys never appear in URLs, page-bridge messages, logs or reports.
        return new Promise((resolve, reject) => {
            let settled = false;
            let handle = null;
            let watchdog = null;
            const finish = (error, value) => {
                if (settled) return;
                settled = true;
                clearTimeout(watchdog);
                job.abort = null;
                if (error) reject(new Error(error));
                else resolve(value);
            };
            const abort = () => {
                finish('API request cancelled.');
                try { if (handle && typeof handle.abort === 'function') handle.abort(); } catch (_) {}
            };
            job.abort = abort;
            watchdog = setTimeout(() => {
                finish('Torn API timed out. No automatic retry was made.');
                try { if (handle && typeof handle.abort === 'function') handle.abort(); } catch (_) {}
            }, 16000);
            const accept = response => {
                if (job.cancelled) { finish('API request cancelled.'); return; }
                if (response.finalUrl) {
                    try {
                        if (new URL(response.finalUrl).origin !== 'https://api.torn.com') {
                            finish('The API response was redirected outside Torn and was rejected.'); return;
                        }
                    } catch (_) { finish('Invalid API response URL.'); return; }
                }
                let data;
                try {
                    data = typeof response.responseText === 'string' ? JSON.parse(response.responseText) : response.response;
                } catch (_) { finish('Torn API returned an unreadable response.'); return; }
                if (!data || typeof data !== 'object' || Array.isArray(data)) {
                    finish('Torn API returned an unexpected response.'); return;
                }
                if (data.error) { finish(apiError(Number(data.error.code))); return; }
                if (response.status < 200 || response.status >= 300) {
                    finish(`Torn API could not complete the request (HTTP ${response.status}).`); return;
                }
                finish(null, data);
            };
            const options = {
                method:'GET', url:url.href,
                headers:{ Authorization:'ApiKey ' + job.key, Accept:'application/json' },
                anonymous:true, timeout:15000, redirect:'error',
                onload:accept,
                onerror:() => finish('Could not reach Torn API. Check your connection and userscript permissions.'),
                ontimeout:() => finish('Torn API timed out. No automatic retry was made.'),
                onabort:() => finish('API request cancelled.')
            };
            try {
                if (typeof GM_xmlhttpRequest === 'function') {
                    handle = GM_xmlhttpRequest(options);
                } else if (typeof GM !== 'undefined' && typeof GM.xmlHttpRequest === 'function') {
                    handle = GM.xmlHttpRequest(options);
                } else if (typeof fetch === 'function' && typeof AbortController === 'function') {
                    const controller = new AbortController();
                    handle = controller;
                    fetch(url.href, { method:'GET', headers:options.headers, mode:'cors',
                        credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', signal:controller.signal })
                        .then(async response => accept({ status:response.status, finalUrl:response.url,
                            responseText:await response.text() }))
                        .catch(() => finish('This browser could not reach Torn API. A userscript manager with API-request support may be required. Map highlighting still works.'));
                } else finish('This userscript environment has no supported API transport. Map highlighting remains available.');
                // Either spelling may return a Promise in a mobile userscript host.
                if (handle && typeof handle.then === 'function') {
                    handle.then(accept).catch(() => finish('Could not complete the userscript API request.'));
                }
            } catch (_) { finish('The API request could not start. Check userscript permissions.'); }
        });
    }

    function parseCatalogue(data) {
        if (!Array.isArray(data.items)) throw new Error('Torn returned an unsupported item catalogue.');
        const result = new Map();
        for (const item of data.items) {
            if (!item || typeof item !== 'object') continue;
            const id = itemId(item.id);
            const name = text(item.name);
            const value = number(item.value?.market_price);
            if (id && name) result.set(id, { name,
                price:Number.isSafeInteger(value) && value > 0 ? value : null });
        }
        if (!result.size) throw new Error('Torn returned no usable catalogue entries.');
        return result;
    }

    function cityLogIds(data) {
        if (!Array.isArray(data.logtypes)) throw new Error('Torn returned an unsupported log-type list.');
        // Exact titles only: never mix in dump finds, crimes or Christmas Town.
        const allowedTitles = new Set(['city find', 'city item find', 'city find item']);
        const ids = data.logtypes.filter(row => row &&
            allowedTitles.has(text(row.title).toLowerCase()) && itemId(row.id))
            .map(row => itemId(row.id));
        if (!ids.length) throw new Error('Torn did not provide a recognised City find log type. No other logs were requested.');
        return [...new Set(ids)];
    }

    function logItems(data) {
        if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
        const results = [];
        const add = (value, defaultQuantity) => {
            const object = value && typeof value === 'object' && !Array.isArray(value) ? value : null;
            const id = itemId(object ? (object.id ?? object.item_id ?? object.item) : value);
            // A singular City find item represents one pickup unless a quantity is supplied.
            const quantity = number(object ? (object.quantity ?? object.qty ?? defaultQuantity) : defaultQuantity);
            if (!id || !Number.isSafeInteger(quantity) || quantity <= 0) return false;
            results.push({ id, quantity, title:`Item #${id}` });
            return true;
        };
        if (Array.isArray(data.items)) {
            if (!data.items.length || !data.items.every(value => add(value, 1))) return null;
        } else if (data.items && typeof data.items === 'object') {
            const pairs = Object.entries(data.items);
            if (!pairs.length || !pairs.every(([id, quantity]) => add(id, quantity))) return null;
        } else {
            const value = data.item ?? data.item_id ?? data.itemId ?? data.itemID;
            if (!add(value, data.quantity ?? data.qty ?? 1)) return null;
        }
        return results;
    }

    function nextLogCursor(response) {
        const metadata = response._metadata;
        // No URLs returned by the server are followed. Only a validated cursor is read.
        if (metadata?.links && Object.prototype.hasOwnProperty.call(metadata.links, 'prev') &&
            metadata.links.prev === null) return { done:true };
        if (!response.log.length) return { done:true };
        const raw = metadata?.nanostamp;
        if (typeof raw === 'string' && /^\d{1,30}$/.test(raw)) return { cursor:raw };
        const previous = metadata?.links?.prev;
        if (typeof previous === 'string') {
            try {
                const url = new URL(previous, API_BASE);
                const cursor = url.searchParams.get('nanostamp');
                if (url.origin === 'https://api.torn.com' && /^\d{1,30}$/.test(cursor || '')) return { cursor };
            } catch (_) {}
        }
        if (response.log.length < 100 && !previous) return { done:true };
        return { problem:'Torn did not supply a safe pagination cursor.' };
    }

    async function loadHistory(ids, job) {
        const now = Date.now();
        const from = Math.floor((utcDay(now) - 29 * DAY_MS) / 1000);
        const to = Math.floor(now / 1000);
        const result = { from, to, loadedAt:now, records:[], incomplete:false,
            skipped:0, issues:[], pages:0 };
        const knownIds = new Set(ids);
        const seen = new Set();
        const cursors = new Set();
        let cursor = null;
        for (let pageNumber = 0; pageNumber < MAX_LOG_PAGES; pageNumber++) {
            checkJob(job);
            apiMessage.textContent = `Loading city-find history… page ${pageNumber + 1}.`;
            const params = { log:ids.join(','), from, limit:100 };
            if (cursor) params.nanostamp = cursor;
            else params.to = to;
            let response;
            try { response = await apiRead('user/log', params, job); }
            catch (error) {
                if (job.cancelled || !result.pages) throw error;
                result.incomplete = true;
                result.issues.push(error.message);
                break;
            }
            if (!Array.isArray(response.log)) {
                if (!result.pages) throw new Error('Torn returned an unsupported city-log format.');
                result.incomplete = true;
                result.issues.push('An API page had an unsupported format.');
                break;
            }
            result.pages++;
            let newRecords = 0;
            for (const row of response.log) {
                const id = typeof row?.id === 'string' ? row.id : '';
                const timestamp = number(row?.timestamp);
                if (!id || !Number.isSafeInteger(timestamp) || !knownIds.has(itemId(row?.details?.id))) {
                    result.skipped++; result.incomplete = true; continue;
                }
                if (seen.has(id)) continue;
                seen.add(id);
                newRecords++;
                // Explicit date bounds also protect against a malformed/ignored filter.
                if (timestamp < from || timestamp > to) continue;
                result.records.push({ id, timestamp, items:logItems(row.data) });
            }
            const next = nextLogCursor(response);
            if (next.done) break;
            if (next.problem || !newRecords || cursors.has(next.cursor)) {
                result.incomplete = true;
                result.issues.push(next.problem || 'Repeated API page/cursor; stopped to avoid double counting.');
                break;
            }
            if (pageNumber + 1 === MAX_LOG_PAGES) {
                result.incomplete = true;
                result.issues.push('The 2,000-record safety limit was reached.');
                break;
            }
            cursor = next.cursor;
            cursors.add(cursor);
        }
        result.records.sort((a, b) => b.timestamp - a.timestamp);
        result.loadedAt = Date.now();
        if (result.skipped) result.issues.push(`${result.skipped} unrecognised log records omitted.`);
        return result;
    }

    function renderHistory() {
        if (!historySnapshot) { historyBox.hidden = true; return; }
        const snapshot = historySnapshot;
        const signature = [snapshot.loadedAt, catalogueAt, utcDay(), snapshot.records.length, snapshot.incomplete].join(':');
        if (signature === historySignature) return;
        historySignature = signature;
        historyBox.hidden = false;
        historyBody.replaceChildren();
        const line = (message, muted = false) => {
            const el = make('div', 'cfe-summary-line' + (muted ? ' cfe-muted' : ''), message);
            historyBody.appendChild(el);
        };
        setText(historyHeading, snapshot.incomplete ? 'Recent finds — partial API summary' : 'Recent finds — API summary');
        const day = utcDay(snapshot.to * 1000) / 1000;
        const today = snapshot.records.filter(row => row.timestamp >= day).length;
        const week = snapshot.records.filter(row => row.timestamp >= day - 6 * DAY_MS / 1000).length;
        const prefix = snapshot.incomplete ? 'at least ' : '';
        const label = day * 1000 === utcDay() ? 'Today' : 'Day of update';
        line(`${label}: ${prefix}${today} • 7 days: ${prefix}${week} • 30 days: ${prefix}${snapshot.records.length} pickups`);
        const valued = [];
        let unknownRecords = 0;
        for (const row of snapshot.records) {
            if (row.items) valued.push(...row.items);
            else unknownRecords++;
        }
        const values = estimate(valued);
        if (catalogueAt) {
            const partial = snapshot.incomplete || values.missing || unknownRecords;
            line(`${partial ? 'Known-price subtotal' : 'Estimated value'} (30 days): ${money(values.total)}` +
                (values.best ? ` • Best priced item: ${values.best.name} (${money(values.best.price)} each)` : ''));
            if (values.missing || unknownRecords) line(
                `Value excludes ${values.missing} unpriced item entries and ${unknownRecords} unrecognised pickup records.`, true);
        } else line('Item values unavailable; pickup counts are still shown.', true);
        const latest = snapshot.records[0];
        if (latest) {
            const item = latest.items?.[0];
            const title = item ? displayTitle(item) : 'item details unavailable';
            line(`Latest: ${title}${latest.items && latest.items.length > 1 ? ' + other items' : ''} • ${utcStamp(latest.timestamp * 1000)}`, true);
        }
        line(`Updated ${utcStamp(snapshot.loadedAt)} • 30 Torn calendar days including the update day. Counts are pickup log entries, not spawn dates.`, true);
        line('Values use the loaded market-price estimate, not the price when found or actual sale proceeds. Refresh manually after collecting.', true);
        if (snapshot.issues.length) line(snapshot.issues.join(' '), true);
    }

    async function loadApiSummary(event) {
        event.preventDefault();
        if (apiJob || keyBusy) return;
        if (!isActive()) { apiMessage.textContent = 'Open and focus the City Map before loading the summary.'; return; }
        let key = apiKey.value.trim() || savedApiKey;
        apiKey.value = '';
        if (!/^[a-z0-9]{16}$/i.test(key)) {
            key = '';
            apiMessage.textContent = 'Enter your own 16-character Torn API key. Save & load stores it in this browser.';
            return;
        }
        if (lastApiStartAt && performance.now() - lastApiStartAt < 30000) {
            key = '';
            apiMessage.textContent = 'Wait 30 seconds between summary loads; Torn caches API responses.';
            return;
        }
        const historyWanted = apiMode.value === 'history';
        keyBusy = true;
        setApiBusy(true);
        const stored = await storeApiKey(key);
        keyBusy = false;
        if (!isActive()) { key = ''; setApiBusy(false); apiMessage.textContent = 'Key handled locally. Return to the City Map and press Load summary.'; return; }
        updateKeyNotice();
        const job = { key, cancelled:false, abort:null };
        key = '';
        apiJob = job;
        lastApiStartAt = performance.now();
        setApiBusy(true);
        historySnapshot = null;
        historySignature = '';
        catalogue = new Map();
        catalogueAt = 0;
        mapValue.hidden = true;
        historyBox.hidden = true;
        const notices = [];
        try {
            apiMessage.textContent = 'Loading item names and market-price estimates…';
            try {
                const data = await apiRead('torn/items', {}, job);
                checkJob(job);
                catalogue = parseCatalogue(data);
                catalogueAt = Date.now();
                scan();
            } catch (error) {
                if (job.cancelled) throw error;
                notices.push('Prices unavailable: ' + error.message);
            }
            if (historyWanted) {
                checkJob(job);
                apiMessage.textContent = 'Identifying the city-find log type…';
                const types = await apiRead('torn/logtypes', {}, job);
                const ids = cityLogIds(types);
                historySnapshot = await loadHistory(ids, job);
                checkJob(job);
                renderHistory();
                notices.push(historySnapshot.incomplete ? 'Partial summary loaded; open Recent finds for the coverage note.' : 'Summary loaded. Open Recent finds above to view it.');
            } else if (catalogueAt) notices.push('Item names and prices loaded.');
            notices.push(stored ? 'Key saved on this browser. No automatic API refresh.' : 'Key not saved: storage unavailable. No automatic API refresh.');
            if (job === apiJob) apiMessage.textContent = notices.join(' ');
        } catch (error) {
            if (job === apiJob) apiMessage.textContent = notices.concat(error.message,
                'Map highlighting remains available.').join(' ');
        } finally {
            job.key = '';
            apiKey.value = '';
            if (job === apiJob) { apiJob = null; setApiBusy(false); }
        }
    }

    apiForm.addEventListener('submit', loadApiSummary);
    apiCancel.addEventListener('click', () => cancelApi('Summary loading cancelled. Saved key unchanged.'));
    apiClear.addEventListener('click', () => {
        cancelApi();
        apiKey.value = '';
        catalogue.clear(); catalogueAt = 0;
        historySnapshot = null; historySignature = '';
        historyBody.replaceChildren(); historyBox.hidden = true; mapValue.hidden = true;
        apiMessage.textContent = 'Summary and prices cleared from this page.';
        scan();
    });
    apiMode.addEventListener('change', () => {
        updateKeyNotice();
    });
    apiDetails.addEventListener('toggle', () => { if (!apiDetails.open) apiKey.value = ''; });
    apiKey.addEventListener('input', updateKeyNotice);
    apiForget.addEventListener('click', forgetApiKey);
    restoreApiKey();

    historyBox.addEventListener('toggle', () => {
        if (settings.historyOpen !== historyBox.open) saveSettings({ historyOpen:historyBox.open });
    });
    onSettingsChanged = () => {
        checkbox.checked = highlight;
        if (!highlight) selectedKey = null;
        if (historyBox.open !== settings.historyOpen) historyBox.open = settings.historyOpen;
        scan();
    };
    checkbox.addEventListener('change', () => {
        if (!isActive()) return;
        saveSettings({}, checkbox.checked);
    });
    scanButton.addEventListener('click', () => scan(true));
    listButton.addEventListener('click', () => {
        const open = listButton.getAttribute('aria-expanded') !== 'false';
        listButton.setAttribute('aria-expanded', String(!open));
        listButton.textContent = open ? 'Show list' : 'Hide list';
        list.hidden = open || entries.length === 0;
    });
    list.addEventListener('click', event => {
        const target = event.target.closest('button[data-key]');
        if (target && !target.disabled) locate(target.dataset.key);
    });

    // A small local-only scan handles delayed mounting, SPA navigation, nested images,
    // changed image sources, map replacement and manual collection without observing
    // our own UI mutations. All reads are gated on the visible, focused City page.
    const timer = window.setInterval(scan, INTERVAL);
    window.addEventListener('focus', () => { windowActive = true; panel.classList.remove('cfe-paused'); setTimeout(scan, 0); });
    window.addEventListener('pageshow', () => { windowActive = true; setTimeout(scan, 0); });
    document.addEventListener('pointerup', event => { if (event.isTrusted && document.visibilityState !== 'hidden') { windowActive = true; setTimeout(scan, 0); } }, { passive:true });
    document.addEventListener('fullscreenchange', () => scan());
    window.addEventListener('hashchange', () => scan());
    window.addEventListener('blur', () => {
        windowActive = false;
        if (bridgeChannel) callMapBridge('clear');
        panel.classList.add('cfe-paused');
        cancelApi('Summary loading stopped when the page lost focus. Load again to refresh.');
    });
    document.addEventListener('visibilitychange', () => {
        windowActive = document.visibilityState !== 'hidden';
        if (!windowActive && bridgeChannel) callMapBridge('clear');
        panel.classList.toggle('cfe-paused', !isActive());
        if (document.visibilityState === 'hidden') cancelApi('Summary loading stopped when the page was hidden. Load again to refresh.');
        else setTimeout(scan, 0);
    });
    window.addEventListener('pagehide', event => {
        windowActive = false;
        apiKey.value = '';
        cancelApi('Summary loading cancelled because the page was left.');
        catalogue.clear(); catalogueAt = 0; historySnapshot = null; historySignature = '';
        historyBody.replaceChildren(); historyBox.hidden = true; mapValue.hidden = true;
        if (!event.persisted) { clearInterval(timer); clearOverlays(); clearNative(); }
    });
    for (const type of ['click', 'keydown', 'mousedown', 'touchstart']) {
        panel.addEventListener(type, event => event.stopPropagation());
    }
    panel.addEventListener('pointerdown', event => event.stopPropagation());
    panel.addEventListener('dblclick', event => event.stopPropagation());
    panel.addEventListener('wheel', event => event.stopPropagation(), { passive:true });
    scan();
})();
