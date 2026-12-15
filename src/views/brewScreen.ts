import { LIVE_BREW_SERIES } from '../domain/liveChartModel';
import { escapeAttr, escapeHtml } from '../components/html';
import { icon } from '../components/icons';
import type { WorkbenchHeroViewModel, WorkbenchRecipeViewModel } from './workbenchView';
import { renderStageRail, type LiveStagesView } from './stageRail';

export interface BrewStageModel {
  stages: LiveStagesView | null;
  ghostLabel: string | null;
  tiles: Array<{ id: string; when: string; recipe: string; spark: string | null; ghost: boolean; taste: string | null }>;
  after: BrewAfterModel | null;
}

export interface BrewAfterModel {
  shotId: string;
  when: string;
  facts: Array<{ label: string; value: string; unit: string; detail?: string }>;
  busy?: boolean;
  /** What the shot did, one plain sentence each. */
  notes: string[];
  taste: 'sour' | 'good' | 'bitter' | null;
  source: 'derek' | 'claude';
  derek: {
    enabled: boolean;
    /** Saved Derek answer for this shot, if one was asked for. */
    answer: { prose: string; suggestions: string[]; when: string | null } | null;
  };
  claude: { lines: string[]; suggestion: { title: string; why: string } | null; when: string | null } | null;
}

export interface BrewScreenModel {
  hero: WorkbenchHeroViewModel;
  recipe: WorkbenchRecipeViewModel;
  stage: BrewStageModel;
}

export function renderBrewScreen(model: BrewScreenModel): string {
  return `
    <section class="bs-layout">
      ${renderBrewRail(model.hero, model.recipe)}
      ${renderBrewStage(model.stage)}
    </section>
  `;
}

const CHEVRON = icon('chevron-down');

export function renderBrewRail(hero: WorkbenchHeroViewModel, recipe: WorkbenchRecipeViewModel): string {
  const { draft, derekTweak: tweak } = recipe;
  const stock = [hero.remaining && `${hero.remaining} left`, hero.shotsLeft].filter(Boolean).join(' · ');
  const origin = [hero.origin ?? hero.roaster, hero.age && `Roasted ${hero.age.replace(/^(\d+)d$/, '$1 days ago')}`].filter(Boolean).join(' · ');
  const mark = (control: string) => derekMarkFor(tweak, control) ? ' derek-changed' : '';
  const flow = recipe.pourFlowLabel ?? null;
  return `
    <aside class="bs-rail" aria-label="Recipe">
      <section class="bs-dials" aria-label="Recipe dials">
        ${dial('Dose', 'dose', draft.dose?.toFixed(1) ?? '--', 'g', 5, 35, 0.1, mark('dose'),
          `<button type="button" class="bs-scale" data-action="dose-from-scale" title="Use scale" aria-label="Set dose to the weight on the scale">${icon('scale')}</button>`)}
        ${dial('Yield', 'yield', draft.yield?.toString() ?? '--', 'g', 5, 80, 0.1, mark('yield'), '', recipe.weightStopDisabled ? 'no auto-stop' : null)}
        ${dial('Temperature', 'temperature', recipe.brewTempLabel, '°C', 70, 110, 0.5, mark('temp'))}
        ${dial('Ratio', 'ratio', recipe.ratioLabel, '', 1, 4, 0.1, '')}
        ${dial('Flow', 'pourFlow', flow, 'ml/s', 0.1, 6, 0.1, '')}
      </section>
      <section class="bs-coffee" aria-label="Coffee">
        <div class="bs-coffee-head"><h2>Coffee</h2><span>${escapeHtml(stock)}</span></div>
        <button type="button" class="bs-select" data-action="open-bean-picker" aria-label="${escapeAttr(`${hero.beanName}, change bean`)}">
          <span class="bs-select-icon bean">${icon('bean')}</span>
          <span class="bs-select-copy"><strong class="bs-bean-name">${escapeHtml(hero.beanName)}</strong>${origin ? `<small>${escapeHtml(origin)}</small>` : ''}</span>
          ${CHEVRON}
        </button>
        <button type="button" class="bs-select${mark('profile')}" data-action="open-profile-picker" aria-label="${escapeAttr(`${draft.profileTitle ?? 'No profile'}, change profile`)}">
          <span class="bs-select-icon profile">${icon('waves')}</span>
          <span class="bs-select-copy"><strong>${escapeHtml(draft.profileTitle ?? 'No profile')}</strong>${hero.roastLevel || draft.grinderSetting ? `<small>${escapeHtml([hero.roastLevel, draft.grinderSetting && `Grind ${draft.grinderSetting}`].filter(Boolean).join(' · '))}</small>` : ''}</span>
          ${CHEVRON}
        </button>
        ${tweak ? `<button type="button" class="bs-revert" data-action="derek-revert-tweak" title="${escapeAttr(`Revert: ${tweak.summary}`)}" aria-label="${escapeAttr(`Revert Derek tweak: ${tweak.summary}`)}">Revert Derek tweak</button>` : ''}
      </section>
      <div class="bs-recipe-status" role="status">${escapeHtml(recipe.notice ?? '')}</div>
    </aside>
  `;
}

