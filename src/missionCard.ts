import { stages, type StageId } from './data';
import type { SaveData } from './state';
import { inquiryPlans } from './inquiryPlan';
import { playVoiceLine, stopVoiceLine } from './npcDialogueVoice';
import { wrapTabAtEnds } from './focusTrap';

export type MissionCardHost = {
  app: HTMLElement;
  /** 관리자 미리보기 중이면 미리보기 저장, 아니면 학생 저장 */
  activeSave(): SaveData;
  adminUnlocked(): boolean;
  tone(frequency?: number): void;
  persist(): boolean;
  render(): void;
};

// Predictions remain optional and are never graded.
export function openMissionCard(stageId: StageId, host: MissionCardHost) {
  const { app, tone } = host;
  const stage = stages.find(item => item.id === stageId)!;
  const plan = inquiryPlans[stageId];
  const activeSave = host.activeSave();
  let selected = activeSave.inquiryPlans?.[stageId] ?? '';
  const modal = document.createElement('div');
  modal.className = 'modal-layer story-layer focus-layer';
  const appWasInert = app.inert; app.inert = true;
  modal.innerHTML = `<div class="modal-card mission-card focus-panel" role="dialog" aria-modal="true" aria-labelledby="mission-title mission-question">
    <h2 id="mission-title" class="focus-tag">${stage.mission} · ${stage.title}</h2>
    <section class="focus-quiz" aria-labelledby="mission-question">
      <h3 class="focus-prompt" id="mission-question">${plan.prompt}</h3>
      <div class="focus-choices" aria-label="내 예상 (선택)" role="group" style="--answer-count:${plan.choices.length}">${plan.choices.map(choice => `<button type="button" data-plan="${choice.id}" aria-pressed="${selected === choice.id}">${choice.label}</button>`).join('')}</div>
    </section>
    <p class="mission-orientation" role="status">가로로 돌리면 시작할 수 있어요.</p>
    <button class="button button-primary" id="mission-start">${stageId === 'rescue' && !matchMedia('(prefers-reduced-motion: reduce)').matches ? '3D 운반 게임 시작' : '실험 시작'} →</button>
  </div>`;
  const start = modal.querySelector<HTMLButtonElement>('#mission-start')!;
  const orientation = matchMedia('(orientation: portrait)');
  const syncOrientation = () => { start.disabled = orientation.matches; };
  orientation.addEventListener('change', syncOrientation); syncOrientation();
  const close = () => { orientation.removeEventListener('change', syncOrientation); stopVoiceLine(); app.inert = appWasInert; modal.remove(); };
  modal.addEventListener('modal-dismiss', close);
  modal.querySelectorAll<HTMLButtonElement>('[data-plan]').forEach(button => button.addEventListener('click', () => {
    selected = button.dataset.plan!;
    modal.querySelectorAll<HTMLButtonElement>('[data-plan]').forEach(choice => choice.setAttribute('aria-pressed', String(choice === button)));
    tone(470);
  }));
  start.addEventListener('click', () => {
    activeSave.inquiryPlans ??= {};
    if (selected) activeSave.inquiryPlans[stageId] = selected;
    if (stageId === 'rescue' && (selected === 'short' || selected === 'long') && !activeSave.rescue.runs.length) activeSave.rescue.route = selected;
    if (!host.adminUnlocked()) host.persist();
    tone(470); close();
    if (stageId === 'rescue' || stageId === 'workshop') host.render();
  }, { once: true });
  modal.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    wrapTabAtEnds(event, [...modal.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]);
  });
  document.body.append(modal); modal.querySelector<HTMLButtonElement>('[data-plan]')?.focus();
  playVoiceLine(`npc-dialogue/${stageId}-mission`);
}
