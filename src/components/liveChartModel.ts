import { isLiveBrewSeries, LIVE_BREW_SERIES, type LiveBrewSeriesKey } from '../domain/liveChartModel';
import type { ShotRecord } from '../api/types';
import type { LiveChartModel, LiveChartSeries, ShotGraphSeriesKey } from '../domain/liveChartModel';
import { buildShotGraphModel } from './shotGraphModel';

// Adapts a stored shot into the canvas chart model so the historical detail
// chart and the live chart share one renderer. Reuses buildShotGraphModel (the
// tested SVG model) and maps its samples onto canvas points.
export function chartModelFromShot(shot: ShotRecord | null): LiveChartModel {
  const model = buildShotGraphModel(shot);
  const series: LiveChartSeries[] = model.series.map((item) => ({
    key: item.key,
    label: item.label,
    shortLabel: item.shortLabel,
    color: item.color,
    dashArray: item.dashArray,
    points: item.samples.map((sample) => ({ t: sample.t, value: sample.value }))
  }));
  return {
    series,
    markers: model.markers.map((marker) => ({ t: marker.t, label: marker.label })),
    maxTime: model.maxTime,
    // Fixed 0-12 bar pressure axis, like the Decent app's espresso graph. Flow,
    // weight flow and temp/10 all fall under 12, so they share the scale cleanly.
    maxY: 12
  };
}

// Only the measured curves are overlaid; adding the comparison's dashed target
// lines as well would put up to fourteen lines on one plot.
const OVERLAY_SERIES_KEYS: ReadonlySet<ShotGraphSeriesKey> = new Set([
  'pressure',
  'flow',
  'weightFlow',
  'groupTemperature'
]);

/** Alpha suffix appended to 6-digit hex colors for overlay traces (~35%). */
const OVERLAY_ALPHA = '5a';

/**
 * Lay a second shot's measured curves underneath the primary model so the two
 * pulls can be read against each other: same colors, but faded, thinner, and
 * kept out of the legend. The time axis stretches to whichever shot ran longer.
 */
export function overlayComparisonModel(
  primary: LiveChartModel,
  comparison: LiveChartModel
): LiveChartModel {
  const overlay = comparison.series
    .filter((series) => OVERLAY_SERIES_KEYS.has(series.key))
    .map((series) => ({
      ...series,
      color: fadeColor(series.color),
      width: 1.4,
      legend: false
    }));
  return {
    series: [...overlay, ...primary.series],
    markers: primary.markers,
    maxTime: Math.max(primary.maxTime, comparison.maxTime),
    maxY: Math.max(primary.maxY, comparison.maxY)
  };
}

// The brew stage shows what matters during a pull: pressure, flow and cup
// weight (right axis, grams). Temperature and target lines stay on the history
// page's full chart.
const STAGE_SERIES_KEYS: ReadonlySet<ShotGraphSeriesKey> = new Set(['pressure', 'flow', 'weight']);
const GHOST_COLOR = '#51606a';

export function stageChartModel(model: LiveChartModel): LiveChartModel {
  const series = model.series
    .filter((item) => STAGE_SERIES_KEYS.has(item.key))
    .map((item) => (item.key === 'weight' ? { ...item, label: 'Cup g', shortLabel: 'Cup g' } : item));
  const peak = Math.max(0, ...series.flatMap((item) => item.points.map((point) => point.value)));
  return {
    ...model,
    series,
    maxY: Math.max(12, Math.ceil(peak / 2) * 2),
    rightAxis: { factor: 4, unit: 'g' }
  };
}

/** Lay a comparison shot behind the stage chart as dashed grey traces. */
export function stageOverlayModel(primary: LiveChartModel, ghost: LiveChartModel | null, extraction = false): LiveChartModel {
  const stage = extraction ? extractionChartModel(primary) : stageChartModel(primary);
  if (!ghost) return stage;
  const traces = ghost.series
    .filter((series) => STAGE_SERIES_KEYS.has(series.key) && (!extraction || series.key !== 'weight'))
    .map((series) => ({ ...series, color: GHOST_COLOR, dashArray: '5 4', width: 1.4, legend: false }));
  return { ...stage, series: [...traces, ...stage.series], maxTime: Math.max(stage.maxTime, ghost.maxTime) };
}

export function liveBrewChartModel(
  model: LiveChartModel,
  ghost: LiveChartModel | null,
  hidden: readonly LiveBrewSeriesKey[],
  liveTime: number
): LiveChartModel {
  let maxY = 12;
  let minTemp = 80;
  let maxTemp = 96;
  for (const { key, points } of [...model.series, ...(ghost?.series ?? [])]) {
    if (!isLiveBrewSeries(key)) continue;
    for (const { value } of points) {
      if (key === 'groupTemperature') {
        minTemp = Math.min(minTemp, value * 10);
        maxTemp = Math.max(maxTemp, value * 10);
      } else {
        maxY = Math.max(maxY, value);
      }
    }
  }
  maxY = Math.ceil(maxY / 4) * 4;
  const temperature = { min: Math.floor(minTemp / 4) * 4, max: Math.ceil(maxTemp / 4) * 4 };
  const visible = (series: LiveChartSeries[]) => series.flatMap((item) => {
    const key = item.key;
    if (!isLiveBrewSeries(key) || hidden.includes(key)) return [];
    const { color, label } = LIVE_BREW_SERIES[key];
    const points = key === 'groupTemperature'
      ? item.points.map(({ t, value }) => ({ t, value: (value * 10 - temperature.min) * maxY / (temperature.max - temperature.min) }))
      : item.points;
    return [{ ...item, color, label, shortLabel: label, points }];
  });
  const traces = ghost ? visible(ghost.series).map((item) => ({
    ...item, color: GHOST_COLOR, dashArray: '5 4', width: 1.3, legend: false
  })) : [];
  return {
    ...model,
    series: [...traces, ...visible(model.series)],
    maxY,
    rightAxis: { factor: 4, unit: 'g', temperature },
    liveTime
  };
}

function extractionChartModel(model: LiveChartModel): LiveChartModel {
  const series = model.series
    .filter(({ key }) => key === 'pressure' || key === 'flow')
    .map((item) => ({ ...item, color: item.key === 'pressure' ? '#426b80' : '#cc734e' }));
  return { ...model, series, rightAxis: undefined };
}

function fadeColor(color: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? `${color}${OVERLAY_ALPHA}` : color;
}
