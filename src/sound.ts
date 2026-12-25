/** Map villain moments: swing on the press, hits on the impact frame, then the roll-away exit. */
export type MapSound = 'attack' | 'hit1' | 'hit2' | 'hit3' | 'villainExit' | 'villainAppear' | 'hurt' | 'cardWhoosh' | 'cardReveal' | 'cardEpic' | 'cardSlot' | 'cardComplete'
  | 'jump' | 'labOpen' | 'labSparkle' | 'step';
type SoundName = 'click' | 'bump' | 'success' | MapSound;
/** Interface sounds: a new one cuts only the previous interface sound. Fight, card and lab-opening sounds overlap
 * (at most four at once) and are never cut by a tap; footsteps run on their own two players. */
const uiSounds: ReadonlySet<SoundName> = new Set(['click', 'bump', 'success']);
const MAX_LAYERED = 4;
export type MusicName = 'stage' | 'ending';
/** Why the music is turned down: a spoken line, or a story film that carries its own voices. */
export type DuckReason = 'voice' | 'film';
const files: Record<SoundName, string> = {
  // Wrong answer: a soft descending "wah-wah" made in code (2026-12-06), not a chime that could pass for the correct cue.
  click: 'click_003.ogg', bump: 'sfx/wrong-soft-01.mp3', success: 'confirmation_002.ogg',
  attack: 'sfx/attack-swing-03.mp3', hit1: 'sfx/wood-knock-01.mp3', hit2: 'sfx/metal-clank-01.mp3', hit3: 'sfx/hit-heavy-02.mp3',
  villainExit: 'sfx/villain-exit-01.mp3', villainAppear: 'sfx/villain-appear-01.mp3', hurt: 'sfx/hurt-bump-03.mp3',
  // Achievement card: fly in, reveal (the two rarest use the longer jingle), land in the slot, full set.
  cardWhoosh: 'sfx/wind-whoosh-03.mp3', cardReveal: 'sfx/reward-01.mp3', cardEpic: 'sfx/reward-03.mp3', cardSlot: 'sfx/pickup-01.mp3', cardComplete: 'sfx/victory-jingle-01.mp3',
  // Rescue walk hop; a newly opened lab: the latch clicks, then a short sparkle 0.12 s later.
  jump: 'sfx/wind-whoosh-03.mp3', labOpen: 'sfx/open-02.mp3', labSparkle: 'sfx/twinkle-02.mp3',
  step: 'sfx/step-01.mp3', // played through stepPlayers (step-01 and step-02 in turn)
};
/** Per-sound loudness under the effects volume, from earshot (2026-12-05): each file is brought to about −21.5 LUFS at the
 * default volume (.3), between the music and the lines; the villain's entrance and exit and the hop sit 1.5 LU lower. */
const levels: Partial<Record<SoundName, number>> = {
  bump: 1, success: .9, attack: 2.45, hit1: 1.65, hit2: 2.5, hit3: 3.6, hurt: 1.85, villainExit: 1.5, villainAppear: 1.6,
  cardWhoosh: 2.1, cardReveal: 1.6, cardEpic: 1.6, cardSlot: 1.9, cardComplete: 1.65, jump: 1.75, labOpen: 1.5, labSparkle: 1.9,
};
// iPad Safari ignores HTMLMediaElement.volume. After the first tap, same-origin effects, music and lines run through one
// shared AudioContext with a GainNode each, and their level goes on the gain (smoothed ~15 ms, so the 0.24 s fades still glide).
// Without Web Audio, before the first tap, or for media from another origin, el.volume carries the level as before.
type AudioCtor = typeof AudioContext;
let audioContext: AudioContext | null = null;
const gains = new WeakMap<HTMLMediaElement, { source: MediaElementAudioSourceNode; gain: GainNode }>();
function wakeAudio() {
  const scope = globalThis as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor; navigator?: { audioSession?: { type: string } } };
  const Make = scope.AudioContext ?? scope.webkitAudioContext;
  if (!Make) return;
  try {
    if (!audioContext) {
      audioContext = new Make();
      // iOS: play like media (through the silent switch), as the plain elements did.
      if (scope.navigator?.audioSession) scope.navigator.audioSession.type = 'playback';
    }
    // Music already playing moves onto its gain as soon as the context runs (effects and lines do on their next play).
    if (audioContext.state === 'running') moveMusicToGain();
    else void audioContext.resume().then(moveMusicToGain, () => { /* tried again on the next tap */ });
  } catch { audioContext = null; }
}
function moveMusicToGain() {
  const playing = current && tracks.get(current);
  if (playing && !gains.has(playing)) levelMusic();
}
function gainFor(el: HTMLMediaElement) {
  const known = gains.get(el);
  if (known) return known.gain;
  if (!audioContext || audioContext.state !== 'running') return undefined;
  const src = el.currentSrc || el.src;
  if (!src || new URL(src, location.href).origin !== location.origin) return undefined;
  try {
    const gain = audioContext.createGain();
    const source = audioContext.createMediaElementSource(el);
    source.connect(gain).connect(audioContext.destination);
    gains.set(el, { source, gain });
    return gain;
  } catch { return undefined; }
}
/** Sets an element's loudness (0–1): on its gain node when it has one, else on el.volume. */
export function setMediaLevel(el: HTMLMediaElement, value: number) {
  const fresh = !gains.has(el), gain = gainFor(el);
  if (!gain) { el.volume = value; return; }
  el.volume = 1;
  if (fresh) gain.gain.value = value;
  else gain.gain.setTargetAtTime(value, gain.context.currentTime, .015);
}
const mediaLevel = (el: HTMLMediaElement) => gains.get(el)?.gain.gain.value ?? el.volume;
/** A player that is thrown away lets go of its nodes. */
export function releaseMedia(el: HTMLMediaElement) {
  const nodes = gains.get(el);
  if (!nodes) return;
  nodes.source.disconnect(); nodes.gain.disconnect(); gains.delete(el);
}
const level = (name: SoundName) => Math.min(1, volume * effectLevel * (levels[name] ?? 1));
const musicFiles: Record<MusicName, string> = { stage: 'bgm-stage.mp3', ending: 'bgm-ending.mp3' };
const players = new Map<SoundName, HTMLAudioElement>();
const startedAt = new Map<SoundName, number>();
/** Footsteps: two files in turn, each on its own player so one step never cuts the last. Gain .18 at the default
 * volume (.3), half that while a line is speaking; pitch wanders up to ±6 %. */
