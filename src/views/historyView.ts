import type { BeanBatch, RecipeDraft, ShotRecord } from '../api/types';
import {
  batchForShotFreshness,
  formatGrams,
  formatRatio,
  profileBaseTemperature,
  ratioFor,
  recipeFromShot,
  shotFreshnessBadgeForShot
} from '../domain/beanWorkflow';
import { isDerekedShot, latestDerekAnswer } from '../domain/derekShot';
import { suggestionTitle } from '../domain/dialIn';
import { readClaudeNote } from '../domain/claudeNote';
import { readTaste } from '../domain/shotTaste';
import { isServiceShot } from '../domain/shotRecord';
import { decentUploadFact, decentUploadTitle } from '../domain/shotUpload';
import { buildShotStats, hasShotStats, shotDurationSeconds, type ShotStats } from '../domain/shotStats';
import { renderStageRail, type LiveStagesView } from './stageRail';
import type { BrewStageModel } from './brewScreen';
import { buildShotGraphModel } from '../components/shotGraphModel';
import { icon } from '../components/icons';
import { enjoymentBadge, shotScoreControl } from '../components/shotScore';
import { escapeAttr, escapeHtml } from '../components/html';

export interface HistoryViewModel {
  shots: ShotRecord[];
  detailShotId: string | null;
  /** Shot overlaid on the detail chart for comparison, if any. */
  compareShotId: string | null;
  /** The next list tap picks the comparison shot instead of selecting. */
  comparePicking: boolean;
  demo: boolean;
  shotsTotal: number;
  shotsLoadingMore: boolean;
  secondTapHint: { kind: 'shot' | 'bean' | 'profile'; id: string } | null;
  batchesByBean: Record<string, BeanBatch[]>;
  /** Show the "Dial in with Derek" tool (live gateway with the Derek relay). */
  derekEnabled?: boolean;
}

export function renderHistoryView(model: HistoryViewModel): string {
  const shots = historyShots(model.shots);
  const selected = selectedHistoryShot(model.shots, model.detailShotId);
  const compare = compareHistoryShot(model.shots, model.detailShotId, model.compareShotId);
  return `
    <section class="history-panel panel">
      <div class="history-split">
        <div class="shot-list">
          ${model.comparePicking ? '<p class="compare-hint">Tap a shot to overlay it on the chart.</p>' : ''}
          ${
            shots.length === 0
              ? '<p class="empty-history">No shots found for this bean.</p>'
              : shots
                  .map((shot) =>
                    renderShotListItem(shot, shot.id === selected?.id, shot.id === compare?.id, model.secondTapHint, model.batchesByBean)
                  )
                  .join('')
          }
          ${renderLoadMore(model)}
        </div>
        <div class="shot-detail-pane">
          ${selected ? renderShotDetailPane(selected, compare, model) : '<p class="empty-history">Select a shot to inspect.</p>'}
        </div>
      </div>
    </section>
  `;
}

export function compareHistoryShot(
  shots: ShotRecord[],
  detailShotId: string | null,
  compareShotId: string | null
): ShotRecord | null {
  if (!compareShotId) return null;
  const selected = selectedHistoryShot(shots, detailShotId);
  if (selected?.id === compareShotId) return null;
  return historyShots(shots).find((shot) => shot.id === compareShotId) ?? null;
}

/**
 * The shot drawn dashed behind the brew stage's chart: the chosen comparison
 * shot, else the one before the shot on show.
 */
export function stageGhost(
  shots: ShotRecord[],
  detailShotId: string | null,
  compareShotId: string | null
): ShotRecord | null {
  const history = historyShots(shots);
  const selected = selectedHistoryShot(shots, detailShotId);
  const explicit = compareShotId ? history.find((shot) => shot.id === compareShotId) : null;
  const ghost = explicit && explicit.id !== selected?.id ? explicit : history[history.indexOf(selected as ShotRecord) + 1];
  return ghost && Array.isArray(ghost.measurements) && ghost.measurements.length > 0 ? ghost : null;
}

