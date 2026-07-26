# QR Pfand — Vendor POS Portal: Scanner Diagnostics, Action Flow & Pfand Counter

## Current State

- `VendorTerminal.tsx` renders the camera-based `Scanner.tsx` component, a manual UUID paste input, and a numeric keypad tied to `POST /codes/:uuid/debit`.
- `Scanner.tsx` implements **both** a camera-based QR decoder (`html5-qrcode`) and a window-level `keydown` listener for hardware scanners. The keydown handler buffers keystrokes into `bufferRef` and fires `handleDecoded` on `Enter`.
- The scanner defect: hardware scanners produce a successful beep but frequently fail to populate the UUID or submit — root cause is the `<input>` element losing focus (React re-render from the `onScan` callback clears/interferes with the buffer) combined with a 50ms buffer flush timer that races against fast scanner input.
- `OperatorTerminal.tsx` (used by admins/operators) provides quick credit buttons (`+1 Cup`, `+5 Cups`, etc.) but there is **no** analogous credit/Pfand-return flow in the vendor terminal — vendors can only debit, not credit.
- `POST /codes/:uuid/debit` and `POST /payments/mock/confirm` are guarded by `requireActiveVendor` (from `vendor-guard.ts`), returning `403 VENDOR_NOT_ACTIVE`. No frontend handling exists for this error code.

---

## 1. Diagnostics & Fix for the QR Scanner Input Defect

### Problem Statement

USB/Bluetooth HID barcode scanners emulate a high-speed keyboard: they emit each character as an individual `keydown` event at sub-20ms intervals, followed by a Carriage Return (`Enter`). The existing `Scanner.tsx` handler buffers characters with a 50ms flush timeout:

```ts
if (timerRef.current) clearTimeout(timerRef.current);
bufferRef.current += e.key;
timerRef.current = setTimeout(() => {
  bufferRef.current = '';
}, 50);
```

**Race conditions in the current implementation:**

1. **Re-render collision** — `VendorTerminal`'s `onScan` callback calls `setUuid(scanned)`, triggering a React re-render. During re-render the `keydown` listener is still active; if the scanner's trailing `Enter` arrives during the render cycle, the `handleKeyDown` callback sees a stale closure or the buffer has already been cleared by the 50ms timer.
2. **Buffer-flush window too tight** — 50ms is smaller than the inter-character gap of many budget scanners (which can be 30-80ms per character). A 36-char UUID takes 1-2 seconds to arrive; the 50ms timer fires mid-stream, clearing the buffer.
3. **No focus isolation** — The listener writes to a shared `bufferRef` regardless of focus. If a user clicks an input field, character interleaving can corrupt the buffer.

### Root Cause Confirmation

| Symptom | Root Cause |
|---|---|
| Scanner beeps but UUID is empty | Buffer cleared by 50ms timer before all 36 chars arrive |
| Scanner works intermittently | Race between `Enter` key arrival and React re-render from `setUuid` |
| UUID appears partial (first few chars only) | Timer fires mid-stream; subsequent chars are lost |
| Works on first scan, fails on subsequent ones | Stale closure in `handleDecoded` captured during initial render |

### Technical Remediation: `useScannerListener.ts`

Create a dedicated hook that replaces the ad-hoc inline listener in `Scanner.tsx`. The hook must:

1. **Increase the inter-character threshold** to 40ms (empirically safe for 99% of HID scanners).
2. **Use a longer aggregate timeout** (1000ms) to flush the buffer only when the scanner pauses — UUIDs arrive in a dense burst well under 1s; a 1s window safely captures the entire burst without false clears.
3. **Require the trailing `Enter`** before dispatching — never fire on partial input.
4. **Strip non-hex/dash characters** from the raw buffer before UUID matching.
5. **Not depend on `<input>` focus** — the hook attaches to `window` and never requires a focused text field.
6. **Guard against re-render re-attachment** — return a stable ref via `useCallback`/`useRef`.
7. **Isolate human typing from scanner bursts** — track `lastCharTime` as a `useRef<number>`; if the gap between any two printable keystrokes exceeds **100ms**, immediately flush `bufferRef.current` to `""`. Hardware scanner characters arrive at sub-40ms intervals; human typing rarely sustains faster than 100ms between keys. This prevents stray keystrokes or accidental key presses during idle periods from polluting the scanner buffer.
8. **Suppress all scanner keystrokes with `preventDefault`** — call `e.preventDefault()` on every captured character AND on the trailing `Enter`. This prevents the browser from interpreting scanner output as form input, focus navigation, or accidental button activation. Hardware scanner keys must be consumed entirely at the window level so they never reach any focused DOM element.