const stepFiles = ['sfx/step-01.mp3', 'sfx/step-02.mp3'];
const stepPlayers: HTMLAudioElement[] = [];
let stepTurn = 0;
export const STEP_LEVEL = .6;
const tracks = new Map<MusicName, HTMLAudioElement>();
let volume = 0.3;
/** The settings' effects level (0–1, default 1) on every effect and footstep; music and voices do not follow it. */
let effectLevel = 1;
/** The track the app asked for, and the one really running: the ending plays once, then the stage loop carries on. */
let wanted: MusicName | null = null, current: MusicName | null = null;
// Every holder that turns the music down keeps its own token, so it comes back only when all of them have let go.
// Mix standard (2026-12-05, earshot): lines play at volume × 1.9 and the music files are about 2 LU quieter than the lines,
// so music × 1.13 sits 6.5 LU under the lines, × .78 under a spoken line 8.7 LU, and a story film stops it.
const MUSIC_LEVEL = 1.13;
const duckLevels: Record<DuckReason, number> = { voice: .78, film: 0 };
const musicDucks = new Map<symbol, DuckReason>();
/** Mission, reading and result screens keep the music 1 LU lower than the map (still 6–10 LU under the lines). */
let sceneLevel = 1;
const musicVolume = () => Math.min(1, volume * MUSIC_LEVEL * sceneLevel * Math.min(1, ...[...musicDucks.values()].map(reason => duckLevels[reason])));
let fade: ReturnType<typeof setInterval> | undefined;
const FADE_STEPS = 8;
/** Brings every track to the level it should have now. glide: take about 0.24 s instead of jumping.
 * At level 0 (a story film, or no volume) the music pauses after the fade and later carries on from there. */
