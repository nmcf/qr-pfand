// Registers jest-dom matchers (toBeInTheDocument, toBeDisabled, …) with Vitest's
// expect and provides the matching TypeScript augmentation.
import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';

// Provide a spec-complete in-memory localStorage. The ambient global in this
// runtime is missing methods like clear(), so back it with a real implementation.
function createStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  } as Storage;
}

vi.stubGlobal('localStorage', createStorage());
