import { forceNames } from './rescueModel';

export type ForceLevel = 1 | 2 | 3;
export type OrderResult = 'hit' | 'over' | 'short';
export type CargoOrder = { parts: 1 | 3 | 5; target: readonly [number, number] };
export const cargoLoads = [1, 3, 5] as const;

// Qualitative model in rail cells; drag speed and length never change it.
// The medium step is the level 1 "same push": 1, 3 and 5 parts stop at 66, 44 and 22 cells,
// evenly spaced so heavier crates visibly fall short. Each heavier crate needs exactly one
// step more to stop at the same bakery door (44 cells).
const distanceTable: Record<ForceLevel, Record<1 | 3 | 5, number>> = {
  1: { 1: 44, 3: 26, 5: 12 },
  2: { 1: 66, 3: 44, 5: 22 },
  3: { 1: 84, 3: 64, 5: 44 },
};
export const cargoForceNames = forceNames;

/** Bakery oven-repair orders: same yellow zone, heavier crates each time. The nearest miss
 * (22 or 64 cells) stops clearly off the strip. */
export const cargoOrders: readonly CargoOrder[] = [
  { parts: 1, target: [40, 48] },
  { parts: 3, target: [40, 48] },
  { parts: 5, target: [40, 48] },
];

export function cargoActionCompared(runs: readonly { parts: number; action: string }[], action: 'push' | 'pull'): boolean {
  return cargoLoads.every(parts => runs.some(run => run.parts === parts && run.action === action));
}

export function cargoExplorationReady(runs: readonly { parts: number; action: string }[]): boolean {
  return cargoActionCompared(runs, 'push') && cargoActionCompared(runs, 'pull');
}

/** Hands-on: compare all three loads in one action and repeat one of them with the other action. */
export function cargoManualEvidence(runs: readonly { parts: number; action: string }[]) {
  const comparison = (['push', 'pull'] as const).find(action => cargoActionCompared(runs, action));
  const sameLoad = cargoLoads.some(parts => runs.some(run => run.parts === parts && run.action === 'push')
    && runs.some(run => run.parts === parts && run.action === 'pull'));
  return { comparison, sameLoad, ready: comparison !== undefined && sameLoad };
}

export function cargoDistance(parts: number, force: ForceLevel = 2): number {
  const row = distanceTable[force];
  return row[parts as 1 | 3 | 5] ?? row[5];
}

export function orderResult(order: CargoOrder, distance: number): OrderResult {
  return distance < order.target[0] ? 'short' : distance > order.target[1] ? 'over' : 'hit';
}

export function orderSolution(order: CargoOrder): ForceLevel | null {
  return ([1, 2, 3] as const).find(force => orderResult(order, cargoDistance(order.parts, force)) === 'hit') ?? null;
}

/** Saved orders are the delivering force steps in delivery order. Each order has its own step (1·2·3),
 * so the steps also say which orders are done. Keep the valid prefix: known steps, each once. */
export function retainCargoOrders(value: unknown): number[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const solutions: unknown[] = cargoOrders.map(orderSolution);
  const kept: number[] = [];
  for (const force of value) {
    if (!solutions.includes(force) || kept.includes(force)) break;
    kept.push(force);
  }
  return kept;
}

export const orderDelivered = (orders: readonly number[], order: CargoOrder) => orders.includes(orderSolution(order) ?? 0);

/** One visit's delivery sequence: any order but light→heavy, so raising the force one step per order is not the answer. */
export function cargoOrderSequence(random: () => number = Math.random): CargoOrder[] {
  const list = [...cargoOrders];
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  if (list.every((order, i) => order === cargoOrders[i])) list.push(list.shift()!);
  return list;
}

/** After a miss the student first says which way the crate must change: a short stop must go further, an overshoot less far. */
export const orderTurn = (result: Exclude<OrderResult, 'hit'>): 'more' | 'less' => result === 'short' ? 'more' : 'less';

export function ordersComplete(orders: readonly number[] | undefined): boolean {
  return !!orders && orders.length >= cargoOrders.length;
}

/** Point the student at the direction of adjustment while they choose the next force. */
export function orderHint(result: Exclude<OrderResult, 'hit'>): string {
  return result === 'over'
    ? '노란 칸을 지나쳤어요. 힘을 줄여 볼까요?'
    : '노란 칸에 못 미쳤어요. 힘을 키워 볼까요?';
}