function levelMusic(glide = false) {
  clearInterval(fade);
  const target = musicVolume();
  startMusic(glide ? 0 : target);
  const playing = current && tracks.get(current);
  const from = playing ? mediaLevel(playing) : target;
  const settle = () => { tracks.forEach(audio => { setMediaLevel(audio, target); if (target === 0) audio.pause(); }); };
  if (!glide || from === target) { settle(); return; }
  let step = 0;
  fade = setInterval(() => {
    step += 1;
    if (step >= FADE_STEPS) { clearInterval(fade); settle(); return; }
    tracks.forEach(audio => { setMediaLevel(audio, from + (target - from) * step / FADE_STEPS); });
  }, 30);
}
/** The map (and title) or a mission/reading/result screen. */
export function setMusicScene(activity: boolean) {
  const next = activity ? .89 : 1;
  if (next === sceneLevel) return;
  sceneLevel = next;
  levelMusic(true);
}
export function setVolume(value: number) {
  const next = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0.3;
  if (next === volume) return;
  volume = next;
  players.forEach((audio, name) => { setMediaLevel(audio, level(name)); });
  levelMusic();
  if (volume === 0) stopSounds();
}
export function setEffectVolume(value: number) {
  const next = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
  if (next === effectLevel) return;
  effectLevel = next;
  players.forEach((audio, name) => { setMediaLevel(audio, level(name)); });
  if (effectLevel === 0) stopSounds();
}
const halt = (audio: HTMLAudioElement | undefined) => { if (audio) { audio.pause(); audio.currentTime = 0; } };
const sounding = (audio: HTMLAudioElement | undefined) => !!audio && !audio.paused && !audio.ended;
/** Mute, a hidden tab or the finale: every effect and footstep stops. */
export function stopSounds() { players.forEach(halt); stepPlayers.forEach(halt); }
/** Milliseconds left of an effect that is playing now (0 when it is not). */
export function soundLeft(name: SoundName) {
  const audio = players.get(name);
  if (!sounding(audio)) return 0;
  const { duration, currentTime, playbackRate } = audio!;
  return Number.isFinite(duration) ? Math.max(0, (duration - currentTime) / (playbackRate || 1) * 1000) : 2500;
}
const voiceSpeaking = () => [...musicDucks.values()].includes('voice');
/** A story film is playing with its sound on: character lines wait it out (they are skipped). */
export const filmPlaying = () => [...musicDucks.values()].includes('film');
function playStep() {
  const turn = stepTurn++ % stepFiles.length;
  const audio = stepPlayers[turn] ??= new Audio(`${import.meta.env.BASE_URL}assets/audio/${stepFiles[turn]}`);
  (audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = false;
  audio.playbackRate = .94 + Math.random() * .12;
  setMediaLevel(audio, Math.min(1, volume * effectLevel * STEP_LEVEL * (voiceSpeaking() ? .5 : 1)));
  audio.currentTime = 0;
  void audio.play().catch(() => { /* Silent mode or browser audio policy must not block play. */ });
}
/** rate raises the pitch with it (a semitone is 2 ** (1/12)); callers that leave it out play at normal speed. */
export function playSound(name: SoundName, rate = 1) {
  if (volume === 0 || effectLevel === 0 || document.hidden) return;
  if (name === 'step') { playStep(); return; }
  if (uiSounds.has(name)) uiSounds.forEach(other => halt(players.get(other)));
  else {
    // Layered sounds overlap; past four at once, the oldest one gives way.
    const layered = [...players].filter(([other, audio]) => other !== name && !uiSounds.has(other) && sounding(audio));
    if (layered.length >= MAX_LAYERED) {
      const [oldest] = layered.sort(([a], [b]) => (startedAt.get(a) ?? 0) - (startedAt.get(b) ?? 0))[0];
      halt(players.get(oldest));
    }
  }
  let audio = players.get(name);
  if (!audio) { audio = new Audio(`${import.meta.env.BASE_URL}assets/audio/${files[name]}`); players.set(name, audio); }
  setMediaLevel(audio, level(name));
  audio.preservesPitch = false;
  audio.playbackRate = rate;
  audio.currentTime = 0;
  startedAt.set(name, performance.now());
  void audio.play().catch(() => { /* Silent mode or browser audio policy must not block play. */ });
}
// Browsers refuse audio until the page has been tapped or a key pressed, so a refused start tries again on the next one.
const inputs = ['pointerdown', 'pointerup', 'keydown'] as const;
let waitingForInput = false;
function retryOnInput() {
  if (waitingForInput) return;
  waitingForInput = true;
  const retry = () => {
    waitingForInput = false;
    inputs.forEach(type => document.removeEventListener(type, retry, true));
    if (wanted) playMusic(wanted);
  };
  inputs.forEach(type => document.addEventListener(type, retry, true));
}
/** Plays the current track unless the music is at level 0; a new player starts at `initial` (0 when it will fade in). */
function startMusic(initial = musicVolume()) {
  if (!current || musicVolume() === 0) return;
  let audio = tracks.get(current);
  if (!audio) {
    audio = new Audio(`${import.meta.env.BASE_URL}assets/audio/${musicFiles[current]}`);
    audio.loop = current === 'stage';
    setMediaLevel(audio, initial);
    // The ceremony track plays once; the stage loop takes over so the screen never falls silent.
    if (current === 'ending') audio.addEventListener('ended', () => { if (wanted === 'ending' && current === 'ending') { current = 'stage'; levelMusic(); startMusic(); } });
    tracks.set(current, audio);
  }
  if (audio.paused && !audio.ended && !document.hidden) void audio.play().catch(retryOnInput);
}
/** Starts one background track (the stage track loops); asking again for the track already playing changes nothing. */
export function playMusic(name: MusicName) {
  if (wanted !== name) {
    wanted = name;
    if (current !== name) { tracks.forEach(audio => { audio.pause(); audio.currentTime = 0; }); current = name; }
    levelMusic();
  }
  startMusic();
}
export function stopMusic() { wanted = null; current = null; tracks.forEach(audio => { audio.pause(); audio.currentTime = 0; }); }
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { stopSounds(); tracks.forEach(audio => audio.pause()); }
    else { if (audioContext) wakeAudio(); if (wanted) playMusic(wanted); }
  });
  // Web Audio may only start from a tap or key; listening on capture runs before the handler that plays the sound.
  for (const type of inputs) document.addEventListener(type, wakeAudio, true);
}

/** Turns the music down under a spoken line, or stops it under a story film. The returned function lets go again. */
export function duckMusic(reason: DuckReason = 'voice') {
  const token = Symbol(reason);
  musicDucks.set(token, reason);
  levelMusic(true);
  return () => { if (musicDucks.delete(token)) levelMusic(true); };
}
