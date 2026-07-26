import { describe, it, expect, beforeEach } from 'vitest';
import { getDeviceId } from './device';

describe('getDeviceId', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('generates a UUID and persists it to localStorage', () => {
    const id = getDeviceId();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    expect(localStorage.getItem('qr_device_id')).toBe(id);
  });

  it('returns the same id on subsequent calls', () => {
    const first = getDeviceId();
    const second = getDeviceId();
    expect(second).toBe(first);
  });

  it('reuses an id already present in localStorage', () => {
    localStorage.setItem('qr_device_id', 'preexisting-id');
    expect(getDeviceId()).toBe('preexisting-id');
  });
});
