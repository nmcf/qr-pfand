export function handleVendorApiError(
  err: unknown,
  onLockout: () => void,
): string {
  const msg =
    (err as any)?.response?.data?.error || (err as Error).message || 'UNKNOWN_ERROR';
  if (msg === 'VENDOR_NOT_ACTIVE') {
    onLockout();
    return 'VENDOR_NOT_ACTIVE';
  }
  return msg;
}
