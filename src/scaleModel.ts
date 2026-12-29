import { scaleParts } from './data';
import type { LevelRecord, ScaleRun } from './state';

// Two individual measurements establish a comparison, not an arithmetic target.
export const comparisonParts = ['orange', 'blue'] as const;
export function scaleComparison(runs: ScaleRun[]): ScaleRun[] {
  return comparisonParts.flatMap(id => {
    const run = [...runs].reverse().find(r => r.zeroed && r.parts.length === 1 && r.parts[0] === id && r.reading === scaleParts.find(p => p.id === id)!.weight);
    return run ? [run] : [];
  });
}
export function scaleActivityMeasurements(runs: ScaleRun[]): ScaleRun[] {
  return scaleParts.flatMap(part => {
    const run = [...runs].reverse().find(run => run.zeroed && run.parts.length === 1 && run.parts[0] === part.id && run.reading === part.weight);
    return run ? [run] : [];
  });
}
export function scaleExplorationReady(state: {zeroed: boolean; runs: ScaleRun[]}): boolean {
  return canCompleteScale(state);
}
export function canCompleteScale(state: { zeroed: boolean; runs: ScaleRun[] }): boolean {
  return state.zeroed && scaleComparison(state.runs).length === 2;
}
/** The student's conclusion from two record cards: right only when the picked card has the larger number.
 * The sentence is built from the two numbers, so any pair of cards works. */
export type ScaleCard = { name: string; reading: number };
const subject = (name: string) => name + ((name.charCodeAt(name.length - 1) - 0xac00) % 28 ? '이' : '가');
export function scaleConclusion(a: ScaleCard, b: ScaleCard, heavier: 0 | 1): { correct: boolean; text: string } {
  const [heavy, light] = a.reading >= b.reading ? [a, b] : [b, a];
  const correct = a.reading !== b.reading && (heavier === 0 ? a : b) === heavy;
  return { correct, text: correct ? `${subject(heavy.name)} ${light.name}보다 ${heavy.reading - light.reading} g 더 무거워요.` : '' };
}
export function recordScaleRun(runs: ScaleRun[], run: ScaleRun): ScaleRun[] {
  const key = (r: ScaleRun) => `${r.zeroed}:${[...r.parts].sort().join(',')}`;
  const next = [...runs.filter(r => key(r) !== key(run)), run];
  const required = scaleActivityMeasurements(next);
  return [...required, ...next.filter(r => !required.includes(r)).slice(-(20 - required.length))];
}

// Level 2 request "가짜 부품 가려내기": identical-looking parts, one weighs a little different.
// Only the scale numbers reveal it; the empty scale adds 15 g until it is zeroed (same rule as level 1).
export const emptyScaleReading = 15;
export type FakeRound = { count: number; real: number; fake: number };
export const fakeRounds: readonly FakeRound[] = [
  { count: 4, real: 50, fake: 47 },
  { count: 5, real: 40, fake: 42 },
];
export const fakeLabels = ['가', '나', '다', '라', '마'] as const;
export type FakePick = 'found' | 'real' | 'unmeasured';
export type FakeMeasurement = { reading: number; zeroed: boolean };

/** Same seed and round always hide the fake in the same slot; positions differ between rounds. */
export function fakeSlot(round: number, seed: number): number {
  let x = (Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(round + 1, 0x85ebca6b)) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 13)) >>> 0) % fakeRounds[round].count;
}
export function fakeLayout(round: number, seed: number): number[] {
  const { count, real, fake } = fakeRounds[round], slot = fakeSlot(round, seed);
  return Array.from({ length: count }, (_, i) => i === slot ? fake : real);
}
export function fakeReading(round: number, seed: number, slot: number, zeroed: boolean): number {
  return fakeLayout(round, seed)[slot] + (zeroed ? 0 : emptyScaleReading);
}
/** Compare the student's measurement with the published reference, using a zeroed scale. */
export function judgeFakePick(round: number, measurement?: FakeMeasurement): FakePick {
  if (!measurement?.zeroed) return 'unmeasured';
  return measurement.reading === fakeRounds[round].real ? 'real' : 'found';
}
export function nextFakeRound(record?: LevelRecord): number {
  const index = fakeRounds.findIndex((_, i) => !record?.cleared.includes(i));
  return index < 0 ? fakeRounds.length : index;
}
export function fakeRequestComplete(record?: LevelRecord): boolean {
  return !!record && fakeRounds.every((_, i) => record.cleared.includes(i));
}
/** Every judged pick counts as an attempt; an unmeasured pick is not judged. */
export function recordFakePick(record: LevelRecord, round: number, result: FakePick): LevelRecord {
  if (result === 'unmeasured') return record;
  const cleared = result === 'found' ? [...new Set([...record.cleared, round])].sort((a, b) => a - b) : record.cleared;
  return { cleared, attempts: Math.min(999, record.attempts + 1) };
}
/** First miss says where to look; later misses say what to compare. Never a penalty. */
export function fakeHint(misses: number, zeroed: boolean): string {
  const hint = misses < 2
    ? '저울 화면의 숫자를 진짜 부품의 기준 무게와 비교해요.'
    : '진짜 부품은 기준과 같은 숫자가 나와요. 기준과 다른 숫자를 찾아봐요.';
  return zeroed ? hint : `${hint} 빈 저울을 0으로 맞추면 부품 무게만 보여요.`;
}
export function fakeDiscoveryText(round: number, picked: number, zeroed: boolean): string {
  const r = fakeRounds[round], name = `${fakeLabels[picked]} 부품`;
  return zeroed ? `진짜는 ${r.real} g, ${name}만 ${r.fake} g이었어요.`
    : `0을 맞추기 전에는 진짜가 ${r.real + emptyScaleReading} g, ${name}이 ${r.fake + emptyScaleReading} g으로 표시돼요. 빈 저울의 ${emptyScaleReading} g을 빼면 실제 값은 각각 ${r.real} g, ${r.fake} g이에요. 빈 저울을 0으로 맞춰 다시 확인해 봐요.`;
}
export function fakeSummary(record: LevelRecord): string {
  return `보급소 의뢰에서는 겉모습이 똑같은 부품 ${fakeRounds.map(r => r.count).join('개, ')}개 중 무게가 조금 다른 가짜를 저울 숫자로 가려냈어요(판정 ${record.attempts}번).`;
}