function dial(
  label: string,
  field: string,
  value: string | null,
  unit: string,
  min: number,
  max: number,
  step: number,
  markClass: string,
  extra = '',
  note: string | null = null
): string {
  const off = value == null;
  const numericValue = value == null || value === '--' ? null : Number(value.replace(/^1:/, ''));
  // Keep imported recipes in view even when they exceed the usual dial span.
  const start = numericValue == null ? min : Math.min(min, numericValue);
  const end = numericValue == null ? max : Math.max(max, numericValue);
  const position = numericValue == null ? 0 : (numericValue - start) / (end - start) * 100;
  const disabled = off || (field === 'ratio' && numericValue == null);
  return `
    <div class="bs-dial${markClass}${off ? ' is-off' : ''}" data-dial="${field}">
      <div class="bs-dial-head">
        <label for="bs-range-${field}">${label}</label>${extra}${note ? `<small>${escapeHtml(note)}</small>` : ''}
        <button type="button" class="bs-val" data-action="edit-field" data-field="${field}" aria-label="Edit ${label}" ${disabled ? 'disabled' : ''}><span data-range-value>${escapeHtml(value ?? '–')}</span>${unit ? `<small>${unit}</small>` : ''}</button>
      </div>
      <input id="bs-range-${field}" class="bs-range" type="range" data-action="brew-recipe-field" data-field="${field}" min="${start}" max="${end}" step="${step}" value="${numericValue ?? start}" style="--range-fill:${position}%" ${disabled ? 'disabled' : ''}>
    </div>
  `;
}

// Which recipe control carries a staged Derek change.
function derekMarkFor(tweak: WorkbenchRecipeViewModel['derekTweak'], control: string): boolean {
  const parameter = tweak?.parameter;
  if (!parameter) return false;
  if (control === 'dose' || control === 'yield') return parameter === control;
  if (control === 'temp') return parameter === 'brew_temperature';
  return control === 'profile' && !['grind', 'dose', 'yield', 'brew_temperature'].includes(parameter);
}

export function renderBrewStage(stage: BrewStageModel): string {
  const after = stage.after;
  return `
    <section class="bs-stage" aria-label="Brew">
      <div class="bs-stage-head">
        <h2>Last extraction</h2>
        ${after ? renderTaste(after) : ''}
        ${after?.when ? `<span class="bs-shot-time">${icon('timer')}${escapeHtml(after.when)}</span>` : ''}
      </div>
      ${after ? `<div class="bs-results">${after.facts.map(({ label, value, unit, detail }) => `
        <article class="bs-result"><h3>${escapeHtml(label)}</h3>
          <div><strong>${escapeHtml(value)}</strong> ${unit ? `<small>${escapeHtml(unit)}</small>` : ''}</div>
          ${detail ? `<p>${escapeHtml(detail)}</p>` : ''}
        </article>`).join('')}</div>` : ''}
      <section class="bs-chart-card" aria-label="Extraction curve">
        <div class="bs-chart-head">
          <div><h3>Extraction curve</h3>${stage.ghostLabel ? `<p>Dashed: ${escapeHtml(stage.ghostLabel)}</p>` : ''}</div>
          ${after ? `<div class="bs-chart-legend">${Object.values(LIVE_BREW_SERIES).map(({ label, color, unit }) =>
            `<span style="--series-color:${color}">${label} · ${unit}</span>`
          ).join('')}</div>` : ''}
        </div>
        ${after ? `
          <div class="bs-chart"><canvas id="detail-canvas" class="live-canvas detail-canvas stage-canvas" data-action="shot-stages" aria-label="Pressure, flow, yield and temperature chart"></canvas></div>
          <button type="button" class="bs-replay" data-action="shot-stages">Show shot stages</button>
        ` : '<p class="bs-empty">Your next shot will appear here.</p>'}
      </section>
      ${after ? renderAnalysis(after) : ''}
      ${stage.stages?.steps.length || stage.tiles.length ? `<div class="bs-inspect">
        ${stage.stages?.steps.length ? `<details data-remember-open class="bs-disclosure" id="brew-profile-phases"><summary>Profile phases</summary>${renderStageRail(stage.stages, 'home-stage-rail')}</details>` : ''}
        ${stage.tiles.length ? `<details data-remember-open class="bs-disclosure" id="brew-earlier-shots"><summary>Compare earlier shots</summary><div class="bs-earlier">${stage.tiles.map(renderTile).join('')}</div></details>` : ''}
      </div>` : ''}
    </section>
  `;
}

