'use strict';
// Exercise the assembled map code with explicit dimensions and a minimal DOM.
// These fixtures do not verify browser rendering.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');
const source = fs.readFileSync(path.join(__dirname,'../../christmas-town-helper.user.js'),'utf8');
const begin = source.indexOf('function ctipIsMiniGame()');
const end = source.indexOf('function ctipScheduleRefresh()',begin);
assert.ok(begin > 0 && end > begin);
const api = source.slice(begin,end) +
  '\nObject.assign(globalThis,{ctipMapMaskCSS,ctipMapCheck,ctipResizeMap,ctipSyncMap});';
function compass(text='N E S W',controls=false) {
  const attrs = new Set();
  return {textContent:text, controls, matches:q=>q==='.map-directions',querySelector(){return this.controls?{}:null;},
    hasAttribute:k=>attrs.has(k),setAttribute:k=>attrs.add(k),removeAttribute:k=>attrs.delete(k),
    hidden:()=>attrs.has('data-ctip-compass')};
}
function mapFixture() {
  const state = {prefs:{expanded:true,frame:false,extraMask:false},expandedActive:false};
  const style = {textContent:'',isConnected:true};
  const fixture = {width:330,height:330,room:784,title:'Christmas Town',directions:[compass()],frames:[],faces:[],reads:0};
  const mount = () => {
    fixture.world={left:'-2px',top:'0px'};
    fixture.overview={
      querySelector:q=>q==='#world'?fixture.world:fixture.frames[0],
      closest:()=>({clientWidth:fixture.room}),
      getBoundingClientRect:()=>{
        assert.equal(style.textContent,'','measure with original dimensions');
        fixture.reads++;
        return {width:fixture.width,height:fixture.height};
      },append:node=>fixture.frames.push(node)
    };
  };
  mount();
  const document = {body:{},getElementById:k=>k==='ctip-map-style'?style:null,
    querySelector:q=>q==='.status-title'?{textContent:fixture.title}:fixture.overview,
    querySelectorAll:q=>{
      if(q==='.ctip-map-frame') return [...fixture.frames];
      if(q==='[data-ctip-compass]') return fixture.directions.filter(c=>c.hidden());
      if(q.startsWith('.map-directions,')) return fixture.directions;
      if(q.startsWith('.user-map,')) return fixture.faces;
      throw new Error('Unexpected selector '+q);
    }};
  const context = {document,ctipState:state,ctipActive:()=>true,CT_VERSION:source.match(/const CT_VERSION = '([^']+)'/)[1],
    getComputedStyle:(node,pseudo)=>pseudo?node[pseudo]||{content:'none'}:node,
    ctipEl:()=>({style:{},remove(){fixture.frames=fixture.frames.filter(x=>x!==this);}}),
    innerWidth:1240,innerHeight:812};
  context.window=context;
  vm.runInNewContext(api,context);
  return {context,fixture,state,style,mount,resize:context.ctipResizeMap,sync:context.ctipSyncMap};
}
if (process.argv[2]==='--css') {
  const {context}=mapFixture();
  process.stdout.write(JSON.stringify([context.ctipMapMaskCSS(false),context.ctipMapMaskCSS(true)]));
} else {
  test('Toolbar and install metadata agree on the release',()=>{
    const v = source.match(/@version\s+(\S+)/)[1];
    assert.ok(source.includes("const CT_VERSION = '"+v+"'"));
    assert.ok(source.includes("'CT Helper · v'+CT_VERSION"));
  });
  test('Map mask CSS covers direct, ID-only and nested faces without a separate wrapper',()=>{
    const {style,resize}=mapFixture(); resize();
    const rules = style.textContent.split('{')[0].split(',').map(x=>x.trim());
    for(const host of ['.user-map','#user-map','.ct-user-wrap .user-map','.d .user-map-container .user-map','#ct-wrap .user-map-container .user-map']) {
      for(const p of ['::before','::after']) assert.ok(rules.includes(host+p),host+p);
    }
    assert.match(style.textContent,/content:none!important;display:none!important;background:none!important;/);
    for(const rule of style.textContent.split('}')) {
      if(rule.includes('display:none')) assert.doesNotMatch(rule,/#world|\.ct-item|\.ct-user(?!-wrap)|\.items-layer/);
    }
  });
  test('Screenshot proportions keep the original player centred and restore the map',()=>{
    const {state,style,resize,fixture}=mapFixture();resize();
    assert.ok(fixture.directions[0].hidden());
    assert.match(style.textContent,/width:784px !important;height:503px !important/);
    assert.match(style.textContent,/left:225px !important;top:86.5px !important/);
    const first=style.textContent;resize();assert.equal(style.textContent,first);
    state.prefs.expanded=false;resize();
    assert.equal(style.textContent,'');assert.equal(fixture.directions[0].hidden(),false);
    assert.equal(state.expandedActive,false);
  });
  test('Controls and unrelated text stay visible, including controls added after initial paint',()=>{
    const {fixture,sync}=mapFixture();
    fixture.directions.push(compass('N',true),compass('Move'),compass('West East'));
    sync();assert.deepEqual(fixture.directions.map(c=>c.hidden()),[true,false,false,true]);
    fixture.directions[0].controls=true;
    fixture.directions.push(compass('W'));sync();
    assert.deepEqual(fixture.directions.map(c=>c.hidden()),[false,false,false,true,true]);
    assert.equal(fixture.reads,1);
  });
  test('Mini-game pause and return preserve enlarged map and user preferences',()=>{
    const {state,style,fixture,sync}=mapFixture();
    state.prefs.frame=true;sync();assert.equal(fixture.frames.length,1);
    fixture.title='Santa Claws';sync();
    assert.equal(fixture.directions[0].hidden(),false);assert.equal(style.textContent,'');
    assert.equal(fixture.frames.length,0);assert.ok(state.prefs.expanded);
    fixture.title='Christmas Town';sync();
    assert.ok(style.textContent);assert.equal(fixture.frames.length,1);assert.ok(fixture.directions[0].hidden());
  });
  test('Replacing the map or world remeasures once and handles a missing layout',()=>{
    const {state,style,fixture,sync,mount}=mapFixture();sync();sync();
    assert.equal(fixture.reads,1);
    mount();fixture.room=600;sync();
    assert.equal(fixture.reads,2);assert.match(style.textContent,/width:600px/);
    fixture.world={left:'20px',top:'40px'};sync();assert.equal(fixture.reads,3);
    assert.match(style.textContent,/left:155px !important/);
    fixture.overview=null;sync();assert.equal(style.textContent,'');assert.equal(state.mapNode,null);
    mount();fixture.width=0;sync();assert.equal(state.expandedActive,false);
    fixture.width=330;sync();assert.equal(state.expandedActive,true);
  });
  test('A narrower viewport and a temporary edge frame neither move nor hide the world',()=>{
    const {state,style,context,fixture,resize}=mapFixture();
    context.innerWidth=390;context.visualViewport={height:650};state.prefs.frame=true;resize();
    assert.match(style.textContent,/width:366px !important;height:403px !important/);
    assert.match(style.textContent,/left:16px !important;top:36.5px !important/);
    assert.equal(fixture.frames[0].style.borderWidth,'36.5px 18px');
    state.prefs.frame=false;resize();assert.equal(fixture.frames.length,0);
  });
  test('Extra removal reaches wrapper pseudo-elements and restores all rules on switch-off',()=>{
    const {state,style,resize}=mapFixture();resize();const normal=style.textContent;
    assert.doesNotMatch(normal,/#ct-wrap \.map-overview::before/);
    state.prefs.extraMask=true;resize();
    assert.match(style.textContent,/#ct-wrap \.map-overview::before/);
    assert.match(style.textContent,/-webkit-mask-image:none!important/);
    assert.doesNotMatch(style.textContent,/#world::|\.ct-user::|\.ct-item::/);
    state.prefs.extraMask=false;resize();assert.equal(style.textContent,normal);
    state.prefs.expanded=false;resize();assert.equal(style.textContent,'');
  });
  test('Map check reports remaining artwork without including an image URL or player details',()=>{
    const {fixture,context,sync}=mapFixture();sync();
    fixture.faces.push({matches:q=>q.startsWith('.user-map'),getBoundingClientRect:()=>({width:330,height:330}),
      '::before':{display:'block',content:'""',height:'330px',width:'330px'},backgroundImage:'url(private-image)'});
    const text=context.ctipMapCheck();
    assert.match(text,/map faces 1 · compass hidden 1/);assert.match(text,/\.user-map::before 330px × 330px/);
    assert.match(text,/\.user-map background/);assert.doesNotMatch(text,/private-image/);
  });
}
