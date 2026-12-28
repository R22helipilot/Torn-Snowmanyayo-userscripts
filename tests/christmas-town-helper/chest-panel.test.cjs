'use strict';
// Synthetic visible chest, storage and game events. No website access.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname,'../../christmas-town-helper.user.js'),'utf8');
const cut = source.lastIndexOf('\n})();');
const exposed = source.slice(0,cut)+
  'globalThis.api = {state:ctipState,show:ctipChestPanel,reply:ctipOnData,read:ctipReadChestBoard,close:ctipClosePanel};'+
  source.slice(cut);
const model = new Function(require('./sections.cjs').puzzles+';return CTPuzzles;')();
const rgr = ['red','green','red'];
const first = {guess:'159',feedback:rgr};
const second = {guess:'856',feedback:rgr};

class Element {
  constructor(tag,text='') {
    this.tag=tag;this.nodeType=1;this.attrs={};this.dataset={};this.handlers={};this.children=[];
    this.value='';this.innerText=text;this.className='';this.hidden=false;this.disabled=false;
  }
  setAttribute(k,v){this.attrs[k]=v;}
  addEventListener(k,f){this.handlers[k]=f;}
  append(...v){this.children.push(...v);}
  replaceChildren(...v){this.children=v;}
  get textContent(){return this.children.map(x=>x.textContent).join('');}
  set textContent(v){this.children=[{textContent:String(v)}];}
  click(){if(!this.disabled && !this.hidden) this.handlers.click();}
  type(v){this.value=v;this.handlers.input();}
  matches(){return this.hidden;}
  contains(x){return this.children.includes(x);}
  all(){return [this,...this.children.flatMap(c=>c instanceof Element ? c.all() : [])];}
}
function visible(left=2,guess='856',colours=['wrong','correct','wrong']) {
  const area = new Element('section','Enter the correct combination to open the chest\n'+left+' attempt remaining\nUNLOCK LEAVE');
  area.dials = Array.from(guess,d=>new Element('span',d));
  area.marks = colours.map(c=>Object.assign(new Element('div'),{className:'overlay___h '+c+'___h'}));
  area.querySelectorAll=sel=>sel==='.swiper-slide-active'?area.dials:sel.includes('overlay___')?area.marks:[];
  return area;
}
function fixture(saved=[],areas=[],network={}) {
  const storage = new Map([['ctip:v4:chest',JSON.stringify(saved)]]);
  const body = new Element('panel');
  const document = {body:null,visibilityState:'visible',hasFocus:()=>true,addEventListener(){},
    querySelectorAll:sel=>sel.includes('status-area-container')?areas:[],querySelector:()=>null,getElementById:()=>null,
    createElement:t=>new Element(t),createTextNode:t=>({nodeType:3,textContent:t})};
  const scope={...network,document,URL,URLSearchParams,location:new URL('https://www.torn.com/christmas_town.php'),
    localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},
    setTimeout:()=>1,clearTimeout(){},AbortController,console};
  scope.window=scope.self=scope.top=scope;vm.runInNewContext(exposed,scope);
  const api=scope.api;
  const field=k=>body.all().find(n=>('data-chest-'+k) in n.attrs);
  const slot=i=>body.all().find(n=>n.attrs['data-slot']===String(i));
  const input=()=>body.all().find(n=>n.tag==='input');
  const show=()=>api.show(body);
  function reply(seq,attempt,guess,check,changes={}) {
    api.reply({action:'miniGameAction',seq,
      request:{gameType:'gameCombinationChest',action:'complete',result:{combination:Array.from(guess,Number)}},
      data:{attempt,check,...changes}});
  }
  return {api,state:api.state,show,field,input,slot,reply,areas,storage,scope};
}

