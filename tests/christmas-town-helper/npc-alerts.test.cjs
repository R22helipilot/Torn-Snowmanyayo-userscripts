'use strict';
// Full userscript with a small simulated CT map. No real players, extension,
// notifications, page actions or external requests are involved.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname,'../../christmas-town-helper.user.js'),'utf8');
const cut = source.lastIndexOf('\n})();');
const exposed = source.slice(0,cut)+
  'globalThis.api={state:ctipState,npc:ctipNpcs,scan:ctipScanNpcs,reply:ctipOnData,mutate:ctipMutations,visibility:ctipVisibility,'+
  'position:ctipNpcPosition,locate:ctipNpcLocation,prefs:ctipPrefs,identity:ctipNpcIdentity,tone:fn=>{ctipBeep=fn;}};'+source.slice(cut);

class El {
  constructor(tagName='div',attrs={},text='') {
    this.nodeType=1;this.tagName=tagName;this.attrs=attrs;this.id=attrs.id || '';
    this.txt=text;this.children=[];this.hidden=false;this.excluded=false;
    this.style={getPropertyValue:k=>this.style[k]||'',setProperty:(k,v)=>{this.style[k]=v;},removeProperty:k=>{delete this.style[k];}};
  }
  setAttribute(k,v){this.attrs[k]=String(v);}
  getAttribute(k){return this.attrs[k]??null;}
  hasAttribute(k){return k in this.attrs;}
  removeAttribute(k){delete this.attrs[k];}
  append(...children){for (const c of children) {c.parent=this;this.children.push(c);}}
  replaceChildren(...children){this.children=[];this.txt='';this.append(...children);}
  remove(){if(this.parent) this.parent.children=this.parent.children.filter(n=>n!==this);}
  get textContent(){return this.txt+this.children.map(c=>c.textContent).join('');}
  set textContent(t){this.children=[];this.txt=t;}
  getClientRects(){return this.hidden?[]:[{}];}
  getBoundingClientRect(){return this.box;}
  closest(q){
    if(q.includes('[hidden]')&&this.excluded) return this;
    if(q.includes('.map-overview'))return this.viewport;
    if(q==='.npc'&&this.isNpc) return this;
    return null;
  }
  matches(q){
    if(q.startsWith('button:'))return this.tagName==='button';
    if(q.includes('[aria-disabled="true"]'))return this.attrs['aria-disabled']==='true';
    if(q.includes('[data-interactive="true"]'))return this.attrs['data-interactive']==='true';
    return false;
  }
  querySelector(q){
    if(q==='img,svg')return this.children.find(e=>e.tagName==='img'||e.tagName==='svg');
    if(q.includes('svg[fill]'))return this.children.find(e=>e.tagName==='svg');
    if(q.includes('npcName'))return this.children.find(e=>e.attrs.class==='npcName');
    return null;
  }
  querySelectorAll(){return this.children;}
}
function marker(name,x,y,attrs={}){
  const el=new El('div',{'class':'ct-user npc',...attrs});
  el.isNpc=true;
  if(name) el.setAttribute('title',name);
  if(x!=null) el.setAttribute('data-grid-x',x);
  if(y!=null) el.setAttribute('data-grid-y',y);
  return el;
}
function fixture() {
  const markers=[],tones=[],positions=[],timers=new Map();
  const area=new El(),title=new El(),santa=new El();
  let time=100000, next=0;
  const doc={body:null,visibilityState:'visible',hasFocus:()=>true,
    querySelectorAll:q=>q.includes('.ct-user.npc')?markers.filter(m=>m.isNpc):q.includes('position___')?positions:[],
    querySelector:q=>q==='.status-title'?title:q.includes('santaMessageWrapper')?santa:null,
    getElementById:()=>null,createElement:t=>new El(t),createTextNode:textContent=>({nodeType:3,textContent}),
    addEventListener(){},removeEventListener(){}};
  const scope={document:doc,URL,URLSearchParams,location:new URL('https://www.torn.com/christmas_town.php'),
    localStorage:{getItem:()=>null,setItem(){}},AbortController,console,
    Date:class extends Date {static now(){return time;}},
    setTimeout:(fn,ms)=>{timers.set(++next,{fn,ms});return next;},clearTimeout:id=>timers.delete(id)};
  scope.top=scope.self=scope.window=scope;vm.runInNewContext(exposed,scope);
  doc.body=new El('body');
  const api=scope.api;
  api.state.root={querySelector:q=>q==='.ctip-npcs'?area:null,hidden:false};
  api.tone(f=>tones.push(f));
  const player=(x,y)=>{positions[0]=new El('span',{},x+', '+y);};
  const map=(seq,mapData,action='move')=>api.reply({seq,action,data:{mapData}});
  const labels=()=>Array.from(api.npc.nearby,item=>[item.action,item.name,item.location]);
  return {api,markers,doc,area,timers,tones,title,santa,player,map,labels,scan:api.scan,
    later:ms=>{time+=ms;},toast:()=>api.npc.toast?.textContent || ''};
}
test('Santa is friendly and directions use signed coordinates including zero',()=>{
  const h=fixture();h.player(-2,3);
  h.markers.push(marker('Santa Claus',0,2));h.scan();
  assert.deepEqual(h.labels(),[['approach','Santa','2 east, 1 south']]);
  assert.match(h.toast(),/ApproachSanta.*Daily gift/);
  assert.equal(h.markers[0].getAttribute('data-ctip-highlight'),'highlight_santa');
  assert.equal(h.tones.length,0);
});
test('Simultaneous hazards rank ahead of Santa and never change the player’s route',()=>{
  const h=fixture();h.player(3,5);
  h.markers.push(marker('Santa',3,5),marker('The Grinch',3,7),marker('Elf Police Officer',2,5));h.scan();
  assert.deepEqual(h.labels(),[['avoid','Police','1 west'],['avoid','Grinch','2 north'],['approach','Santa','Your square']]);
  assert.match(h.toast(),/^AvoidPolice/);
  assert.match(h.area.textContent,/ApproachSanta/);
  assert.equal(h.api.state.network.stats.observed,0);
});
test('Recognises identifying artwork and accessible labels, including CSS modules and sprites',()=>{
  for(const [tag,attrs,text,name] of [
    ['img',{src:'/images/christmas_town/npc/grinch.png?v=5'},'','Grinch'],
    ['img',{alt:'Evil-Grinch'},'','Grinch'],['svg',{'aria-label':'Police Officer'},'','Police'],
    ['div',{class:'npcSanta___71x'},'','Santa'],['title',{},'Santa Claus','Santa'],
    ['use',{href:'#icon-grinch'},'','Grinch'],['div',{class:'npcName'},'Police Navidad Officer','Police']]){
    const h=fixture(),n=marker();n.append(new El(tag,attrs,text));h.markers.push(n);h.scan();
    assert.equal(h.labels()[0]?.[1],name);
  }
});
test('The standard Santa fill is green unless stronger Grinch evidence overrides it',()=>{
  const h=fixture(),n=marker();n.append(new El('svg',{fill:'#FA5B27'}));h.markers.push(n);h.scan();
  assert.deepEqual(h.labels(),[['approach','Santa','In view']]);
  n.setAttribute('aria-label','Grinch');h.scan();
  assert.deepEqual(h.labels(),[['avoid','Grinch','In view']]);
  assert.equal(n.getAttribute('data-ctip-highlight'),'highlight_npc');
});
test('Avoids map titles, minigame names, players and false matches in similar words',()=>{
  const h=fixture();h.markers.push(new El('div',{class:'ct-user',title:'Santa'}));
  for(const name of ['Santa Claws','Kidnapped Santa','Police Navidad','Santa’s workshop','Santa Claus statue','Grinchy','Santa Clawz','Elf'])h.markers.push(marker(name));
  h.scan();assert.deepEqual(h.labels(),[]);assert.equal(h.toast(),'');
});
test('Unknown NPCs get neutral advice only with an interaction signal',()=>{
  const h=fixture(),node=marker('Mysterious Elf',4,-2);h.markers.push(node);h.scan();
  assert.deepEqual(h.labels(),[]);
  node.setAttribute('data-interactive','true');h.scan();
  assert.deepEqual(h.labels(),[['check','Mysterious Elf','In view · 4, -2']]);
  assert.match(h.toast(),/Interaction shown/);
  node.setAttribute('data-can-interact','false');h.scan();assert.equal(h.toast(),'');
});
test('Hidden, disabled, off-map, excluded and non-interactive markers do not raise notifications',()=>{
  const h=fixture();
  const nodes=Array.from({length:6},(_,i)=>marker('Santa',i,1));
  nodes[0].hidden=true;nodes[1].setAttribute('aria-disabled','true');nodes[2].excluded=true;
  nodes[3].setAttribute('data-interactive','false');nodes[4].style.opacity='0';
  nodes[5].box={top:8,left:101,right:120,bottom:28,width:19,height:20};
  nodes[5].viewport={getBoundingClientRect:()=>({top:0,left:0,right:100,bottom:100,width:100,height:100})};
  h.markers.push(...nodes);h.scan();assert.deepEqual(h.labels(),[]);
});
test('The square range includes its boundary and supports all visible markers',()=>{
  const h=fixture();h.player(10,10);h.markers.push(marker('Police',15,15),marker('Grinch',16,10));h.scan();
  assert.deepEqual(h.labels(),[['avoid','Police','5 east, 5 north']]);
  h.api.state.prefs.npcRange=3;h.scan();assert.equal(h.toast(),'');
  h.api.state.prefs.npcRange=0;h.scan();assert.equal(h.labels().length,2);
});
test('Classical 30px transforms are estimates and animated or scaled positions are not invented',()=>{
  const h=fixture();h.player(2,2);const n=marker('Grinch');h.markers.push(n);
  for(const transform of ['translate(0px, -120px)','translate3d(0px,-120px,0px)','matrix(1, 0, 0, 1, 0, -120)']){
    n.style.transform=transform;h.scan();assert.equal(h.labels()[0][2],'≈ 2 west, 2 north');
  }
  for(const transform of ['translate(1.5px, -120px)','scale(2)','translate(15%,20%)','matrix(2,0,0,2,0,0)']){
    n.style.transform=transform;h.scan();assert.equal(h.labels()[0][2],'In view');
  }
});
test('Matched replies may enrich visible markers. Ordinary users and server-only NPCs cannot raise an alert',()=>{
  const h=fixture();
  h.map(2,{position:{x:-1,y:2},npcs:[{id:11,name:'Grinch',position:{x:1,y:3}}],users:[{id:22,name:'Santa',position:{x:4,y:5}}]});
  h.scan();assert.deepEqual(h.labels(),[]);
  h.markers.push(marker(null,4,5,{'data-id':'22'}),marker(null,null,null,{'data-id':'11'}));
  h.scan();assert.deepEqual(h.labels(),[['avoid','Grinch','2 east, 1 north']]);
  h.map(1,{npcs:[{id:11,name:'Santa'}]});h.scan();assert.equal(h.labels()[0][1],'Grinch');
  h.map(3,{npcs:[{id:11,name:'Grinch',canInteract:false}]});h.scan();assert.deepEqual(h.labels(),[]);
});
test('Twinkle Toes advice is specific to Police Navidad and resets on entering another map',()=>{
  const h=fixture();h.markers.push(marker('Twinkle Toes',0,0));
  h.map(1,{mapName:'Police Navidad'},'initMap');h.scan();assert.equal(h.labels()[0][0],'approach');
  h.map(2,{},'initMap');h.scan();assert.deepEqual(h.labels(),[]);
});
test('Moving the same NPC updates the alert without restarting the timer or repeating audio',()=>{
  const h=fixture();h.player(0,0);h.api.state.audioReady=true;h.api.state.prefs.npcSound=true;
  h.markers.push(marker('Grinch',0,2));h.scan();
  const timer=h.api.npc.timer;
  h.later(3000);h.markers[0].setAttribute('data-grid-y','3');h.scan();h.scan();
  assert.equal(h.api.npc.timer,timer);assert.match(h.toast(),/3 north/);assert.deepEqual(h.tones,[430]);
  h.timers.get(timer).fn();assert.equal(h.toast(),'');assert.match(h.area.textContent,/Grinch/);
  h.markers.length=0;h.scan();assert.equal(h.labels().length,0);
  h.markers.push(marker('Grinch',0,4));h.scan();assert.equal(h.toast(),'');
  h.markers.length=0;h.scan();h.later(14000);h.markers.push(marker('Grinch',-1,2));h.scan();
  assert.deepEqual(h.tones,[430,430]);
});
test('Changing the NPC setting leaves old highlight, item and find settings intact',()=>{
  const h=fixture();h.markers.push(marker('Santa'));h.scan();
  h.api.state.prefs.npcAlerts=false;h.scan();assert.equal(h.toast(),'');assert.equal(h.area.hidden,true);
  assert.equal(h.markers[0].getAttribute('data-ctip-highlight'),'highlight_santa');
  const p=h.api.prefs({items:false,sound:true,npcRange:100,npcSound:'yes'});
  assert.ok(p.npcAlerts && p.sound && !p.npcSound && !p.items);assert.equal(p.npcRange,5);
  assert.equal(Object.keys(h.api.state.finds.items).length,0);
});
test('Closing the map view, entering Snowball Shooter or deactivating the tab clears the alert',()=>{
  const h=fixture();h.markers.push(marker('Grinch'));h.scan();assert.ok(h.toast());
  h.title.textContent='Snowball Shooter';h.scan();assert.equal(h.toast(),'');assert.equal(h.area.hidden,true);
  h.title.textContent='';h.later(13000);h.scan();assert.ok(h.toast());
  h.doc.visibilityState='hidden';h.api.visibility();assert.equal(h.toast(),'');
});
test('An explicit no-more-presents message stops Santa advice for the remainder of the page day',()=>{
  const h=fixture();h.markers.push(marker('Santa'));h.scan();assert.ok(h.toast());
  h.santa.textContent='There are no more presents for you today.';h.scan();h.santa.textContent='';h.scan();
  assert.equal(h.toast(),'');assert.deepEqual(h.labels(),[]);
});
test('NPC style movement requests a refresh but helper UI changes do not create a loop',()=>{
  const h=fixture(),node=marker('Police');
  const mutation=target=>h.api.mutate([{target,attributeName:'style',addedNodes:[],removedNodes:[]}]);
  mutation(h.area);assert.equal(h.timers.size,0);
  mutation(node);assert.equal(h.timers.size,1);mutation(node);assert.equal(h.timers.size,1);
});
test('A live marker wins over an older position from a matching reply',()=>{
  const h=fixture();h.player(0,0);
  h.map(2,{npcs:[{id:11,name:'Grinch',position:{x:2,y:3}}]});
  const node=marker(null,1,0,{'data-npc-id':'11'});h.markers.push(node);h.scan();
  assert.equal(h.labels()[0][2],'1 east');
  node.setAttribute('data-grid-x','-3');h.scan();assert.equal(h.labels()[0][2],'3 west');
  node.setAttribute('data-grid-x','-6');h.scan();assert.equal(h.toast(),'');
});
test('A nested interaction control matters, including an explicit disabled state',()=>{
  const h=fixture(),n=marker('Elf'),button=new El('button');n.append(button);h.markers.push(n);h.scan();
  assert.equal(h.labels()[0][0],'check');button.setAttribute('disabled','');n.setAttribute('title','Santa');
  h.scan();assert.deepEqual(h.labels(),[]);
  button.removeAttribute('disabled');button.setAttribute('data-interactable','false');h.scan();
  assert.deepEqual(h.labels(),[]);
});
test('New maps with matching markers receive their own warning',()=>{
  const h=fixture();h.markers.push(marker('Grinch'));h.map(1,{},'initMap');h.scan();
  const old=h.api.npc.timer;h.map(2,{},'initMap');h.scan();
  assert.ok(h.toast());assert.ok(old!==h.api.npc.timer);
});
test('An unlabelled span can identify the Grinch while the ordinary status area is open',()=>{
  const h=fixture(),npc=marker();npc.append(new El('span',{},'The Grinch'));
  h.title.textContent='Status Area';h.markers.push(npc);h.scan();
  assert.deepEqual(h.labels(),[['avoid','Grinch','In view']]);
  h.title.textContent='Gingerbread Men';h.scan();assert.equal(h.toast(),'');
});
test('The same red, green and amber roles appear on the map, status and alerts',()=>{
  for(const [name,role,colour,caption] of [
    ['Police','avoid','#ff4055','Avoid'],['Grinch','avoid','#ff4055','Avoid'],
    ['Santa','approach','#25e687','Approach'],['Unknown visitor','check','#ffb52e','Caution']]){
    const h=fixture(),node=marker(name,2,4,{'data-interactive':'true'});
    h.api.state.prefs.colours.highlight_santa='#000000';
    h.api.state.prefs.colours.highlight_npc='#000000';
    h.markers.push(node);h.scan();
    assert.equal(node.getAttribute('data-ctip-npc'),role);
    assert.equal(node.style.getPropertyValue('--ctip-highlight'),colour);
    assert.ok(h.toast().startsWith(caption));assert.ok(h.area.textContent.startsWith(caption));
    assert.ok(source.includes('--ring:'+colour));
  }
});
test('An unlabelled Santa starts green and a recycled marker immediately changes colour',()=>{
  const h=fixture(),node=marker();node.append(new El('svg',{fill:'#FA5B27'}));
  h.markers.push(node);h.scan();
  assert.match(h.toast(),/^ApproachSanta/);assert.equal(node.style.getPropertyValue('--ctip-highlight'),'#25e687');
  node.setAttribute('aria-label','Santa');h.scan();assert.equal(node.style.getPropertyValue('--ctip-highlight'),'#25e687');
  node.setAttribute('aria-label','Grinch');h.scan();assert.equal(node.style.getPropertyValue('--ctip-highlight'),'#ff4055');
});
test('Disabling map rings leaves alerts active and vice versa, even outside notification range',()=>{
  const h=fixture(),santa=marker('Santa',0,1),police=marker('Police',0,7);
  h.player(0,0);h.markers.push(santa,police);h.scan();
  assert.equal(police.style.getPropertyValue('--ctip-highlight'),'#ff4055');
  h.api.state.prefs.highlight_santa=false;h.scan();assert.match(h.toast(),/^ApproachSanta/);
  assert.equal(santa.getAttribute('data-ctip-npc'),null);
  for (const property of ['--ctip-highlight','--ctip-npc-x','--ctip-npc-y'])assert.equal(santa.style.getPropertyValue(property),'');
  Object.assign(h.api.state.prefs,{npcAlerts:false,highlight_santa:true,highlight_npc:false});h.scan();
  assert.equal(h.toast(),'');assert.equal(police.getAttribute('data-ctip-npc'),null);
  assert.equal(santa.style.getPropertyValue('--ctip-highlight'),'#25e687');
});
test('A zero-size anchor follows the artwork centre in map pixels, even under zoom',()=>{
  const h=fixture(),node=marker('Grinch'),img=new El('img');
  node.box={left:30,top:42,width:0,height:0};
  node.offsetParent={offsetWidth:400,offsetHeight:400,getBoundingClientRect:()=>({width:200,height:200})};
  img.box={left:32,top:45,width:8,height:10};node.append(img);
  h.markers.push(node);h.scan();
  assert.equal(node.style.getPropertyValue('--ctip-npc-x'),'12px');
  assert.equal(node.style.getPropertyValue('--ctip-npc-y'),'16px');
  let writes=0;node.style.setProperty=()=>{writes++;};h.scan();assert.equal(writes,0);
  node.viewport={getBoundingClientRect:()=>({top:0,left:0,right:31,bottom:100,width:31,height:100})};
  h.scan();assert.equal(h.toast(),'');
});
test('Markers without a measurable sprite use the centre of their own box or a 30px tile',()=>{
  const h=fixture(),node=marker('Grinch');h.markers.push(node);h.scan();
  assert.equal(node.style.getPropertyValue('--ctip-npc-x'),'15px');
  assert.equal(node.style.getPropertyValue('--ctip-npc-y'),'15px');
  node.clientWidth=34;node.clientHeight=40;h.scan();
  assert.equal(node.style.getPropertyValue('--ctip-npc-x'),'17px');
  assert.equal(node.style.getPropertyValue('--ctip-npc-y'),'20px');
});

