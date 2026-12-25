// Rules that open the way in the core room, shared by the walking workshop (3D) and the picture bench (2D).
// Only these decide when a box moves; the screens just draw what they say.

/** The two boxes behind the door look the same; only pushing tells which one is heavy. */
export type HallLane = 'back' | 'front';
export const hallLanes: readonly HallLane[] = ['back', 'front'];
export const heavyLane: HallLane = 'front';
export const hallWeight = (lane: HallLane) => lane === heavyLane ? 'heavy' : 'light';

/** grow: seconds of holding to reach full force; friction: force a box needs before it moves; speed: share of the way to the pit per second at full extra force. */
export const hallRule = { grow: 2, friction: { light: .22, heavy: .62 }, speed: 1.75 } as const;

/** How far each box has gone toward its pit (0–1), and the lane that is open. Kept for this visit only, never saved. */
export type Hall = { back: number; front: number; cleared: HallLane | null };
export const closedHall = (): Hall => ({ back: 0, front: 0, cleared: null });

/** Push force (0–1) after holding the push button this many seconds: the longer the hold, the bigger the force. */
export const pushForce = (held: number) => Math.min(1, Math.max(0, held) / hallRule.grow);

/** How far a box moves in dt seconds while pushed with the force of `held`. Too little force does not move it at all. */
export function boxStep(lane: HallLane, held: number, dt: number): number {
  return Math.max(0, pushForce(held) - hallRule.friction[hallWeight(lane)]) * hallRule.speed * dt;
}

/** One moment of pushing: the box keeps what it moved, and reaching the pit opens its lane. One open lane is enough. */
export function pushHall(hall: Hall, lane: HallLane, held: number, dt: number): Hall {
  if (hall.cleared) return hall;
  const moved = Math.min(1, hall[lane] + boxStep(lane, held, dt));
  return { ...hall, [lane]: moved, cleared: moved >= 1 ? lane : null };
}

/** The door crate: a push only meets the stoppers. From this many blocked pushes on, the hint says where to look. */
export const doorHintAfter = 2;

/** Share of a held effort done `elapsed` ms after the press. A first frame stamped a little before the press (slow devices) counts as 0, not as a finished try. */
export const holdShare = (elapsed: number, duration: number) => Math.max(0, elapsed) / duration;

/** On coming back, the boxes count as passed only once a ramp was tried: a door that was only opened keeps both boxes in the way. */
export const hallPassed = (gate: boolean, runs: number) => gate && runs > 0;
