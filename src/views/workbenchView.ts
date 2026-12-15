import type { MachineState, RecipeDraft } from '../api/types';
import { LIVE_BREW_SERIES, type LiveBrewSeriesKey } from '../domain/liveChartModel';
import type { TopbarViewModel } from '../render/topbarPresentation';
import { icon } from '../components/icons';
import { escapeAttr, escapeHtml } from '../components/html';
import { renderBrewScreen, type BrewStageModel } from './brewScreen';
import { renderStageRail, type LiveStagesView } from './stageRail';

export { renderStageRail } from './stageRail';
export type { LiveStageView, LiveStagesView } from './stageRail';

export interface WorkbenchTopbarViewModel {
  /** Complete atomic presentation for the morph-opaque telemetry island. */
  stats: TopbarViewModel;
  machineCommands: {
    available: boolean;
    current: MachineState;
    busy: boolean;
  };
  /** Wall-clock label (e.g. "14:05"), or null to hide the topbar clock.
   * The app patches #top-clock in place each minute. */
  clock: string | null;
  cleaningDue: boolean;
  asleep: boolean;
}

export interface WorkbenchHeroViewModel {
  beanName: string;
  roaster: string | null;
  age: string | null;
  origin?: string | null;
  roastLevel?: string | null;
  remaining: string | null;
  shotsLeft: string | null;
  beanId: string | null;
  /** One-tap switch tiles for the other beans in rotation (may be empty). */
  rotation: WorkbenchRotationTile[];
}

export interface WorkbenchRotationTile {
  id: string;
  name: string;
  /** Full "Roaster Name" label for the tooltip/aria — the button shows name only. */
  label: string;
  favorite: boolean;
}

export interface WorkbenchRecipeViewModel {
  draft: RecipeDraft;
  grinderStep: number;
  notice?: string | null;
  ratioLabel: string;
  brewTempLabel: string;
  /** Pour step flow in ml/s, or null when the profile has no flow-controlled pour. */
  pourFlowLabel?: string | null;
  /** A Derek change is staged for the next shot; offers one-tap revert and
   * highlights the control carrying the changed value. */
  derekTweak?: { summary: string; parameter: string | null } | null;
  /** The loaded profile turns stop-at-weight off (target_weight 0): the yield
   * stays recipe/ratio intent but is not armed on the machine. */
  weightStopDisabled?: boolean;
}

export interface WorkbenchViewModel {
  topbar: WorkbenchTopbarViewModel;
  hero: WorkbenchHeroViewModel;
  recipe: WorkbenchRecipeViewModel;
  /** The brew screen's stage (profile phases, last-shot graph, earlier shots). */
  stage: BrewStageModel;
}

export interface LivePanelViewModel {
  active: boolean;
  finalizing: boolean;
  busy: boolean;
  /** Reference-shot overlay: null when no usable reference shot exists. */
  ghost: { enabled: boolean; title: string } | null;
  /** The profile's stages for the rail beside the chart; null when unknown. */
  stages: LiveStagesView | null;
  embedded?: boolean;
  setup?: {
    facts: ReadonlyArray<{ label: string; value: string; unit?: string }>;
    targetYield: number | null;
    coffee: string;
    coffeeDetail: string;
    stock: string;
    shotsLeft: string;
    profile: string;
    profileDetail: string;
  };
  hiddenSeries?: readonly LiveBrewSeriesKey[];
}

export function renderWorkbench(model: WorkbenchViewModel, livePanel = ''): string {
  return `
    ${renderTopbar(model.topbar)}
    ${livePanel || `<main class="workbench brew-workbench">
      ${renderBrewScreen({ hero: model.hero, recipe: model.recipe, stage: model.stage })}
    </main>`}
  `;
}

export function renderPageHeader(title: string, back = 'workbench', actions = ''): string {
  return `
    <header class="page-head">
      <button class="page-back" data-action="go-view" data-value="${escapeAttr(back)}" aria-label="Back" title="Back">
        ${icon('chevron-left')}<span>Back</span>
      </button>
      <h1 class="page-title">${escapeHtml(title)}</h1>
      <div class="page-head-actions">${actions}</div>
    </header>
  `;
}

