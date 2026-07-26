import { describe, it, expect } from 'vitest';
import { isUuid, extractUuid } from './uuid';

const UUID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

describe('isUuid', () => {
  it('accepts a bare UUID (trimming surrounding whitespace)', () => {
    expect(isUuid(UUID)).toBe(true);
    expect(isUuid(`  ${UUID}  `)).toBe(true);
  });

  it('rejects a string that merely contains a UUID', () => {
    expect(isUuid(`/w/${UUID}`)).toBe(false);
    expect(isUuid(`${UUID} extra`)).toBe(false);
  });

  it('rejects non-UUID input', () => {
    expect(isUuid('not-a-code')).toBe(false);
    expect(isUuid('')).toBe(false);
  });
});

describe('extractUuid', () => {
  it('pulls a UUID out of a QR payload URL', () => {
    expect(extractUuid(`https://qrpfand.app/w/${UUID}?x=1`)).toBe(UUID);
  });

  it('returns the bare UUID unchanged', () => {
    expect(extractUuid(UUID)).toBe(UUID);
  });

  it('returns null when no UUID is present', () => {
    expect(extractUuid('no code here')).toBeNull();
  });
});
