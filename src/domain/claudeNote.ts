import type { ShotRecord } from '../api/types';

// A note written back to a shot from a Claude Code analysis session, under
// `annotations.extras.claude`. The skin only reads it; the writer is whatever
// session analysed the shot (PUT /api/v1/shots/{id}). Shape:
//
//   extras.claude = {
//     at: "2026-12-07T10:31:00Z",
//     lines: ["You marked it sour.", "Dose was 15.8 g, 0.8 g over your usual."],
//     suggestion: { title: "Dose 15.8 → 15.0 g", why: "Back to your usual dose." }
//   }
export interface ClaudeNote {
  at: string | null;
  lines: string[];
  suggestion: { title: string; why: string } | null;
}

export function readClaudeNote(shot: ShotRecord | null | undefined): ClaudeNote | null {
  const raw = shot?.annotations?.extras?.claude;
  if (raw == null || typeof raw !== 'object') return null;
  const note = raw as Record<string, unknown>;
  const lines = Array.isArray(note.lines) ? note.lines.filter((line): line is string => typeof line === 'string' && line.trim() !== '') : [];
  const suggestion = note.suggestion != null && typeof note.suggestion === 'object' ? (note.suggestion as Record<string, unknown>) : null;
  const title = typeof suggestion?.title === 'string' ? suggestion.title : null;
  if (lines.length === 0 && !title) return null;
  return {
    at: typeof note.at === 'string' ? note.at : null,
    lines,
    suggestion: title ? { title, why: typeof suggestion?.why === 'string' ? suggestion.why : '' } : null
  };
}
