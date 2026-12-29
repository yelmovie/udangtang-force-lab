import { firstPendingQuestion, learningTask, learningRecordComplete, learningSummary, type LearningRecord, type LearningTask } from './learningModel';
import type { SaveData } from './state';
import { balanceObjects, type StageId } from './data';
import { inquiryPlans, planLabel } from './inquiryPlan';
import { fingerIcon } from './interactionHints';

import { escapeHtml as escape } from './escapeHtml';
import { wrapTabAtEnds } from './focusTrap';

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

/** Where the record cards sit next to the question: left in the two-column layout, above when stacked. */
const recordSide = (records: Element | null, question: Element | null) => records && question && records.getBoundingClientRect().right <= question.getBoundingClientRect().left ? '왼쪽' : '위';

const evidenceMarkup = (task: LearningTask) => task.cards.map(card => `<article class="learning-evidence"><strong>${escape(card.title)}</strong>${card.pair ? balancePair(card.pair, card.tilt) : ''}<p>${escape(card.detail)}</p>${card.bars?.map((bar, i) => `<div class="learning-measure"><span>${escape(bar.label)}</span><div class="learning-bar ${i ? 'learning-bar-distance' : ''}" role="img" aria-label="${escape(bar.label)}, 비교 막대"><i style="width:${Math.max(4, Math.min(100, bar.value / bar.maximum * 100))}%"></i></div></div>`).join('') ?? ''}</article>`).join('');

export function mountMissionReview(host: HTMLElement, task: LearningTask, record: LearningRecord, onAnswer: (correct: boolean) => void) {
  const q = task.questions[0];
  host.innerHTML = `<div class="mission-review-evidence"><p class="learning-record-label">내가 관찰한 기록</p><div class="learning-evidence-grid">${evidenceMarkup(task)}</div></div>
    <section class="question-zone" aria-labelledby="mission-review-question"><span class="question-label">기록을 근거로 골라요</span><h3 class="question-prompt" id="mission-review-question">${escape(q.prompt)}</h3>
    ${q.pair ? `<div class="learning-question-pair">${balancePair(q.pair)}</div>` : ''}<div class="question-choices">${q.choices.map(choice => `<button type="button" data-review-choice="${escape(choice.id)}" aria-pressed="false">${escape(choice.text)}</button>`).join('')}</div><p class="mission-review-feedback" role="status"></p></section>`;
  const choices = [...host.querySelectorAll<HTMLButtonElement>('[data-review-choice]')];
  const choiceRow = host.querySelector<HTMLElement>('.question-choices')!;
  const feedback = host.querySelector<HTMLElement>('.mission-review-feedback')!;
  const records = [...host.querySelectorAll<HTMLElement>('.mission-review-evidence .learning-evidence')];
  // A wrong pick locks the choices (no timer): opening a record card above unlocks them in a new order.
  let locked = !!record.answers[0] && !record.completed;
  let reopened = false;
  const draw = () => {
    const answer = record.answers[0];
    for (const choice of choices) {
      const selected = answer?.chosen === choice.dataset.reviewChoice;
      choice.setAttribute('aria-pressed', String(selected));
      choice.classList.toggle('is-right', selected && record.completed);
      choice.classList.toggle('is-wrong', selected && !record.completed);
      choice.disabled = record.completed || locked;
    }
    for (const card of records) {
      card.classList.toggle('is-recheck', locked);
      if (locked) { card.tabIndex = 0; card.setAttribute('role', 'button'); } else { card.removeAttribute('tabindex'); card.removeAttribute('role'); }
    }
    feedback.textContent = !answer ? '' : record.completed ? `✓ ${q.explanation} 어느 기록을 보고 골랐는지 짝에게 말해 봐요.` : locked ? [`${recordSide(host.querySelector('.mission-review-evidence'), choiceRow)} 기록 카드를 눌러 다시 봐요.`, q.why?.[answer.chosen], q.hint].filter(Boolean).join(' ') : reopened ? '기록을 다시 봤어요. 다시 골라요.' : '';
  };
  const reopen = (card: HTMLElement) => {
    if (!locked) return;
    const order = () => choices.map(choice => choice.dataset.reviewChoice).join();
    const before = order();
    for (let i = choices.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [choices[i], choices[j]] = [choices[j], choices[i]]; }
    if (choices.length > 1 && order() === before) choices.push(choices.shift()!);
    choiceRow.append(...choices);
    locked = false; reopened = true;
    card.classList.add('is-seen');
    draw();
    choices[0].focus({ preventScroll: true });
  };
  for (const card of records) {
    card.addEventListener('click', () => reopen(card));
    card.addEventListener('keydown', event => { if (locked && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); reopen(card); } });
  }
  for (const choice of choices) choice.addEventListener('click', () => {
    const chosen = choice.dataset.reviewChoice!;
    const old = record.answers[0];
    if (record.completed || locked) return;
    record.answers[0] = { first: old?.first ?? chosen, chosen, tries: Math.min(100, (old?.tries ?? 0) + 1) };
    record.completed = learningRecordComplete(task, record);
    locked = !record.completed;
    draw();
    onAnswer(record.completed);
  });
  draw();
}

