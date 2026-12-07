import { escapeAttr, escapeHtml } from '../components/html';
import { icon } from '../components/icons';
import type { WorkbenchHeroViewModel, WorkbenchRecipeViewModel } from './workbenchView';
import { renderStageRail, type LiveStagesView } from './stageRail';

/**
 * The brew screen, drawn from the "Brew (Sid)" mock rather than Beanie's
 * controls: a recipe rail on the left, the stage (phases, graph, last shot,
 * earlier shots) on the right. Markup uses its own `bs-` classes and keeps
 * only the hooks the app needs: data-action / data-field names, and the
 * `detail-canvas` and stage-rail ids.
 */
export interface BrewStageModel {
  stages: LiveStagesView | null;
  last: {
    id: string;
    label: string;
    weight: string;
    sub: string;
    facts: Array<[string, string]>;
  } | null;
  /** Shot drawn dashed behind the chart, e.g. "Dec 6 10:55 AM". */
  ghostLabel: string | null;
  tiles: Array<{ id: string; when: string; recipe: string; spark: string | null; ghost: boolean; taste: string | null }>;
  /** Post-shot panel for the shot on show; null when there is no shot yet. */
  after: BrewAfterModel | null;
}

export interface BrewAfterModel {
  shotId: string;
  weight: string;
  meta: string;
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

const CHEVRON = icon('chevron-right');

function beanFacts(hero: WorkbenchHeroViewModel): string {
  const lines: string[] = [];
  const stock = [hero.remaining ? `${hero.remaining} left` : null, hero.shotsLeft ? hero.shotsLeft.replace(/^~/, 'about ') : null]
    .filter(Boolean)
    .join(', ');
  if (stock) lines.push(`${stock}.`);
  const days = hero.age?.match(/^(\d+)\s*d/);
  if (days) lines.push(`Roasted ${days[1]} days ago.`);
  else if (hero.age) lines.push(`${hero.age}.`);
  return lines.map(escapeHtml).join('<br>');
}

export function renderBrewRail(hero: WorkbenchHeroViewModel, recipe: WorkbenchRecipeViewModel): string {
  const draft = recipe.draft;
  const tweak = recipe.derekTweak ?? null;
  const mark = (control: string) => (derekMarkFor(tweak, control) ? ' derek-changed' : '');
  const revert = tweak
    ? `<button type="button" class="bs-revert" data-action="derek-revert-tweak" title="${escapeAttr(`Revert: ${tweak.summary}`)}" aria-label="${escapeAttr(`Revert Derek tweak: ${tweak.summary}`)}">Revert tweak</button>`
    : '';
  return `
    <aside class="bs-rail" aria-label="Recipe">
      <section class="bs-bean">
        <h1><button type="button" class="bs-link" data-action="open-bean-picker" aria-label="${escapeAttr(`${hero.beanName}, change bean`)}"><span class="bs-bean-name">${escapeHtml(hero.beanName)}</span>${CHEVRON}</button></h1>
        ${beanFacts(hero) ? `<p>${beanFacts(hero)}</p>` : ''}
      </section>
      <section class="bs-dials" aria-label="Recipe dials">
        ${dial('Dose', 'dose', numberText(draft.dose), 'g', 0.5, mark('dose'), `<button type="button" class="bs-scale" data-action="dose-from-scale" title="Set dose to the weight on the scale" aria-label="Set dose to the weight on the scale">Use scale</button>`)}
        ${dial('Yield', 'yield', numberText(draft.yield), 'g', 1, mark('yield'), '', recipe.weightStopDisabled === true ? 'no auto-stop' : null)}
        ${dial('Temp', 'temperature', recipe.brewTempLabel, '°C', 0.5, mark('temp'))}
        ${dial('Ratio', 'ratio', recipe.ratioLabel, '', 0.1, '')}
        ${dial('Flow', 'pourFlow', recipe.pourFlowLabel ?? null, 'ml/s', 0.1, '')}
      </section>
      <div class="bs-profile${mark('profile')}">
        <button type="button" class="bs-link small" data-action="open-profile-picker" aria-label="${escapeAttr(`${draft.profileTitle ?? 'No profile'}, change profile`)}"><span>${escapeHtml(draft.profileTitle ?? 'No profile')}</span>${CHEVRON}</button>
        <span class="bs-profile-meta">${draft.grinderSetting ? `Grind ${escapeHtml(draft.grinderSetting)}` : ''}${revert}</span>
      </div>
    </aside>
  `;
}

function numberText(value: number | null | undefined): string {
  return value == null ? '--' : value.toString();
}

// One dial is one row: its name, a minus / number / plus stepper, and (for
// dose) the Use scale button. A null value dims the row, e.g. Flow on a
// pressure-led profile that has no pour flow to set.
function dial(
  label: string,
  field: string,
  value: string | null,
  unit: string,
  step: number,
  markClass: string,
  extra = '',
  note: string | null = null
): string {
  const off = value == null;
  const dis = off ? ' disabled' : '';
  const shown = off ? '&ndash;' : escapeHtml(value);
  return `
    <div class="bs-dial${markClass}${off ? ' is-off' : ''}${extra ? ' has-extra' : ''}" data-dial="${escapeAttr(field)}">
      <span class="bs-lab">${escapeHtml(label)}${note ? `<em class="bs-note">${escapeHtml(note)}</em>` : ''}</span>
      <div class="bs-step">
        <button type="button"${dis} class="bs-nudge" data-action="adjust" data-field="${escapeAttr(field)}" data-delta="${-step}" aria-label="Decrease ${escapeAttr(label)}">&minus;</button>
        <button type="button"${dis} class="bs-val" data-action="edit-field" data-field="${escapeAttr(field)}"${off ? ' title="This profile is pressure-led, so it has no pour flow to set"' : ''}><span>${shown}</span>${unit && !off ? `<small>${escapeHtml(unit)}</small>` : ''}</button>
        <button type="button"${dis} class="bs-nudge" data-action="adjust" data-field="${escapeAttr(field)}" data-delta="${step}" aria-label="Increase ${escapeAttr(label)}">+</button>
      </div>
      ${extra}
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
  const afterHtml = stage.after ? renderAfter(stage.after) : '';
  return `
    <section class="bs-stage" aria-label="Brew">
      ${renderStageRail(stage.stages, 'home-stage-rail')}
      <div class="bs-chart-row${afterHtml ? ' has-after' : ''}">
        <div class="bs-chart-col">
          <div class="bs-chart">
            ${
              stage.last
                ? `<canvas id="detail-canvas" class="live-canvas detail-canvas stage-canvas" data-action="shot-stages" role="button" aria-label="Show shot stages" title="Show shot stages"></canvas>
                   ${stage.ghostLabel ? `<span class="bs-ghost-chip">Dashed: ${escapeHtml(stage.ghostLabel)}</span>` : ''}`
                : '<p class="bs-empty">Pull a shot and its graph shows up here.</p>'
            }
          </div>
          ${stage.after && stage.after.notes.length > 0 ? `<div class="bs-notes"><h3>What the shot did</h3><ul>${stage.after.notes.map((note) => `<li>${note}</li>`).join('')}</ul></div>` : ''}
        </div>
        ${afterHtml}
      </div>
      <div class="bs-earlier" aria-label="Earlier shots">
        <h2>Earlier</h2>
        ${stage.tiles.map(renderTile).join('')}
      </div>
    </section>
  `;
}

const TASTE_LABEL = { sour: 'Sour', good: 'Good', bitter: 'Bitter' } as const;

// Post-shot panel: the result, how it tasted, and advice from Derek or Claude.
function renderAfter(after: BrewAfterModel): string {
  const seg = (['sour', 'good', 'bitter'] as const)
    .map(
      (taste) =>
        `<button type="button" data-action="set-shot-taste" data-id="${escapeAttr(after.shotId)}" data-value="${taste}" aria-pressed="${after.taste === taste}">${TASTE_LABEL[taste]}</button>`
    )
    .join('');
  const tab = (source: 'derek' | 'claude', label: string, pip: boolean) =>
    `<button type="button" role="tab" data-action="set-advice-source" data-value="${source}" aria-selected="${after.source === source}">${label}${pip ? '<i class="bs-pip" aria-label="has a note"></i>' : ''}</button>`;
  return `
    <section class="bs-after" aria-label="Shot result">
      <div class="bs-result"><b>${escapeHtml(after.weight)}<small>g</small></b><span>${escapeHtml(after.meta)}</span></div>
      <div class="bs-taste">
        <h3>How did it taste?</h3>
        <div class="bs-spectrum" aria-hidden="true"></div>
        <div class="bs-seg" role="group" aria-label="Taste">${seg}</div>
      </div>
      <div class="bs-advice">
        <div class="bs-tabs" role="tablist" aria-label="Suggestion source">
          ${tab('derek', 'Derek', after.derek.answer != null)}${tab('claude', 'Claude', after.claude != null)}
        </div>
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
    <p class="bs-empty-note">Ask Derek about this shot and he will suggest one change for the next one.</p>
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
