'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const code = require('./sections.cjs').network;

function fakeXHRClass() {
  return class FakeXHR extends EventTarget {
    constructor() {
      super(); this.status = 0; this.responseType = ''; this.responseText = '';
      this.response = null; this.listenerCount = 0; this.header = 'application/json';
    }
    addEventListener(type, callback, options) {
      if (type === 'loadend') this.listenerCount++;
      return super.addEventListener(type, callback, options);
    }
    removeEventListener(type, callback, options) {
      if (type === 'loadend') this.listenerCount--;
      return super.removeEventListener(type, callback, options);
    }
    open(method, url) { this.method = method; this.url = url; this.status = 0; }
    send(body) { this.sent = body; return 'native-send-return'; }
    getResponseHeader(name) { return name === 'content-type' ? this.header : null; }
    finish(data, status = 200) {
      this.status = status;
      if (this.responseType === 'json') this.response = data;
      else this.responseText = typeof data === 'string' ? data : JSON.stringify(data);
      this.dispatchEvent(new Event('loadend'));
    }
  };
}

function environment(fetchFunction = () => Promise.resolve(Response.json({ ok: true })), extra = {}) {
  const events = [], diagnostics = [];
  const root = {
    location: { href: 'https://www.torn.com/christmas_town.php', origin: 'https://www.torn.com' },
    fetch: fetchFunction, XMLHttpRequest: fakeXHRClass()
  };
  let foreground = true;
  const context = vm.createContext({
    window: root, document: { visibilityState: 'visible', hasFocus: () => foreground },
    URL, URLSearchParams, TextDecoder, Promise, Reflect, Date, Set, WeakMap,
    ...extra
  });
  vm.runInContext(code + '\nthis.engine = CTNetwork;', context);
  const observer = context.engine.attach({
    onData: event => events.push(event), onDiagnostic: event => diagnostics.push(event),
    isActive: () => foreground
  });
  return {
    root, events, diagnostics, observer,
    setForeground(value) { foreground = value; },
    attach(options) { return context.engine.attach(options); }
  };
}

const turn = () => new Promise(resolve => setImmediate(resolve));
async function waitFor(predicate, limit = 100) {
  for (let i = 0; i < limit; i++) {
    if (predicate()) return;
    await turn();
  }
  assert.ok(predicate(), 'observer callback should finish');
}
const json = value => JSON.parse(JSON.stringify(value));

test('fetch preserves Promise, arguments, receiver, response and body', async () => {
  const response = Response.json({ mapData: { items: [] } });
  const promise = Promise.resolve(response);
  let seenThis, seenArgs;
  const env = environment(function () { seenThis = this; seenArgs = [...arguments]; return promise; });
  const input = '/christmas_town.php?q=move';
  const init = { method: 'POST', body: 'same-byte-for-byte' };
  const result = env.root.fetch(input, init);
  assert.equal(result, promise);
  assert.equal(seenThis, env.root);
  assert.deepEqual(seenArgs, [input, init]);
  assert.equal(await result, response);
  await waitFor(() => env.events.length === 1);
  assert.equal(response.bodyUsed, false);
  assert.deepEqual(await response.json(), { mapData: { items: [] } });
  assert.equal(env.events[0].action, 'move');
  assert.equal(env.events[0].request, null);
  assert.equal(env.events[0].seq, 1);
  assert.equal(env.events[0].transport, 'fetch');
  env.observer.restore();
});

test('URL input and Request body are parsed without consuming the Request', async () => {
  const env = environment();
  await env.root.fetch(new URL('https://www.torn.com/christmas_town.php?other=x&q=initMap'));
  const request = new Request('https://www.torn.com/christmas_town.php?q=miniGameAction', {
    method: 'POST', body: JSON.stringify({ action: 'start', gameType: 'gameHangman' })
  });
  await env.root.fetch(request);
  await waitFor(() => env.events.length === 2);
  assert.equal(request.bodyUsed, false);
  const event = env.events.find(item => item.action === 'miniGameAction');
  assert.deepEqual(json(event.request), { action: 'start', gameType: 'gameHangman' });
  assert.equal(JSON.parse(await request.text()).gameType, 'gameHangman');
  env.observer.restore();
});