/**
 * The shot a live pull is read against: the explicit comparison shot when one
 * is set, else the shot open in the detail pane — and only if it actually has
 * measurements to draw.
 */
export function liveGhostReference(
  shots: ShotRecord[],
  detailShotId: string | null,
  compareShotId: string | null
): ShotRecord | null {
  const reference =
    compareHistoryShot(shots, detailShotId, compareShotId) ?? selectedHistoryShot(shots, detailShotId);
  if (!reference || !Array.isArray(reference.measurements) || reference.measurements.length === 0) return null;
  return reference;
}

export function selectedHistoryShot(shots: ShotRecord[], detailShotId: string | null): ShotRecord | null {
  const history = historyShots(shots);
  return history.find((shot) => shot.id === detailShotId) ?? history[0] ?? null;
}

// Shot records are replaced (never mutated) when they change, so per-shot
// rendering can be memoized by object identity. With paginated histories the
// list grows into the hundreds, and recomputing recipe, freshness, and the
// duration (a walk over every measurement) for each row on every re-render is
// the main thing that makes render cost scale with history size.
let historyShotsCache: { source: ShotRecord[]; result: ShotRecord[] } | null = null;

function historyShots(shots: ShotRecord[]): ShotRecord[] {
  if (historyShotsCache?.source === shots) return historyShotsCache.result;
  const result = shots.filter((shot) => !isServiceShot(shot));
  historyShotsCache = { source: shots, result };
  return result;
}

interface ShotListItemCacheEntry {
  html: string;
  active: boolean;
  comparing: boolean;
  hint: string;
  batchesByBean: Record<string, BeanBatch[]>;
}

const shotListItemCache = new WeakMap<ShotRecord, ShotListItemCacheEntry>();

function renderShotListItem(
  shot: ShotRecord,
  active: boolean,
  comparing: boolean,
  secondTapHint: HistoryViewModel['secondTapHint'],
  batchesByBean: Record<string, BeanBatch[]>
): string {
  const hint = renderSecondTapHint('shot', shot.id, secondTapHint);
  const cached = shotListItemCache.get(shot);
  if (
    cached &&
    cached.active === active &&
    cached.comparing === comparing &&
    cached.hint === hint &&
    cached.batchesByBean === batchesByBean
  ) {
    return cached.html;
  }
  const recipe = recipeFromShot(shot);
  const duration = shotDurationLabel(shot);
  const recipeText = shotRecipeDisplay(shot, recipe);
  const date = shotDateShortLabel(shot.timestamp);
  const freshness = shotFreshnessBadgeForShot(shot, batchForShotFreshness(shot, batchesByBean));
  const html = `
    <button id="shot-${escapeAttr(shot.id)}" class="shot-item ${active ? 'active' : ''} ${comparing ? 'comparing' : ''} ${isDerekedShot(shot) ? 'dereked' : ''} ${hint ? 'has-second-tap-hint' : ''}" data-action="select-history-shot" data-id="${escapeAttr(shot.id)}">
      <span class="shot-item-info">
        <span class="shot-item-recipe">${escapeHtml(recipeText)}${duration ? ` @ ${escapeHtml(duration)}` : ''}</span>
        ${isDerekedShot(shot) ? `<span class="derek-shot-mark" title="Has Derek dial-in notes">${icon('sparkles')}</span>` : ''}
        ${comparing ? '<span class="compare-badge">overlay</span>' : ''}
        ${enjoymentBadge(shot)}
      </span>
      <span class="shot-item-profile">${escapeHtml([freshness, recipe.profileTitle ?? 'No profile', date].filter(Boolean).join(' · '))}</span>
      ${hint}
    </button>
  `;
  shotListItemCache.set(shot, { html, active, comparing, hint, batchesByBean });
  return html;
}