```ts
// client/src/hooks/useScannerListener.ts

const SCANNER_CHAR_GAP = 40;    // ms — max gap between chars from a scanner burst
const SCANNER_FLUSH_TIMEOUT = 1000; // ms — reset buffer if gap exceeds this

export function useScannerListener(onScan: (uuid: string) => void) {
  const bufferRef = useRef('');
  const lastCharTimeRef = useRef(0);
  const charTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan; // always fresh

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if the event target is an input/textarea (manual typing)
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      // PREVENTDEFAULT: Stop the browser from interpreting scanner keystrokes
      // as form input, focus navigation, or accidental button activation.
      // Hardware scanners emit characters faster than human typing; every
      // captured key and the trailing Enter must be suppressed at the
      // window level so they never reach any focused element.

      if (e.key === 'Enter') {
        e.preventDefault();

        const full = bufferRef.current;
        bufferRef.current = '';
        lastCharTimeRef.current = 0;
        if (charTimerRef.current) clearTimeout(charTimerRef.current);
        if (flushTimerRef.current) clearTimeout(flushTimerRef.current);

        // Strip non-hex/dash characters, then match UUID pattern
        const cleaned = full.replace(/[^0-9a-f-]/gi, '');
        const uuidMatch = cleaned.match(
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
        );
        if (uuidMatch) {
          onScanRef.current(uuidMatch[0]);
        }
        return;
      }

      if (e.key.length === 1) {
        e.preventDefault();
        const now = Date.now();

        // HUMAN TYPING ISOLATION: if gap since last char exceeds 100ms,
        // this is a slow human keystroke, not a scanner burst — flush buffer
        if (lastCharTimeRef.current > 0 && now - lastCharTimeRef.current > 100) {
          bufferRef.current = '';
        }
        lastCharTimeRef.current = now;

        // Extend the char-gap timer: reset on each new char
        if (charTimerRef.current) clearTimeout(charTimerRef.current);
        charTimerRef.current = setTimeout(() => {
          // If no char arrives within CHAR_GAP, assume end-of-burst (but still await Enter)
        }, SCANNER_CHAR_GAP);

        // Push the character
        bufferRef.current += e.key;

        // Restart the flush timer
        if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
        flushTimerRef.current = setTimeout(() => {
          bufferRef.current = '';
          lastCharTimeRef.current = 0;
        }, SCANNER_FLUSH_TIMEOUT);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (charTimerRef.current) clearTimeout(charTimerRef.current);
      if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
    };
  }, []); // empty deps — stable listener, reads fresh callback via ref
}
```

### Action Items

| # | Step | File |
|---|---|---|
| 1.1 | Create `client/src/hooks/useScannerListener.ts` with the hook above | new file |
| 1.2 | Refactor `Scanner.tsx` to **remove** its inline `keydown` listener; replace with a call to `useScannerListener(onScan)` | `Scanner.tsx` |
| 1.3 | Remove the 50ms buffer-flush timer from `Scanner.tsx` (no longer needed — the hook owns buffering) | `Scanner.tsx` |
| 1.4 | Verify that the camera-based html5-qrcode decoder path is untouched (it fires `handleDecoded` directly, which calls `onScan` — no change needed) | `Scanner.tsx` |
| 1.5 | Test with hardware scanner: 10 consecutive scans must all populate UUID | Manual QA |
| 1.6 | Verify that slow human typing (gap > 100ms) never populates the buffer: type "abc" one key per 200ms, then Enter — should produce no scan match | Manual QA |

