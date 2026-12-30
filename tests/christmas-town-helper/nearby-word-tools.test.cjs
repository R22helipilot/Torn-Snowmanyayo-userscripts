'use strict';
// Run the delivered userscript in a Node VM with small, explicit DOM fixtures.
// Expose the functions only in this in-memory test copy.
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname,'../../christmas-town-helper.user.js'),'utf8');
const cut = src.lastIndexOf('\n})();');
const exposed = src.slice(0,cut)+`
  globalThis.api={state:ctipState,highlight:ctipHighlight,render:ctipRenderGame,reply:ctipOnData,
    hang:ctipHangmanPanel,fix:ctipWordFixerPanel,scan:ctipSyncBoards,pattern:ctipPattern,
    read:ctipHangmanPattern,show:ctipDisplayedGame,
    fakeBoards(h,w){ctipReadHangmanBoard=()=>h;ctipReadWordBoard=()=>w;}};
`+src.slice(cut);
class Node {
  constructor(tag,attrs={}) {
    this.tag=tag;this.attrs={...attrs};this.events={};this.children=[];this.nodeType=1;this.value='';
    this.style={getPropertyValue(k){return this[k]||'';},setProperty(k,v){this[k]=v;},removeProperty(k){delete this[k];}};
  }
  get childElementCount(){return this.children.length;}
  get textContent(){return this.children.map(c=>typeof c==='string'?c:c.textContent).join('');}
  set textContent(text){this.children=[text];}
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=children;}
  setAttribute(k,v){this.attrs[k]=v;}
  getAttribute(k){return this.attrs[k]??null;}
  hasAttribute(k){return k in this.attrs;}
  removeAttribute(k){delete this.attrs[k];}
  closest(){return null;}
  addEventListener(k,fn){this.events[k]=fn;}
  input(value){this.value=value;this.events.input();}
  all(){return [this,...this.children.flatMap(c=>c instanceof Node?c.all():[])];}
  querySelector(q){return this.all().find(n=>n.tag===q||'.'+n.className===q)||null;}
  fields(){return this.all().filter(n=>n.tag==='input');}
  click(text){this.all().find(n=>n.tag==='button'&&n.textContent===text).events.click();}
}
function item(src,attrs={},styles={}) {
  const icon=new Node('item',attrs);Object.assign(icon.style,styles);
  icon.append(new Node('img',{src}));
  return icon;
}
function setup() {
  const icons=[],nearby=new Node('div'),status=new Node('div'),game=new Node('div');
  const doc={body:null,visibilityState:'visible',hasFocus:()=>true,addEventListener(){},
    querySelectorAll:q=>q==='.items-layer .ct-item'?icons:[],
    querySelector:q=>q==='.items-layer'?{}:q==='.items-layer .ct-item'?icons[0]||null:null,
    getElementById:()=>null,createElement:t=>new Node(t),createTextNode:t=>({nodeType:3,textContent:t})};
  const box={document:doc,URL,URLSearchParams,location:new URL('https://www.torn.com/christmas_town.php'),
    localStorage:{getItem:()=>null,setItem(){}},setTimeout:()=>1,clearTimeout(){},AbortController,console};
  box.window=box.self=box.top=box;vm.runInNewContext(exposed,box);
  const api=box.api;doc.body=new Node('body');
  api.state.root={querySelector:q=>({'.ctip-nearby':nearby,'.ctip-status':status,'.ctip-game':game}[q]||null)};
  return {api,icons,nearby,game,status,body:new Node('panel')};
}
test('No game replies: the same scan highlights and lists gifts, keys and chests',()=>{
  const {api,icons,nearby}=setup();
  icons.push(item('/images/items/22/large.png'),item('/keys/gold.gif',{'data-x':'159','data-y':'89'}),item('/chests/1.gif',{}, {left:'4770px',top:'-2640px'}));
  api.highlight();
  assert.equal(icons[0].getAttribute('data-ctip-highlight'),'items');
  assert.equal(api.state.nearbySource,'icons');
  assert.match(nearby.children[0].textContent,/Gold key at 159, 89/);
  assert.match(nearby.children[0].textContent,/Mystery gift/);
  assert.match(nearby.children[1].textContent,/Gold chest ≈ 159, 88/);
  assert.doesNotMatch(nearby.textContent,/undefined|Waiting|NaN|0, 0/);
  assert.equal(api.state.network.stats.observed,0);
});
test('Icon changes, hidden items and removal clear the list without generating finds',()=>{
  const {api,icons,nearby}=setup();api.highlight();assert.match(nearby.textContent,/None nearby/);
  icons.push(item('/combinationChest/lock.png'),item('/keys/silver.gif'));api.highlight();
  icons[1].style.display='none';api.highlight();assert.doesNotMatch(nearby.textContent,/Silver/);
  icons[0].querySelector('img').setAttribute('src','/chests/2.gif');api.highlight();
  assert.match(nearby.textContent,/Silver chest/);assert.doesNotMatch(nearby.textContent,/Combination/);
  icons.length=0;api.highlight();assert.doesNotMatch(nearby.textContent,/Silver/);
  assert.equal(api.state.nearby.length,0);assert.equal(Object.keys(api.state.finds.items).length,0);
});
test('Uncertain icons still show by name, even when rings are switched off',()=>{
  const {api,icons,nearby}=setup();api.state.prefs.items=false;
  icons.push(item('/gift.png',{}, {left:'15px',top:'0px'}),item('/gift.png',{}, {left:'0px',top:'0px',transform:'translate(30px,30px)'}));
  api.highlight();assert.equal(icons[0].hasAttribute('data-ctip-highlight'),false);
  assert.equal((nearby.textContent.match(/Mystery gift/g)||[]).length,2);
  assert.doesNotMatch(nearby.textContent,/≈| at /);
});
test('An exact wrapped map reply replaces the icon estimate once, without duplicates',()=>{
  const {api,icons,nearby}=setup();
  icons.push(item('/chests/1.gif',{}, {left:'300px',top:'-60px'}));api.highlight();
  api.reply({seq:1,action:'move',data:{data:{mapData:{items:[{position:{x:11,y:3},image:{url:'/chests/1.gif'}}]}}}});
  api.highlight();assert.match(nearby.textContent,/Gold chest at 11, 3/);assert.doesNotMatch(nearby.textContent,/≈/);
  assert.equal(api.state.nearby.length,1);
  icons.length=0;api.highlight();assert.doesNotMatch(nearby.textContent,/Gold chest/);
});
test('Word Fixer panel updates as letters are entered and clears results',()=>{
  const {api,body}=setup();api.fix(body);body.fields()[0].input(' f Le ');assert.match(body.textContent,/ELF/);
  body.fields()[0].input('CANE CANDY');assert.match(body.textContent,/CANDY CANE/);
  body.click('Clear');assert.doesNotMatch(body.textContent,/CANDY CANE/);
  assert.equal(api.state.network.stats.observed,0);
});
test('Manual Hangman supports word lengths, repeated positions, misses and invalid clues',()=>{
  const {api,body}=setup();api.hang(body);const [mask,wrong]=body.fields();
  mask.input('5');assert.match(body.textContent,/Suggested letters/);
  mask.input('-ELL-');wrong.input('Z,X');assert.match(body.textContent,/BELLS/);
  assert.doesNotMatch(body.textContent,/Z \(|X \(|L \(/);
  wrong.input('L');assert.match(body.textContent,/Remove it from misses/);
  wrong.input('');mask.input('4 3');assert.match(body.textContent,/WISE MEN/);
  mask.input('W_SE _E_');assert.match(body.textContent,/WISE MEN/);
  body.click('Clear');assert.doesNotMatch(body.textContent,/WISE MEN/);
});
test('No game replies: visible board clues appear automatically and disappear on exit',()=>{
  const {api,game}=setup();
  api.fakeBoards({pattern:'_ELL_',misses:'Q'},null);api.scan();api.render();
  assert.match(game.textContent,/Reading board/);assert.match(game.textContent,/BELLS/);
  api.fakeBoards(null,'FEL');api.scan();api.render();
  assert.match(game.textContent,/ELF/);assert.doesNotMatch(game.textContent,/BELLS/);
  api.fakeBoards(null,null);api.scan();api.render();assert.ok(game.hidden);
});
test('Reading a new Word Fixer board preserves manual edits until Read game is tapped',()=>{
  const {api,body}=setup();api.fakeBoards(null,'FEL');api.fix(body);
  assert.match(body.textContent,/ELF/);body.fields()[0].input('EVE');
  api.fakeBoards(null,'FIR');api.scan();api.render();assert.match(body.textContent,/EVE/);
  body.click('Read game');assert.match(body.textContent,/FIR/);assert.doesNotMatch(body.textContent,/EVE/);
});
test('Hangman recovers numeric strings and form-encoded guesses without request metadata',()=>{
  const {api,game}=setup();
  api.reply({seq:1,action:'miniGameAction',data:{progress:{words:['5']}}});
  api.reply({seq:2,action:'miniGameAction',request:{'result[character]':'L'},data:{progress:{positions:['2','3']}}});
  assert.equal(api.read(api.state.game).pattern,'__LL_');
  assert.match(game.textContent,/BELLS/);assert.doesNotMatch(game.textContent,/CIDER/);
});
test('Word Fixer recovers a wrapped round without a request body and respects the setting',()=>{
  const {api,game}=setup();
  api.reply({seq:1,action:'miniGameAction',data:{data:{progress:{word:'FLE'}}}});
  assert.match(game.textContent,/ELF/);
  api.state.prefs.word_fixer=false;
  api.reply({seq:2,action:'miniGameAction',data:{progress:{word:'FLE'}}});
  api.fakeBoards(null,'FIR');api.scan();api.render();assert.ok(game.hidden);
});

function makeBoard(title) {
  const make=(cls,txt='',tag='div')=>{
    const el=new Node(tag);el.className=cls;el.innerText=txt;el.hidden=false;
    el.getClientRects=()=>[{}];
    el.matches=q=>q.startsWith('[hidden]') ? el.hidden : q.split(',').some(sel=>{
      if (sel.startsWith('.')) return el.className===sel.slice(1);
      if (sel.startsWith('[class*="')) return el.className.includes(sel.split('"')[1]);
      return el.tag===sel;
    });
    el.closest=q=>el.matches(q)?el:el.parentElement?.closest(q)||null;
    el.contains=n=>el.all().includes(n);
    el.querySelectorAll=q=>el.all().slice(1).filter(n=>n.matches(q));
    el.add=(...nodes)=>{for (const n of nodes) {n.parentElement=el;el.append(n);}return el;};
    return el;
  };
  const doc=make('document'),root=make('ctMiniGameWrapper___example'),heading=make('status-title',title);
  doc.defaultView={getComputedStyle:el=>el.css||{}};
  doc.add(heading,root);return {doc,root,heading,make};
}
function reader(name,doc) {
  const code=require('./sections.cjs').boards;
  const ctx={doc};vm.runInNewContext(code+'\nthis.value='+name+'(doc)',ctx);
  return JSON.parse(JSON.stringify(ctx.value));
}
test('Hangman board reader uses visible blanks, repeated letters and misses, ignoring hidden text',()=>{
  const {doc,root,make}=makeBoard('Hangman');
  const word=make('word___a').add(...['','E','L','L',''].map(c=>make('letter___a',c)));
  const wrong=make('wrong-letter___a','X'),right=make('correct-letter___a','L');
  const hidden=make('word___spoiler','BELLS');hidden.css={display:'none'};
  root.add(word,hidden,make('alphabet___keyboard').add(right,wrong));
  assert.deepEqual(reader('ctipReadHangmanBoard',doc),{pattern:'_ELL_',misses:'X'});
  wrong.innerText='E';assert.equal(reader('ctipReadHangmanBoard',doc),null);
});
test('Hangman accepts a phrase and ignores inactive or finished boards',()=>{
  const {doc,root,make}=makeBoard('Hangman');
  const first=make('word___a','W-SE'),last=make('word___b','M_N');
  root.add(first,last);assert.equal(reader('ctipReadHangmanBoard',doc).pattern,'W_SE M_N');
  root.hidden=true;assert.equal(reader('ctipReadHangmanBoard',doc),null);
  root.hidden=false;first.innerText='WISE';last.innerText='MEN';
  assert.equal(reader('ctipReadHangmanBoard',doc),null);
});
test('Word Fixer reads scrambled tiles inside the board and ignores other games and unrelated text',()=>{
  const {doc,heading,root,make}=makeBoard('Word Fixer');
  root.add(...['F','L','E'].map(c=>make('tile',c,'span')));
  doc.add(make('chat','B','span'));root.add(make('help','Solve this puzzle'));
  const ghost=make('tile','X','span');ghost.css={opacity:'0'};root.add(ghost);
  assert.equal(reader('ctipReadWordBoard',doc),'FLE');
  heading.innerText='Gift Shop';assert.equal(reader('ctipReadWordBoard',doc),null);
});
test('Word Fixer skips ambiguous boards or an alphabet and accepts an explicit word group',()=>{
  const {doc,root,make}=makeBoard('Word Fixer');
  root.add(make('scrambledWord___a','FERITOWD'));
  assert.equal(reader('ctipReadWordBoard',doc),'FERITOWD');
  const other=make('ctMiniGameWrapper___other').add(make('word___b','CANE'));
  doc.add(other);assert.equal(reader('ctipReadWordBoard',doc),null);
  other.hidden=true;root.add(make('alphabet___keyboard'));
  assert.equal(reader('ctipReadWordBoard',doc),null);
});

test('Ten visible boxes with A in positions 2 and 8 allow a phrase with a hidden space',()=>{
  const {doc,root,make}=makeBoard('Hangman');
  const cells=['','A','','','','','','A','',''].map(c=>make('letter___a',c));
  root.add(make('word___a').add(...cells),make('alphabet___a').add(make('correct-letter___a','A')));
  const board=reader('ctipReadHangmanBoard',doc);
  assert.deepEqual(board,{pattern:'_A_____A__',misses:''});
  const {api,game,body}=setup();
  api.fakeBoards(board,null);api.scan();api.render();api.hang(body);
  for (const rendered of [game,body]) {
    assert.match(rendered.textContent,/Possible phrase · CANDY CANE \(space in box 6\)/);
    assert.match(rendered.textContent,/Suggested letters/);
    assert.doesNotMatch(rendered.textContent,/No saved word|A \(/);
  }
  assert.equal(api.state.network.stats.observed,0);
});
test('Single-row manual patterns use exact repeats, misses and the visible position of a space',()=>{
  const {api,body}=setup();api.hang(body);
  const [mask,misses]=body.fields();
  mask.input('-A----A--');
  assert.match(body.textContent,/CANDY CANE \(letters only\)/);
  misses.input('C');assert.doesNotMatch(body.textContent,/CANDY CANE/);
  misses.input('');mask.input('-A--------');assert.doesNotMatch(body.textContent,/CANDY CANE/);
  mask.input('-A---C-A--');assert.doesNotMatch(body.textContent,/CANDY CANE/);
  mask.input('CA----CA--');assert.match(body.textContent,/CANDY CANE/);
  assert.doesNotMatch(body.textContent,/A \(|C \(/);
  mask.input('10');
  assert.match(body.textContent,/DECORATION/);
  assert.match(body.textContent,/CANDY CANE/);
});
test('Known word breaks remain exact and all words of a custom phrase must fit',()=>{
  const {api,body}=setup();api.state.prefs.customWords=['joy to all'];api.hang(body);
  const [mask]=body.fields();
  mask.input('5 4');assert.match(body.textContent,/CANDY CANE/);
  mask.input('4 5');assert.doesNotMatch(body.textContent,/CANDY CANE/);
  mask.input('-A--- -A--');assert.match(body.textContent,/CANDY CANE/);
  mask.input('JO---O--LL');assert.match(body.textContent,/JOY TO ALL/);
  mask.input('JO--O-LL');assert.match(body.textContent,/JOY TO ALL/);
  mask.input('2 3 3');assert.doesNotMatch(body.textContent,/JOY TO ALL/);
});
test('Single-length game replies retain repeated positions and remove guessed letters from hints',()=>{
  const {api,game}=setup();
  api.reply({seq:1,action:'miniGameAction',data:{progress:{words:[10]}}});
  api.reply({seq:2,action:'miniGameAction',request:{character:'a'},data:{positions:[1,7]}});
  assert.match(game.textContent,/CANDY CANE/);assert.doesNotMatch(game.textContent,/A \(/);
  api.reply({seq:3,action:'miniGameAction',request:{character:'d'},data:{positions:[]}});
  assert.doesNotMatch(game.textContent,/CANDY CANE/);
});