export function renderLivePanel(model: LivePanelViewModel): string {
  if (!model.active && !model.finalizing) return '';
  const setup = model.setup;
  return `
    <main class="live-panel${model.embedded ? ' live-panel-embedded' : ''}" aria-label="Live brew">
      ${setup ? renderLiveSetup(setup) : ''}
      <section class="live-card ${model.finalizing ? 'live-finalizing' : ''}">
        <section class="live-head" aria-label="Live telemetry">
          <div class="live-readouts" data-morph-skip="live-readouts">
            <div class="live-output" aria-label="Cup weight">
              <div><strong id="live-weight">--</strong> <small>g</small></div>
              ${setup?.targetYield ? `<div class="live-output-target">
                <progress id="live-weight-progress" value="0" max="${setup.targetYield}" aria-label="Cup weight towards target"></progress>
                <span>of ${setup.targetYield} g</span>
              </div>` : ''}
            </div>
            <div class="live-measurements">
              ${liveReadout('Time', 'live-time', '0.0', 's')}
              ${liveReadout('Pressure', 'live-pressure', '--', 'bar', 'pressure')}
              ${liveReadout('Flow', 'live-flow', '--', 'ml/s', 'flow')}
              ${liveReadout('Temp', 'live-temp', '--', '°C', 'groupTemperature')}
            </div>
          </div>
          <div class="live-title-row">
            ${model.ghost ? `<button type="button" class="live-ghost-button ${model.ghost.enabled ? 'active' : ''}" data-action="live-ghost-toggle"
              aria-pressed="${model.ghost.enabled}" aria-label="${escapeAttr(model.ghost.title)}" title="${escapeAttr(model.ghost.title)}">
              ${icon('ghost')}<span>Ghost</span>
            </button>` : ''}
            ${model.finalizing
              ? '<span class="live-saving" role="status" aria-label="Saving shot"><span class="live-spinner" aria-hidden="true"></span>Saving…</span>'
              : `<button type="button" class="live-stop-button" data-action="stop" aria-label="Stop shot" ${model.busy ? 'disabled' : ''}>
                ${icon('square')}<span>Stop</span>
              </button>`}
          </div>
        </section>
        ${renderStageRail(model.stages)}
        <section class="live-graph" aria-label="Live extraction chart">
          <div class="live-graph-head">
            <h2>Extraction curve</h2>
            <div class="live-series" role="group" aria-label="Graph series">
              ${Object.entries(LIVE_BREW_SERIES).map(([key, series]) =>
                `<button type="button" data-action="live-series-toggle" data-value="${key}" data-series="${key}" style="--series-color:${series.color}" aria-pressed="${!model.hiddenSeries?.includes(key as LiveBrewSeriesKey)}"><i></i>${series.label}</button>`
              ).join('')}
            </div>
          </div>
          <div class="live-axis-labels"><span>Bar / ml/s</span><span>Yield (g) · Temp (°C)</span></div>
          <div class="live-canvas-wrap">
            <canvas id="live-canvas" class="live-canvas" role="img" aria-label="Live pressure, flow, weight and temperature curves"></canvas>
          </div>
        </section>
      </section>
    </main>
  `;
}