test('Torzen Chests shows an orange Santa in green and flags the dark teal icon separately',()=>{
  const h=fixture();h.title.textContent='Torzen Chests';h.api.state.prefs.npcRange=0;
  h.player(7,0);
  const santa=marker(null,1,2),other=marker(null,6,6);
  const art=new El('svg',{fill:'#FA5B27'});
  santa.append(art);other.append(new El('svg',{fill:'#397f6a'}));h.markers.push(santa,other);
  h.scan();h.scan();
  assert.deepEqual(h.labels(),[['avoid','Possible Grinch','1 west, 6 north'],['approach','Santa','6 west, 2 north']]);
  assert.equal(art.getAttribute('fill'),'#FA5B27');
  assert.equal(art.hasAttribute('data-ctip-ink'),true);
  assert.match(source,/\[data-ctip-ink\] \{ fill:var\(--ctip-highlight\) !important/);
  assert.equal(santa.style.getPropertyValue('--ctip-highlight'),'#25e687');
  assert.equal(other.style.getPropertyValue('--ctip-highlight'),'#ff4055');
  h.title.textContent='Christmas Town';h.scan();
  assert.equal(other.style.getPropertyValue('--ctip-highlight'),'#ffb52e');
  assert.deepEqual(h.labels(),[['approach','Santa','6 west, 2 north']]);
});
test('A completed Santa visit stops the reminder and keeps both the icon and ring green',()=>{
  for(const label of [null,'Santa Claus']) {
    const h=fixture(),node=marker(label),art=new El('svg',{fill:'rgb(250, 91, 39)'});
    node.append(art);h.markers.push(node);h.scan();assert.match(h.toast(),/^ApproachSanta/);
    h.santa.textContent='There are no more presents for you today.';h.scan();
    h.santa.textContent='';h.scan();
    assert.equal(h.toast(),'');assert.deepEqual(h.labels(),[]);
    assert.equal(node.getAttribute('data-ctip-npc'),'approach');
    assert.equal(node.style.getPropertyValue('--ctip-highlight'),'#25e687');
    assert.ok(art.hasAttribute('data-ctip-ink'));
    node.setAttribute('aria-disabled','true');h.scan();
    assert.equal(node.getAttribute('data-ctip-npc'),'approach');assert.equal(h.toast(),'');
    h.api.state.prefs.highlight_santa=false;h.scan();assert.equal(art.hasAttribute('data-ctip-ink'),false);
    assert.equal(art.getAttribute('fill'),'rgb(250, 91, 39)');
  }
});
test('A named hostile, fake Santa or other known character cannot inherit Santa from a reused orange icon',()=>{
  for(const [name,role] of [['Police','avoid'],['The Grinch','avoid'],['Evil Santa','check'],['Santa Claws','check'],['Elf','check']]){
    const h=fixture(),node=marker(name);node.append(new El('svg',{fill:'#fa5b27'}));
    h.markers.push(node);h.scan();assert.equal(node.getAttribute('data-ctip-npc'),role);
    assert.equal(node.getAttribute('data-ctip-highlight'),'highlight_npc');
  }
});
test('Similar oranges, generic greens, multicolour artwork and ordinary players stay out of Santa advice',()=>{
  const h=fixture();
  for (const fill of ['#fa5b28','#ff884e','#00ff00','#60d1ba','none','rgba(250,91,39,0)']) {
    const node=marker();node.append(new El('svg',{fill}));h.markers.push(node);
  }
  const multi=marker();multi.append(new El('path',{fill:'#fa5b27'}),new El('path',{fill:'#45d4f3'}));h.markers.push(multi);
  const user=new El('div',{class:'ct-user'});user.append(new El('svg',{fill:'#fa5b27'}));h.markers.push(user);
  h.scan();assert.deepEqual(h.labels(),[]);assert.equal(user.hasAttribute('data-ctip-npc'),false);
  assert.ok(h.markers.slice(0,-1).every(node=>node.getAttribute('data-ctip-npc')==='check'));
});
test('Inline SVG paint and dark outlines are distinguished and a change of fill is reversible',()=>{
  const h=fixture(),node=marker(),art=new El('path'),outline=new El('path',{fill:'#000000'});
  art.style.fill='rgba(250, 91, 39, 1)';node.append(art,outline);h.markers.push(node);h.scan();
  assert.equal(node.getAttribute('data-ctip-npc'),'approach');assert.ok(art.hasAttribute('data-ctip-ink'));
  assert.equal(outline.hasAttribute('data-ctip-ink'),false);
  art.style.fill='#4B8B3B';h.scan();assert.equal(node.getAttribute('data-ctip-npc'),'avoid');
  assert.match(h.toast(),/^AvoidPossible Grinch/);
  art.style.fill='#58A55C';h.scan();assert.equal(node.getAttribute('data-ctip-npc'),'avoid');
  art.style.fill='none';h.scan();assert.equal(node.getAttribute('data-ctip-npc'),'check');
  assert.equal(art.hasAttribute('data-ctip-ink'),false);
});
test('Alternate user name fields are used only on records explicitly marked NPC',()=>{
  const h=fixture();
  h.map(1,{users:[{id:7,userType:'NPC',username:'Grinch'},{id:8,role:'npc',playername:'Police Officer'},{id:9,username:'Santa'}]});
  for (const id of [7,8,9])h.markers.push(marker(null,null,null,{'data-id':String(id)}));
  h.scan();
  assert.deepEqual(h.labels(),[['avoid','Grinch','In view'],['avoid','Police','In view']]);
  assert.equal(h.markers[2].getAttribute('data-ctip-npc'),'check');
});

test('Santa’s main SVG fill works with separately coloured details and preserves their paint',()=>{
  const h=fixture(),node=marker(),svg=new El('svg',{fill:'#fa5b27'}),detail=new El('path',{fill:'#245a77'});
  node.append(svg,detail);h.markers.push(node);h.scan();
  assert.equal(node.style.getPropertyValue('--ctip-highlight'),'#25e687');
  assert.ok(svg.hasAttribute('data-ctip-ink'));assert.equal(detail.hasAttribute('data-ctip-ink'),false);
});
