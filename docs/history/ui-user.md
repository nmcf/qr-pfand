# QR Pfand — Customer Portal UI Refresh

## Current Gaps

### Description
The customer-facing portal at `/w/:uuid` has two major usability gaps: (1) the sandbox-mode payment flow (`CheckoutForm.tsx`) shows a placeholder instead of interactive card-mock fields, making LAN/local-dev testing feel broken; (2) there is no scannable QR code on the customer's dashboard, so users lack a digital credential to present at operator/vendor terminals when they don't have a physical wristband.

### Root Cause
- `CheckoutForm.tsx` — When `VITE_SANDBOX_MODE === 'true'`, STRIPE elements are skipped (because Stripe is unreachable on LAN/local IP) but the fallback UI is a bare input + placeholder div. No simulated card fields, no processing overlay, no visual feedback beyond a text "Processing…" button.
- `CustomerPortal.tsx` — The `data.uuid` field is already returned by the API and rendered nowhere. No QR code generation library is imported. The dashboard focuses entirely on balances + refunds and offers no digital identity artifact.
- `client/package.json` — `html5-qrcode` is present (used by `Scanner.tsx` for reading QR codes on staff devices), but no client-side QR **generation** library exists.

---

## 1. Interactive Mock Card Payments — `CheckoutForm.tsx`

### Description
Replace the placeholder sandbox UI with a realistic, beautifully styled mock payment card that simulates the full PaymentElement experience: cardholder name, masked card number, expiry, and CVC inputs. Wire local state for a three-phase processing lifecycle (Idle → Processing → Success/Error) with full input locking and a centered spinner overlay.

### Technical Action Plan

#### File: `client/src/components/CheckoutForm.tsx`

**A. Add local state for mock card fields**

```ts
const [cardName, setCardName] = useState('');
const [cardNumber, setCardNumber] = useState('');
const [expiry, setExpiry] = useState('');
const [cvc, setCvc] = useState('');
const [processing, setProcessing] = useState(false); // Idle → Processing
const [success, setSuccess] = useState(false);       // Processing → Success
```

**B. Replace the sandbox-mode return block (lines 81–121)**

> **Preserve existing amount state.** The component already owns `amount` / `setAmount` state and the `<input type="number">` for the euro amount. Do **not** clone or overwrite it — the mock card fields below are added alongside it. The amount input remains in the form, above the card fields, and is also disabled when `processing === true`.

Instead of the single placeholder div, render a form with four styled fields inside a `.card` container:

| Field | Input type | Mask/Format hint | Placeholder |
|---|---|---|---|
| Name on Card | `text` | — | Max Mustermann |
| Card Number | `text` (masked) | `4242 4242 4242 4242` | Format with a space every 4 chars |
| Expiry | `text` | `MM/YY` | Auto-insert `/` after 2 digits |
| CVC | `text` | `123` | maxLength=4 |

- All inputs get `disabled={processing}` to lock the form during submission.
- The Amount field (already present) is also locked during processing.
- Validation notes in comments: card number may be validated for 16 digits on blur (purely cosmetic — the mock backend accepts any non-empty string).

**C. Processing overlay & lifecycle**

When "Mock Pay" is clicked:

1. Set `processing = true` immediately → an **absolutely-positioned overlay** rises over the card form:

   ```tsx
   <div style={{
     position: 'absolute', inset: 0,
     display: 'flex', alignItems: 'center', justifyContent: 'center',
     background: 'rgba(0,0,0,0.55)',
     borderRadius: 'var(--radius-sm)',
     zIndex: 10,
   }}>
     <div className="spinner" />
   </div>
   ```

   The parent form/container must have `position: 'relative'` so the overlay covers only the mock card area. This freezes all pointer events, dims the UI, and centres a clean loading spinner — no layout shifts, no accidental double-taps.

2. Invoke `createTopupIntent(uuid, parsedAmount)`.
3. On success (`data.mock === true`):
   - Set `success = true` → briefly show a green checkmark + "Top-up successful!" for ~1.5 s.
   - Call `onSuccess()` (which triggers `refetch()` in `CustomerPortal.tsx` to refresh balances reactively).
4. On error:
   - Set `error` state, which renders a red banner above the buttons.
   - Reset `processing = false` so the user can edit fields and retry.
5. Edge cases:
   - Double-submit guard via the `processing` flag (button is disabled) and the overlay.
   - If the component unmounts mid-fetch, ignore the response (use a local `mountedRef` or abort controller).

**D. Visual design constants (leveraging existing CSS variables)**

- `.card` container for the form.
- Inputs styled with `background: var(--bg-secondary)`, `border: 1px solid var(--border-color)`, `border-radius: var(--radius-sm)`, `color: var(--text-primary)`, `padding: 0.75rem 1rem`.
- Error banner: `color: var(--error)`.
- Success flash: `color: var(--accent-primary)`.
- Spinning indicator: use a CSS-only spinner (`@keyframes spin` or a `<span className="spinner"/>` — add the spinner class to `staff.css` if not already present).

