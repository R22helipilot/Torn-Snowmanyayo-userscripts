'use strict';
// Run the supplied userscript against synthetic 5 × 5 game boards and replies.
// All images are just fixture filenames. No network or game account is used.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const script = fs.readFileSync(path.join(__dirname,'../../christmas-town-helper.user.js'),'utf8');
const cut = script.lastIndexOf('\n})();');
const exposed = script.slice(0,cut)+`
  globalThis.api={state:ctipState,scan:ctipMarkGarland,read:ctipGarlandBoard,turn:ctipGarlandTurn,
    reply:ctipOnData,click:ctipGarlandClick,stop:ctipStopGame,mutate:ctipMutations,
    transition:ctipGarlandTransition,apply:ctipApplyPrefs};
`+script.slice(cut);
const settle = ()=>new Promise(r=>setImmediate(r));
class Node {
  constructor(tag,cls='') {
    this.className=cls;this.tag=tag;this.nodeType=1;this.style={};this.attrs={};this.list=[];
    this.classList={
      contains:key=>this.className.split(/\s+/).includes(key),
      add:key=>{if(!this.classList.contains(key))this.className+=' '+key;},
      remove:key=>{this.className=this.className.split(/\s+/).filter(x=>x!==key).join(' ');},
      toggle:(key,on)=>on?this.classList.add(key):this.classList.remove(key)
    };
  }
  append(...children){for(const c of children){this.list.push(c);c.parentElement=this;c.ownerDocument=this.ownerDocument;}}
  replaceChildren(...items){this.list=[];this.append(...items);}
  remove(){if(this.parentElement)this.parentElement.list=this.parentElement.list.filter(x=>x!==this);this.parentElement=null;}
  get children(){return this.list.filter(n=>n.nodeType===1);}
  get firstElementChild(){return this.children[0];}
  get textContent(){return this.list.map(n=>n.textContent).join('');}
  set textContent(s){this.list=[{nodeType:3,textContent:String(s)}];}
  getClientRects(){return this.hidden?[]:[{width:50,height:50}];}
  setAttribute(k,v){this.attrs[k]=String(v);}
  getAttribute(k){return this.attrs[k]??null;}
  hasAttribute(k){return k in this.attrs;}
  removeAttribute(k){delete this.attrs[k];}
  matches(selector) {
    return selector.split(',').map(s=>s.trim()).some(s=>{
      if(s.startsWith('.'))return this.classList.contains(s.slice(1));
      if(s.startsWith('#'))return this.attrs.id===s.slice(1);
      if(s.startsWith('[class*='))return this.className.includes(s.split('"')[1]);
      if(s.startsWith('['))return this.hasAttribute(s.slice(1,-1));
      return s===this.tag;
    });
  }
  contains(child){return this===child || this.children.some(c=>c.contains(child));}
  closest(selector){return this.matches(selector)?this:this.parentElement?.closest(selector)||null;}
  querySelectorAll(selector){return this.children.flatMap(c=>[...(c.matches(selector)?[c]:[]),...c.querySelectorAll(selector)]);}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
}
function fixture(){
  const doc=new Node('html');
  const style=el=>({position:el.classList.contains('ctip-garland-anchor')?'relative':'static',...el.computed});
  Object.assign(doc,{ownerDocument:doc,documentElement:doc,defaultView:{getComputedStyle:style},
    createElement:tag=>new Node(tag),createTextNode:text=>({nodeType:3,textContent:text}),
    body:null,addEventListener(){},getElementById:()=>null,hasFocus:()=>true,visibilityState:'visible'});
  const box={document:doc,Element:Node,URL,URLSearchParams,AbortController,console,location:new URL('https://www.torn.com/christmas_town.php'),
    localStorage:{getItem:()=>null,setItem(){}},setTimeout:(fn,ms)=>ms===0?setTimeout(fn,0):1,clearTimeout(){},getComputedStyle:style};
  box.window=box.self=box.top=box;vm.runInNewContext(exposed,box);
  const api=box.api;
  const panel=new Node('section','ctip-game');
  api.state.root=new Node('div');api.state.root.append(panel);
  const build=(options={})=>{
    const root=new Node('div','winter fixedSizeBoard___a');doc.append(root);
    const cells=[],sprites=[],ends=[];
    const img=(tile,name,deg)=>{
      const asset=new Node('img');tile.append(asset);
      asset.setAttribute('src','/assets/'+name+'.png?v=3');
      asset.style.transform='rotateZ('+deg+'deg)';
      return asset;
    };
    // A continuous path running across each row in alternate directions.
    const angles={4:180,5:90,9:270,10:0,14:180,15:90,19:270,20:0};
    for(let r=0;r<5;r++){
      const row=new Node('section','row tileRow___xyz');root.append(row);
      const parent=options.nested?new Node('div','rail'):row;
      if(options.nested)row.append(parent);
      for(let c=0;c<5;c++){
        const i=r*5+c;
        const tile=new Node('button','active tile___abc');
        cells.push(tile);parent.append(tile);
        if(options.bare)continue;
        if(i===0 || i===24)ends.push(img(tile,'entrance',i?180:0));
        const group=new Node('span','image');tile.append(group);
        const name=i in angles?'angle_1':'straight_'+(i%4+1);
        sprites.push(img(group,name,({4:270,5:0,9:90,17:90})[i]??angles[i]??0));
      }
    }
    return {root,cells,sprites,ends};
  };
  const marks=()=>doc.querySelectorAll('[data-ctip-garland]').map(tile=>[tile.getAttribute('data-ctip-garland'),Number(tile.querySelector('.ctip-garland-badge')?.textContent)]);
  const send=(seq,data,request)=>api.reply({action:'miniGameAction',seq,data,request});
  return {api,doc,build,marks,panel,send};
}
function line(){
  const tails=Array.from({length:5},()=>Array(5).fill(null));
  // The unrotated base connections in this reply must not override 90°.
  tails[2]=Array.from({length:5},()=>({imageName:'straight_4',rotation:'90',connections:['l','r']}));
  return {tails,ends:[{position:[2,0],side:'l'},{position:[2,4],side:'r'}]};
}
const initial=[['0,4',3],['1,0',1],['1,4',2],['3,2',1]];
test('A visible board with 25 sprites works without any request, with only the wrong squares lit',async()=>{
  const h=fixture();h.build();h.api.scan();await settle();
  assert.deepEqual(h.marks(),initial);
  assert.match(h.panel.textContent,/4 squares · 7 clockwise taps left/);
  assert.equal(h.api.state.network.stats.observed,0);
  assert.equal(h.doc.querySelectorAll('.ctip-garland-badge').length,4);
  for (const badge of h.doc.querySelectorAll('.ctip-garland-badge')) assert.equal(badge.getAttribute('aria-hidden'),'true');
  assert.match(script,/\.ctip-garland-badge\s*\{[^}]*pointer-events:none/);
});
test('Countdown follows actual artwork, tolerates missed taps, and relights after an extra turn',async()=>{
  const h=fixture(),b=h.build();h.api.scan();await settle();
  const turn=degrees=>{
    h.api.click({isTrusted:true,target:b.sprites[4]});
    b.sprites[4].style.transform='rotate('+degrees+'deg)';h.api.scan();
    return h.marks().find(([key])=>key==='0,4')?.[1]||0;
  };
  assert.deepEqual([270,360,450,540,630].map(turn),[3,2,1,0,3]);
  assert.equal(turn(180),0);
  assert.ok(!b.cells[4].classList.contains('ctip-garland-anchor'));
  b.sprites[5].style.transform='rotate(90deg)';
  b.sprites[9].style.transform='rotate(-90deg)';
  b.sprites[17].style.transform='rotate(180deg)';h.api.scan();
  assert.deepEqual(h.marks(),[]);assert.match(h.panel.textContent,/No more turns/);
  b.sprites[1].style.transform='rotate(270deg)';h.api.scan();
  assert.deepEqual(h.marks(),[['0,1',1]]);
});
test('Computed matrices, negative turns, CSS rotate and intermediate animation states',async()=>{
  const h=fixture(),b=h.build(),img=b.sprites[4];
  img.style={};img.computed={transform:'matrix(0,-1,1,0,0,0)'};
  h.api.scan();await settle();assert.deepEqual(h.marks(),initial);
  img.computed={transform:'matrix(0.707,0.707,-0.707,0.707,0,0)'};
  h.api.scan();assert.deepEqual(h.marks(),initial);
  img.computed={transform:'matrix3d(-1,0,0,0,0,-1,0,0,0,0,1,0,0,0,0,1)'};
  h.api.transition({target:img});h.api.scan();assert.deepEqual(h.marks(),initial.slice(1));
  img.style={rotate:'-90deg'};h.api.scan();assert.deepEqual(h.marks(),initial);
});
test('A replacement board, a hidden copy and repeated renders do not duplicate labels',async()=>{
  const h=fixture(),old=h.build();h.api.scan();await settle();
  old.root.setAttribute('hidden','');
  const next=h.build({nested:true});next.sprites[4].style.transform='rotate(180deg)';
  h.api.scan();h.api.scan();h.api.scan();
  assert.deepEqual(h.marks(),initial.slice(1));
  assert.equal(old.root.querySelectorAll('.ctip-garland-badge').length,0);
  assert.equal(next.root.querySelectorAll('.ctip-garland-badge').length,3);
  next.root.remove();h.api.scan();assert.equal(h.api.state.game,null);
});
test('The rendered grid needs two ends, one unambiguous board, and no missing squares',async()=>{
  const h=fixture(),b=h.build(),other=h.build();h.api.scan();assert.equal(h.api.state.game,null);
  other.root.remove();b.ends[0].remove();h.api.scan();assert.equal(h.api.state.game,null);
  b.cells[0].append(b.ends[0]);b.cells[2].remove();h.api.scan();await settle();
  assert.deepEqual(h.marks(),[]);
});
test('Wrapped game replies and the Assembly spelling produce a guide when no live tiles can be located',async()=>{
  const h=fixture(),grid=line();
  h.send(1,{data:{progress:{grid:{tiles:grid.tails,ends:grid.ends}}}},{action:'start',gameType:'gameGarlandAssembly'});
  await settle();
  assert.equal(h.api.state.garlandHints.length,5);
  assert.equal(h.panel.querySelector('.ctip-garland-plan').children.length,25);
  assert.equal(h.panel.querySelectorAll('[data-turns]').length,5);
  h.build({bare:true});h.api.scan();assert.equal(h.marks().length,5);
  assert.equal(h.panel.querySelector('.ctip-garland-plan'),null);
});
test('A response without a game type infers Garland and handles cells with no image rotation available',async()=>{
  const h=fixture(),b=h.build({bare:true});h.send(1,{data:line()});await settle();
  assert.deepEqual(h.marks(),[['2,0',1],['2,1',1],['2,2',1],['2,3',1],['2,4',1]]);
  const tap=isTrusted=>{h.api.click({isTrusted,target:b.cells[11]});h.api.scan();return h.marks().length;};
  assert.equal(tap(false),5);assert.equal(tap(true),4);assert.equal(tap(true),5);
  assert.match(h.panel.textContent,/estimated from taps/);
});
test('Late board arrival switches from the initial reply to the visible rotation, including empty squares',async()=>{
  const h=fixture();h.send(1,line(),{gameType:'gameGarlandAssemble',action:'start'});await settle();
  const b=h.build({bare:true});
  for(const c of [0,1,2,3,4]){
    const img=new Node('img');img.setAttribute('src','straight_2.png');img.style.transform='rotate('+(c%2?90:0)+'deg)';
    b.cells[c+10].append(img);
  }
  h.api.scan();
  assert.deepEqual(h.marks(),[['2,1',1],['2,3',1]]);
  assert.equal(h.api.state.garlandHints.length,2);
});
test('Finishing a game clears the marks and prevents an old board from immediately reappearing',async()=>{
  const h=fixture();h.build();h.api.scan();await settle();
  h.send(1,{finished:true},{gameType:'gameGarlandAssemble'});h.api.scan();await settle();
  assert.equal(h.api.state.game,null);assert.deepEqual(h.marks(),[]);
  assert.equal(h.doc.querySelectorAll('.ctip-garland-anchor').length,0);
});
test('The setting turns visible markers off and on without a reload',async()=>{
  const h=fixture();h.build();h.api.scan();await settle();assert.deepEqual(h.marks(),initial);
  h.api.state.prefs.garland=false;h.api.apply();assert.deepEqual(h.marks(),[]);
  h.api.state.prefs.garland=true;h.api.apply();await settle();assert.deepEqual(h.marks(),initial);
});
test('Style changes on tile images schedule a rescan, while unrelated style updates are ignored',()=>{
  const h=fixture(),b=h.build();
  const mutation=target=>h.api.mutate([{target,attributeName:'style',addedNodes:[],removedNodes:[]}]);
  mutation(new Node('div'));assert.equal(h.api.state.refreshTimer,null);
  mutation(b.sprites[0]);assert.ok(h.api.state.refreshTimer);
});
test('A verified Garland board recovers from a missed game change when the previous word game is still in memory',async()=>{
  const h=fixture(),title=new Node('div','status-title');title.textContent='Garland Assembly';h.doc.append(title);
  h.build();h.api.state.game={type:'gameWordFixer',word:'FLE'};h.api.scan();await settle();
  assert.deepEqual(h.marks(),initial);
  assert.equal(h.api.state.game.type,'gameGarlandAssemble');
});
test('Zero rotation after the last inline transform disappears clears the final marker',async()=>{
  const h=fixture(),b=h.build({bare:true});
  const grid=line();
  for(let i=10;i<15;i++){
    const asset=new Node('img');asset.setAttribute('src','straight_1.png');
    if(i===12)asset.style.transform='rotate(90deg)';
    b.cells[i].append(asset);
  }
  h.send(1,grid,{gameType:'gameGarlandAssemble'});await settle();
  assert.deepEqual(h.marks(),[['2,2',1]]);
  b.cells[12].firstElementChild.style.transform='';h.api.scan();
  assert.deepEqual(h.marks(),[]);
});
test('Two entrances on the same corner and a non-rotating cross are decoded correctly',async()=>{
  const h=fixture(),b=h.build({bare:true});
  const add=(i,name,deg)=>{
    const img=new Node('img');img.setAttribute('src','/assets/'+name+'.png');
    img.style.transform='rotate('+deg+'deg)';b.cells[i].append(img);return img;
  };
  add(12,'angle_2',90);add(12,'entrance',0);add(12,'entrance',90);
  h.api.scan();await settle();assert.deepEqual(h.marks(),[['2,2',2]]);
  add(0,'cross_1',270);
  assert.equal(h.api.read().grid.tails[0][0].connections.length,4);
});
