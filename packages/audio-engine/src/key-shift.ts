export const MIN_KEY_SHIFT = -6;
export const MAX_KEY_SHIFT = 6;

export function clampKeyShift(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(MIN_KEY_SHIFT, Math.min(MAX_KEY_SHIFT, Math.round(value)));
}

export function formatKeyShift(value: number): string {
  const semitones = clampKeyShift(value);
  if (semitones === 0) return "原調";
  return semitones > 0 ? `+${semitones}` : `${semitones}`;
}
