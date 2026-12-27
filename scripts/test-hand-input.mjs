import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bindFingerTaps } from '../src/finger-taps.js';

const source = file => readFileSync(new URL(`../src/screens/${file}`, import.meta.url), 'utf8');

test('a part or object card still counts as tapped when the finger slides up to 14px (2026-12-26 hand fix)', () => {
  for (const file of ['scale.ts', 'balance.ts']) {
    const code = source(file);
    assert.match(code, /drag\.moved \|\|= Math\.hypot\([^;]+\)>14;/, `${file}: only a move longer than 14px is a drag`);
    assert.doesNotMatch(code, /drag\.moved \|\|= Math\.hypot\([^;]+\)>7;/, `${file}: the old 7px drag start is gone`);
    assert.match(code, /if\(!current\.moved\) ?\{ current\.source\.click\(\);/, `${file}: a short press fires the card's own click`);
    if (file === 'scale.ts') assert.match(code, /current\.source\.click\(\); suppressClickUntil=performance\.now\(\)\+350; return;/);
  }
});

test('balance suppresses the trailing click, not a quick tap on the empty pan', () => {
  const code = source('balance.ts');
  assert.match(code, /button: current\.moved \? null : current\.source, until: performance\.now\(\) \+ 350/);
  assert.match(code, /event\.detail > 0 && handledPress && performance\.now\(\) < handledPress\.until/);
  assert.match(code, /handledPress\.button === null \|\| handledPress\.button === button/);
  assert.match(code, /'pointerdown',event=>\{[^}]*handledPress = undefined;[^}]*if\(!isPin && !id\) return;/,
    'a fresh press clears the drag guard before empty pans take the native click path');
});