test('init body overrides Request body and URL encoded JSON fields work', async () => {
  const env = environment();
  const request = new Request('https://www.torn.com/christmas_town.php?q=miniGameAction', {
    method: 'POST', body: '{"action":"start"}'
  });
  await env.root.fetch(request, { body: new URLSearchParams({ action: 'guess', result: '{"character":"A"}' }) });
  await waitFor(() => env.events.length === 1);
  assert.deepEqual(json(env.events[0].request), { action: 'guess', result: { character: 'A' } });
  env.observer.restore();
});

test('FormData fields are supported without treating uploaded files as text', async () => {
  const env = environment();
  const body = new FormData();
  body.set('action', 'guess'); body.set('result', '{"character":"C"}');
  await env.root.fetch('/christmas_town.php?q=miniGameAction', { body });
  await waitFor(() => env.events.length === 1);
  assert.deepEqual(json(env.events[0].request), { action: 'guess', result: { character: 'C' } });
  body.set('file', new Blob(['example']));
  await env.root.fetch('/christmas_town.php?q=miniGameAction', { body });
  await waitFor(() => env.events.length === 2);
  assert.equal(env.events[1].request, null);
  env.observer.restore();
});

test('unrelated requests and cross-origin lookalikes are never cloned', async () => {
  let clones = 0;
  const response = { clone() { clones++; throw new Error('should not clone'); } };
  const env = environment(() => Promise.resolve(response));
  for (const url of [
    '/index.php?q=move', '/christmas_town.php?q=unsupported',
    'https://example.com/christmas_town.php?q=move', '/christmas_town.php/extra?q=move'
  ]) await env.root.fetch(url);
  await turn();
  assert.equal(clones, 0);
  assert.equal(env.events.length, 0);
  assert.equal(env.diagnostics.length, 0);
  env.observer.restore();
});

test('HTML and malformed JSON responses leave the game untouched', async () => {
  let clones = 0;
  const html = {
    headers: new Headers({ 'content-type': 'text/html' }),
    clone() { clones++; throw new Error('unexpected'); }
  };
  let response = html;
  const env = environment(() => Promise.resolve(response));
  assert.equal(await env.root.fetch('/christmas_town.php?q=move'), html);
  await turn();
  assert.equal(clones, 0);
  response = new Response('not valid JSON', { headers: { 'content-type': 'application/json' } });
  await env.root.fetch('/christmas_town.php?q=move');
  await waitFor(() => env.observer.stats.skipped === 2);
  assert.equal(await response.text(), 'not valid JSON');
  assert.equal(env.events.length, 0);
  env.observer.restore();
});

test('fetch rejection and synchronous throw preserve original errors', async () => {
  const error = new Error('original-network-error');
  const promise = Promise.reject(error);
  const env = environment(() => promise);
  assert.equal(env.root.fetch('/christmas_town.php?q=move'), promise);
  await assert.rejects(promise, item => item === error);
  await turn();
  assert.equal(env.diagnostics.length, 0);
  env.observer.restore();
  const throwing = environment(() => { throw error; });
  assert.throws(() => throwing.root.fetch('/christmas_town.php?q=move'), item => item === error);
  throwing.observer.restore();
});

test('foreground at both dispatch and completion is required', async () => {
  let resolve;
  let pending = new Promise(done => { resolve = done; });
  const env = environment(() => pending);
  env.setForeground(false);
  env.root.fetch('/christmas_town.php?q=move');
  env.setForeground(true);
  resolve(Response.json({ hiddenAtStart: true }));
  await turn();
  assert.equal(env.events.length, 0);
  pending = new Promise(done => { resolve = done; });
  env.root.fetch('/christmas_town.php?q=move');
  env.setForeground(false);
  resolve(Response.json({ hiddenAtEnd: true }));
  await turn();
  assert.equal(env.events.length, 0);
  assert.equal(env.observer.stats.skipped, 2);
  env.observer.restore();
});

test('sequence numbers reflect dispatch order, not completion order', async () => {
  const resolvers = [];
  const env = environment(() => new Promise(resolve => resolvers.push(resolve)));
  env.root.fetch('/christmas_town.php?q=move');
  env.root.fetch('/christmas_town.php?q=move');
  resolvers[1](Response.json({ newer: true }));
  await waitFor(() => env.events.length === 1);
  resolvers[0](Response.json({ newer: false }));
  await waitFor(() => env.events.length === 2);
  assert.deepEqual(env.events.map(item => item.seq), [2, 1]);
  env.observer.restore();
});

