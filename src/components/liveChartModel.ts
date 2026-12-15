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
  'weight',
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

// Keep cached samples in their original units until both shots are known.
// The reference must use the same temperature range and yield scale.
function brewAxes(model: LiveChartModel): LiveChartModel {
  let maxY = Math.max(12, model.maxY);
  let minTemp = 80;
  let maxTemp = 96;
  for (const { key, points } of model.series) {
    for (const { value } of points) {
      if (key === 'groupTemperature' || key === 'targetTemperature') {
        minTemp = Math.min(minTemp, value * 10);
        maxTemp = Math.max(maxTemp, value * 10);
      } else {
        maxY = Math.max(maxY, value);
      }
    }
  }
  maxY = Math.ceil(maxY / 4) * 4;
  const temperature = { min: Math.floor(minTemp / 4) * 4, max: Math.ceil(maxTemp / 4) * 4 };
  const series = model.series.map((item) => {
    if (item.key !== 'groupTemperature' && item.key !== 'targetTemperature') return item;
    const points = item.points.map(({ t, value }) => ({
      t, value: (value * 10 - temperature.min) * maxY / (temperature.max - temperature.min)
    }));
    return { ...item, points };
  });
  return { ...model, series, maxY, rightAxis: { factor: 4, unit: 'g', temperature } };
}

function brewSeries(item: LiveChartSeries): LiveChartSeries {
  if (!isLiveBrewSeries(item.key)) return item;
  const { color, label } = LIVE_BREW_SERIES[item.key];
  return { ...item, color, label, shortLabel: label };
}

export function historyChartModel(primary: LiveChartModel, comparison: LiveChartModel | null = null): LiveChartModel {
  const prepare = (model: LiveChartModel) => ({
    ...model,
    series: model.series.map((item) => {
      switch (item.key) {
        case 'targetPressure': return { ...item, color: LIVE_BREW_SERIES.pressure.color };
        case 'targetFlow': return { ...item, color: LIVE_BREW_SERIES.flow.color };
        case 'targetTemperature': return { ...item, color: LIVE_BREW_SERIES.groupTemperature.color, label: 'Target temp' };
        case 'weightFlow': return { ...item, color: '#987514' };
        default: return brewSeries(item);
      }
    })
  });
  return brewAxes(comparison ? overlayComparisonModel(prepare(primary), prepare(comparison)) : prepare(primary));
}

export function stageOverlayModel(
  model: LiveChartModel,
  ghost: LiveChartModel | null,
  hidden: readonly LiveBrewSeriesKey[] = []
): LiveChartModel {
  const visible = (source: LiveChartModel) => source.series
    .filter(({ key }) => isLiveBrewSeries(key) && !hidden.includes(key))
    .map(brewSeries);
  const traces = ghost ? visible(ghost).map((item) => ({
    ...item, color: item.color + 'ad', dashArray: '5 4', width: 1.5, legend: false
  })) : [];
  return brewAxes({
    ...model,
    series: [...traces, ...visible(model)],
    maxTime: Math.max(model.maxTime, ghost?.maxTime ?? 0)
  });
}

export function liveBrewChartModel(
  model: LiveChartModel,
  ghost: LiveChartModel | null,
  hidden: readonly LiveBrewSeriesKey[],
  liveTime: number
): LiveChartModel {
  return { ...stageOverlayModel(model, ghost, hidden), maxTime: model.maxTime, liveTime };
}

function fadeColor(color: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? `${color}${OVERLAY_ALPHA}` : color;
}