---

## 2. Post-Scan Contextual Action Matrix (Return vs. Sale)

### Objective

After a successful wristband scan, the vendor must explicitly choose a transaction type before any mutation occurs. This prevents accidentally debiting a customer when they intended to return cups, and vice versa.

### Current Flow (Broken)

```
Scan → setUuid → numeric keypad + debit button rendered immediately
```

### Target Flow

```
Scan → full-screen ActionSelector overlay with two large buttons →
  [🛒 Process Sale / Debit]  or  [🔄 Process Return / Pfand Credit]
→ selected action renders the appropriate sub-view
```

### UI State Machine

```
                    ┌──────────────────────────────┐
                    │   VendorTerminal (idle)       │
                    │   Scanner visible             │
                    │   Manual input visible        │
                    └──────────┬───────────────────┘
                               │ scan detected
                               │ ★ CAMERA PAUSED ★
                               │  (html5-qrcode.stop()
                               │   or unmount container)
                               ▼
                    ┌──────────────────────────────┐
                    │   ActionSelector Overlay      │
                    │   ┌──────────────────────┐   │
                    │   │ 🛒 Process Sale      │   │
                    │   │     (Debit)          │   │
                    │   ├──────────────────────┤   │
                    │   │ 🔄 Process Return    │   │
                    │   │   (Pfand Credit)     │   │
                    │   └──────────────────────┘   │
                    │   [Cancel] link              │
                    └──┬───────────────┬───────────┘
               Sale    │               │  Return
                       ▼               ▼
              ┌──────────────┐  ┌──────────────┐
              │ DebitPanel   │  │ CreditPanel  │
              │ Numpad +     │  │ Multiplier   │
              │ Charge btn   │  │ Confirm btn  │
              └──────┬───────┘  └──────┬───────┘
                     │                 │
                     ▼                 ▼
              ┌──────────────┐  ┌──────────────┐
              │ POST /debit  │  │ POST /credit │
              └──────────────┘  └──────────────┘
                     │                 │
                     ▼                 ▼
              ┌──────────────────────────────┐
              │   Success/Error feedback     │
              │   → dismiss → back to idle   │
              └──────────────────────────────┘
```

### Camera Engine Suspension on State Transition

When `VendorTerminal.tsx` transitions from `idle` to `actionSelect`:

1. **If the scan originated from the camera decoder** (`html5-qrcode`): call `scannerRef.current.stop().catch(() => {})` and/or unmount the `<div id="qr-scanner-reader">` container node. This halts camera frame polling (saving CPU/GPU) and prevents a second scan from being decoded while the overlay is visible.
2. **If the scan originated from the hardware keyboard listener** (`useScannerListener`): no camera action is needed (the camera may already be off, or was never started).
3. **On overlay Cancel or after a completed transaction**: restart the camera by re-mounting the scanner container and calling `scanner.start(...)` again, returning to a ready-to-scan state.

A clean implementation strategy is to use a conditional render in `VendorTerminal.tsx`:

```tsx
{state === 'idle' && <Scanner onScan={handleScan} />}
```

React will destroy the `Scanner` component (and its internal `useEffect` cleanup will stop the camera) when `state` leaves `'idle'`, and re-create it when `state` returns to `'idle'`. No explicit `.stop()` call is needed — the existing `useEffect` cleanup in `Scanner.tsx` already runs `scannerRef.current.stop().catch(() => {})`.

### ActionSelector Component Props

```ts
interface ActionSelectorProps {
  wristbandUuid: string;
  eventPfandValue: number;       // € per item — for info display
  onSelectDebit: () => void;
  onSelectCredit: () => void;
  onCancel: () => void;
}
```

### Action Items

