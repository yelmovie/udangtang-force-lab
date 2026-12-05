import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import ts from 'typescript';

const source = ts.transpileModule(fs.readFileSync(new URL('../src/sound.ts', import.meta.url), 'utf8').replaceAll('import.meta.env.BASE_URL', "'/'"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

/** sound.ts with stand-in audio elements, a document and hand-driven timers. */
function soundHarness({ webAudio = false } = {}) {
  const made = [], policy = { allowed: true }, timers = new Map(), clock = { now: 0 };
  // Fixed "random" pitch so footstep rates can be checked.
  const rng = Object.create(Math); rng.random = () => rng.next ?? .5;
  let nextTimer = 0;
  class Audio extends EventTarget {
    paused = true; ended = false; volume = 1; loop = false; starts = 0; #time = 0;
    constructor(src) { super(); this.src = src; made.push(this); }
    get currentTime() { return this.#time; }
    // Seeking away from the end clears `ended`, as a real media element does.
    set currentTime(value) { this.#time = value; this.ended = false; }
    play() {
      if (!policy.allowed) return Promise.reject(new Error('NotAllowedError'));
      this.paused = false; this.starts += 1;
      return Promise.resolve();
    }
    pause() { this.paused = true; }
    finish() { this.paused = true; this.ended = true; this.dispatchEvent(new Event('ended')); }
  }
  const document = new EventTarget();
  document.hidden = false;
  const exports = {};
  // A stand-in Web Audio graph: every element routed to it gets one gain node, recorded in `routed`.
  const routed = new Map();
  class AudioContext {
    state = 'suspended'; currentTime = 0; destination = {};
    resume() { this.state = 'running'; return Promise.resolve(); }
    createGain() { const node = { gain: { value: 1, setTargetAtTime(value) { this.value = value; } }, context: this, connect: next => next, disconnect() {} }; return node; }
    createMediaElementSource(el) {
      if (routed.has(el)) throw new Error('InvalidStateError: already connected');
      return { connect: gain => { routed.set(el, gain); return gain; }, disconnect() {} };
    }
  }
  vm.runInNewContext(source, {
    exports, document, Audio, performance: { now: () => clock.now }, Math: rng,
    ...(webAudio ? { AudioContext, URL, location: { href: 'https://lab.test/', origin: 'https://lab.test' } } : {}),
    setInterval: fn => { timers.set(++nextTimer, fn); return nextTimer; },
    clearInterval: id => { timers.delete(id); },
  });
  const tick = (times = 1) => { for (let n = 0; n < times; n++) [...timers.values()].forEach(fn => fn()); };
  const track = name => made.find(audio => audio.src.endsWith(`bgm-${name}.mp3`));
  const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-9, `${message ?? ''} ${actual} ≠ ${expected}`);
  const effect = file => made.filter(audio => audio.src.endsWith(file));
  return { sound: exports, document, policy, tick, track, near, timers, clock, effect, rng, routed };
}

test('music is turned down under a line, stopped under a film, and returns only when every holder has let go', () => {
  const { sound, tick, track, near } = soundHarness();
  const M = .3 * 1.13;
  sound.playMusic('stage');
  const stage = track('stage');
  near(stage.volume, M, 'plain level');
  const voice = sound.duckMusic('voice'); tick(8);
  near(stage.volume, M * .78, 'under a spoken line');
  const film = sound.duckMusic('film'); tick(8);
  near(stage.volume, 0, 'a film stops it');
  assert.equal(stage.paused, true, 'paused, not just silent');
  assert.equal(sound.filmPlaying(), true);
  const second = sound.duckMusic(); tick(8);
  voice(); second(); tick(8);
  assert.equal(stage.paused, true, 'the film still holds it');
  film(); tick(8);
  near(stage.volume, M, 'back to the plain level');
  assert.equal(stage.paused, false, 'it plays on after the film');
  assert.equal(sound.filmPlaying(), false);
  film(); tick(8);
  near(stage.volume, M, 'letting go twice changes nothing');
});

test('the level glides over eight short steps (0.24 s), a film start pauses after the fade, the slider still jumps', () => {
  const { sound, tick, track, near, timers } = soundHarness();
  const M = .3 * 1.13;
  sound.playMusic('stage');
  const stage = track('stage'), release = sound.duckMusic('voice');
  near(stage.volume, M, 'not changed before the first step');
  const seen = [];
  for (let n = 0; n < 8; n++) { tick(); seen.push(stage.volume); }
  assert.deepEqual([...seen].sort((a, b) => b - a), seen, 'falls step by step');
  near(seen.at(-1), M * .78);
  assert.equal(timers.size, 0, 'the timer is cleared at the end');
  sound.setVolume(.6);
  near(stage.volume, .6 * 1.13 * .78, 'a new overall volume applies at once and keeps the duck');
  release(); tick(8);
  near(stage.volume, .6 * 1.13);
  sound.setVolume(1);
  near(stage.volume, 1, 'never above full volume');
  sound.setVolume(.3);
  const film = sound.duckMusic('film');
  tick(4); assert.equal(stage.paused, false, 'still fading out');
  tick(4); assert.equal(stage.paused, true, 'paused once silent');
  film(); tick();
  assert.equal(stage.paused, false, 'starts again at once');
  assert.ok(stage.volume < M, 'and fades back in');
  tick(7); near(stage.volume, M);
});

test('mission and reading screens keep the music a little lower, with a glide', () => {
  const { sound, tick, track, near } = soundHarness();
  const M = .3 * 1.13;
  sound.playMusic('stage');
  const stage = track('stage');
  sound.setMusicScene(true); tick(8);
  near(stage.volume, M * .89);
  const voice = sound.duckMusic('voice'); tick(8);
  near(stage.volume, M * .89 * .78, 'and lower again under a line');
  voice(); sound.setMusicScene(false); tick(8);
  near(stage.volume, M);
});

test('the ending track plays once and hands over to the stage loop', () => {
  const { sound, track, near } = soundHarness();
  sound.playMusic('stage');
  sound.playMusic('ending');
  const stage = track('stage'), ending = track('ending');
  assert.deepEqual([stage.paused, ending.paused, ending.loop, stage.loop], [true, false, false, true]);
  sound.playMusic('ending');
  assert.equal(ending.starts, 1, 'asking again does not restart it');
  ending.finish();
  assert.equal(stage.paused, false, 'the stage loop carries on');
  near(stage.volume, .3 * 1.13, 'at the same level, while the ceremony screens stay open');
  stage.currentTime = 12;
  sound.playMusic('ending');
  assert.deepEqual([ending.starts, stage.paused], [1, false], 'the finished track is not started over');
  sound.playMusic('stage');
  assert.equal(stage.currentTime, 12, 'the loop already running keeps its place');
  near(stage.volume, .3 * 1.13, 'still the usual level once the screens are left');
  sound.playMusic('ending');
  assert.deepEqual([stage.paused, ending.paused, ending.currentTime], [true, false, 0], 'a new visit starts the ending again');
  sound.stopMusic();
  assert.deepEqual([stage.paused, ending.paused], [true, true]);
});

test('a start the browser refuses is tried again on the next tap or key', async () => {
  const { sound, document, policy, track } = soundHarness();
  policy.allowed = false;
  sound.playMusic('stage');
  await new Promise(resolve => setTimeout(resolve));
  const stage = track('stage');
  assert.equal(stage.paused, true);
  document.dispatchEvent(new Event('pointerdown'));
  await new Promise(resolve => setTimeout(resolve));
  assert.equal(stage.paused, true, 'still refused: keeps waiting');
  policy.allowed = true;
  document.dispatchEvent(new Event('keydown'));
  assert.equal(stage.paused, false, 'the key press starts the music');
  policy.allowed = false;
  sound.stopMusic(); sound.playMusic('stage');
  await new Promise(resolve => setTimeout(resolve));
  sound.stopMusic();
  policy.allowed = true;
  document.dispatchEvent(new Event('pointerup'));
  assert.equal(stage.paused, true, 'music switched off in the meantime stays off');
});

test('a tap cuts only the last tap sound: swing, hit and card sounds play on together', () => {
  const { sound, effect } = soundHarness();
  sound.setVolume(.3);
  sound.playSound('attack'); sound.playSound('hit1');
  const [swing] = effect('attack-swing-03.mp3'), [hit] = effect('wood-knock-01.mp3');
  assert.deepEqual([swing.paused, hit.paused], [false, false], 'the hit no longer cuts the swing');
  sound.playSound('cardComplete');
  sound.playSound('click');
  const [jingle] = effect('victory-jingle-01.mp3'), [click] = effect('click_003.ogg');
  assert.deepEqual([jingle.paused, swing.paused, click.paused], [false, false, false], 'a tap leaves the fight and card sounds alone');
  sound.playSound('success');
  assert.deepEqual([click.paused, effect('confirmation_002.ogg')[0].paused, jingle.paused], [true, false, false], 'a new tap sound cuts the old one only');
  sound.playSound('step');
  assert.equal(jingle.paused, false, 'a footstep cuts nothing');
  sound.stopSounds();
  assert.ok([swing, hit, jingle, ...effect('step-01.mp3')].every(audio => audio.paused), 'mute stops everything');
});

test('at most four layered sounds: the oldest gives way to a fifth', () => {
  const { sound, effect, clock } = soundHarness();
  sound.setVolume(.3);
  for (const name of ['attack', 'hit1', 'hit2', 'hit3', 'villainExit']) { clock.now += 10; sound.playSound(name); }
  assert.equal(effect('attack-swing-03.mp3')[0].paused, true, 'the first one stopped');
  assert.equal(effect('villain-exit-01.mp3')[0].paused, false);
  assert.equal(['wood-knock-01.mp3', 'metal-clank-01.mp3', 'hit-heavy-02.mp3', 'villain-exit-01.mp3'].filter(file => !effect(file)[0].paused).length, 4);
});

test('footsteps take turns, wander in pitch and duck under a spoken line', () => {
  const { sound, effect, rng, near } = soundHarness();
  sound.setVolume(.3);
  rng.next = 0; sound.playSound('step');
  rng.next = 1; sound.playSound('step');
  const [one] = effect('step-01.mp3'), [two] = effect('step-02.mp3');
  assert.deepEqual([one.paused, two.paused], [false, false], 'the second step does not cut the first');
  near(one.playbackRate, .94); near(two.playbackRate, 1.06);
  near(one.volume, .3 * sound.STEP_LEVEL, 'plain level');
  near(.3 * sound.STEP_LEVEL, .18, 'gain .18 at the default volume');
  const release = sound.duckMusic('voice');
  sound.playSound('step');
  near(one.volume, .3 * sound.STEP_LEVEL * .5, 'half under a line');
  release(); sound.setVolume(0); sound.setVolume(.3);
  const film = sound.duckMusic('film'); sound.playSound('step');
  near(two.volume, .3 * sound.STEP_LEVEL, 'a film does not halve them');
  film();
});

test('the effects level scales every effect and footstep and leaves music alone; each effect has its measured level', () => {
  const { sound, effect, track, near } = soundHarness();
  sound.setVolume(.3); sound.playMusic('stage');
  sound.playSound('hit1'); sound.playSound('villainExit'); sound.playSound('step');
  const [hit] = effect('wood-knock-01.mp3'), [exit] = effect('villain-exit-01.mp3'), [step] = effect('step-01.mp3');
  near(hit.volume, .3 * 1.65, 'default: the measured level'); near(exit.volume, .3 * 1.5); near(step.volume, .3 * sound.STEP_LEVEL);
  sound.setEffectVolume(.5);
  near(hit.volume, .3 * 1.65 * .5, 'a playing effect follows at once'); near(exit.volume, .3 * 1.5 * .5);
  sound.playSound('step'); sound.playSound('step');
  near(step.volume, .3 * sound.STEP_LEVEL * .5, 'footsteps too');
  near(track('stage').volume, .3 * 1.13, 'music keeps its level');
  sound.setEffectVolume(0);
  assert.ok([hit, exit, step].every(audio => audio.paused), 'zero stops the effects');
  sound.playSound('click');
  assert.equal(effect('click_003.ogg').length, 0, 'and plays none');
  assert.equal(track('stage').paused, false, 'music plays on');
  sound.setEffectVolume(1); sound.playSound('hit1');
  near(hit.volume, .3 * 1.65, 'back to the measured level');
  sound.setVolume(1); sound.playSound('hit3');
  near(effect('hit-heavy-02.mp3')[0].volume, 1, 'never above full volume');
});

test('soundLeft tells how long an effect still has to play', () => {
  const { sound, effect } = soundHarness();
  sound.setVolume(.3);
  assert.equal(sound.soundLeft('cardComplete'), 0, 'not playing');
  sound.playSound('cardComplete');
  const [jingle] = effect('victory-jingle-01.mp3');
  jingle.duration = 2.4; jingle.currentTime = .4; jingle.playbackRate = 1;
  assert.ok(Math.abs(sound.soundLeft('cardComplete') - 2000) < 1e-6);
  jingle.finish();
  assert.equal(sound.soundLeft('cardComplete'), 0, 'finished');
});

test('after the first tap the levels go on Web Audio gain nodes (iPad ignores element volume); before it, on the element', async () => {
  const { sound, document, tick, track, near, routed, effect } = soundHarness({ webAudio: true });
  const M = .3 * 1.13;
  sound.playMusic('stage');
  const stage = track('stage');
  near(stage.volume, M, 'no tap yet: the element carries the level');
  assert.equal(routed.size, 0);
  document.dispatchEvent(new Event('pointerdown'));
  await Promise.resolve();
  const gain = routed.get(stage);
  assert.ok(gain, 'the playing music moves onto a gain as soon as the context runs');
  assert.equal(stage.volume, 1, 'the element stays at full; the gain does the work');
  near(gain.gain.value, M, 'same level as before');
  const release = sound.duckMusic('voice'); tick(8);
  near(gain.gain.value, M * .78, 'ducked on the gain');
  release(); tick(8);
  near(gain.gain.value, M, 'back up on the gain');
  sound.setMusicScene(true); tick(8);
  near(gain.gain.value, M * .89, 'activity screens a little lower');
  sound.setVolume(.6); tick(8);
  near(gain.gain.value, .6 * 1.13 * .89, 'the volume slider moves the gain');
  sound.playSound('bump'); sound.playSound('bump');
  const [wrong] = effect('wrong-soft-01.mp3');
  near(routed.get(wrong).gain.value, .6, 'wrong cue: the default effect level, on its gain');
  assert.equal(effect('wrong-soft-01.mp3').length, 1, 'one player, routed once');
});