test('A green middle digit remains fixed in the main suggestion after the first result',()=>{
  const h=fixture([first]);h.show();
  assert.equal(h.state.chestCandidates.length,30);
  assert.equal(h.state.suggestion,'253');
  assert.match(h.field('fixed').textContent,/– 5 –/);
  assert.match(h.field('probe').textContent,/Clue only · 2 3 4/);
  h.field('suggestion').click();
  assert.equal(h.input().value,'253');
  assert.equal(h.slot(1).dataset.feedback,'green');
  assert.equal(h.field('check').disabled,true);
  assert.equal(h.state.chestHistory.length,1);
});

test('One missing result pauses advice, prefills the visible row and needs confirmation',()=>{
  const h=fixture([first],[visible()]);h.show();
  assert.match(h.field('count').textContent,/2 attempts left · 1\/4 recorded/);
  assert.match(h.field('sync').textContent,/1 result missing/);
  assert.ok(h.field('suggestion').hidden && h.field('probe').hidden);
  assert.equal(h.input().value,'856');
  assert.deepEqual([0,1,2].map(i=>h.slot(i).dataset.feedback),rgr);
  assert.equal(h.state.chestHistory.length,1);
  h.field('check').click();
  assert.equal(h.state.chestCandidates.length,12);
  assert.equal(h.state.chestHistory.length,2);
  assert.equal(h.field('sync').textContent,'');
  assert.match(h.field('suggestion').textContent,/Possible code · 2 5 3/);
  assert.match(h.field('explain').textContent,/11 of 12 codes versus 7/);
  assert.ok(h.state.chestCandidates.every(code=>code[1]==='5' && !/[1869]/.test(code)));
  assert.ok(h.field('check').disabled);
  assert.deepEqual(JSON.parse(h.storage.get('ctip:v4:chest')),[first,second]);
});

test('The last attempt always shows a valid candidate and no clue-only option',()=>{
  const h=fixture([first,second]);h.show();h.reply(3,3,'234',[0,1,0]);
  assert.deepEqual(Array.from(h.state.chestCandidates),['357','753']);
  assert.match(h.field('suggestion').textContent,/Final guess · 3 5 7/);
  assert.ok(h.field('probe').hidden);
  h.reply(4,4,'357',[1,2,1]);
  assert.ok(h.field('suggestion').hidden && h.field('probe').hidden);
  assert.match(h.field('sync').textContent,/Four attempts/);
});

test('A reply can arrive before opening the panel, and the next one replaces the draft exactly once',()=>{
  const h=fixture();
  h.reply(1,1,'159',[0,2,0]);h.show();
  h.field('suggestion').click();
  h.reply(2,2,'856',[0,2,0]);h.reply(2,2,'856',[0,2,0]);h.reply(3,2,'856',[0,2,0]);
  assert.equal(h.input().value,'');
  assert.equal(h.state.chestHistory.length,2);
  assert.equal(h.state.chestCandidates.length,12);
  assert.match(h.field('message').textContent,/Recorded 856/);
  h.field('undo').click();h.state.chestPanelRefresh();h.reply(4,2,'856',[0,2,0]);
  assert.equal(h.input().value,'856');
  assert.equal(h.state.chestHistory.length,1);
  h.field('check').click();
  assert.equal(h.state.chestHistory.length,2);
  h.api.close();assert.equal(h.state.chestPanelRefresh,null);
});

test('Gaps, incomplete replies and contradictions never silently consume a turn',()=>{
  const h=fixture();h.show();
  h.reply(1,1,'119',[0,2,0]);h.reply(2,1,'159',[0,3,0]);h.reply(3,0,'159',[0,2,0]);
  h.reply(4,1,'159',[0,2]);h.reply(5,1,'159',[0,2,0],{error:true});
  assert.equal(h.state.chestHistory.length,0);
  h.reply(6,2,'856',[0,2,0]);
  assert.equal(h.input().value,'');
  assert.equal(h.state.chestHistory.length,0);
  assert.match(h.field('sync').textContent,/2 results missing/);
  h.input().type('159');
  for (let i=0;i<3;i++) h.slot(i).click();
  h.slot(1).click();h.slot(1).click();h.field('check').click();
  assert.equal(h.input().value,'856');
  h.field('check').click();
  h.reply(7,3,'257',[0,0,0]);
  assert.equal(h.state.chestHistory.length,2);
  assert.ok(h.field('suggestion').hidden);
  h.field('check').click();
  assert.match(h.field('message').textContent,/conflicts/);
  assert.equal(h.state.chestHistory.length,2);
});