const TASTE_LABEL = { sour: 'Sour', good: 'Good', bitter: 'Bitter' } as const;

function renderTaste(after: BrewAfterModel): string {
  return `<div class="bs-seg" role="group" aria-label="How did it taste?">
    ${(['sour', 'good', 'bitter'] as const).map((taste) =>
      `<button type="button" data-action="set-shot-taste" data-id="${escapeAttr(after.shotId)}" data-value="${taste}" aria-pressed="${after.taste === taste}" ${after.busy ? 'disabled' : ''}>${TASTE_LABEL[taste]}</button>`
    ).join('')}
  </div>`;
}

function renderAnalysis(after: BrewAfterModel): string {
  const tab = (source: 'derek' | 'claude', label: string, hasNote: boolean) =>
    `<button type="button" data-action="set-advice-source" data-value="${source}" aria-pressed="${after.source === source}">${label}${hasNote ? '<i class="bs-pip" aria-label="has a note"></i>' : ''}</button>`;
  return `
    <section class="bs-analysis" aria-label="Shot analysis">
      <span class="bs-analysis-icon">${icon('sparkles')}</span>
      <div class="bs-analysis-copy">
        <div class="bs-analysis-head">
          <h3>Shot analysis</h3>
          <div class="bs-tabs" role="group" aria-label="Suggestion source">
            ${tab('derek', 'Derek', after.derek.answer != null)}${tab('claude', 'Claude', after.claude != null)}
          </div>
        </div>
        ${after.notes.length ? `<p class="bs-prose bs-summary">${escapeHtml(after.notes.join(' '))}</p>` : ''}
        <div class="bs-advice-body">${after.source === 'derek' ? renderDerek(after) : renderClaude(after)}</div>
      </div>
    </section>
  `;
}

function renderDerek(after: BrewAfterModel): string {
  const { enabled, answer } = after.derek;
  if (answer) {
    return `
      <p class="bs-prose">${escapeHtml(answer.prose)}</p>
      ${answer.suggestions.map((title) => `<div class="bs-sg"><b>${escapeHtml(title)}</b></div>`).join('')}
      <button type="button" class="bs-primary" data-action="derek-dial-in" data-id="${escapeAttr(after.shotId)}">Open Derek to apply</button>
      <p class="bs-src">Derek${answer.when ? `, ${escapeHtml(answer.when)}` : ''}. Saved on this shot.</p>`;
  }
  if (!enabled) return '<p class="bs-empty-note">Derek is not available on this machine.</p>';
  return `
    <button type="button" class="bs-primary" data-action="derek-dial-in" data-id="${escapeAttr(after.shotId)}">Ask Derek</button>`;
}

function renderClaude(after: BrewAfterModel): string {
  const note = after.claude;
  if (!note) return '<p class="bs-empty-note">Waiting for analysis. In Claude Code, ask it to look at this shot.</p>';
  return `
    <ul class="bs-lines">${note.lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>
    ${note.suggestion ? `<div class="bs-sg"><b>${escapeHtml(note.suggestion.title)}</b>${note.suggestion.why ? `<span>${escapeHtml(note.suggestion.why)}</span>` : ''}</div>` : ''}
    <p class="bs-src">Claude${note.when ? `, ${escapeHtml(note.when)}` : ''}. Written to the tablet from your analysis session.</p>`;
}

function renderTile(tile: BrewStageModel['tiles'][number]): string {
  const spark = tile.spark
    ? `<svg viewBox="0 0 100 26" preserveAspectRatio="none" aria-hidden="true"><polyline points="${escapeAttr(tile.spark)}" fill="none" stroke="currentColor" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`
    : '';
  return `
    <button type="button" class="bs-tile" data-action="set-ghost-shot" data-id="${escapeAttr(tile.id)}" aria-pressed="${tile.ghost}" title="Show this shot dashed behind the graph">
      <span class="bs-tile-when">${escapeHtml(tile.when)}${tile.taste ? ` <b>· ${escapeHtml(tile.taste)}</b>` : ''}</span>
      <span class="bs-tile-recipe">${escapeHtml(tile.recipe)}</span>
      ${spark}
    </button>
  `;
}
