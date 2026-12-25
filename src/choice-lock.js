// 과학34 공통본 choice-lock · 판 1 · 2026-12-25 · 원본 11번 b075aba src/choice-lock.js
// 틀리면 보기가 잠기고, 정해진 것을 다시 봐야 열린다. 저장하지 않고 틀린 횟수로 세지도 않는다. 관찰은 늘 할 수 있어서 막히지 않는다.

/** rule = { pick: 보기 이름들, look: 관찰 이름들, all: 다시 볼 열쇠 모두 } 또는 { pick, look, distinct: 서로 다른 관찰 수 }. 기본은 한 번 다시 보기. */
export function createChoiceLock({ pick, look, all = null, distinct = 1 }) {
  let locked = false;
  const seen = new Set();
  const todo = () => locked && all ? all.filter(key => !seen.has(key)) : [];
  const left = () => !locked ? 0 : all ? todo().length : Math.max(0, distinct - seen.size);
  return {
    get locked() { return locked; },
    left,
    /** 아직 다시 보지 않은 열쇠. 여기에 빛을 비춘다(distinct 규칙이면 빈 배열이니 look 전체를 비춘다). */
    todo,
    /** 'lock' 방금 잠김, 'block' 잠겨서 받지 않음, 'look' 봤지만 더 볼 것이 있음, 'open' 방금 열림, 'pass' 상관없음 */
    press(action, { missed = false, key = action } = {}) {
      if (look.includes(action)) {
        if (!locked) return 'pass';
        seen.add(key);
        if (left()) return 'look';
        locked = false;
        return 'open';
      }
      if (!pick.includes(action)) return 'pass';
      if (locked) return 'block';
      if (!missed) return 'pass';
      locked = true; seen.clear();
      return 'lock';
    }
  };
}
/** 보기를 마구 누르는 중인지 본다. times는 앞서 누른 때(ms). 참이면 고른 것으로 치지 않고 천천히 하자고 말한다. */
export const rushed = (times, now, { taps = 4, ms = 1600 } = {}) => times.filter(t => now - t < ms).length >= taps - 1;
