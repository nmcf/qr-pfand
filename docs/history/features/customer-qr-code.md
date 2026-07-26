# Customer QR Code

**Source:** `ui-user.md §2`  
**Status:** ✅ Implemented

Render a scannable QR code on the customer dashboard encoding the wristband UUID, so users can present their phone at operator/vendor terminals when they don't have a physical wristband.

## Implementation

### Dependency
- `qrcode.react` added to `client/package.json`

### Component (`CustomerPortal.tsx`)
- Import `{ QRCodeSVG }` from `qrcode.react`
- Rendered inside a `.card` container between balance cards and action buttons
- Props: `value={data.uuid}`, `size={220}`, `level="M"` (~15% error correction)
- Light background (`#ffffff`) + dark foreground (`#1a1a2e`) for maximum contrast
- Helper text: "Show this code at the Pfand return station or vendor POS"

### Key Decisions
- Named import `{ QRCodeSVG }` (not default import) — aligns with strict TypeScript settings
- Pure SVG rendering — no network calls, works offline
- Level M error correction handles small scratches/dirt on screens
- 220px size fits both mobile (375px) and desktop viewports
