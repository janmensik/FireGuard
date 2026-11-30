/**
 * Extracts a safe, user-facing error message from an unknown thrown value.
 * Preserves server-supplied 4xx/validation messages while falling back to a clear
 * Czech default message for unexpected errors.
 */
export function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error) {
    const trimmed = error.message.trim();
    if (trimmed) return trimmed;
  }
  return fallback;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}
