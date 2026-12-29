import { firstPendingQuestion, learningTask, learningRecordComplete, learningSummary, type LearningRecord, type LearningQuestion, type LearningTask } from './learningModel';
import type { SaveData } from './state';
import { balanceObjects, stages, type StageId } from './data';

import { escapeHtml as escape } from './escapeHtml';
import { shownItems, wrapTabAtEnds } from './focusTrap';

/** The balance-stage parts (base, beam, pans) rebuilt small: a record tilts, a question waits level with a "?". */
const balancePair = (pair: [string, string], tilt?: 'left' | 'right' | 'level') => {
  const objects = pair.map(id => balanceObjects.find(item => item.id === id));
  if (objects.some(o => !o)) return '';
  const [left, right] = objects.map(o => escape(o!.label));
  const state = tilt === 'left' ? '왼쪽이 내려갔어요' : tilt === 'right' ? '오른쪽이 내려갔어요' : tilt === 'level' ? '수평이에요' : '어떻게 될까요?';
  return `<div class="learning-balance" data-tilt="${tilt ?? 'ask'}" role="img" aria-label="수평대: 왼쪽 ${left}, 오른쪽 ${right}. ${state}">
    <img class="lb-base" src="/assets/game/balance-base.webp" alt=""><span class="lb-arm"><i class="lb-beam"></i>
    ${objects.map((o, i) => `<span class="lb-side lb-${i ? 'right' : 'left'}"><img src="${o!.image}" alt=""></span>`).join('')}</span>
    ${tilt ? '' : '<b class="lb-ask" aria-hidden="true">?</b>'}
    <span class="lb-names"><span><small>왼쪽</small>${left}</span><span><small>오른쪽</small>${right}</span></span></div>`;
};

/** Diagrams for the three tools use the same scale and palette, without suggesting an answer. */
const tools: Record<string, string> = {
  scale: '<rect x="15" y="11" width="66" height="10" rx="4" fill="#d3e6e6"/><path d="M25 22h46l10 31q1 8-6 8H21q-7 0-6-8Z" fill="#61b8ac"/><rect x="24" y="32" width="32" height="19" rx="4" fill="#fff9dc"/><path d="M38 37h6v9h-6z" fill="none"/><circle cx="67" cy="42" r="5" fill="#ffcd58"/>',
  rope: '<path d="M20 48h66v11H20z" fill="#ffcf5e"/><path d="M54 48v6m9-6v4m9-4v6m9-6v4M86 46v16"/><path d="M10 34a23 23 0 0 1 46 0v6q0 7-7 7v11H19q-9 0-9-9Z" fill="#61b8ac"/><circle cx="33" cy="34" r="14" fill="#fff6ce"/><circle cx="33" cy="34" r="6" fill="#ffcf5e"/>',
  ramp: '<path d="M9 53 74 17v37Z" fill="#64bcb0"/><path d="m74 17 12 5v37l-12-5Z" fill="#38988e"/><path d="m10 53 64-37 12 6-64 37Z" fill="#ffcf5e"/><path d="m22 59 64-37v7L22 65 10 59v-6Z" fill="#e8a94c"/><path d="m29 43 10 5m3-13 10 5m4-13 10 5" stroke="#b97927" stroke-width="2"/>',
};
const choicePicture = (question: LearningQuestion, id: string) =>
  question.id === 'daily-tool' && tools[id] ? `<svg viewBox="0 0 96 72" aria-hidden="true" stroke="#234a4a" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" fill="none">${tools[id]}</svg>` : '';

