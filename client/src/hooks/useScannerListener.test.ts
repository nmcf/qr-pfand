import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useScannerListener } from './useScannerListener';

const UUID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';

function typeOnWindow(text: string) {
  for (const ch of text) {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: ch }));
  }
}

describe('useScannerListener', () => {
  it('fires onScan with the scanned UUID when Enter follows a valid code', () => {
    const onScan = vi.fn();
    renderHook(() => useScannerListener(onScan));

    typeOnWindow(UUID);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

    expect(onScan).toHaveBeenCalledTimes(1);
    expect(onScan).toHaveBeenCalledWith(UUID);
  });

  it('ignores input that is not a UUID', () => {
    const onScan = vi.fn();
    renderHook(() => useScannerListener(onScan));

    typeOnWindow('not-a-code');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

    expect(onScan).not.toHaveBeenCalled();
  });

  it('does not capture keystrokes originating from an input field', () => {
    const onScan = vi.fn();
    renderHook(() => useScannerListener(onScan));

    const input = document.createElement('input');
    document.body.appendChild(input);
    for (const ch of UUID) {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true }));
    }
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(onScan).not.toHaveBeenCalled();
    input.remove();
  });

  it('stops listening after unmount', () => {
    const onScan = vi.fn();
    const { unmount } = renderHook(() => useScannerListener(onScan));
    unmount();

    typeOnWindow(UUID);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

    expect(onScan).not.toHaveBeenCalled();
  });
});
