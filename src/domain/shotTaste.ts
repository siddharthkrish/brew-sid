import type { ShotAnnotations, ShotRecord } from '../api/types';

// How a shot tasted, as one of three words. Stored on the shot under
// `annotations.extras.taste` (not `enjoyment`, which Beanie's 0-5 score owns),
// so it round-trips through the gateway like any other extra.
export type Taste = 'sour' | 'good' | 'bitter';

export const TASTES: readonly Taste[] = ['sour', 'good', 'bitter'];

export function readTaste(shot: ShotRecord | null | undefined): Taste | null {
  const raw = shot?.annotations?.extras?.taste;
  return raw === 'sour' || raw === 'good' || raw === 'bitter' ? raw : null;
}

export function annotationsWithTaste(
  annotations: ShotAnnotations | null | undefined,
  taste: Taste | null
): ShotAnnotations {
  const extras = { ...(annotations?.extras ?? {}) };
  if (taste) extras.taste = taste;
  else delete extras.taste;
  return { ...annotations, extras };
}

export function isTaste(value: unknown): value is Taste {
  return value === 'sour' || value === 'good' || value === 'bitter';
}