/** The saved cards keep their original content and signature. Only draw what this question compares. */
function comparison(task: LearningTask, q: LearningQuestion) {
  if (q.pair) return balancePair(q.pair, task.cards.find(card => card.pair?.every((id, i) => id === q.pair?.[i]))?.tilt);
  const records = task.cards.map(card => {
    if (!card.bars) return `<span class="focus-note"><b>${escape(card.title.replace('내 코어 운반 · ', ''))}</b> ${escape(card.detail)}</span>`;
    const bar = card.bars[0];
    const title = card.title.split(' · ').at(-1)!;
    return `<span class="focus-row"><b>${escape(title)}</b><span class="focus-meter" role="img" aria-label="${escape(bar.label)} ${bar.value}/${bar.maximum}"><i style="width:${Math.max(4, Math.min(100, bar.value / bar.maximum * 100))}%"></i></span>${task.stage === 'cargo' ? `<b>${escape(bar.label)}</b>` : ''}</span>`;
  }).join('');
  return task.stage === 'workshop' || (task.stage === 'rescue' && task.cards.some(card => card.bars))
    ? `<span class="focus-caption">필요한 힘 · 같은 짐, 같은 높이</span>${records}` : records;
}

function questionMarkup(task: LearningTask, record: LearningRecord, step: number, choices: LearningQuestion['choices'], locked: boolean, workshop: boolean, showRecord: boolean) {
  const q = task.questions[step];
  const chosen = record.answers[step]?.chosen;
  const correct = chosen === q.correct;
  const optional = !q.pair && q.id !== 'design' && q.id !== 'fair';
  const expanded = !optional || locked || showRecord;
  const label = workshop ? 'learning-question' : 'mission-review-question';
  const why = locked && chosen ? q.why?.[chosen] || q.hint : '';
  return `<section class="focus-quiz" aria-labelledby="${label}">
    <h3 class="focus-prompt" id="${label}">${escape(q.prompt)}</h3>
    ${optional && !locked && !correct ? `<button class="focus-toggle" type="button" aria-controls="focus-record" aria-expanded="${expanded}">기록 ${expanded ? '접기 ▴' : '보기 ▾'}</button>` : ''}
    <div class="learning-records" id="focus-record" ${expanded ? '' : 'hidden'}>
      ${locked ? `<button class="learning-evidence is-recheck" type="button">${comparison(task, q)}<span class="focus-retry">기록을 눌러 다시 풀기 ↻</span></button>`
        : `<div class="focus-compare">${comparison(task, q)}</div>`}
    </div>
    <div class="focus-choices">${choices.map(choice => {
      const selected = choice.id === chosen && (locked || correct);
      return `<button type="button" data-${workshop ? 'learning' : 'review'}-choice="${escape(choice.id)}" class="${selected ? correct ? 'is-right' : 'is-wrong' : ''}" aria-pressed="${selected}" ${locked || correct ? 'disabled' : ''}>${choicePicture(q, choice.id)}<span>${selected ? correct ? '✓ ' : '× ' : ''}${escape(choice.text)}</span></button>`;
    }).join('')}</div>
    <p class="mission-review-feedback" role="status">${escape(correct ? q.explanation : why)}</p>
  </section>`;
}

