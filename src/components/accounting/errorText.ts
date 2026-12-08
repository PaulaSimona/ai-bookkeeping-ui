// S98 FX-UI (AM-110 #2 item 1): the words of a refusal, whatever its shape.
// DRF sends field errors as arrays of sentences, but `detail` (403, 409) is a
// single string: indexing it with [0] showed only its first letter ("T").
// A string is shown whole; an array shows its first sentence; anything else
// shows nothing.
export const errorText = (value: unknown): string | undefined => {
  if (typeof value === 'string') return value || undefined;
  if (Array.isArray(value)) {
    const first = value[0];
    return typeof first === 'string' && first ? first : undefined;
  }
  return undefined;
};