function renderLiveSetup(setup: NonNullable<LivePanelViewModel['setup']>): string {
  return `
    <aside class="live-setup" aria-label="Brew setup">
      <section>
        <header><h2>Brew setup</h2><span>Targets</span></header>
        <dl class="live-setup-card live-targets">
          ${setup.facts.map(({ label, value, unit }) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}${unit ? ` <small>${escapeHtml(unit)}</small>` : ''}</dd></div>`).join('')}
        </dl>
      </section>
      <section>
        <h3>${icon('bean')} Coffee</h3>
        <div class="live-setup-card">
          <strong>${escapeHtml(setup.coffee)}</strong>
          ${setup.coffeeDetail ? `<p>${escapeHtml(setup.coffeeDetail)}</p>` : ''}
          ${setup.stock || setup.shotsLeft ? `<div class="live-coffee-stock"><span>${escapeHtml(setup.stock)}</span><span>${escapeHtml(setup.shotsLeft)}</span></div>` : ''}
        </div>
      </section>
      <section>
        <h3>${icon('sliders-horizontal')} Profile</h3>
        <div class="live-setup-card"><strong>${escapeHtml(setup.profile)}</strong>${setup.profileDetail ? `<p>${escapeHtml(setup.profileDetail)}</p>` : ''}</div>
      </section>
    </aside>
  `;
}

export function renderTopbar(model: WorkbenchTopbarViewModel): string {
  const powerAction = model.asleep ? 'wake' : 'sleep';
  const powerLabel = model.asleep ? 'Wake' : 'Sleep';
  const machineSettingsLabel = model.cleaningDue
    ? 'Water - steam, water, flush (cleaning due)'
    : 'Water - steam, water, flush';
  const stats = model.stats;
  return `
    <header class="topbar">
      <div class="top-inline">
        <div id="top-stats-island" class="top-stats" data-morph-skip="topbar-stats" aria-label="Machine metrics">
          ${topStat('Status', stats.machine, 'stat-machine')}
          ${topStat('Group', stats.group, 'stat-group')}
          ${topStat('Steam', stats.steam, 'stat-steam')}
          ${topStatButton('Water', stats.water, 'water-stat', 'stat-water')}
          ${topStatButton('Scale', stats.scale, 'scale-stat', 'stat-scale')}
        </div>
        ${renderShotCommand(model.machineCommands)}
        ${model.clock == null ? '' : `<div class="top-clock" id="top-clock" data-morph-skip="top-clock" aria-label="Clock">${escapeHtml(model.clock)}</div>`}
        <div class="top-icons" role="toolbar" aria-label="Skin actions">
          <button class="icon-tool icon-tool-labeled" data-action="go-view" data-value="history" aria-label="History" title="History">${icon('history')}<span class="icon-tool-label">History</span></button>
          <button class="icon-tool icon-tool-labeled ${model.cleaningDue ? 'has-badge' : ''}" data-action="open-machine-settings" aria-label="${escapeAttr(machineSettingsLabel)}" title="${escapeAttr(machineSettingsLabel)}">${icon('droplet')}<span class="icon-tool-label">Water</span>${model.cleaningDue ? '<span class="icon-tool-badge" aria-hidden="true"></span>' : ''}</button>
          <button class="icon-tool icon-tool-labeled ${model.asleep ? 'icon-tool-wake' : ''}" data-action="${powerAction}" aria-label="${powerLabel}" title="${powerLabel}">${icon('power')}<span class="icon-tool-label">${escapeHtml(powerLabel)}</span></button>
          <button class="icon-tool icon-tool-labeled" data-action="open-settings" aria-label="Settings" title="Settings">${icon('settings')}<span class="icon-tool-label">Settings</span></button>
        </div>
      </div>
    </header>
  `;
}

// Fallback shot trigger for machines without a GHC (and the simulator/demo).
// The steam/flush/hot-water fallbacks live on the machine page's lanes; the
// shot stays up here because brewing is the workbench's own live view.
function renderShotCommand(model: WorkbenchTopbarViewModel['machineCommands']): string {
  if (!model.available) return '';
  const active = model.current === 'espresso';
  const title = active ? 'Stop shot' : 'Shot';
  return `
    <button
      class="machine-command ${active ? 'active' : ''}"
      data-action="machine-command"
      data-value="espresso"
      aria-pressed="${active ? 'true' : 'false'}"
      aria-label="${escapeAttr(title)}"
      title="${escapeAttr(title)}"
      ${model.busy ? 'disabled' : ''}
    >
      ${icon('coffee')}
      <span>Shot</span>
    </button>
  `;
}

function topStat(label: string, stat: TopbarViewModel['machine'], id?: string): string {
  const idAttr = id ? ` id="${id}"` : '';
  return `<div class="${escapeAttr(stat.className)}" aria-label="${escapeAttr(stat.ariaLabel)}"><label>${escapeHtml(label)}</label><strong${idAttr}>${escapeHtml(stat.text)}</strong></div>`;
}

function topStatButton(label: string, stat: TopbarViewModel['water'], action: string, id?: string): string {
  const idAttr = id ? ` id="${id}"` : '';
  return `
    <button class="${escapeAttr(stat.className)}" data-action="${escapeAttr(action)}" aria-label="${escapeAttr(stat.ariaLabel)}" title="${escapeAttr(stat.title)}">
      <span class="top-stat-label">${escapeHtml(label)}</span>
      <strong${idAttr}>${escapeHtml(stat.text)}</strong>
    </button>
  `;
}

function liveReadout(label: string, id: string, value: string, unit: string, series?: LiveBrewSeriesKey): string {
  return `<div class="live-readout"${series ? ` data-series="${series}" style="--series-color:${LIVE_BREW_SERIES[series].color}"` : ''}>
    <span class="live-readout-label">${series ? '<i></i>' : ''}${escapeHtml(label)}</span>
    <div><strong id="${id}">${escapeHtml(value)}</strong> <small>${escapeHtml(unit)}</small></div>
  </div>`;
}