| # | Step | File |
|---|---|---|
| 2.1 | Create `client/src/components/ActionSelector.tsx` — full-screen overlay with two large buttons and a Cancel link | new file |
| 2.2 | Add state machine to `VendorTerminal.tsx`: `idle`, `actionSelect`, `debit`, `credit`; render the appropriate panel | `VendorTerminal.tsx` |
| 2.3 | Conditionally render `<Scanner>` only when `state === 'idle'` — camera auto-pauses via component unmount | `VendorTerminal.tsx` |
| 2.4 | Fetch `pfandValuePerItem` from `GET /codes/:uuid` (already returns it as `pfandValuePerItem`) to display in ActionSelector | `VendorTerminal.tsx` |

---

## 3. Advanced Increment/Decrement Pfand Multiplier Component

### Objective

During peak hours, vendors need to credit multiple returned items in one batch. The current `OperatorTerminal` uses fixed quick-buttons (`+1 Cup`, `+5 Cups`, etc.), which forces repeated taps for large returns. A counter with dynamic total projection speeds up the workflow.

### Component Blueprint: `PfandCounter.tsx`

```
┌──────────────────────────────────┐
│     Pfand Return Counter        │
│                                  │
│         ┌──── ────┐              │
│         │  [−] 3 [+] │           │
│         └──── ────┘              │
│                                  │
│    3 Items × €2.00 = +€6.00     │
│                                  │
│  [  ✅ Confirm & Credit       ]  │
│                                  │
│  [Cancel / Back]                 │
└──────────────────────────────────┘
```

### Technical Specifications

| Property | Value |
|---|---|
| Min items | 0 (decrement disabled at 0) |
| Max items | 50 (increment disabled at 50) |
| Step size | 1 |
| Long-press | Optional — hold `+` or `−` to accelerate (repeat every 150ms after 500ms initial delay) |
| Pfand value | Read from `vendor.event.pfandValuePerItem` (passed via props) |
| API endpoint | `POST /codes/:uuid/credit` with `{ itemCount, itemType: 'CUP' }` |
| Item type | Hard-coded to `'CUP'` for simplicity; can be extended later |
| Double-submit guard | `isSubmitting: boolean` state set to `true` on confirm click; disables `[+]`, `[−]`, and Confirm button; shows loading spinner on button |

### Props

```ts
interface PfandCounterProps {
  wristbandUuid: string;
  pfandValuePerItem: number;
  onSuccess: () => void;
  onCancel: () => void;
}
```

### Long-Press Acceleration (Optional Enhancement)

```ts
// In PfandCounter.tsx
const LONG_PRESS_DELAY = 500;  // ms before repeat starts
const REPEAT_INTERVAL = 150;   // ms between repeats

function useLongPress(
  increment: () => void,
  isDisabled: () => boolean,
) {
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const start = () => {
    if (isDisabled()) return;
    increment();
    const delayTimer = setTimeout(() => {
      timerRef.current = setInterval(() => {
        if (isDisabled()) { stop(); return; }
        increment();
      }, REPEAT_INTERVAL);
    }, LONG_PRESS_DELAY);
    timerRef.current = delayTimer as any;
  };

  const stop = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  return { onMouseDown: start, onMouseUp: stop, onMouseLeave: stop, onTouchStart: start, onTouchEnd: stop };
}
```

### Confirm Button Visual States

The **[ Confirm & Credit ]** button must render one of three discrete visual states:

| State | Condition | Appearance |
|---|---|---|
| **Disabled (no-op)** | `quantity === 0` | 50% opacity, `cursor: not-allowed`, greyed background — conveys "nothing to submit" |
| **Ready** | `quantity > 0 && !isSubmitting` | Full accent color, standard `staff-btn-primary` styling |
| **Submitting** | `isSubmitting === true` | Button text replaced with spinner icon + "Processing…"; 70% opacity; all interactive children (`[+]`, `[−]`, button itself) disabled |

The disabled-at-zero guard must be enforced at **both** the prop/attribute level (`disabled={quantity === 0 || isSubmitting}`) and visually via CSS so the vendor receives unambiguous feedback that zero-item submissions are not allowed.

