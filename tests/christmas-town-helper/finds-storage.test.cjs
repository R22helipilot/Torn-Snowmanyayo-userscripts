'use strict';

// Exercise the installed userscript in fresh VM contexts sharing only the
// storage surfaces. No Torn session, requests, disk database or real timer.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname,'../../christmas-town-helper.user.js'),'utf8');
const cut = source.lastIndexOf('\n})();');
assert.ok(cut > 0);
const instrumented = source.slice(0,cut) + `
  globalThis.testFinds = {ctipState,ctipOnData,ctipReplaceFinds,ctipFindStatus,ctipLeaveFinds};
` + source.slice(cut);

// A minimal asynchronous key/value IndexedDB. Database, store and record names
// come from the userscript. Request callbacks run before transaction completion.
function fakeIDB() {
  const databases = new Map();
  return {
    open(name) {
      const request = {};
      queueMicrotask(() => {
        const upgrade = !databases.has(name);
        if (upgrade) databases.set(name,new Map());
        const stores = databases.get(name);
        const db = {
          objectStoreNames:{contains:key=>stores.has(key)},
          createObjectStore(key) { stores.set(key,new Map()); },
          close() {},
          transaction(store,mode='readonly') {
            const name = Array.isArray(store) ? store[0] : store;
            const rows = stores.get(name);
            assert.ok(rows,'the store should be created in the upgrade callback');
            let pending = 0;
            const tx = {
              objectStore(key) {
                assert.equal(key,name);
                return {
                  get:id=>enqueue(()=>structuredClone(rows.get(id))),
                  put(value,id) {
                    assert.equal(mode,'readwrite');
                    const snapshot = structuredClone(value);
                    return enqueue(()=>{rows.set(id,snapshot);return id;});
                  }
                };
              }
            };
            function enqueue(operation) {
              const req = {};
              pending++;
              queueMicrotask(() => {
                req.result = operation();
                req.onsuccess?.({target:req});
                if (--pending === 0) queueMicrotask(()=>{
                  if (!pending) tx.oncomplete?.({target:tx});
                });
              });
              return req;
            }
            return tx;
          }
        };
        request.result = db;
        if (upgrade) request.onupgradeneeded?.({target:request,oldVersion:0});
        request.onsuccess?.({target:request});
      });
      return request;
    }
  };
}

function profile({mode='normal',database=false}={}) {
  const storage = new Map();
  const indexedDB = database ? fakeIDB() : undefined;
  let sequence = 0;
  function tab() {
    const localStorage = {
      getItem(key) {
        if (mode==='blocked') throw new Error('Storage denied');
        return storage.get(key) ?? null;
      },
      setItem(key,value) {
        if (mode==='blocked' || mode==='quota') throw new Error('Storage unavailable');
        if (mode!=='silent') storage.set(key,String(value));
      },
      removeItem(key) { storage.delete(key); }
    };
    const document = {
      body:null,visibilityState:'visible',hasFocus:()=>true,
      querySelector:()=>null,querySelectorAll:()=>[],getElementById:()=>null,
      addEventListener(){},removeEventListener(){}
    };
    const context = {
      document,localStorage,URL,URLSearchParams,TextDecoder,AbortController,console,
      location:new URL('https://www.torn.com/christmas_town.php'),
      addEventListener(){},removeEventListener(){},
      // The app's deferred page renders need no DOM for storage tests.
      setTimeout(fn,ms) { if (!ms) queueMicrotask(fn);return 1; },clearTimeout(){}
    };
    if (indexedDB) context.indexedDB = indexedDB;
    context.window=context.self=context.top=context;
    vm.runInNewContext(instrumented,context);
    const api = context.testFinds;
    return {
      receive(id,quantity=1) {
        api.ctipOnData({action:'miniGameAction',seq:++sequence,
          data:{prizes:[{category:'tornItems',type:id,quantity,name:'Item '+id}]}});
      },
      counts:()=>Object.fromEntries(Object.entries(api.ctipState.finds.items).map(([id,row])=>[id,row.count])),
      status:()=>api.ctipFindStatus(), leave:()=>api.ctipLeaveFinds(),
      replace:items=>api.ctipReplaceFinds({items})
    };
  }
  return {tab,storage};
}
const settle = ()=>new Promise(resolve=>setImmediate(resolve));

test('A pickup persists outside the in-memory cache and survives a fresh page',async()=>{
  const p=profile(),first=p.tab();
  first.receive(25,2);first.receive(26);
  await settle();
  assert.match(first.status(),/Saved/i);
  assert.deepEqual(p.tab().counts(),{25:2,26:1});
});

