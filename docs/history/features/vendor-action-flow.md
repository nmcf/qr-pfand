# Vendor Action Flow

**Source:** `ui-vendor.md §2`  
**Status:** ✅ Implemented

After a successful wristband scan, the vendor must explicitly choose a transaction type (debit or credit) before any mutation occurs, preventing accidental debits when returns were intended.

## State Machine

```
idle → scan → actionSelect → [debit | credit] → idle
```

## Components

### ActionSelector.tsx
- Full-screen overlay with two large buttons: "Process Sale / Debit" and "Process Return / Pfand Credit"
- Shows wristband UUID and pfand value per item for context
- Cancel button dismisses back to idle
- Props: `wristbandUuid`, `pfandValue`, `paymentsEnabled`, `onSelectDebit`, `onSelectCredit`, `onCancel`
- Debit button conditionally hidden when `paymentsEnabled === false`

### VendorTerminal.tsx
- State machine: `'idle' | 'actionSelect' | 'debit' | 'credit'`
- Scanner conditionally rendered only when `state === 'idle'` — camera auto-pauses via unmount
- `handleScan` fetches wristband data, sets state based on `featuresPaymentsEnabled`
- On cancel or completion, resets to `idle` (camera restarts)

## Key Decisions

- Camera pauses the moment ActionSelector appears (conditional render, not manual `.stop()`)
- Manual UUID input also routes through ActionSelector
- When `featuresPaymentsEnabled=false`, scan goes directly to credit state (bypasses ActionSelector)