### Dynamic Projection Calculation

```
projectedCredit = quantity × pfandValuePerItem
```

Displayed as: `{quantity} Items × €{pfandValuePerItem} = +€{projectedCredit} Credit`

### Action Items

| # | Step | File |
|---|---|---|
| 3.1 | Create `client/src/components/PfandCounter.tsx` — counter with long-press support, projection line, and confirm button | new file |
| 3.2 | Add CSS classes for the counter grid to `staff.css` (`.pfand-counter`, `.pfand-counter-display`, `.pfand-counter-projection`) | `staff.css` |
| 3.3 | Wire the confirm action to `creditWristband()` from `api/wristbands.ts` with `itemType: 'CUP'` | `PfandCounter.tsx` |
| 3.4 | Handle `403 VENDOR_NOT_ACTIVE` error from credit route (see Section 4) | `PfandCounter.tsx` |
| 3.5 | Implement `isSubmitting` double-submit guard: set `true` on confirm click, disable all interactive elements, show spinner on button text; reset `false` on success or error | `PfandCounter.tsx` |

---

## 4. Operational Protection Layer

### Objective

If the backend returns `403 VENDOR_NOT_ACTIVE` (from the `requireActiveVendor` guard), the frontend must immediately lock out the entire vendor session and display a terminal warning banner that cannot be dismissed via normal UI interactions.

### Lockout Protocol

```
┌──────────────────────────────────────────┐
│                                          │
│   ⛔ VENDOR ACCOUNT LOCKED               │
│                                          │
│   Your vendor account is not active.     │
│   Please contact an administrator.       │
│                                          │
│   [Purge Session / Reset Cache]          │
│                                          │
│   (This button calls purgeSession()      │
│    and clears local state)               │
│                                          │
└──────────────────────────────────────────┘
```

### Implementation

| Concern | Implementation |
|---|---|
| Detection | Intercept `VENDOR_NOT_ACTIVE` in the `catch` block of every vendor API call (debit, credit) |
| State | Add `lockedOut: boolean` to `VendorTerminal` state; set to `true` on detection |
| Rendering | When `lockedOut === true`, render **only** the lockout overlay — hide all other content including scanner, nav, and panels |
| Persistence | `lockedOut` is component state (resets on full page reload); to survive soft navigation, store in `AuthContext` or `sessionStorage` |
| Session purge | The lockout overlay's only action button calls `purgeSession()` from `useAuth()`, which clears JWT and redirects to login |

### API Error Wrapper

Create a shared helper to standardize vendor error handling:

```ts
// client/src/api/vendorErrors.ts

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
```

### Action Items

| # | Step | File |
|---|---|---|
| 4.1 | Add `lockedOut` state to `VendorTerminal.tsx` + render lockout overlay when `true` | `VendorTerminal.tsx` |
| 4.2 | Create `client/src/api/vendorErrors.ts` with `handleVendorApiError` helper | new file |
| 4.3 | Wrap all debit and credit API calls in `VendorTerminal.tsx` and `PfandCounter.tsx` with the error helper | `VendorTerminal.tsx`, `PfandCounter.tsx` |
| 4.4 | Persist lockout state to `AuthContext` so it survives tab navigation within the SPA | `AuthContext.tsx` |
| 4.5 | Add `.vendor-lockout-overlay` CSS class to `staff.css` | `staff.css` |

---

## 5. Structural Regression Checklist

### Build & Compile

- [ ] `npx tsc --noEmit` passes in `server/`
- [ ] `npm run build` passes in `client/`
- [ ] No new lint warnings in scanner hook or counter component

### Scanner Fix

- [ ] Hardware scanner populates UUID on 10/10 consecutive scans
- [ ] Manual keyboard typing in an `<input>` field is never intercepted by the scanner listener
- [ ] Slow human typing (one key per 200ms) never populates the buffer — Enter after "abc" produces no match
- [ ] Fast scanner burst (sub-40ms) followed by Enter always populates the UUID
- [ ] Camera QR scan (via `html5-qrcode`) continues to work and is unaffected by the hook refactor
- [ ] Partial/scrambled scans (missing chars, extra whitespace) do not produce false positives
- [ ] 36-char UUID with uppercase hex chars is normalised to lowercase