for(const mode of ['blocked','quota','silent']) {
  test('Finds stay available with an explicit session warning when storage is '+mode+' and IndexedDB is absent',async()=>{
    const p=profile({mode}),first=p.tab();
    first.receive(41);first.receive(42,3);
    await settle();
    assert.deepEqual(first.counts(),{41:1,42:3});
    assert.match(first.status(),/Session only/i);
    assert.deepEqual(p.tab().counts(),{});
  });
  test('IndexedDB restores finds after a reload when local storage is '+mode,async()=>{
    const p=profile({mode,database:true}),first=p.tab();
    await settle();first.receive(42,3);await settle();
    assert.match(first.status(),/Saved/i);
    const second=p.tab();await settle();
    assert.deepEqual(second.counts(),{42:3});
    assert.equal(p.storage.size,0);
  });
}

test('A pickup arriving before the database opens preserves earlier items and adds quantities once',async()=>{
  const p=profile({mode:'silent',database:true}),first=p.tab();
  await settle();first.receive(25,4);first.receive(26,2);await settle();
  const second=p.tab();
  second.receive(25,3);second.receive(27);
  await settle();
  assert.deepEqual(second.counts(),{25:7,26:2,27:1});
  const third=p.tab();await settle();
  assert.deepEqual(third.counts(),{25:7,26:2,27:1});
});

test('Two already-open tabs preserve each other’s sequential pickups without storage events',async()=>{
  const p=profile(),one=p.tab(),two=p.tab();
  one.receive(31,3);await settle();
  two.receive(32,2);await settle();
  one.receive(32,4);await settle();
  assert.deepEqual(p.tab().counts(),{31:3,32:6});
});

test('A reset clears the database copy and an import replaces the existing finds on reload',async()=>{
  const p=profile({mode:'blocked',database:true}),first=p.tab();
  await settle();first.receive(77);await settle();
  const second=p.tab();await settle();
  assert.deepEqual(second.counts(),{77:1});
  second.replace({});await settle();
  const third=p.tab();await settle();
  assert.deepEqual(third.counts(),{});
  third.receive(78);await settle();
  third.replace({79:{name:'Imported',count:5}});await settle();
  const fourth=p.tab();await settle();
  assert.deepEqual(fourth.counts(),{79:5});
});

test('An explicit import while a database read is pending supersedes the older copy',async()=>{
  const p=profile({mode:'silent',database:true}),first=p.tab();
  await settle();first.receive(55);await settle();
  const second=p.tab();
  second.replace({61:{name:'Imported',count:4}});
  await settle();
  assert.deepEqual(second.counts(),{61:4});
  const third=p.tab();await settle();
  assert.deepEqual(third.counts(),{61:4});
});

test('Existing v4 finds are restored from the database if the primary key disappears',async()=>{
  const p=profile({database:true});
  p.storage.set('ctip:v4:finds',JSON.stringify({items:{10:{name:'Lollipop',count:3}},updatedAt:'2026-12-23T16:40:10.000Z'}));
  const one=p.tab();await settle();
  assert.deepEqual(one.counts(),{10:3});
  one.receive(10,2);await settle();
  p.storage.delete('ctip:v4:finds');
  const two=p.tab();await settle();
  assert.deepEqual(two.counts(),{10:5});
  assert.equal(JSON.parse(p.storage.get('ctip:v4:finds')).items[10].count,5);
});
test('The earlier numeric finds format migrates once and does not override a later reset',async()=>{
  const p=profile({database:true});
  const original=JSON.stringify({items:{10:7,11:5}});
  p.storage.set('ctHelperFound',original);
  const first=p.tab();await settle();first.receive(10,3);await settle();
  const second=p.tab();await settle();assert.deepEqual(second.counts(),{10:10,11:5});
  second.replace({});await settle();p.storage.delete('ctip:v4:finds');
  const third=p.tab();await settle();assert.deepEqual(third.counts(),{});
  assert.equal(p.storage.get('ctHelperFound'),original);
});
test('A previously opened tab respects a newer reset before recording its next item',async()=>{
  const p=profile({database:true});
  const first=p.tab();await settle();first.receive(45,3);await settle();
  const stale=p.tab();await settle();
  first.replace({});await settle();stale.receive(46,1);await settle();
  const fresh=p.tab();await settle();assert.deepEqual(fresh.counts(),{46:1});
});
test('Leaving while the first database read is pending cannot overwrite the existing history',async()=>{
  const p=profile({database:true,mode:'blocked'});
  const one=p.tab();await settle();one.receive(77);await settle();
  const another=p.tab();await Promise.resolve();
  another.receive(78);another.leave();await settle();
  const final=p.tab();await settle();
  assert.deepEqual(final.counts(),{77:1,78:1});
});
