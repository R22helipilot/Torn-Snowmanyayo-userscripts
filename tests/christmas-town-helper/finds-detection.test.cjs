'use strict';
// Synthetic CT results exercise the installed script, including the tap
// baseline, the displayed table and local reload. No live game access.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname,'../../christmas-town-helper.user.js'),'utf8');
const cut = source.lastIndexOf('\n})();');
const exposed = source.slice(0,cut)+
  'globalThis.api={state:ctipState,reply:ctipOnData,scan:ctipScanAwards,arm:ctipArmAwards,panel:ctipFindsPanel};'+source.slice(cut);

function message(id,text='You found a sweet',options={}) {
  const card=!!options.card;
  const img={matches:q=>q==='img',closest:q=>card&&q.includes('prize___')?{}:null,
    hasAttribute:()=>false,getAttribute:()=>null,src:options.src || '/images/items/'+id+'/large.png',alt:options.name || 'Sweet'};
  return {innerText:text,closest:q=>options.exclude && q.includes('[hidden]')?{}:null,
    matches:q=>card && q.includes('prize___'),getClientRects:()=>options.hidden?[]:[{}],
    hasAttribute:()=>false,getAttribute:()=>null,
    querySelector:q=>options.qty&&q.includes('quantity')?{textContent:options.qty}:null,
    querySelectorAll:q=>q.includes('img')?[img]:[]};
}
class Element {
  constructor(tag){this.tag=tag;this.children=[];this.attrs={};this.events={};this.nodeType=1;}
  addEventListener(key,callback){this.events[key]=callback;}
  setAttribute(key,value){this.attrs[key]=value;if(key==='value') this.value=value;}
  querySelector(q){return this.all().find(el=>q.slice(1,-1) in el.attrs);}
  replaceChildren(...args){this.children=args;}
  append(...args){this.children.push(...args);}
  get textContent(){return this.children.map(el=>el.textContent).join('');}
  set textContent(t){this.children=[{textContent:t}];}
  all(){return [this,...this.children.flatMap(el=>el instanceof Element?el.all():[])];}
  click(text){this.all().find(el=>el.tag==='button'&&el.textContent===text).events.click();}
  focus(){}
}
function app(storage=new Map()) {
  const nodes=[];
  const root={querySelectorAll:q=>q.includes('status-area-container')?nodes:[]};
  const doc={body:null,hasFocus:()=>true,visibilityState:'visible',addEventListener(){},
    querySelector:q=>q.includes('#christmastownroot')?root:null,querySelectorAll:()=>[],getElementById:()=>null,
    createElement:t=>new Element(t),createTextNode:textContent=>({nodeType:3,textContent})};
  const env={document:doc,URL,URLSearchParams,location:new URL('https://www.torn.com/christmas_town.php'),
    localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},
    setTimeout:()=>1,clearTimeout(){},AbortController,console};
  env.window=env.self=env.top=env;vm.runInNewContext(exposed,env);
  const {api}=env;
  let seq=0;
  const arm=()=>api.arm({type:'pointerdown',isTrusted:true,target:{closest:q=>q.includes('#christmastownroot')?root:null}});
  const reply=(data,action='move')=>api.reply({seq:++seq,action,data});
  const counts=()=>Object.fromEntries(Object.entries(api.state.finds.items).map(([id,item])=>[id,item.count]));
  const show=()=>{
    const panel=new Element('body'),button=new Element('button');
    const badge=new Element('span');
    badge.setAttribute('data-find-count','');button.append({textContent:'📦'},badge);
    api.state.root={querySelector:q=>q.includes('data-action="finds"')?button:null};
    api.state.panel={dataset:{kind:'finds'},querySelector:q=>q==='.ctip-body'?panel:panel.all().find(el=>q.slice(1,-1) in el.attrs)};
    api.panel(panel);return {panel,button};
  };
  return {api,doc,nodes,arm,reply,counts,scan:api.scan,show,storage};
}
const item=(type,quantity=1)=>({category:'tornItems',type,quantity});
const pickup=(id,quantity=1)=>({mapData:{trigger:{message:'You find a gift',item:{image:{url:'/images/items/'+id+'/large.png'},quantity}}}});

