# Scanner Diagnostics & Fix

**Source:** `ui-vendor.md §1`  
**Status:** ✅ Implemented

## Hardware Scanner Fix

A dedicated hook (`useScannerListener`) captures keyboard-wedge scanner input with proper timing and isolation.

- **Implementation**: `client/src/hooks/useScannerListener.ts`
- **Used by**: `VendorTerminal` (line 46: `useScannerListener(handleScan)`)
- **Pattern**: Stable ref (`onScanRef`) prevents stale closures; skips events from `HTMLInputElement`/`HTMLTextAreaElement` for focus isolation
- **Coverage**: Human-typing flush at >100ms gap, 1000ms aggregate flush timeout, strips non-hex/dash characters, requires trailing `Enter`

## Mobile Camera Scanner Fix (`Scanner.tsx`)

The camera QR scanner was non-responsive on iOS Safari 15+ because `getUserMedia()` was called in a `useEffect` without a user gesture. iOS requires a transient/sticky activation (tap/click) before camera access is granted.

### Changes
- **State machine**: `loadingLib → idle → starting → active | error`
- **Library load tracking**: Shows "Loading scanner library…" while the ~500KB `html5-qrcode` module loads on slow mobile connections; only enables the "Start Scanner" button once loaded
- **Start button**: Camera only initializes when user taps "Start Scanner" — preserves iOS user-gesture context for `getUserMedia()`
- **Container always visible**: `#qr-scanner-reader` is never hidden (`display: none` was causing black video). Overlay covers it during non-active states instead
- **Retry**: Error state shows a "Retry" button instead of a dead-end error banner
- **Better mobile error messages**: Added `OverconstrainedError`/`ConstraintError` handling for devices without a back camera
- **Debug logging**: Non-UUID decoded text is logged to console (`[Scanner] Decoded text does not match UUID format: …`) for diagnostics
- **Cleanup**: Conditionally stops previous scanner before starting, properly tears down on unmount

### Open Mobile Issues

- **iOS gesture timing**: `getUserMedia()` is called inside the library's promise chain (not synchronously from the click handler). iOS Safari's transient activation should persist through microtasks, but some iOS versions may need the call to happen more directly. If issues persist, the fix is to prime camera permission with a direct `getUserMedia()` call before any `await` in the click handler, then release it after the library starts.

### Action Items

1. ✅ Create `client/src/hooks/useScannerListener.ts`
2. ✅ Refactor `Scanner.tsx` — no inline `keydown` listener; camera start gated on user tap
3. ✅ Camera-based html5-qrcode decoder path verified (unchanged from v2.3.8 API)
4. ⏳ Manual QA: 10 consecutive scans must all populate UUID