test('Success ends advice and a new chest resets only chest progress',()=>{
  const h=fixture();h.show();h.reply(1,1,'159',null,{success:true});
  assert.ok(h.field('suggestion').hidden);
  assert.match(h.field('sync').textContent,/Opened with 159/);
  h.field('reset').click();
  assert.equal(h.state.chestHistory.length,0);
  assert.equal(h.state.suggestion,'159');
  assert.equal(h.state.chestReport,null);
  assert.equal(h.state.chestCandidates.length,504);
});

test('Unknown overlays keep the manual colour controls and a manual override works without game replies',()=>{
  const area=visible(2,'856',['wrong','uncertain','wrong']);
  const h=fixture([first],[area]);h.show();
  assert.equal(h.input().value,'856');
  assert.equal(h.slot(0).dataset.feedback,'unset');
  assert.equal(h.slot(1).dataset.feedback,'green');
  assert.equal(h.field('check').disabled,true);
  h.slot(0).click();h.slot(2).click();h.field('check').click();
  assert.equal(h.state.chestHistory.length,2);
  h.field('manual').click();
  h.reply(1,3,'234',[0,1,0]);
  assert.equal(h.state.chestHistory.length,2);
  h.input().type('222');assert.ok(h.field('check').disabled);
  h.input().type('234');
  h.slot(0).click();h.slot(1).click();h.slot(1).click();h.slot(2).click();
  h.field('check').click();
  assert.equal(h.state.chestCandidates.length,2);
});

test('Ambiguous, hidden and unrelated screens never supply feedback',()=>{
  const h=fixture([], [visible(),visible()]);assert.equal(h.api.read(),null);
  h.areas.pop();h.areas[0].hidden=true;assert.equal(h.api.read(),null);
  h.areas[0].hidden=false;h.areas[0].innerText='Other game 2 attempts remaining';
  assert.equal(h.api.read(),null);
  h.areas[0]=visible(2,'856');h.areas[0].dials.push(new Element('span','4'));
  assert.equal(h.api.read().guess,'');
  h.areas[0]=visible(4);h.show();assert.equal(h.input().value,'');
});

test('Screen changes do not overwrite a manual correction and an old chest triggers a warning',()=>{
  const h=fixture([first],[visible()]);h.show();
  h.input().type('857');h.areas[0]=visible(2,'853');h.state.chestPanelRefresh();
  assert.equal(h.input().value,'857');
  h.areas[0]=visible(4);h.state.chestPanelRefresh();
  assert.match(h.field('sync').textContent,/New chest/);
  assert.ok(h.field('suggestion').hidden);
  h.field('reset').click();assert.equal(h.state.suggestion,'159');
  assert.equal(h.input().value,'');
});

test('Both panel strategies preserve valid codes across all 504 model secrets',t=>{
  const all=model.chestCandidates();
  for(const allowClues of [false,true]) {
    let wins=0;
    for(const secret of all) {
      const rows=[];let candidates=all;
      for(let turn=1;turn<=4;turn++) {
        const {candidate,probe}=model.chestAdvice(candidates,rows);
        assert.ok(candidates.includes(candidate));
        if(probe) {assert.ok(!candidates.includes(probe));assert.ok(turn<4);}
        const guess=allowClues && probe || candidate;
        const feedback=model.chestFeedback(secret,guess);
        rows.push({guess,feedback});candidates=model.filterChest(candidates,guess,feedback);
        assert.ok(candidates.includes(secret));
        if(guess===secret){wins++;break;}
      }
      assert.equal(model.chestAdvice(candidates,rows).candidate,null);
    }
    assert.equal(wins,allowClues?485:311);
    t.diagnostic(JSON.stringify({allowClues,wins,cases:all.length}));
  }
});