test('XHR parses JSON and text, preserves send and cleans reuse listeners', async () => {
  const env = environment();
  const xhr = new env.root.XMLHttpRequest();
  xhr.open('POST', '/christmas_town.php?q=miniGameAction');
  const body = JSON.stringify({ action: 'guess', result: { character: 'R' } });
  assert.equal(xhr.send(body), 'native-send-return');
  assert.equal(xhr.sent, body);
  assert.equal(xhr.listenerCount, 1);
  xhr.finish({ positions: [0] });
  await waitFor(() => env.events.length === 1);
  assert.equal(xhr.listenerCount, 0);
  assert.equal(env.events[0].transport, 'xhr');
  assert.deepEqual(json(env.events[0].request), { action: 'guess', result: { character: 'R' } });
  xhr.open('POST', '/christmas_town.php?q=openChest');
  xhr.responseType = 'json'; xhr.send();
  const data = { status: 'success', prizes: [{ type: 1 }] };
  xhr.finish(data);
  await waitFor(() => env.events.length === 2);
  env.events[1].data.status = 'changed-by-observer';
  assert.equal(data.status, 'success');
  assert.equal(xhr.listenerCount, 0);
  env.observer.restore();
});

test('XHR interrupted by reuse, abort and nonJSON response never leaks listeners', async () => {
  const env = environment();
  const xhr = new env.root.XMLHttpRequest();
  xhr.open('GET', '/christmas_town.php?q=move'); xhr.send();
  assert.equal(xhr.listenerCount, 1);
  xhr.open('GET', '/christmas_town.php?q=initMap');
  assert.equal(xhr.listenerCount, 0);
  xhr.send(); xhr.finish('', 0);
  assert.equal(xhr.listenerCount, 0);
  xhr.open('GET', '/christmas_town.php?q=move'); xhr.send();
  xhr.header = 'text/html'; xhr.finish('<html>');
  assert.equal(xhr.listenerCount, 0);
  await turn(); assert.equal(env.events.length, 0);
  env.observer.restore();
});

test('restore removes pending listeners and preserves wrappers installed later', async () => {
  const env = environment();
  const xhr = new env.root.XMLHttpRequest();
  xhr.open('GET', '/christmas_town.php?q=move'); xhr.send();
  const laterWrapper = function () { return Promise.resolve(Response.json({ later: true })); };
  env.root.fetch = laterWrapper;
  env.observer.restore();
  assert.equal(env.root.fetch, laterWrapper);
  assert.equal(xhr.listenerCount, 0);
  xhr.finish({ ignored: true });
  await turn(); assert.equal(env.events.length, 0);
  assert.equal(env.observer.stats.fetchInstalled, false);
});

test('diagnostic and consumer exceptions do not reject successful requests', async () => {
  const response = Response.json({ ok: true });
  const env = environment(() => Promise.resolve(response));
  env.observer.restore();
  const observer = env.attach({
    isActive: () => true,
    onData() { throw new Error('secret body must never appear in diagnostics'); },
    onDiagnostic() { throw new Error('diagnostic consumer failure'); }
  });
  assert.equal(await env.root.fetch('/christmas_town.php?q=move'), response);
  await waitFor(() => observer.stats.errors === 1);
  observer.restore();
});

test('large responses are skipped while original response remains readable', async () => {
  const response = Response.json({ text: 'a'.repeat(2100000) });
  const env = environment(() => Promise.resolve(response));
  await env.root.fetch('/christmas_town.php?q=move');
  await waitFor(() => env.observer.stats.skipped === 1);
  assert.equal((await response.json()).text.length, 2100000);
  assert.equal(env.events.length, 0);
  env.observer.restore();
});

test('request clone failures and malformed bodies are optional', async () => {
  const env = environment();
  const input = { url: 'https://www.torn.com/christmas_town.php?q=miniGameAction', clone() { throw Error('used'); } };
  await env.root.fetch(input);
  await env.root.fetch('/christmas_town.php?q=miniGameAction', { body: '{broken=' });
  await waitFor(() => env.events.length === 2);
  assert.ok(env.events.every(item => item.request === null));
  env.observer.restore();
});

test('a synchronous XHR-based fetch polyfill is counted only once', async () => {
  let env;
  env = environment(function (url) {
    return new Promise(resolve => {
      const xhr = new env.root.XMLHttpRequest();
      xhr.open('GET', url);
      xhr.addEventListener('loadend', () => resolve(Response.json({ fromPolyfill: true })));
      xhr.send();
      xhr.finish({ fromPolyfill: true });
    });
  });
  await env.root.fetch('/christmas_town.php?q=move');
  await waitFor(() => env.events.length === 1);
  assert.equal(env.events[0].transport, 'fetch');
  assert.equal(env.observer.stats.observed, 1);
  env.observer.restore();
});

