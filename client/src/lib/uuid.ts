// Canonical wristband-UUID matchers. Two intents, previously copy-pasted with
// inconsistent anchoring across four files:
//   - isUuid(): the WHOLE (trimmed) string must be a UUID — validating typed or
//     wedge-scanned input.
//   - extractUuid(): find a UUID embedded in arbitrary text — e.g. a QR payload
//     that is a full `/w/<uuid>` URL.

const FULL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID_IN_TEXT = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

export function isUuid(value: string): boolean {
  return FULL_UUID.test(value.trim());
}

export function extractUuid(text: string): string | null {
  const match = text.match(UUID_IN_TEXT);
  return match ? match[0] : null;
}