/** A short observation-to-explanation check. Wrong first thoughts are kept, never penalized. */
export function openLearningReview(options: {
  app: HTMLElement; save: SaveData; stage: StageId; commit: () => void;
  onDone: (summary: string) => void; onClose: () => void;
}): (() => void) | null {
  const task = learningTask(options.save, options.stage);
  if (!task) return null;
  const predicted = planLabel(options.stage, options.save.inquiryPlans?.[options.stage]);
  options.save.learning ??= {};
  const previous = options.save.learning[options.stage];
  const record: LearningRecord = previous?.signature === task.signature
    ? previous : { signature: task.signature, answers: [], completed: false };
  options.save.learning[options.stage] = record;
  let step = Math.max(0, firstPendingQuestion(task, record));
  let closed = false;
  let feedback = '';
  // A wrong pick locks the choices (no timer): opening a record card unlocks them in a new order.
  const wrongAt = (i: number) => !!record.answers[i] && record.answers[i]!.chosen !== task.questions[i].correct;
  let locked = wrongAt(step);
  const orders = task.questions.map(q => q.choices.map(c => c.id));
  const modal = document.createElement('div');
  modal.className = 'modal-layer learning-layer';
  const wasInert = options.app.inert;
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  options.app.inert = true;
  const close = () => { if (closed) return; closed = true; options.app.inert = wasInert; modal.remove(); if (previousFocus?.isConnected) previousFocus.focus(); };
  const draw = () => {
    const q = task.questions[step];
    const answer = record.answers[step];
    const correct = answer?.chosen === q.correct;
    modal.innerHTML = `<section class="modal-card learning-card" role="dialog" aria-modal="true" aria-labelledby="learning-title">
      <div class="learning-heading"><img src="/assets/village/corgi/down-1.webp" alt=""><div><p class="eyebrow">문제 풀기 · ${step + 1} / ${task.questions.length}</p><h2 id="learning-title">${task.stage === 'balance' ? '그림을 보고 생각해 봐요' : '기록을 보고 답을 골라요'}</h2></div></div>
      <div class="learning-body"><div class="learning-records">
      ${predicted ? `<p class="learning-first-thought"><strong>콩이가 간직한 내 첫 생각:</strong> ${escape(predicted)} <span>· ${escape(inquiryPlans[options.stage].observation)}</span></p>` : ''}
      <p class="learning-record-label">▤ 내 실험에서 관찰한 기록</p><div class="learning-evidence-grid">${evidenceMarkup(task)}</div>
      ${correct && step === task.questions.length - 1 ? `<p class="learning-talk">함께 말해봐요 · ${escape(task.talk)}</p>` : ''}</div>
      <div class="learning-quiz"><section class="question-zone" aria-labelledby="learning-question"><span class="question-label">생각해 볼 문제 ${step + 1}</span><h3 id="learning-question" class="learning-question question-prompt">${escape(q.prompt)}</h3>
      ${q.pair ? `<div class="learning-question-pair">${balancePair(q.pair)}</div>` : ''}
      <p class="answer-label">${fingerIcon} 아래에서 답을 하나 골라요</p><div class="learning-options">${orders[step].map(id => q.choices.find(c => c.id === id)!).map((choice,index) => `<button data-learning-choice="${choice.id}" class="learning-option ${answer?.chosen === choice.id ? correct ? 'is-selected' : 'is-wrong' : ''}" aria-pressed="${answer?.chosen === choice.id}" ${correct || locked ? 'disabled' : ''}><span class="answer-number" aria-hidden="true">${index+1}</span><span>${escape(choice.text)}</span></button>`).join('')}</div></section>
      <p class="learning-feedback ${correct ? 'is-correct' : ''}" role="status"><strong class="feedback-label">${correct ? '✓ 선택 결과 · 내 발견' : answer ? '다시 살펴볼 단서' : '답을 고를 때 살펴봐요'}</strong>${escape(feedback || (correct ? q.explanation : '어느 기록이 답의 근거일지 먼저 찾아봐요. 처음 생각이 달라도 괜찮아요.'))}</p>
      <div class="learning-actions"><button class="button button-secondary" data-learning="back">공방으로 돌아가기</button><button class="button button-primary" data-learning="next" ${correct ? '' : 'disabled'}>${step === task.questions.length - 1 ? '미션 완료하기 →' : '다음 문제 →'}</button></div></div></div>
    </section>`;
    modal.querySelectorAll<HTMLElement>('.learning-records .learning-evidence').forEach(card => { card.classList.toggle('is-recheck', locked); if (locked) { card.tabIndex = 0; card.setAttribute('role', 'button'); } });
    if (locked && !feedback) { feedback = `${recordSide(modal.querySelector('.learning-records'), modal.querySelector('.learning-quiz'))} 기록 카드를 눌러 다시 봐요.`; draw(); return; }
    // Keep the evidence picture in view: focus the control without scrolling the card down.
    modal.querySelector<HTMLButtonElement>(correct ? '[data-learning="next"]' : '[data-learning-choice]')?.focus({ preventScroll: true });
  };
  const abort = () => { close(); options.onClose(); };
  const reopen = () => {
    const order = orders[step], before = order.join();
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    if (order.length > 1 && order.join() === before) order.push(order.shift()!);
    locked = false; feedback = '기록을 다시 봤어요. 다시 골라요.'; draw();
  };
  modal.addEventListener('click', event => {
    if (locked && (event.target as Element).closest('.learning-records .learning-evidence')) { reopen(); return; }
    const button = (event.target as Element).closest<HTMLButtonElement>('button');
    if (!button) return;
    if (button.classList.contains('learning-close') || button.dataset.learning === 'back') { abort(); return; }
    if (button.dataset.learningChoice) {
      const q = task.questions[step];
      const choice = button.dataset.learningChoice;
      if (!q.choices.some(c => c.id === choice) || record.answers[step]?.chosen === q.correct || locked) return;
      const old = record.answers[step];
      record.answers[step] = { first: old?.first ?? choice, chosen: choice, tries: Math.min(100, (old?.tries ?? 0) + 1) };
      record.completed = learningRecordComplete(task, record);
      options.commit();
      if (choice === q.correct) feedback = `✓ ${q.explanation}`;
      else {
        locked = true;
        feedback = `${recordSide(modal.querySelector('.learning-records'), modal.querySelector('.learning-quiz'))} 기록 카드를 눌러 다시 봐요. ${q.why?.[choice] ?? '이 답은 내 기록과 달라요.'} ${q.hint}`;
      }
      draw();
    } else if (button.dataset.learning === 'next' && record.answers[step]?.chosen === task.questions[step].correct) {
      if (step < task.questions.length - 1) { step++; feedback = ''; locked = wrongAt(step); draw(); }
      else if (learningRecordComplete(task, record)) { record.completed = true; options.commit(); close(); options.onDone(learningSummary(task, record)); }
    }
  });
  modal.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); abort(); }
    if (locked && (event.key === 'Enter' || event.key === ' ') && (event.target as Element).closest?.('.learning-records .learning-evidence')) { event.preventDefault(); reopen(); return; }
    if (event.key !== 'Tab') return;
    wrapTabAtEnds(event, [...modal.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]);
  });
  document.body.append(modal);
  draw();
  return close;
}
