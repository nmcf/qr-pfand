# Pfand Counter

**Source:** `ui-vendor.md §3`  
**Status:** ✅ Implemented

Increment/decrement counter for batch Pfand returns during peak hours. Vendors can credit multiple returned items without repeated taps on fixed quick-buttons.

## Component: `PfandCounter.tsx`

### Layout
```
┌──────────────────────────────────┐
│     Pfand Return Counter        │
│         ┌──── ────┐              │
│         │  [−] 3 [+] │           │
│         └──── ────┘              │
│    3 Items × €2.00 = +€6.00     │
│  [ ✅ Confirm & Credit       ]  │
│  [Cancel / Back]                 │
└──────────────────────────────────┘
```

### Behaviour
- Min: 0 (decrement disabled at 0)
- Max: 50 (increment disabled at 50)
- Projection updates in real-time: `N Items × €X.XX = +€Y.YY Credit`
- Confirm disabled at quantity 0 (visual + prop guard)
- Double-submit guard via `isSubmitting` state

### Long-Press Acceleration
- 500ms initial delay before repeat starts
- 150ms interval between repeats
- Released long-press immediately stops the timer

### Props
```ts
interface PfandCounterProps {
  wristbandUuid: string;
  pfandValuePerItem: number;
  onSuccess: () => void;
  onCancel: () => void;
}
```

### API
- `POST /codes/:uuid/credit` with `{ itemCount, itemType: 'CUP' }`

## Key Decisions
- Item type hard-coded to `'CUP'` for simplicity (extensible later)
- Error responses (including VENDOR_NOT_ACTIVE) clear the counter and show error
- Fully functional in both `actionSelect → credit` and direct `credit` paths
