import type { StageReason } from '../domain/liveStageReason';
import { escapeHtml } from '../components/html';

export interface LiveStageView {
  /** What the step does, e.g. "1.5 ml/s at 89°C, stops at 32 g"; empty when unknown. */
  spec?: string;
  /** Relative width in the phase strip (the step's duration). */
  weight?: number;
  /** Step name, e.g. "Preinfusion", "Pour", "Decline". */
  name: string;
  /**
   * The actual reason this stage advanced (e.g. "weight 18.2 g",
   * "pressure 4.2 bar", "9.8s elapsed") — from the gateway's shotState
   * decision, described with handoff telemetry for firmware-side exits.
   * The kind picks the chip tint (series colors for advances, semantic
   * goal/stop/warn for the final stop). Null until the stage has handed off.
   */
  reason: StageReason | null;
}

export interface LiveStagesView {
  /** Every profile step, in order. */
  steps: LiveStageView[];
  /** Index of the stage the machine is currently in, or null when unknown. */
  currentIndex: number | null;
}


// Fixed vertical rail of every profile stage, seeded beside the chart; the
// LiveReadouts owner can rebuild it when an opaque surviving rail receives a
// different profile, then patches done/current/upcoming states. Hidden
// (but kept in the DOM for patching) when the profile's steps aren't known.
// Also reused by the historic shot-stages overlay, which passes its own id.
export function renderStageRail(
  stages: LiveStagesView | null,
  id = 'live-stage-rail'
): string {
  const morphSkip = id === 'live-stage-rail' ? ' data-morph-skip="live-stage-rail"' : '';
  if (!stages || stages.steps.length === 0) {
    return `<ol class="live-stage-rail" id="${id}"${morphSkip} hidden></ol>`;
  }
  const items = stages.steps
    .map(
      (step, index) => `
      <li class="live-stage-item ${stageStateClass(index, stages.currentIndex)}" data-index="${index}"${step.weight ? ` style="flex-grow:${Math.round(step.weight)}"` : ''}>
        <span class="live-stage-num">${index + 1}</span>
        <span class="live-stage-text">
          <span class="live-stage-label">${escapeHtml(step.name)}</span>
          ${step.spec ? `<span class="live-stage-spec">${escapeHtml(step.spec)}</span>` : ''}
          <span class="live-stage-reason" data-index="${index}"${
            step.reason ? ` data-kind="${step.reason.kind}"` : ''
          }>${escapeHtml(step.reason?.text ?? '')}</span>
        </span>
      </li>`
    )
    .join('');
  return `<ol class="live-stage-rail" id="${id}"${morphSkip}>${items}</ol>`;
}

// Timeline state for a rail item: stages before the current one are done,
// stages after it upcoming. No classes when the current stage is unknown.
function stageStateClass(index: number, currentIndex: number | null): string {
  if (currentIndex == null) return '';
  if (index < currentIndex) return 'done';
  if (index === currentIndex) return 'current';
  return 'upcoming';
}
