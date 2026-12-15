import type { MachineSnapshot, ScaleSnapshot } from '../api/types';

// Shared contract between the live-shot data layer and the canvas renderer.
// Mirrors ShotGraphModel but uses a canvas-friendly point list instead of SVG
// samples, and reads live machine / scale snapshots instead of stored
// ShotMeasurement records.

export type ShotGraphSeriesKey =
  | 'pressure'
  | 'flow'
  | 'targetPressure'
  | 'targetFlow'
  | 'groupTemperature'
  | 'targetTemperature'
  | 'weightFlow'
  | 'weight';

export const LIVE_BREW_SERIES = {
  pressure: { label: 'Pressure', unit: 'bar', color: '#1875d1' },
  flow: { label: 'Flow', unit: 'ml/s', color: '#008b68' },
  weight: { label: 'Yield', unit: 'g', color: '#a247c5' },
  groupTemperature: { label: 'Temp', unit: '°C', color: '#e15322' }
} as const;

export type LiveBrewSeriesKey = keyof typeof LIVE_BREW_SERIES;

export function isLiveBrewSeries(key: string): key is LiveBrewSeriesKey {
  return Object.prototype.hasOwnProperty.call(LIVE_BREW_SERIES, key);
}

export interface LiveChartPoint {
  t: number;
  value: number;
}

export interface LiveChartSeries {
  key: ShotGraphSeriesKey;
  label: string;
  shortLabel: string;
  color: string;
  dashArray?: string;
  /** Stroke width override; defaults to the renderer's solid/dashed widths. */
  width?: number;
  /** Set false to draw the series without a legend entry (e.g. overlays). */
  legend?: boolean;
  points: LiveChartPoint[];
}

export interface LiveChartMarker {
  t: number;
  label: string;
}

export interface LiveChartModel {
  series: LiveChartSeries[];
  markers: LiveChartMarker[];
  maxTime: number;
  maxY: number;
  /** Labels a second, right-hand axis: its tick = the left tick x factor. */
  rightAxis?: { factor: number; unit: string; temperature?: { min: number; max: number } };
  /** Playhead time for the live brew chart. */
  liveTime?: number;
}

export interface LiveSeriesDefinition {
  key: ShotGraphSeriesKey;
  label: string;
  shortLabel: string;
  color: string;
  dashArray?: string;
  // Pull the raw value for this series from the latest machine / scale frame.
  value: (
    machine: MachineSnapshot | null | undefined,
    scale: ScaleSnapshot | null | undefined
  ) => number | null;
  // Optional display scaling so heterogeneous units share one Y axis.
  scale?: (value: number) => number;
}

// Colors, labels and scaling match shotGraphModel.ts so the live chart and the
// historical SVG chart read identically.
export const LIVE_SERIES: LiveSeriesDefinition[] = [
  {
    key: 'pressure',
    label: 'Pressure',
    shortLabel: 'Pressure',
    color: '#85386b',
    value: (machine) => numeric(machine?.pressure)
  },
  {
    key: 'flow',
    label: 'Flow',
    shortLabel: 'Flow',
    color: '#0e7c80',
    value: (machine) => numeric(machine?.flow)
  },
  {
    key: 'targetPressure',
    label: 'Target pressure',
    shortLabel: 'Target pressure',
    color: '#c79bb8',
    dashArray: '6 5',
    value: (machine) => numeric(machine?.targetPressure)
  },
  {
    key: 'targetFlow',
    label: 'Target flow',
    shortLabel: 'Target flow',
    color: '#7fbcbd',
    dashArray: '6 5',
    value: (machine) => numeric(machine?.targetFlow)
  },
  {
    key: 'groupTemperature',
    label: 'Temp / 10',
    shortLabel: 'Temp / 10',
    color: '#b9770e',
    value: (machine) => numeric(machine?.groupTemperature) ?? numeric(machine?.mixTemperature),
    scale: (value) => value / 10
  },
  {
    key: 'targetTemperature',
    label: 'Target temp /10',
    shortLabel: 'Target temp',
    color: '#dcb877',
    dashArray: '6 5',
    value: (machine) =>
      numeric(machine?.targetGroupTemperature) ?? numeric(machine?.targetMixTemperature),
    scale: (value) => value / 10
  },
  {
    key: 'weightFlow',
    label: 'Weight flow',
    shortLabel: 'Weight flow',
    color: '#16222a',
    value: (_machine, scale) => numeric(scale?.weightFlow)
  },
  {
    // Cup weight, plotted /4 so 48 g tops out at the 12 bar axis; the stage
    // chart labels it in grams on the right-hand axis.
    key: 'weight',
    label: 'Cup g / 4',
    shortLabel: 'Cup g / 4',
    color: '#16222a',
    value: (_machine, scale) => numeric(scale?.weight),
    scale: (value) => value / 4
  }
];

function numeric(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