test('map attack answers on pointerdown so it works while the other hand holds an arrow (2026-12-26 hand fix)', () => {
  const code = source('village.ts');
  assert.match(code, /attack\.addEventListener\('pointerdown',event=>\{[\s\S]*?attackTapped = true; tryAttack\(\);/, 'pointerdown attacks');
  assert.match(code, /if \(attackTapped && event\.detail > 0\) \{ attackTapped = false; return; \} tryAttack\(\);/, 'the trailing tap click is swallowed, keyboard (detail 0) still attacks');
});

test('a palm drag that slides the map keeps 「공격」 working; the hand button pan does not (2026-12-26)', () => {
  const camera = readFileSync(new URL('../src/screens/villageCamera.ts', import.meta.url), 'utf8');
  const fight = readFileSync(new URL('../src/screens/villageEncounter.ts', import.meta.url), 'utf8');
  assert.match(camera, /if\(!v\.panView\)\{setPan\(true\);v\.panByDrag=true;\}/, 'a one-finger drag marks its pan');
  assert.match(camera, /v\.panView = on \? \{ \.\.\.v\.camera \} : null; v\.panByDrag = false;/, 'any other pan toggle clears the mark');
  assert.match(fight, /const panned = \(\) => !!v\.panView && !v\.panByDrag;/, 'only a marked pan still allows attacking');
  assert.match(fight, /if \(v\.panView\) v\.resumeFollow\(\);/, 'attacking returns the camera to the student');
});

// A palm (first finger) rests on the screen while finger 2 taps, slides or stays.
function harness(){
 const on=[],clicks=[],state={carrying:false};
 const win={document:{querySelector:()=>state.carrying||null},MouseEvent:class{constructor(type,o){Object.assign(this,o,{type});}},addEventListener:(type,f,o)=>on.push({type,f,first:o===true||!!o?.capture})};
 bindFingerTaps(win);
 const fire=(type,e)=>{let stopped=false;const ev={type,isTrusted:true,pointerType:'touch',preventDefault(){},stopImmediatePropagation(){stopped=true;},...e};
  for(const first of [true,false])for(const l of on)if(l.type===type&&l.first===first&&!stopped)l.f(ev);
  if(type==='click'&&!stopped)clicks.push(ev.detail);};
 const button=(more={})=>{const b={isConnected:true,matches:()=>false,closest:s=>s===':disabled'?(more.disabled?b:null):more.plain?null:b,dispatchEvent:e=>fire('click',{...e,isTrusted:false,timeStamp:0})};return b;};
 const tap=(target,{id=2,ms=80,path=[],cancel}={})=>{const at={target,pointerId:id,isPrimary:id===1,clientX:0,clientY:0,timeStamp:1000};fire('pointerdown',at);for(const x of path)fire('pointermove',{...at,clientX:x});fire(cancel?'pointercancel':'pointerup',{...at,clientX:path.at(-1)??0,timeStamp:1000+ms});};
 return {fire,clicks,state,button,tap};
}
test('a finger tapping beside a resting palm clicks the button exactly once',()=>{
 const h=harness();h.tap(h.button());assert.deepEqual(h.clicks,[1]);
 h.fire('click',{detail:1,timeStamp:1100});assert.deepEqual(h.clicks,[1],'a click the browser sends too is dropped');
 h.fire('click',{detail:0,timeStamp:1110});assert.deepEqual(h.clicks,[1,0],'the keyboard still works');
 h.tap(h.button(),{path:[6,12]});assert.deepEqual(h.clicks,[1,0,1],'a tap may slide a little');
});
test('the first finger, long presses, slides, drags and dead buttons send no extra click',()=>{
 const h=harness();h.tap(h.button(),{id:1});h.tap(h.button(),{ms:1300});h.tap(h.button(),{path:[40]});h.tap(h.button(),{path:[60,2]});h.tap(h.button(),{cancel:true});
 h.tap(h.button({disabled:true}));h.tap(h.button({plain:true}));h.state.carrying=true;h.tap(h.button());assert.deepEqual(h.clicks,[]);
});

// A finger hits the label inside an answer just before a palm lands on the backdrop.
function planFirst({ plan=true, palm=true, sameLayer=true, otherButton=false, pointerType='touch',
                     ms=80, distance=0, cancel=false, removed=false }={}) {
  const h=harness(), layer={};
  const answer=h.button();
  answer.matches=s=>plan && s==='.mission-card [data-plan]';
  answer.closest=s=>s==='.story-layer'?layer:answer;
  const label=h.button();
  label.closest=s=>s===':disabled'?null:answer;
  const backdrop={closest:s=>s==='.story-layer'?(sameLayer?layer:{}):null};
  const first={pointerId:1,isPrimary:true,pointerType,target:label,clientX:30,clientY:40,timeStamp:1000};
  h.fire('pointerdown',first);
  if(palm)h.fire('pointerdown',{...first,pointerId:2,isPrimary:false,pointerType:'touch',
    target:otherButton?h.button():backdrop,timeStamp:1025});
  if(distance)h.fire('pointermove',{...first,clientX:30+distance,timeStamp:1040});
  label.isConnected=!removed;
  h.fire(cancel?'pointercancel':'pointerup',{...first,timeStamp:1000+ms});
  return h;
}
test('a prediction tapped just before the palm lands fires once, even with a trailing click',()=>{
  const h=planFirst({distance:14});
  assert.deepEqual(h.clicks,[1]);
  h.fire('click',{detail:1,timeStamp:1100});
  assert.deepEqual(h.clicks,[1]);
  h.fire('click',{detail:0,timeStamp:1110});
  assert.deepEqual(h.clicks,[1,0]);
});
test('primary prediction fallback needs a second contact on the same background and a valid tap',()=>{
  for(const option of [{palm:false},{plan:false},{sameLayer:false},{otherButton:true},
    {pointerType:'mouse'},{pointerType:'pen'},{ms:1001},{distance:15},{cancel:true},{removed:true}]) {
    assert.deepEqual(planFirst(option).clicks,[],JSON.stringify(option));
  }
});