// Optional inquiry "용수철저울 바르게 읽기": zero screw → hang one object → wait for the swing → read at eye level.
// The scale is read in whole grams; marks grow downward, so an eye above the pointer reads a larger number.
export type EyeLevel = 'above' | 'level' | 'below';
export type SpringRead = { object: string; eye: EyeLevel; value: number; zeroed: boolean; offset?: number };
export const springObjects = ['orange', 'blue'] as const;
export const springEyeLabels: Record<EyeLevel, string> = { above: '위에서', level: '정면에서', below: '아래에서' };
export const springParallax: Record<EyeLevel, number> = { above: 5, level: 0, below: -5 };
export const springScrewStep = 5;
/** Empty scale before the zero screw is turned: the pointer rests two steps below 0. */
export const springStartOffset = 10;
export function turnSpringScrew(offset: number, direction: -1 | 1): number {
  return Math.max(-10, Math.min(15, offset + direction * springScrewStep));
}
export function springReading(object: string, eye: EyeLevel, offset: number): number {
  const weight = scaleParts.find(p => p.id === object)?.weight ?? 0;
  return Math.max(0, weight + offset + springParallax[eye]);
}
export function recordSpringRead(reads: SpringRead[], read: SpringRead): SpringRead[] {
  const key = (r: SpringRead) => `${r.object}:${r.eye}:${r.zeroed}:${r.offset ?? 'legacy'}`;
  return [...reads.filter(r => key(r) !== key(read)), read].slice(-12);
}
/** The inquiry is done once one object has been read at eye level on a zeroed scale. */
export function springDone(reads: readonly SpringRead[] | undefined): boolean {
  return !!reads?.some(r => r.eye === 'level' && r.zeroed);
}
/** Unlike the optional inquiry, the mission's final check requires all three views of the zeroed apple. */
export function springCheckRemaining(reads: readonly SpringRead[] | undefined): EyeLevel[] {
  return (['above', 'level', 'below'] as const).filter(eye => !reads?.some(r => r.object === 'orange' && r.zeroed && r.eye === eye));
}
/** A recorded view is enough to resume, even when a reload has cleared the session's prediction. */
export function springCheckAction(reads: readonly SpringRead[] | undefined, guess: EyeLevel | null, pending: EyeLevel | null, locked: boolean) {
  const left = springCheckRemaining(reads);
  if (!left.length) return { kind: 'finish' } as const;
  if (!guess && left.length === 3) return { kind: 'guess' } as const;
  if (pending && left.includes(pending)) return { kind: locked ? 'retry' : 'answer', eye: pending } as const;
  return { kind: 'next', eye: left[0] } as const;
}
/** A reading from above or below is kept as a comparison, never marked wrong. */
export function springHint(reads: readonly SpringRead[], read: SpringRead): string {
  const level = reads.find(r => r.object === read.object && r.eye === 'level' && r.zeroed === read.zeroed && r.offset === read.offset);
  if (read.eye !== 'level') return level ? `${springEyeLabels[read.eye]} ${read.value} g, 정면에서 ${level.value} g. 눈높이가 다르면 숫자가 달라 보여요.` : `${springEyeLabels[read.eye]} 읽으니 ${read.value} g이에요. 정면에서 다시 읽어 볼까?`;
  const other = reads.find(r => r.object === read.object && r.eye !== 'level' && r.zeroed === read.zeroed && r.offset === read.offset);
  if (!read.zeroed) return `정면에서 ${read.value} g. 영점이 맞지 않아 실제 무게와 다른 값이에요. 물체를 내린 뒤 영점 나사를 돌려요.`;
  return other ? `정면에서 ${read.value} g. ${springEyeLabels[other.eye]} 읽은 ${other.value} g과 달라요. 눈금은 정면에서 읽어야 해요.` : `정면에서 ${read.value} g이에요. 위나 아래에서도 읽어 비교해 봐요.`;
}
export function springSummary(reads: readonly SpringRead[] | undefined): string {
  if (!springDone(reads)) return '';
  const compared = reads!.some(r => r.eye !== 'level' && reads!.some(other => other.object === r.object && other.eye === 'level' && other.zeroed === r.zeroed && other.offset === r.offset && other.value !== r.value));
  return `용수철저울은 영점 나사를 맞추고 흔들림이 멈춘 뒤 정면에서 눈금을 읽었어요.${compared ? ' 위나 아래에서 읽은 숫자는 정면과 달랐어요.' : ''}`;
}
export function retainSpringReads(value: unknown): SpringRead[] {
  if (!Array.isArray(value)) return [];
  const objects: readonly string[] = springObjects;
  return value.filter((r): r is SpringRead => !!r && typeof r === 'object' && objects.includes((r as SpringRead).object) && (r as SpringRead).eye in springParallax &&
    Number.isInteger((r as SpringRead).value) && (r as SpringRead).value >= 0 && (r as SpringRead).value <= 200 && typeof (r as SpringRead).zeroed === 'boolean' && ((r as SpringRead).offset === undefined || (Number.isInteger((r as SpringRead).offset) && (r as SpringRead).offset! >= -10 && (r as SpringRead).offset! <= 15))).slice(-12);
}