test('restoring while a fetch is pending suppresses late callbacks', async () => {
  let resolve;
  const pending = new Promise(done => { resolve = done; });
  const env = environment(() => pending);
  const promise = env.root.fetch('/christmas_town.php?q=move');
  env.observer.restore();
  const response = Response.json({ late: true });
  resolve(response);
  assert.equal(await promise, response);
  await turn();
  assert.equal(env.events.length, 0);
});

test('locked fetch or XHR methods cause a diagnostic without breaking originals', async () => {
  const env = environment();
  env.observer.restore();
  const originalFetch = env.root.fetch;
  const originalOpen = env.root.XMLHttpRequest.prototype.open;
  const originalSend = env.root.XMLHttpRequest.prototype.send;
  Object.defineProperty(env.root, 'fetch', { value: originalFetch, writable: false });
  Object.defineProperty(env.root.XMLHttpRequest.prototype, 'send', { value: originalSend, writable: false });
  const diagnostics = [];
  const observer = env.attach({ onDiagnostic: item => diagnostics.push(item), isActive: () => true });
  assert.equal(observer.stats.fetchInstalled, false);
  assert.equal(observer.stats.xhrInstalled, false);
  assert.equal(env.root.fetch, originalFetch);
  assert.equal(env.root.XMLHttpRequest.prototype.open, originalOpen);
  assert.equal(env.root.XMLHttpRequest.prototype.send, originalSend);
  assert.deepEqual(diagnostics.map(item => item.code), ['fetch-install', 'xhr-install']);
  assert.equal((await env.root.fetch('/christmas_town.php?q=move')).status, 200);
  observer.restore();
});

test('An available same-origin page bridge observes the original game window and restores it',async () => {
  const page = {location:{origin:'https://www.torn.com',href:'https://www.torn.com/christmas_town.php'},
    fetch:()=>Promise.resolve(new Response(JSON.stringify({mapData:{items:[]}}))), XMLHttpRequest:fakeXHRClass()};
  const original=page.fetch;
  const env=environment(undefined,{unsafeWindow:page});
  assert.equal(env.observer.stats.pageBridge,true);
  const result=await page.fetch('christmas_town.php?q=move');
  assert.deepEqual(await result.json(),{mapData:{items:[]}});
  await waitFor(()=>env.events.length===1);
  assert.equal(env.observer.stats.mapReplies,1);
  env.observer.restore();assert.equal(page.fetch,original);
});
test('Only valid JSON from the recognised game response is handled when the MIME type is text',async () => {
  const url='https://www.torn.com/christmas_town.php?q=miniGameAction';
  let text='{"progress":{"word":"fel"}}';
  let finalURL=url;
  const env=environment(()=>{
    const reply=new Response(text,{headers:{'content-type':'text/html; charset=UTF-8'}});
    Object.defineProperty(reply,'url',{value:finalURL});return Promise.resolve(reply);
  });
  await env.root.fetch(url,{body:'gameType=gameWordFixer&action=start'});
  await waitFor(()=>env.events.length===1);
  assert.equal(env.events[0].data.progress.word,'fel');
  assert.equal(env.observer.stats.gameReplies,1);
  text='<html>Sign in</html>';await env.root.fetch(url);
  await waitFor(()=>env.observer.stats.skipped===1);
  text='{"secret":1}';finalURL='https://www.torn.com/other.php';await env.root.fetch(url);
  await waitFor(()=>env.observer.stats.skipped===2);
  assert.equal(env.events.length,1);
  env.observer.restore();
});
test('An XHR game response labelled as plain text supports letter positions',async()=>{
  const env=environment(),xhr=new env.root.XMLHttpRequest();
  xhr.open('POST','/christmas_town.php?q=miniGameAction');
  xhr.header='text/plain';xhr.send('result%5Bcharacter%5D=L');xhr.finish({positions:[2,3]});
  await waitFor(()=>env.events.length===1);
  assert.equal(env.events[0].request['result[character]'],'L');
  assert.deepEqual(json(env.events[0].data.positions),[2,3]);
  env.observer.restore();
});