/** Both the single check and the workshop use the same retry and keyboard path. */
function mountQuestions(host: HTMLElement, task: LearningTask, record: LearningRecord, workshop: boolean, onAnswer: (correct: boolean) => void) {
  let step = Math.max(0, firstPendingQuestion(task, record));
  let choices = task.questions[step].choices.slice();
  let locked = !!record.answers[step] && record.answers[step]?.chosen !== task.questions[step].correct;
  let showRecord = false;
  const draw = () => {
    const correct = record.answers[step]?.chosen === task.questions[step].correct;
    host.innerHTML = questionMarkup(task, record, step, choices, locked, workshop, showRecord);
    if (workshop) {
      const panel = host.parentElement!;
      panel.querySelector('#learning-title')!.textContent = `${stages.find(stage => stage.id === task.stage)!.title} · ${step + 1}/${task.questions.length}`;
      const next = panel.querySelector<HTMLButtonElement>('[data-learning="next"]')!;
      next.hidden = !correct;
      next.textContent = step === task.questions.length - 1 ? '미션 완료 →' : '다음 문제 →';
      if (correct) next.focus({ preventScroll: true });
    }
    const retry = host.querySelector<HTMLButtonElement>('.is-recheck');
    const toggle = host.querySelector<HTMLButtonElement>('.focus-toggle');
    toggle?.addEventListener('click', () => {
      showRecord = !showRecord;
      host.querySelector<HTMLElement>('#focus-record')!.hidden = !showRecord;
      toggle.setAttribute('aria-expanded', String(showRecord));
      toggle.textContent = showRecord ? '기록 접기 ▴' : '기록 보기 ▾';
    });
    retry?.addEventListener('click', () => {
      locked = false;
      showRecord = true;
      const before = choices.slice();
      for (let i = choices.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [choices[i], choices[j]] = [choices[j], choices[i]];
      }
      if (choices.every((item, i) => item === before[i])) choices.push(choices.shift()!);
      draw();
    });
    const buttons = host.querySelectorAll<HTMLButtonElement>('.focus-choices button');
    buttons.forEach((button, index) => button.addEventListener('click', () => {
      if (locked || correct) return;
      const chosen = choices[index].id;
      const old = record.answers[step];
      record.answers[step] = { first: old?.first ?? chosen, chosen, tries: Math.min(100, (old?.tries ?? 0) + 1) };
      record.completed = learningRecordComplete(task, record);
      locked = chosen !== task.questions[step].correct;
      showRecord = false;
      draw();
      onAnswer(record.completed);
    }));
    if (!correct) (retry ?? buttons[0])?.focus({ preventScroll: true });
  };
  draw();
  return () => {
    if (record.answers[step]?.chosen !== task.questions[step].correct || step + 1 >= task.questions.length) return;
    step++;
    choices = task.questions[step].choices.slice();
    locked = !!record.answers[step] && record.answers[step]?.chosen !== task.questions[step].correct;
    showRecord = false;
    draw();
  };
}

export function mountMissionReview(host: HTMLElement, task: LearningTask, record: LearningRecord, onAnswer: (correct: boolean) => void) {
  mountQuestions(host, task, record, false, onAnswer);
}

/** A short observation-to-explanation check. Wrong first thoughts are kept, never penalized. */
export function openLearningReview(options: {
  app: HTMLElement; save: SaveData; stage: StageId; commit: () => void;
  onDone: (summary: string) => void; onClose: () => void;
}): (() => void) | null {
  const task = learningTask(options.save, options.stage);
  if (!task) return null;
  options.save.learning ??= {};
  const previous = options.save.learning[options.stage];
  const record: LearningRecord = previous?.signature === task.signature
    ? previous : { signature: task.signature, answers: [], completed: false };
  options.save.learning[options.stage] = record;
  const modal = document.createElement('div');
  modal.className = 'modal-layer learning-layer focus-layer';
  const wasInert = options.app.inert;
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  options.app.inert = true;
  let closed = false;
  const close = () => { if (closed) return; closed = true; options.app.inert = wasInert; modal.remove(); if (previousFocus?.isConnected) previousFocus.focus(); };
  const abort = () => { close(); options.onClose(); };
  modal.innerHTML = `<section class="modal-card focus-panel" role="dialog" aria-modal="true" aria-labelledby="learning-title learning-question">
    <h2 id="learning-title" class="focus-tag"></h2>
    <div class="focus-review"></div>
    <div class="focus-actions"><button type="button" class="button button-secondary" data-learning="back">← 공방으로</button><button type="button" class="button button-primary" data-learning="next" hidden></button></div>
  </section>`;
  document.body.append(modal);
  const advance = mountQuestions(modal.querySelector<HTMLElement>('.focus-review')!, task, record, true, options.commit);
  modal.querySelector('[data-learning="back"]')!.addEventListener('click', abort);
  modal.querySelector('[data-learning="next"]')!.addEventListener('click', () => {
    if (learningRecordComplete(task, record)) { close(); options.onDone(learningSummary(task, record)); }
    else advance();
  });
  modal.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); abort(); }
    if (event.key === 'Tab') wrapTabAtEnds(event, shownItems(modal, 'button:not(:disabled)'));
  });
  return close;
}
