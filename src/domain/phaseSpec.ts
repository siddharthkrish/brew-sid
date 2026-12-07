import type { Profile } from '../api/types';

/**
 * One line per profile step for the phase strip, e.g. "6 ml/s to 3 bar" or
 * "1.5 ml/s at 89°C, stops at 32 g". Built from the raw profile steps so the
 * strip shows what the machine will do, including the recipe's own overrides
 * (pour flow, brew temperature, yield) on the final pour step.
 */
export interface PhaseSpecOptions {
  /** Overrides the last step's flow when that step is flow-controlled. */
  pourFlow?: number | null;
  /** Overrides the temperature shown on the last step. */
  brewTemp?: number | null;
  /** Yield the shot stops at; omitted when the profile has no stop-at-weight. */
  stopWeight?: number | null;
}

export interface PhaseSpec {
  name: string;
  spec: string;
  /** Relative width in the strip: the step's duration, floored so short steps stay legible. */
  weight: number;
}

export function phaseSpecs(profile: Profile | null | undefined, options: PhaseSpecOptions = {}): PhaseSpec[] {
  if (!profile || !Array.isArray(profile.steps)) return [];
  const steps = profile.steps;
  return steps.map((raw, index) => {
    const step = (raw != null && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const last = index === steps.length - 1;
    const name = text(step.name) ?? text(step.title) ?? `Step ${index + 1}`;
    const flowControlled = step.pump === 'flow';
    const rate = flowControlled
      ? num(last && options.pourFlow != null ? options.pourFlow : step.flow)
      : num(step.pressure);
    const parts: string[] = [];
    if (rate != null) parts.push(`${trim(rate)} ${flowControlled ? 'ml/s' : 'bar'}`);

    const temperature = last && options.brewTemp != null ? options.brewTemp : num(step.temperature);
    if (last && temperature != null) parts[parts.length - 1] = `${parts[parts.length - 1] ?? ''} at ${trim(temperature)}°C`.trim();

    const exit = step.exit != null && typeof step.exit === 'object' ? (step.exit as Record<string, unknown>) : null;
    const exitValue = num(exit?.value);
    if (exit && exitValue != null) {
      const unit = exit.type === 'flow' ? 'ml/s' : 'bar';
      const word = exit.condition === 'under' ? 'until under' : 'to';
      parts.push(`${word} ${trim(exitValue)} ${unit}`);
    }
    const seconds = num(step.seconds);
    const stop = last && options.stopWeight != null && options.stopWeight > 0 ? `stops at ${trim(options.stopWeight)} g` : null;
    let spec = parts.join(' ');
    if (stop) spec = spec ? `${spec}, ${stop}` : stop;
    if (!stop && seconds != null && seconds > 0) spec = spec ? `${spec}, ${trim(seconds)} s` : `${trim(seconds)} s`;
    return { name, spec, weight: Math.max(8, seconds ?? 10) };
  });
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function trim(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10);
}
