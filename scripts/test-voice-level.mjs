import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

// npcDialogueVoice.ts plays the -lv copy (same loudness as the other lines) for every clip its `leveled` pattern names.
test('every clip the leveled pattern names has its -lv copy, and only those', () => {
  const source = fs.readFileSync(new URL('../src/npcDialogueVoice.ts', import.meta.url), 'utf8');
  const leveled = new RegExp(source.match(/const leveled = \/(.+)\/;/)[1]);
  const dir = new URL('../public/assets/audio/npc-dialogue/', import.meta.url);
  const clips = fs.readdirSync(dir).filter(name => name.endsWith('.mp3') && !name.startsWith('._')).map(name => name.slice(0, -4));
  const originals = clips.filter(name => !name.endsWith('-lv'));
  const named = originals.filter(name => leveled.test(`npc-dialogue/${name}`));
  assert.equal(named.length, 14, 'guide talks and client requests and thanks');
  assert.deepEqual(clips.filter(name => name.endsWith('-lv')).sort(), named.map(name => `${name}-lv`).sort());
  assert.ok(!leveled.test('npc-dialogue/cargo-mission') && !leveled.test('villain/cargo-1') && !leveled.test('npc-welcome-el'));
});