**E. Clean up after success**

```ts
if (data.mock) {
  setSuccess(true);
  setTimeout(() => {
    setSuccess(false);
    setProcessing(false);
    setCardName('');
    setCardNumber('');
    setExpiry('');
    setCvc('');
    setAmount('10');
  }, 1500);
  onSuccess();   // triggers parent refetch
  return;
}
```

---

## 1.1 Bug Fix: Non-Functional Card Input Masks

### Root Cause
The mock card fields in `CheckoutForm.tsx` (§1) were wired as plain controlled components (`value={state}`, `onChange={e => setState(e.target.value)}`) without the **input format masks** specified in the field-mapping table of §1/B. The three affected fields:

| Field | Missing Mask | Symptom |
|---|---|---|
| Card Number | Strip non-digits, insert space every 4 chars (`4242 4242 4242 4242`) | User types `4242` but sees no spacing; non-digit chars appear (setState doesn't filter) |
| Expiry | Auto-insert `/` after 2 digits (`MM/YY`) | `/` never appears; raw digits like `1225` instead of `12/25` |
| CVC | Digits only, max 4 | Letters accepted, no max length enforcement |

While keystrokes **do** reach state, the absence of masks means the display never matches the visual spec. A tester cross-referencing against the `planning/ui-user.md` field table would perceive the fields as broken.

### Technical Corrections Required

**File: `client/src/components/CheckoutForm.tsx`**

**A. Add dedicated `onChange` handlers with format masking**

Replace the inline `onChange` lambdas for Card Number, Expiry, and CVC with named handler functions that filter & format:

```ts
const handleCardNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
  const raw = e.target.value.replace(/\D/g, '').slice(0, 16);
  const formatted = raw.replace(/(\d{4})(?=\d)/g, '$1 ');
  setCardNumber(formatted);
};

const handleExpiryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
  const raw = e.target.value.replace(/\D/g, '').slice(0, 4);
  setExpiry(raw.length > 2 ? `${raw.slice(0, 2)}/${raw.slice(2)}` : raw);
};

const handleCvcChange = (e: React.ChangeEvent<HTMLInputElement>) => {
  setCvc(e.target.value.replace(/\D/g, '').slice(0, 4));
};
```

**B. Wire the handlers to the inputs**

| Current `onChange` | Replacement |
|---|---|
| `onChange={e => setCardNumber(e.target.value)}` | `onChange={handleCardNumberChange}` |
| `onChange={e => setExpiry(e.target.value)}` | `onChange={handleExpiryChange}` |
| `onChange={e => setCvc(e.target.value)}` | `onChange={handleCvcChange}` |

**C. Validation matrix (post-fix)**

| Keystroke Sequence | Rendered Value |
|---|---|
| `4242424242424242` | `4242 4242 4242 4242` |
| `12` → `25` | `12/25` |
| `abc123` (CVC) | `123` (letters stripped, max 4) |

---

## 2. Dynamic Frontend QR Code Registry — `CustomerPortal.tsx`

### Description
Render a high-contrast QR code on the customer dashboard that encodes the wristband UUID string. The QR sits in a clearly demarcated container below or beside the cash/pfand balances so the user can hold their phone up to an operator scanner or vendor POS terminal.

### Technical Action Plan

#### Dependency

Add to `client/package.json`:

```json
"qrcode.react": "^4.2.0"
```

> **Why `qrcode.react`?** Zero network calls (pure SVG/Canvas rendering), 6 kB gzipped, tree-shakeable, TypeScript types included, works with React 18 and Vite out of the box. Alternatives considered: `qrcode` (Node-only + manual canvas), inline-SVG string builder (fragile, no error correction), server-rendered image (extra round-trip). `qrcode.react` is the standard choice.

Run `pnpm add qrcode.react` (from the workspace root or `client/`).

If the project prefers zero new dependencies, a fallback approach is documented in the appendix: use a `<canvas>` element with the `qrcode` npm package's browser build, but `qrcode.react` is recommended for simplicity.

#### File: `client/src/components/CustomerPortal.tsx`

**A. Import**

```ts
import { QRCodeSVG } from 'qrcode.react';
```

> Use the **named import** `{ QRCodeSVG }` — do **not** use a default import. `qrcode.react` exports `QRCodeSVG` (and `QRCodeCanvas`) as named exports. The named form aligns with TypeScript's `strict` / `esModuleInterop` settings and survives the production `vite build` tree-shaking pass without module-boundary errors. A bare default import (`import QRCode from 'qrcode.react'`) would fail at compile time under this project's tsconfig.

**B. Add the QR container in the JSX**

Insert between the balance cards block (lines 68–77) and the action buttons block (line 79+):

```tsx
<div className="card" style={{ textAlign: 'center', padding: '1.5rem' }}>
  <QRCodeSVG
    value={data.uuid}
    size={220}
    bgColor="#ffffff"
    fgColor="#1a1a2e"
    level="M"
    style={{ display: 'block', margin: '0 auto' }}
  />
  <p style={{ color: 'var(--text-secondary)', fontSize: '0.75rem', marginTop: '0.75rem' }}>
    Show this code at the Pfand return station or vendor POS
  </p>
</div>
```

- `size={220}` gives a crisp scan target on both desktop and mobile.
- `level="M"` provides ~15% error correction — enough for small screen scratches/dirt.
- Light background + dark fg for maximum contrast.
- Helper text is intentionally subtle (secondary color, small font) so it doesn't compete with the QR.

**C. Layout responsiveness**

The outer container is already `maxWidth: 480, margin: '0 auto', padding: '2rem 1rem'`. The QR card naturally stacks in the flex-column flow. On narrow mobile screens the 220 px QR fits comfortably; on wider desktop viewports it remains centered and legible.

**D. Edge cases**

- If `data.uuid` is somehow empty or malformed, the QR code will encode an empty string. The `uuid` comes from the DB and is always a valid UUID at this point (the API returns 404 before reaching the render block), so this is a defensive no-op.
- In the future, if the portal supports multiple wristbands per user, the QR code should update reactively when `uuid` (from `useParams`) changes.

---

## 3. Verification & Edge-Case Checklists

### 3.1 Mock Payment Flow Tests

| # | Test Case | Expected Result |
|---|---|---|
| 1 | Set `VITE_SANDBOX_MODE=true`, navigate to `/w/:uuid`, click "Top Up" | Full card form appears with Name, Card Number, Expiry, CVC fields |
| 2 | Leave fields empty, click "Mock Pay" | No submission; HTML5 `required` or JS validation prevents it |
| 3 | Enter a valid amount (e.g. 10), click "Mock Pay" | All inputs disable, button shows spinner + "Processing…" |
| 4 | Backend returns `{ mock: true, newBalance: x }` | Green success flash, form resets, cash balance updates reactively to `x` |
| 5 | Backend throws `EVENT_NOT_ACTIVE` | Red error banner shown, inputs re-enable, user can edit and retry |
| 6 | Rapid double-click on "Mock Pay" | `processing === true` prevents second invocation |
| 7 | Navigate away during processing | No state-update-after-unmount warning (guard with mounted ref) |

### 3.2 QR Code Visibility Tests

| # | Test Case | Expected Result |
|---|---|---|
| 8 | Customer portal loads successfully | QR code renders below balance cards |
| 9 | QR code is scanned with a standard QR reader app | Decoded text equals `data.uuid` exactly |
| 10 | Viewport width = 375 px (iPhone SE) | QR fits without horizontal scroll, helper text wraps cleanly |
| 11 | Viewport width = 1440 px (desktop) | QR centered in the 480 px column, crisp (not blurry) |
| 12 | `data.uuid` changes (navigate to different wristband) | QR code re-renders with the new UUID | <!-- @future: only applies if we add multi-wristband support --> |

### 3.3 Regression Tests

| # | Test Case | Expected Result |
|---|---|---|
| 13 | Live Stripe mode (`VITE_SANDBOX_MODE=false`) | Stripe `<Elements>` wrapper loads, real `<CardElement>` renders (no change) |
| 14 | Refund flow (ENDED event) | Refund form still works; QR code still displays |
| 15 | Loading / error states | Spinner and error views unchanged |
| 16 | Build | `tsc -b && vite build` succeeds with no TS errors |
| 17 | Server tests | `npm run --prefix server test` — all 7 tests pass |

---

## Appendix A: Zero-Dependency QR Fallback

If the team prefers to avoid adding `qrcode.react`, implement an inline QR generator using a `<canvas>` element and the `qrcode-generator` library (or a minimal PNG/SVG encoder). Steps:

1. Install `qrcode-generator` (or copy a small inlining script).
2. Write a small `useQRCode(uuid)` hook that paints a canvas on mount/uuid change.
3. Replace `<QRCodeSVG>` with `<canvas ref={canvasRef} />`.

This is **not recommended** because `qrcode.react` is more maintainable, typed, and tested. Use only if dependency-count budgets are constrained.

---

## Appendix B: File Change Summary

| File | Change Type | What |
|---|---|---|
| `client/package.json` | Add dependency | `qrcode.react` |
| `client/src/components/CheckoutForm.tsx` | Rewrite sandbox branch | Mock card fields, processing lifecycle, spinner overlay |
| `client/src/components/CustomerPortal.tsx` | Add QR card | Import `QRCodeSVG`, render below balances |
| — | No changes | Server routes, services, API functions (`wristbands.ts`) — all already wired for sandbox topup and UUID delivery |
