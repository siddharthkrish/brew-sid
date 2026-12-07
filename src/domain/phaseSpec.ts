import type { Profile } from '../api/types';
import { profileBaseTemperature } from './beanWorkflow';

/**
 * One line per profile step for the phase strip, e.g. "6 ml/s to 3 bar" or
 * "1.5 ml/s at 89°C, stops at 32 g". Built from the raw profile steps so the
 * strip shows what the machine will do, including the recipe's own overrides
 * (pour flow, brew temperature, yield) on the final pour step.
 */
export interface PhaseSpecOptions {
  /** Overrides the last step's flow when that step is flow-controlled. */
  pourFlow?: number | null;
  /** Recipe base temperature after a dial adjustment. */
  brewTemp?: number | null;
  /** Yield the shot stops at; omitted when the profile has no stop-at-weight. */
  stopWeight?: number | null;
}

export interface PhaseSpec {
  name: string;
  spec: string;
}

export function phaseSpecs(profile: Profile | null | undefined, options: PhaseSpecOptions = {}): PhaseSpec[] {
  if (!profile || !Array.isArray(profile.steps)) return [];
  const steps = profile.steps;
  const baseTemperature = profileBaseTemperature(profile);
  const delta = options.brewTemp != null && baseTemperature != null ? options.brewTemp - baseTemperature : 0;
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

    const temperature = num(step.temperature);
    if (last && temperature != null) parts.push(`at ${trim(temperature + delta)}°C`);

    const exits: string[] = [];
    const exit = step.exit != null && typeof step.exit === 'object' ? (step.exit as Record<string, unknown>) : null;
    const exitValue = num(exit?.value);
    if (exit && exitValue != null && exitValue > 0) {
      const unit = exit.type === 'flow' ? 'ml/s' : 'bar';
      exits.push(`${exit.condition === 'under' ? 'below' : 'above'} ${trim(exitValue)} ${unit}`);
    }
    const seconds = num(step.seconds);
    const weight = num(step.weight);
    const volume = num(step.volume);
    if (seconds != null && seconds > 0) exits.push(`${trim(seconds)} s`);
    if (weight != null && weight > 0) exits.push(`${trim(weight)} g`);
    if (volume != null && volume > 0) exits.push(`${trim(volume)} ml`);
    if (last && options.stopWeight != null && options.stopWeight > 0 && options.stopWeight !== weight) {
      exits.push(`${trim(options.stopWeight)} g total`);
    }
    const spec = [parts.join(' '), exits.join(' or ')].filter(Boolean).join(' · ');
    return { name, spec };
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
