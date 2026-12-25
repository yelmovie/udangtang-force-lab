// 과학34 공통본 spot-read · 판 1 · 2026-12-25 · 원본 8번 f1a6c67 src/renderers/timeline-games.ts, 14번 121fd07 src/experiences.js
// 그림에서 달라진 곳을 눌러야 이름이 나온다. 못 찾은 곳은 이름도 자리도 먼저 알려 주지 않는다.

/** 누른 곳에서 가장 가까운 자리. x, y는 그림 폭과 높이에 대한 비율(0~1), r은 폭에 대한 비율. 손가락이 pad px만큼 빗나가도 맞은 것으로 본다. */
export function spotAt(spots, x, y, width, height, pad = 16) {
  let best = null, near = Infinity;
  for (const spot of spots) {
    const away = Math.hypot((x - spot.x) * width, (y - spot.y) * height);
    if (away <= spot.r * width + pad && away < near) { near = away; best = spot; }
  }
  return best;
}
export function createSpotReader(spots, need = spots.length) {
  const found = new Set();
  return {
    /** state는 'hit' 새로 찾음, 'again' 이미 찾음, 'miss' 아님. done이면 필요한 만큼 찾았다. */
    press(x, y, width, height, pad) {
      const spot = spotAt(spots, x, y, width, height, pad), state = !spot ? 'miss' : found.has(spot.id) ? 'again' : 'hit';
      if (spot) found.add(spot.id);
      return { state, spot, done: found.size >= need };
    },
    /** 찾은 자리만. 이름은 여기에 있는 것만 화면에 쓴다. */
    found: () => spots.filter(spot => found.has(spot.id))
  };
}
