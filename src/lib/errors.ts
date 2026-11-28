export function isDatabaseRejection(error: unknown): boolean {
  if (!error || typeof error !== 'object' || !('code' in error) || typeof error.code !== 'string') return false;
  return /^(?:[A-Z0-9]{5}|PGRST\d{3})$/.test(error.code);
}

export function errorMessage(error: unknown, fallback: string): string {
  return error && typeof error === 'object' && 'message' in error && typeof error.message === 'string' ? error.message : fallback;
}