function renderSecondTapHint(
  kind: 'shot' | 'bean',
  id: string,
  secondTapHint: HistoryViewModel['secondTapHint']
): string {
  if (!secondTapHint || secondTapHint.kind !== kind || secondTapHint.id !== id) return '';
  return '<span class="second-tap-tooltip">Tap again to load</span>';
}

// The shot facts tier: dose → yield, ratio, duration, brew temperature, then
// profile + grinder. Shared between the detail pane head and the shot-stages
// overlay so both describe a shot identically.
function renderShotFacts(shot: ShotRecord): string {
  const recipe = recipeFromShot(shot);
  const duration = shotDurationLabel(shot);
  const grinder = recipe.grinderModel
    ? `${recipe.grinderModel}${recipe.grinderSetting ? ` ${recipe.grinderSetting}` : ''}`
    : recipe.grinderSetting
      ? `grind ${recipe.grinderSetting}`
      : '';
  const brewTemp = profileBaseTemperature(recipe.profile);
  const tempLabel = brewTemp == null ? '' : `${brewTemp.toFixed(1)}°C`;
  const ratio = formatRatio(ratioFor(recipe.dose, recipe.yield));
  return `
      <div class="pane-facts">
        <div class="pane-facts-line">
          <span class="pane-stat pane-lead">${escapeHtml(shotRecipeDisplay(shot, recipe)).replace(' → ', ' <span class="io-arrow">→</span> ')}</span>
          ${ratio === '--' ? '' : `<span class="pane-stat">${escapeHtml(ratio)}</span>`}
          ${duration ? `<span class="pane-stat">${escapeHtml(duration)}</span>` : ''}
          ${tempLabel ? `<span class="pane-stat">${escapeHtml(tempLabel)}</span>` : ''}
        </div>
        <div class="pane-facts-line pane-facts-secondary">
          <span class="pane-profile">${escapeHtml(recipe.profileTitle ?? 'No profile')}</span>
          ${grinder ? `<span class="pane-stat">${escapeHtml(grinder)}</span>` : ''}
          ${renderUploadMark(shot)}
        </div>
      </div>`;
}

// Raw fact from the gateway's Decent shot-upload plugin: whether this shot
// reached the user's Decent account. Nothing is shown for shots it never
// touched.
function renderUploadMark(shot: ShotRecord): string {
  const fact = decentUploadFact(shot);
  if (!fact) return '';
  const text = fact.kind === 'uploaded' ? 'Decent' : 'Decent rejected';
  return `<span class="pane-stat shot-upload-mark ${fact.kind}" title="${escapeAttr(decentUploadTitle(fact))}">${icon('upload')}${escapeHtml(text)}</span>`;
}

function renderShotDetailPane(
  shot: ShotRecord,
  compare: ShotRecord | null,
  model: HistoryViewModel
): string {
  return `
    <div class="pane-head">
      ${renderShotFacts(shot)}
      <div class="pane-actions">
        ${shotScoreControl(shot.annotations?.enjoyment ?? null, {
          action: 'set-shot-score',
          shotId: shot.id,
          variant: 'detail'
        })}
        <div class="pane-tools">
          ${model.derekEnabled ? `<button class="icon-button shot-edit-button" data-action="derek-dial-in" data-id="${escapeAttr(shot.id)}" aria-label="Dial in with Derek" title="Dial in with Derek">${icon('sparkles')}</button>` : ''}
          <button class="icon-button shot-edit-button history-tool ${model.comparePicking || compare ? 'active' : ''}" data-action="toggle-compare-pick" aria-pressed="${model.comparePicking}" aria-label="Compare with another shot" title="Compare with another shot">${icon('git-compare-arrows')}</button>
          <button class="icon-button shot-edit-button" data-action="edit-shot" aria-label="Edit shot fields" title="Edit shot fields">${icon('pencil')}</button>
        </div>
      </div>
    </div>
    <div class="detail-chart">
      ${compare ? renderCompareChip(compare) : ''}
      <canvas
        id="detail-canvas"
        class="live-canvas detail-canvas"
        data-action="shot-stages"
        role="button"
        aria-label="Show shot stages"
        title="Show shot stages"
      ></canvas>
    </div>
    ${renderShotStats(shot, compare)}
  `;
}

