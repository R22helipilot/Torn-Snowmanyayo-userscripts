'use strict';
// Deliberately small fixtures for the actual userscript. No Torn session needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname,'../../christmas-town-helper.user.js'),'utf8');
const cut = source.lastIndexOf('\n})();');
const exposed = source.slice(0,cut)+
  'globalThis.api={state:ctipState,keys:ctipKeys,reply:ctipOnData,scan:ctipHighlight,root:ctipRoot,paint:ctipPaintFinds,css:CT_CSS,ginger:ctipSyncGinger,visibility:ctipVisibility};'+source.slice(cut);
class Element {
  constructor(tag,attrs={}) {
    this.nodeType=1;this.tag=tag;this.attrs={...attrs};this.children=[];this.events={};this.className='';this.hidden=false;
    this.style={getPropertyValue(k){return this[k]||'';},setProperty(k,v){this[k]=v;},removeProperty(k){delete this[k];}};
    this.classList={add(){},remove(){}};
  }
  get childElementCount(){return this.children.length;}
  get textContent(){return this.children.map(x=>x.textContent).join('');}
  set textContent(t){this.children=[{nodeType:3,textContent:String(t)}];}
  append(...args){for(const x of args){x.parentElement=this;this.children.push(x);}}
  prepend(x){this.children.unshift(x);x.parentNode=this;}
  replaceChildren(...args){this.children=[];this.append(...args);}
  addEventListener(k,fn,opts){this.events[k]={fn,opts};}
  removeEventListener(k,fn){if(this.events[k]?.fn===fn)delete this.events[k];}
  setAttribute(k,v){this.attrs[k]=String(v);if(k==='hidden')this.hidden=true;}
  getAttribute(k){return this.attrs[k]??null;}
  hasAttribute(k){return k in this.attrs;}
  removeAttribute(k){delete this.attrs[k];}
  getClientRects(){return this.hidden?[]:[{}];}
  getBoundingClientRect(){return {left:10,top:10,right:410,bottom:410};}
  matches(q){
    const m=q.match(/^\[([\w-]+)(?:="([^"]+)")?\]$/);
    if(m)return this.hasAttribute(m[1]) && (!m[2]||this.attrs[m[1]]===m[2]);
    return q===this.tag || q.split(',').some(part=>this.className.split(' ').some(cls=>part==='.'+cls) ||
      (part.includes('class*=') && this.className.includes(part.split('"')[1])));
  }
  all(){return [this,...this.children.flatMap(c=>c instanceof Element?c.all():[])];}
  contains(n){return this.all().includes(n);}
  closest(q){
    if (q.includes('[hidden]')) return this.hidden||this.onMap?this:null;
    if (q.includes('[disabled]')) return this.disabled?this:null;
    if (q.includes('[data-item-id]')) return this.slot || null;
    if (q.startsWith('button,')) return this.tag==='button'?this:null;
    if (q.includes('#christmastownroot')) return this;
    return null;
  }
  querySelectorAll(q){return this.all().slice(1).filter(c=>q.startsWith('img,')?c.tag==='img':c.matches(q));}
  querySelector(q){return this.querySelectorAll(q)[0] || null;}
}
function setup() {
  const icons=[],bars=[],boards=[],events=[],timers=[],title=new Element('h2');
  const doc={body:null,visibilityState:'visible',hasFocus:()=>true,addEventListener(){},
    querySelector:q=>q==='.status-title'?title:null,
    querySelectorAll:q=>q==='.items-layer .ct-item'?icons:q.includes('.items-container')?bars:q.includes('ctMiniGameWrapper')&&q.includes('status-area-container')?boards:[],
    createElement:tag=>new Element(tag),createTextNode:textContent=>({nodeType:3,textContent}),getElementById:()=>null};
  const box={document:doc,location:new URL('https://www.torn.com/christmas_town.php'),URL,URLSearchParams,AbortController,
    localStorage:{getItem:()=>null,setItem(){}},setTimeout:fn=>timers.push(fn),clearTimeout(){},console,
    MouseEvent:class {constructor(type,options){this.type=type;this.x=options.clientX;this.y=options.clientY;}},
    dispatchEvent:e=>events.push([e.type,e.x,e.y])};
  box.self=box.window=box.top=box;vm.runInNewContext(exposed,box);
  const a=box.api;doc.body=new Element('body');a.root();
  const root=a.state.root,nearby=root.querySelector('.ctip-nearby');
  const icon=(src,x=1)=>{const n=new Element('div',{'data-x':String(x),'data-y':'2'});n.append(new Element('img',{src}));icons.push(n);return n;};
  const reply=(seq,inventory,action='move')=>a.reply({seq,action,data:{mapData:{inventory,position:{x:1,y:2}}}});
  const ready=()=>icons.map(n=>n.hasAttribute('data-ctip-ready'));
  function slot(src,attrs={}){
    if(!bars.length)bars.push(new Element('div'));
    const holder=new Element('div',attrs),item=new Element('img',{src});
    item.slot=holder;holder.append(item);bars[0].append(holder);return item;
  }
  return {a,doc,icons,icon,slot,bars,boards,events,timers,title,root,nearby,reply,ready};
}
test('Only combination chests pulse without a confirmed key, even with a loose gold key in view',()=>{
  const h=setup();
  for(const src of ['/chests/1.gif','/chests/2.gif','/chests/3.gif','/combinationChest/lock.png','/keys/keys-93.png']) h.icon(src);
  h.a.scan();
  assert.deepEqual(h.ready(),[false,false,false,true,false]);
  assert.match(h.nearby.textContent,/Gold key/);assert.doesNotMatch(h.nearby.textContent,/Key held/);
  h.a.state.prefs.chestPulse=false;h.a.scan();
  assert.ok(!h.ready().some(Boolean));assert.equal(h.icons[3].getAttribute('data-ctip-highlight'),'combo_chest');
});
test('Wrapped inventory updates refresh the stationary map and list without recording finds',()=>{
  const h=setup();h.icon('/chests/1.gif');h.icon('/chests/2.gif');h.icon('/chests/3.gif');
  h.a.scan();
  h.a.reply({seq:1,action:'initMap',data:{data:{mapData:{inventory:[{category:'keys',type:'golden'},{image:{url:'/keys/keys-91.png'},qty:2}]}}}});
  h.a.scan();assert.deepEqual(h.ready(),[true,false,true]);assert.match(h.nearby.textContent,/Gold chest at 1, 2 · Key held/);
  h.reply(2,undefined);h.a.scan();assert.deepEqual(h.ready(),[true,false,true]);
  h.reply(3,[{title:'Silver Key'},{name:'Gold Key (0)'},{name:'Bronze key',amount:0}]);h.a.scan();
  assert.deepEqual(h.ready(),[false,true,false]);assert.equal(Object.keys(h.a.state.finds.items).length,0);
  h.reply(4,[]);h.a.scan();assert.deepEqual(h.ready(),[false,false,false]);assert.doesNotMatch(h.nearby.textContent,/Key held/);
});
test('Inventory images in Teak and explicit zero badges work without any game replies',()=>{
  const h=setup();h.icon('/chests/1.gif');h.icon('/chests/2.gif');h.icon('/chests/3.gif');
  const gold=h.slot('/images/items/christmas_town/keys/keys-93.png?v=1',{'data-qty':'0'});
  const silver=h.slot('/keys/keys-92.png',{'data-amount':'2'});
  const bronze=h.slot('/keys/keys-91.png');
  h.a.scan();assert.deepEqual(h.ready(),[false,true,true]);
  gold.slot.setAttribute('data-qty','1');silver.disabled=true;bronze.onMap=true;
  h.a.scan();assert.deepEqual(h.ready(),[true,false,false]);
  gold.hidden=true;h.a.scan();assert.deepEqual(h.ready(),[false,false,false]);
  assert.equal(h.a.state.network.stats.observed,0);
});
test('A hidden, unknown, contradictory or empty key does not count',()=>{
  const h=setup();h.icon('/chests/1.gif');h.icon('/chests/2.gif');h.icon('/chests/3.gif');
  h.reply(1,[{category:'ornaments',type:'gold'},{name:'Golden key',qty:'0'},{name:'Silver key',image:'/keys/bronze.gif'},{name:'Bronze Key ×0'},{category:'keys',type:93}]);
  h.a.scan();assert.deepEqual(h.ready(),[false,false,false]);
  const item=h.slot('/keys/bronze.gif');item.slot.setAttribute('title','Silver key');
  h.a.scan();assert.deepEqual(h.ready(),[false,false,false]);
});
test('A fresh inventory wins over stale icons and stale responses, including a late initMap',()=>{
  const h=setup();h.icon('/chests/1.gif');h.slot('/keys/gold.png');h.a.scan();assert.deepEqual(h.ready(),[true]);
  h.reply(3,undefined);h.a.state.refreshTimer=null;h.reply(2,[],'initMap');
  assert.ok(h.a.state.refreshTimer);h.a.scan();assert.deepEqual(h.ready(),[false]);
  h.reply(1,[{name:'Gold key'}]);h.a.scan();assert.deepEqual(h.ready(),[false]);
  h.reply(5,[{name:'Gold key'}]);h.a.scan();assert.deepEqual(h.ready(),[true]);
  h.a.state.prefs.gold_chest=false;h.a.scan();assert.deepEqual(h.ready(),[false]);
  h.a.state.prefs.gold_chest=true;h.icons[0].children[0].setAttribute('src','/gift.png');h.a.scan();assert.deepEqual(h.ready(),[false]);
});
test('Only a confirmed opening spends the matching key and reordering the strip does not spend the wrong one',()=>{
  const h=setup();h.icon('/chests/1.gif');h.icon('/chests/2.gif',3);
  h.slot('/keys/gold.gif');h.slot('/keys/silver.gif');h.reply(1,[{name:'Golden key'},{name:'Silver key'}]);h.a.scan();
  h.a.reply({seq:2,action:'openChest',data:{success:false}});h.a.scan();assert.deepEqual(h.ready(),[true,true]);
  h.bars[0].children.reverse();h.a.reply({seq:3,action:'openChest',data:{status:'success'}});h.a.scan();
  assert.deepEqual(h.ready(),[false,true]);assert.doesNotMatch(h.nearby.textContent,/Gold chest at 1, 2 · Key held/);
});
test('A count already decreased in the bar before a successful reply is not decremented twice',()=>{
  const h=setup();h.icon('/chests/1.gif');const key=h.slot('/keys/gold.gif',{'data-count':'2'});
  h.reply(1,[{name:'Golden key',count:2}]);h.a.scan();const startedAt=Date.now();
  key.slot.setAttribute('data-count','1');h.a.scan();
  h.a.reply({seq:2,startedAt,action:'openChest',data:{success:true}});h.a.scan();assert.deepEqual(h.ready(),[true]);
  key.slot.setAttribute('data-count','0');h.a.scan();assert.deepEqual(h.ready(),[false]);
});
test('Eight labelled toolbar icons, the Finds badge and the details toggle remain independent',()=>{
  const {a,root,nearby}=setup(),tools=root.querySelector('.ctip-tools');
  assert.deepEqual(tools.children.map(n=>n.attrs['data-action']),['chest','hangman','fixer','guides','map','finds','settings','details']);
  for(const el of tools.children){assert.ok(el.attrs['aria-label']);assert.ok(el.attrs.title);}
  const finds=tools.children[5],button=tools.children[7],badge=finds.querySelector('[data-find-count]');
  assert.equal(badge.hidden,true);a.state.finds.items['101']={count:126};a.paint();
  assert.equal(finds.textContent,'📦99+');assert.equal(finds.getAttribute('aria-label'),'Finds (126)');
  const click=()=>button.events.click.fn({currentTarget:button});click();assert.ok(nearby.hidden);
  assert.equal(button.getAttribute('aria-expanded'),'false');click();assert.equal(nearby.hidden,false);
  assert.equal(root.querySelector('.ctip-status').hidden,true);
  a.state.mapMessage='Map unavailable';a.paint();assert.equal(root.querySelector('.ctip-status').hidden,false);
  assert.match(a.css,/\.ctip-tools button \{[^}]*flex:0 0 44px/);
});
test('Finds uses explicit WebKit text fill and high contrast on both table stripes',()=>{
  const {a}=setup();
  assert.match(a.css,/\.ctip-table-wrap table tr > td \{[^}]*color:#f4f9ff !important;-webkit-text-fill-color:currentColor !important/);
  const luminance=hex=>hex.match(/../g).map(v=>parseInt(v,16)/255).reduce((sum,n,i)=>sum+[0.2126,0.7152,0.0722][i]*(n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4),0);
  for(const fg of ['f4f9ff','b2f9d9'])for(const bg of ['192b39','223949']){
    assert.ok(a.css.includes('#'+fg)&&a.css.includes('#'+bg));assert.ok((luminance(fg)+.05)/(luminance(bg)+.05)>7);
  }
  assert.match(a.css,/prefers-reduced-motion:reduce\) \{ \.items-layer .ct-item\[data-ctip-ready\]::after \{ animation:none !important/);
});
function ginger(h) {
  const board=new Element('div');board.className='ctMiniGameWrapper___123';h.boards.push(board);
  h.title.textContent='Gingerbread Men';h.a.ginger();
  return board;
}
test('Gingerbread scroll prevention applies to the active board only and never stops game handlers',()=>{
  const h=setup(),board=ginger(h),move=board.events.touchmove;
  assert.equal(move.opts.passive,false);assert.equal(move.opts.capture,true);assert.ok(board.hasAttribute('data-ctip-ginger'));
  let prevented=0;
  const drag={target:board,touches:[{}],cancelable:true,preventDefault(){prevented++;}};
  move.fn(drag);move.fn({...drag,touches:[{},{}]});move.fn({...drag,cancelable:false});move.fn({...drag,target:new Element('button')});
  assert.equal(prevented,1);assert.equal(h.events.length,0);
  h.title.textContent='Hangman';h.a.ginger();assert.equal(board.hasAttribute('data-ctip-ginger'),false);
  assert.equal(board.events.touchmove,undefined);assert.match(h.a.css,/touch-action:none !important;touch-action:pinch-zoom/);
});
test('Desktop mirroring requires opt-in and a genuine one-finger drag inside the board',()=>{
  const h=setup(),board=ginger(h),move=board.events.touchmove;
  const drag={target:board,touches:[{clientX:256,clientY:333}],isTrusted:true,cancelable:true,preventDefault(){}};
  move.fn(drag);assert.equal(h.events.length,0);
  h.a.state.prefs.gingerMouse=true;move.fn({...drag,isTrusted:false});move.fn({...drag,touches:[{clientX:0,clientY:4}]});
  move.fn(drag);assert.deepEqual(h.events,[['mousemove',256,333]]);
  h.doc.visibilityState='hidden';h.a.visibility();assert.equal(board.events.touchmove,undefined);
});
test('Cookie and basket elements identify an untitled game and release the guard on board replacement',()=>{
  const h=setup(),board=ginger(h);h.title.textContent='';
  const layer=new Element('div'),basket=new Element('div');layer.className='cookies-layer___xyz';basket.className='basket-top___xyz';
  board.append(layer,basket);h.a.ginger();assert.ok(board.hasAttribute('data-ctip-ginger'));
  h.boards.length=0;const next=ginger(h);assert.equal(board.events.touchmove,undefined);assert.ok(next.events.touchmove);
  h.a.state.prefs.gingerDrag=false;h.a.ginger();assert.equal(next.events.touchmove,undefined);
});