test('Changing dials after a result does not change the captured row until Read chest is tapped',()=>{
  const h=fixture([first],[visible(3,'159')]);h.show();
  h.field('suggestion').click();assert.equal(h.input().value,'253');
  h.areas[0]=visible(2,'856');h.state.chestPanelRefresh();
  assert.equal(h.input().value,'856');
  h.areas[0]=visible(2,'853');h.state.chestPanelRefresh();
  assert.equal(h.input().value,'856');
  h.field('read').click();
  assert.equal(h.input().value,'853');
  assert.equal(h.state.chestHistory.length,1);
});

test('A cached game reply cannot block manual correction of the next missing turn',()=>{
  const h=fixture();h.show();h.reply(1,1,'159',[0,2,0]);
  h.input().type('856');h.slot(0).click();h.slot(2).click();
  assert.equal(h.field('check').disabled,false);
  h.field('check').click();
  assert.equal(h.state.chestCandidates.length,12);
  assert.equal(h.state.chestHistory.length,2);
});

test('A new chest cannot inherit old results when two replies arrive before the user resets',()=>{
  const h=fixture([first]);h.show();
  h.api.reply({action:'miniGameAction',seq:1,request:{gameType:'gameCombinationChest',action:'start'},data:{attempt:0}});
  h.reply(2,1,'258',[0,2,0]);h.reply(3,2,'856',[0,2,0]);
  assert.ok(h.field('suggestion').hidden);
  assert.match(h.field('sync').textContent,/New chest/);
  assert.equal(h.state.chestHistory.length,1);
  h.field('reset').click();
  assert.equal(h.state.chestHistory.length,0);
  assert.equal(h.state.chestConflict,false);
  assert.match(h.field('sync').textContent,/2 results missing/);
});

test('Attempt counter and overlays sort left to right, and accept singular or plural wording',()=>{
  const area=visible(1,'528',['correct','exist','wrong']);
  area.innerText='Combination chest · 1 attempts remaining';
  for(const row of [area.dials,area.marks]) {
    row.forEach((el,i)=>{el.getBoundingClientRect=()=>({left:[50,10,100][i]});});
  }
  const h=fixture([],[area]);
  const board=h.api.read();
  assert.equal(board.used,3);assert.equal(board.guess,'258');
  assert.deepEqual(Array.from(board.feedback),['orange','green','red']);
});

test('The actual fetch observer reads both JSON and wrapped replies without extra requests',async()=>{
  const calls=[];
  const responses=[{attempt:1,check:[0,2,0]},{data:{attempt:2,check:[0,2,0]}}];
  const h=fixture([],[],{TextDecoder,fetch:async (url,init)=>{
    calls.push([url,init.body]);
    return Response.json(responses[calls.length-1]);
  }});
  h.show();
  for (const guess of ['159','856']) {
    const request={gameType:'gameCombinationChest',action:'complete',result:{combination:Array.from(guess,Number)}};
    const reply=await h.scope.fetch('/christmas_town.php?foo=1&q=miniGameAction',{method:'POST',body:JSON.stringify(request)});
    assert.deepEqual(await reply.json(),responses[calls.length-1]);
    for (let i=0;i<15 && h.state.chestHistory.length<calls.length;i++) await new Promise(r=>setTimeout(r,4));
  }
  assert.equal(calls.length,2);assert.equal(h.state.network.stats.errors,0);
  assert.equal(h.state.chestHistory.length,2);
  assert.equal(h.state.chestCandidates.length,12);
  assert.match(h.field('suggestion').textContent,/2 5 3/);
});