test('Wrapped prizes without a progress object reach the ledger, including successful chest replies',()=>{
  const h=app();
  h.reply({data:{prizes:[item(50,2)]}},'miniGameAction');
  h.reply({success:true,data:{prizes:[item(51,3)]}},'openChest');
  h.reply({data:{status:'success',prizes:[item(52)]}},'openChest');
  h.reply({data:{progress:{prizes:[item(53)]}}},'miniGameAction');
  assert.deepEqual(h.counts(),{50:2,51:3,52:1,53:1});
});
test('Plural pickups, HTML, alternate ID and image forms and quantities are normalised',()=>{
  const h=app();
  h.reply({data:{mapData:{trigger:{text:'<b>You have found</b> some goodies!',items:[
    {image:{src:'https://www.torn.com/images/items/42/small.webp?v=1'},qty:'2'},
    {image:'/items/43.png',amount:3},{itemId:44},{item_id:45},{id:46},{type:47},
    {image:{url:'/images/items/48/medium.png'},name:'Sweets'}
  ]}}}});
  h.reply({mapData:{trigger:{message:'You picked up a present',item:{url:'/images/items/49/large.png'}}}});
  h.reply({mapData:{trigger:{message:'You received a present',item:{itemID:50}}}});
  assert.deepEqual(h.counts(),{42:2,43:3,44:1,45:1,46:1,47:1,48:1,49:1,50:1});
});
test('Rows in a single list add up, whereas the same pickup in several parts of a reply counts once',()=>{
  const h=app(),event=pickup(25,1);
  event.mapData.cellEvent={prizes:[item(25,2),item(25,3),item(26)]};
  event.prizes=[item(25,5)];
  h.reply(event);h.reply(event);
  assert.deepEqual(h.counts(),{25:10,26:2});
});
test('Reject error payloads, unsuccessful chests, map replay, ignored categories, unrelated and negative messages',()=>{
  const h=app();
  h.reply({status:'error',data:{status:'success',prizes:[item(25)]}},'openChest');
  h.reply({data:{success:false,prizes:[item(26)]}},'miniGameAction');
  h.reply({prizes:[item(25)]},'openChest');
  h.reply(pickup(26),'initMap');
  h.reply({mapData:{inventory:[item(27)],items:[item(28)]}});
  for(const message of ['If you find a present','You found nothing','You can pick up an item','You already received this','You find no more gifts']) {
    h.reply({mapData:{trigger:{message,item:{itemId:30}}}});
  }
  h.reply({mapData:{trigger:{text:'You found stuff',items:[
    {type:3,category:'coupons'},{category:'other',itemId:14},{itemId:26,quantity:true},
    {itemId:25,amount:-1},{itemId:'__proto__'},{image:'/chests/2.gif',type:2},{name:'Mystery gift'},
    {image:'https://example.invalid/images/items/22/large.png'}]}}});
  assert.deepEqual(h.counts(),{});
});
test('Tapping the game sets a baseline and repeated redraws do not replay old or active awards',()=>{
  const h=app();
  h.nodes.push(message(60));h.scan();h.arm();h.scan();
  assert.deepEqual(h.counts(),{});
  h.nodes[0]=message(61,'You picked up 2x Sweet');h.scan();h.scan();
  h.nodes[0]=message(61,'You picked up 2x Sweet');h.scan();
  assert.deepEqual(h.counts(),{61:2});
  h.nodes.length=0;h.scan();h.nodes.push(message(61));h.scan();
  assert.deepEqual(h.counts(),{61:3});
  assert.deepEqual(app(h.storage).counts(),{61:3});
});
test('Visible prize cards accept quantity labels while negative, unrelated and hidden messages stay out',()=>{
  const h=app();h.arm();
  h.nodes.push(message(61,'Try again'),message(62,'You found nothing'),message(63,'You won a prize',{hidden:true}),
    message(64,'You found a gift',{exclude:true}),message(65,'You won a gift',{src:'/keys/gold.gif'}),
    message(66,'Result',{card:true,qty:'× 3'}),message(67,'Score',{card:true,qty:'2x'}));
  h.scan();h.scan();assert.deepEqual(h.counts(),{66:3,67:2});
});
for (const screenFirst of [false,true]) {
  test('A pickup counts once with both a reply and a visible message, '+(screenFirst?'screen first':'reply first'),()=>{
    const h=app();h.arm();
    const screen=()=>{h.nodes.push(message(89));h.scan();};
    const reply=()=>h.reply(pickup(89,3));
    if(screenFirst){screen();reply();}else{reply();screen();}
    assert.deepEqual(h.counts(),{89:3});
    assert.equal(h.api.state.finds.items[89].name,'Sweet');
    h.reply(pickup(89,1));assert.deepEqual(h.counts(),{89:4});
  });
}
test('The toolbar, live save status, local total, manual correction, reload and reset agree',()=>{
  const h=app(),{panel,button}=h.show();
  h.reply(pickup(25,2));
  assert.equal(button.attrs['aria-label'],'Finds (2)');
  assert.equal(button.textContent,'📦2');
  assert.match(panel.textContent,/Saved in this browser/);
  assert.match(panel.textContent,/Game reply/);
  panel.click('Add missed find');
  const [name,qty]=panel.all().filter(el=>el.tag==='input');
  name.value='Bag of sweets';qty.value='-2';panel.click('Add to finds');
  assert.match(panel.textContent,/positive whole/);
  qty.value='3';panel.click('Add to finds');
  assert.equal(button.attrs['aria-label'],'Finds (5)');
  assert.equal(button.textContent,'📦5');
  assert.match(panel.textContent,/Added by hand/);
  const next=app(h.storage);
  assert.deepEqual(next.counts(),{25:2,'name:bag of sweets':3});
  next.reply({prizes:[{...item(45),name:'Bag of Sweets'}]},'miniGameAction');
  assert.deepEqual(next.counts(),{25:2,45:4});
  const shown=next.show();shown.panel.click('Reset finds');shown.panel.click('Clear finds');
  assert.deepEqual(app(h.storage).counts(),{});
});
test('Confirmed item names persist even without price data or numeric IDs',()=>{
  const h=app();
  h.reply({mapData:{trigger:{text:'You found a prize!',item:{name:'Candy Cane'}}}});
  assert.deepEqual(app(h.storage).counts(),{'name:candy cane':1});
});
test('A wrapper and its image count as one item with the displayed quantity',()=>{
  const h=app();h.arm();
  const node=message(30,'Won',{card:true,qty:'×3'});
  const [img]=node.querySelectorAll('img');
  const wrapper={matches:()=>false,querySelector:()=>img,hasAttribute:()=>false,
    getAttribute:q=>q==='data-item-id'?'30':null,
    closest:q=>q.includes('data-item-id')?wrapper:null};
  img.closest=wrapper.closest;
  node.querySelectorAll=()=>[wrapper,img];
  h.nodes.push(node);h.scan();
  assert.deepEqual(h.counts(),{30:3});
});
for (const order of ['screen only','reply first','reply during','reply last']) {
  test('A result that fills in gradually preserves its full quantity once, '+order,()=>{
    const h=app();h.arm();
    const award=()=>h.reply({prizes:[item(21,3)]},'miniGameAction');
    if (order==='reply first') award();
    h.nodes.push(message(21,'Prize',{card:true}));h.scan();
    if (order==='reply during') award();
    h.nodes.push(message(21,'Prize',{card:true,qty:'×2'}));h.scan();
    if (order==='reply last') award();
    h.scan();assert.deepEqual(h.counts(),{21:3});
  });
}
test('Entering another map ignores replayed results on screen until play resumes',()=>{
  const h=app();h.arm();
  h.reply(pickup(56),'initMap');
  h.nodes.push(message(56));h.scan();h.arm();h.scan();
  assert.deepEqual(h.counts(),{});
  h.nodes[0]=message(57);h.scan();
  assert.deepEqual(h.counts(),{57:1});
});
test('A confirmed item image from a gift is recorded but a gift sprite is ignored',()=>{
  const h=app(),event=pickup(87);
  event.mapData.trigger.item.category='gifts';h.reply(event);
  h.reply({mapData:{trigger:{message:'You found a gift',item:{category:'gifts',type:2,image:'/images/gifts/2.gif'}}}});
  assert.deepEqual(h.counts(),{87:1});
});
function textNotice(text) {
  const node=message(null,text);
  node.querySelectorAll=()=>[];
  return node;
}
test('No game replies or item images: a confirmed text-only pickup reaches the table before reload',()=>{
  const h=app(),{panel,button}=h.show();h.arm();
  h.nodes.push(textNotice('You found a Bottle of Minty Mayhem in Christmas Town!'));
  h.scan();h.scan();
  assert.match(panel.textContent,/On screen · Bottle of Minty Mayhem × 1/);
  assert.equal(button.attrs['aria-label'],'Finds (1)');
  assert.equal(button.textContent,'📦1');
  assert.equal(h.api.state.network.stats.observed,0);
  h.nodes[0]=textNotice('You find 2x Bag of Chocolate Truffles!');
  h.scan();
  assert.deepEqual(app(h.storage).counts(),{'name:bottle of minty mayhem':1,'name:bag of chocolate truffles':2});
});
test('An item named only in a positive trigger message can be counted and assigned to its ID',()=>{
  const h=app();
  h.reply({mapData:{trigger:{message:'You find a <b>Can of Santa Shooters</b>!'}}});
  h.reply({mapData:{trigger:{message:'You find a Can of Santa Shooters!',item:{image:{url:'/images/items/21/large.png'}}}}});
  assert.deepEqual(h.counts(),{21:2});
  assert.equal(h.api.state.finds.items[21].name,'Can of Santa Shooters');
});
test('A bare numeric award and its text-only confirmation agree in either order',()=>{
  for(const screenFirst of [true,false]) {
    const h=app();h.arm();
    const screen=()=>{h.nodes.push(textNotice('You picked up a Candy Cane!'));h.scan();};
    const reply=()=>h.reply(pickup(90));
    if (screenFirst) {screen();reply();} else {reply();screen();}
    h.scan();
    assert.deepEqual(h.counts(),{90:1});
    assert.equal(h.api.state.finds.items[90].name,'Candy Cane');
  }
});
test('Text-only parsing rejects instructions, scenery, CT tokens, unopened containers and chat',()=>{
  const h=app();h.arm();
  for (const text of ['You find a Mystery Gift!','You find a Golden Key!','You found a Bronze Chest!',
      'You have found 5x Coupons!','You find nothing','You find an old path near the hotel.',
      'You find a way to the North Pole.','If you find a Candy Cane, take it.','A player says You found a Candy Cane!',
      'You find a Snow Globe!','You won $200','You found a present! Open it to find out what’s inside.']) {
    h.nodes[0]=textNotice(text);h.scan();
  }
  assert.deepEqual(h.counts(),{});
});