interface ShotStatSpec {
  key: keyof ShotStats;
  label: string;
  format: (value: number) => string;
}

const SHOT_STAT_SPECS: ShotStatSpec[] = [
  { key: 'peakPressure', label: 'Peak pressure', format: (v) => `${v.toFixed(1)} bar` },
  { key: 'avgFlow', label: 'Avg flow', format: (v) => `${v.toFixed(1)} ml/s` },
  { key: 'avgTemperature', label: 'Avg temp', format: (v) => `${v.toFixed(1)}°C` },
  { key: 'firstDropsSeconds', label: 'First drops', format: (v) => `${v.toFixed(1)}s` },
  { key: 'endWeight', label: 'End weight', format: (v) => `${v.toFixed(1)}g` },
  { key: 'postStopDrip', label: 'After stop', format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}g` }
];

function renderShotStats(shot: ShotRecord, compare: ShotRecord | null): string {
  const stats = buildShotStats(shot);
  const compareStats = compare ? buildShotStats(compare) : null;
  if (!hasShotStats(stats) && (compareStats == null || !hasShotStats(compareStats))) return '';
  const cells = SHOT_STAT_SPECS.flatMap((spec) => {
    const value = stats[spec.key];
    const compareValue = compareStats?.[spec.key];
    if (value == null && compareValue == null) return [];
    return [
      `
      <div class="detail-stat">
        <label>${escapeHtml(spec.label)}</label>
        <strong>${value == null ? '--' : escapeHtml(spec.format(value))}</strong>
        ${compareStats ? `<span class="detail-stat-compare">${compareValue == null ? '--' : escapeHtml(spec.format(compareValue))}</span>` : ''}
      </div>
    `
    ];
  });
  if (cells.length === 0) return '';
  return `<div class="detail-stats ${compareStats ? 'with-compare' : ''}">${cells.join('')}</div>`;
}

function renderCompareChip(compare: ShotRecord): string {
  const recipe = recipeFromShot(compare);
  const duration = shotDurationLabel(compare);
  const date = shotDateShortLabel(compare.timestamp);
  const text = [shotRecipeDisplay(compare, recipe), duration ? `@ ${duration}` : null, date]
    .filter(Boolean)
    .join(' · ');
  return `
    <span class="compare-chip">
      <span class="compare-chip-text">vs ${escapeHtml(text)}</span>
      <button class="compare-chip-clear" data-action="clear-compare-shot" aria-label="Stop comparing" title="Stop comparing">${icon('x')}</button>
    </span>
  `;
}

function renderLoadMore(model: HistoryViewModel): string {
  if (model.demo || model.shots.length >= model.shotsTotal) return '';
  const remaining = model.shotsTotal - model.shots.length;
  return `
    <button class="command load-more" data-action="load-more-shots" ${model.shotsLoadingMore ? 'disabled' : ''}>
      ${model.shotsLoadingMore ? 'Loading…' : `Load ${remaining} more`}
    </button>
  `;
}

function shotDurationLabel(shot: ShotRecord): string | null {
  const seconds = shotDurationSeconds(shot);
  return seconds == null ? null : `${Math.round(seconds)}s`;
}

function shotRecipeDisplay(shot: ShotRecord, recipe: RecipeDraft): string {
  const yieldText = shotYieldDisplay(shot, recipe.yield);
  return `${formatGrams(recipe.dose)} → ${yieldText}`;
}

function shotYieldDisplay(shot: ShotRecord, fallbackYield: number | null | undefined): string {
  const actual = shot.annotations?.actualYield;
  if (typeof actual === 'number' && Number.isFinite(actual) && actual > 0) {
    return formatGrams(actual);
  }
  const target = shot.workflow?.context?.targetYield;
  if (typeof target === 'number' && Number.isFinite(target) && target > 0 && fallbackYield === target) {
    return `target ${formatGrams(target)}`;
  }
  return formatGrams(fallbackYield);
}

function shotDateShortLabel(timestamp: string): string | null {
  const date = new Date(timestamp);
  if (Number.isNaN(date.valueOf())) return null;
  return date.toLocaleString([], { month: 'short', day: 'numeric' });
}

// Full-size replay of a saved shot in the live-shot layout: the shot's facts
// tier up top, then the stage rail (steps + the reasons they advanced,
// rebuilt from the shot's trace) beside the chart. Opened by pressing the
// detail chart.
export function renderShotStagesModal(input: {
  shot: ShotRecord;
  stages: LiveStagesView | null;
}): string {
  return `
    <div class="modal-backdrop shot-stages-backdrop">
      <section class="modal panel shot-stages-modal" role="dialog" aria-modal="true" aria-label="Shot stages">
        <div class="modal-head shot-stages-head">
          ${renderShotFacts(input.shot)}
          <button type="button" class="icon-button" data-action="close-modal" aria-label="Close">${icon('x')}</button>
        </div>
        <div class="shot-stages-body">
          ${renderStageRail(input.stages, 'shot-stages-rail')}
          <div class="live-canvas-wrap shot-stages-canvas-wrap">
            <canvas id="shot-stages-canvas" class="live-canvas"></canvas>
          </div>
        </div>
      </section>
    </div>
  `;
}

// ---- Home stage -----------------------------------------------------------
// The brew screen's right-hand side: the profile's phases, the graph of the
// selected (default: latest) shot, its headline numbers, and a strip of the
// shots before it. Tapping a tile selects that shot, which is also the shot the
// next pull's ghost trace is read against. The graph canvas is the same
// #detail-canvas the History page binds, so it is drawn by the same path.

export interface HomeStageInput {
  shots: ShotRecord[];
  detailShotId: string | null;
  compareShotId: string | null;
  stages: LiveStagesView | null;
  adviceSource?: 'derek' | 'claude';
  derekEnabled?: boolean;
}

/** Data for the brew stage: the last shot's read-out and the earlier-shots strip. */
export function homeStageModel(input: HomeStageInput): BrewStageModel {
  const history = historyShots(input.shots);
  const selected = selectedHistoryShot(input.shots, input.detailShotId);
  const ghost = stageGhost(input.shots, input.detailShotId, input.compareShotId);
  const earlier = selected ? history.slice(history.indexOf(selected) + 1, history.indexOf(selected) + 6) : [];
  const spans = earlier.map((shot) => sparkSamples(shot));
  const span = Math.max(30, ...spans.map((samples) => samples[samples.length - 1]?.t ?? 0));
  return {
    stages: input.stages,
    last: selected ? stageLastShot(selected) : null,
    ghostLabel: ghost ? stageShotLabel(ghost) : null,
    tiles: earlier.map((shot, index) => ({
      id: shot.id,
      when: stageShotLabel(shot),
      recipe: shotRecipeDisplay(shot, recipeFromShot(shot)),
      spark: sparkPoints(spans[index]!, span),
      ghost: shot.id === ghost?.id,
      taste: readTaste(shot)
    })),
    after: selected ? stageAfter(selected, history, input) : null
  };
}

function stageAfter(shot: ShotRecord, history: ShotRecord[], input: HomeStageInput): NonNullable<BrewStageModel['after']> {
  const recipe = recipeFromShot(shot);
  const stats = buildShotStats(shot);
  const duration = shotDurationSeconds(shot);
  const notes: string[] = [];
  if (stats.peakPressure != null) {
    notes.push(`Pressure peaked at <b>${stats.peakPressure.toFixed(1)} bar</b>${stats.avgFlow != null ? `, flow averaged <b>${stats.avgFlow.toFixed(1)} ml/s</b>` : ''}.`);
  }
  if (duration != null) {
    const others = history
      .filter((item) => item.id !== shot.id)
      .map((item) => shotDurationSeconds(item))
      .filter((value): value is number => value != null)
      .sort((a, b) => a - b);
    if (others.length >= 3) {
      const median = others[Math.floor(others.length / 2)]!;
      const diff = duration - median;
      notes.push(
        Math.abs(diff) < 5
          ? `<b>${Math.round(duration)} s</b> in total, in line with your other shots.`
          : `<b>${Math.round(duration)} s</b> in total, ${diff > 0 ? 'slower' : 'faster'} than your other shots (median ${Math.round(median)} s).`
      );
    }
  }
  const derekAnswer = latestDerekAnswer(shot);
  const claude = readClaudeNote(shot);
  return {
    shotId: shot.id,
    weight: stats.endWeight == null ? '--' : stats.endWeight.toFixed(1),
    meta: `${formatGrams(recipe.dose)} in${duration != null ? `, ${Math.round(duration)} s` : ''}`,
    notes,
    taste: readTaste(shot),
    source: input.adviceSource ?? 'derek',
    derek: {
      enabled: input.derekEnabled === true,
      answer: derekAnswer
        ? {
            prose: derekAnswer.answer,
            suggestions: derekAnswer.suggestions.map((suggestion) => suggestionTitle(suggestion)),
            when: shotDateShortLabel(derekAnswer.at)
          }
        : null
    },
    claude: claude ? { lines: claude.lines, suggestion: claude.suggestion, when: claude.at ? shotDateShortLabel(claude.at) : null } : null
  };
}

function stageShotLabel(shot: ShotRecord): string {
  const date = shotDateShortLabel(shot.timestamp);
  const time = new Date(shot.timestamp);
  const clock = Number.isNaN(time.valueOf()) ? '' : time.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return [date, clock].filter(Boolean).join(' ');
}

function stageLastShot(shot: ShotRecord): BrewStageModel['last'] {
  const recipe = recipeFromShot(shot);
  const stats = buildShotStats(shot);
  const duration = shotDurationLabel(shot);
  const facts: Array<[string, string]> = [];
  if (duration) facts.push(['Time', duration]);
  if (stats.peakPressure != null) facts.push(['Peak pressure', `${stats.peakPressure.toFixed(1)} bar`]);
  if (stats.avgFlow != null) facts.push(['Avg flow', `${stats.avgFlow.toFixed(1)} ml/s`]);
  if (stats.avgTemperature != null) facts.push(['Avg temp', `${stats.avgTemperature.toFixed(1)}°C`]);
  const date = shotDateShortLabel(shot.timestamp);
  return {
    id: shot.id,
    label: date ? `Last shot, ${date}` : 'Last shot',
    weight: stats.endWeight == null ? '--' : stats.endWeight.toFixed(1),
    sub: `${shotRecipeDisplay(shot, recipe)}${duration ? ` in ${duration}` : ''}`,
    facts
  };
}

// Cup-weight curve of a saved shot, as {t seconds, grams} samples.
const sparkCache = new WeakMap<ShotRecord, Array<{ t: number; g: number }>>();
function sparkSamples(shot: ShotRecord): Array<{ t: number; g: number }> {
  const cached = sparkCache.get(shot);
  if (cached) return cached;
  const weight = buildShotGraphModel(shot).series.find((item) => item.key === 'weight');
  const samples = (weight?.samples ?? []).map((sample) => ({ t: sample.t, g: sample.rawValue }));
  sparkCache.set(shot, samples);
  return samples;
}

function sparkPoints(samples: Array<{ t: number; g: number }>, span: number): string | null {
  if (samples.length < 2) return null;
  const top = Math.max(40, ...samples.map((sample) => sample.g));
  const step = Math.max(1, Math.floor(samples.length / 60));
  return samples
    .filter((_, index) => index % step === 0)
    .map((sample) => `${((sample.t / span) * 100).toFixed(1)},${(26 - (sample.g / top) * 24).toFixed(1)}`)
    .join(' ');
}
