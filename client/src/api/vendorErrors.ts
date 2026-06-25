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
  if (msg === 'FEATURE_DISABLED') {
    return (err as any)?.response?.data?.message || 'This feature is disabled for this event.';
  }
  return msg;
}