### Action Flow

- [ ] Scan → ActionSelector appears with both Sale and Return buttons
- [ ] Camera scanner is paused/hidden the moment ActionSelector overlay renders (no live video feed in background)
- [ ] Cancel dismisses the overlay and returns to idle with camera re-started and scanning
- [ ] Selecting Sale opens the numpad/DebitPanel (camera remains paused)
- [ ] Selecting Return opens the PfandCounter (camera remains paused)
- [ ] After a successful debit or credit, the terminal resets to idle with camera re-started and scanning
- [ ] Manual UUID input also routes through ActionSelector (same flow)

### Pfand Counter

- [ ] `[−]` decrements quantity (min 0, disabled at 0)
- [ ] `[+]` increments quantity (max 50, disabled at 50)
- [ ] Projection line updates in real time: `N Items × €X.XX = +€Y.YY Credit`
- [ ] Confirm button is disabled at quantity 0
- [ ] Clicking Confirm sets `isSubmitting = true`: button shows spinner, `[+]` and `[−]` are disabled
- [ ] While `isSubmitting`, rapid double-clicks on Confirm do not fire a second API call
- [ ] Confirm calls `POST /codes/:uuid/credit` exactly once with correct payload `{ itemCount, itemType: 'CUP' }`
- [ ] On API success, `isSubmitting` resets to `false` and `onSuccess` fires
- [ ] On API error (including `VENDOR_NOT_ACTIVE`), `isSubmitting` resets to `false`
- [ ] Long-press `[+]` accelerates increment after 500ms
- [ ] Long-press `[−]` accelerates decrement after 500ms
- [ ] Released long-press immediately stops the repeat timer
- [ ] Error response clears the counter and shows error overlay

### Operational Protection

- [ ] `403 VENDOR_NOT_ACTIVE` from debit locks the terminal (lockout overlay shown)
- [ ] `403 VENDOR_NOT_ACTIVE` from credit locks the terminal (lockout overlay shown)
- [ ] Lockout overlay hides all other content
- [ ] Purge Session button in lockout overlay calls `purgeSession()` and redirects to login
- [ ] Lockout state persists through SPA tab navigation
- [ ] `VENDOR_NOT_ACTIVE` from any other vendor-scoped endpoint (mock/confirm) also triggers lockout

### Regression (existing functionality)

- [ ] OperatorTerminal credit flow is unchanged and still compiles
- [ ] AdminPanel vendor detail page still loads and saves correctly
- [ ] `POST /codes/:uuid/debit` without a valid token returns 401 (not a lockout scenario)
- [ ] `POST /codes/:uuid/debit` with a VENDOR token but INACTIVE status returns 403 (triggers lockout)
- [ ] `POST /codes/:uuid/debit` with an ADMIN token bypasses the vendor guard (no lockout)
- [ ] `POST /codes/:uuid/credit` with an OPERATOR/ADMIN token works (no vendor guard on credit route)
- [ ] `GET /codes/:uuid` (public, no auth) still returns wristband data

---

## 6. Implementation Order

| Phase | Steps | Depends On |
|---|---|---|
| **Phase A — Scanner Fix** | 1.1, 1.2, 1.3, 1.5, 1.6 | None |
| **Phase B — Protection Layer** | 4.1, 4.2, 4.3, 4.4, 4.5 | None (parallel with A) |
| **Phase C — Action Flow** | 2.1, 2.2, 2.3, 2.4 | Phase A (scanner must work first) |
| **Phase D — Pfand Counter** | 3.1, 3.2, 3.3, 3.4, 3.5 | Phase C (action flow provides the credit pathway) |
| **Phase E — Verification** | Full regression checklist | All phases complete |
