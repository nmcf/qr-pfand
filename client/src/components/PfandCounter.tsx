import { useState, useRef } from 'react';
import { creditWristband } from '../api/wristbands';
import { handleVendorApiError } from '../api/vendorErrors';
import { useAuth } from '../context/AuthContext';

interface Props {
  wristbandUuid: string;
  pfandValuePerItem: number;
  onSuccess: () => void;
  onCancel: () => void;
  onLockout: () => void;
}

const MAX_ITEMS = 50;
const LONG_PRESS_DELAY = 500;
const REPEAT_INTERVAL = 150;

export default function PfandCounter({
  wristbandUuid,
  pfandValuePerItem,
  onSuccess,
  onCancel,
  onLockout,
}: Props) {
  const { token } = useAuth();
  const [quantity, setQuantity] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const delayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const repeatTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const increment = () => setQuantity((prev) => Math.min(prev + 1, MAX_ITEMS));
  const decrement = () => setQuantity((prev) => Math.max(prev - 1, 0));

  const canIncrement = quantity < MAX_ITEMS && !isSubmitting;
  const canDecrement = quantity > 0 && !isSubmitting;

  const startLongPress = (fn: () => void, canContinue: () => boolean) => {
    if (!canContinue()) return;
    fn();
    delayTimerRef.current = setTimeout(() => {
      delayTimerRef.current = null;
      repeatTimerRef.current = setInterval(() => {
        if (!canContinue()) {
          stopLongPress();
          return;
        }
        fn();
      }, REPEAT_INTERVAL);
    }, LONG_PRESS_DELAY);
  };

  const stopLongPress = () => {
    if (delayTimerRef.current) {
      clearTimeout(delayTimerRef.current);
      delayTimerRef.current = null;
    }
    if (repeatTimerRef.current) {
      clearInterval(repeatTimerRef.current);
      repeatTimerRef.current = null;
    }
  };

  const handleConfirm = async () => {
    if (quantity === 0 || isSubmitting || !token) return;
    setIsSubmitting(true);
    setError(null);
    try {
      await creditWristband(wristbandUuid, quantity, 'CUP', token);
      onSuccess();
    } catch (err: any) {
      const msg = handleVendorApiError(err, onLockout);
      if (msg !== 'VENDOR_NOT_ACTIVE') setError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const projected = quantity * pfandValuePerItem;
  const canSubmit = quantity > 0 && !isSubmitting;

  return (
    <div className="staff-card" style={{ textAlign: 'center' }}>
      <h2 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '0.5rem' }}>
        Pfand Return Counter
      </h2>
      <p
        style={{
          fontSize: '0.875rem',
          color: 'var(--text-secondary)',
          marginBottom: '1.5rem',
          wordBreak: 'break-all',
          fontFamily: 'monospace',
        }}
      >
        {wristbandUuid}
      </p>

      <div className="pfand-counter-display">
        <button
          className="staff-btn staff-btn-secondary"
          disabled={!canDecrement}
          onMouseDown={() => startLongPress(decrement, () => quantity > 0 && !isSubmitting)}
          onMouseUp={stopLongPress}
          onMouseLeave={stopLongPress}
          onTouchStart={() => startLongPress(decrement, () => quantity > 0 && !isSubmitting)}
          onTouchEnd={stopLongPress}
          style={{ fontSize: '2rem', padding: '1rem 1.5rem', minWidth: 80 }}
        >
          −
        </button>

        <span className="pfand-counter-quantity">{quantity}</span>

        <button
          className="staff-btn staff-btn-secondary"
          disabled={!canIncrement}
          onMouseDown={() => startLongPress(increment, () => quantity < MAX_ITEMS && !isSubmitting)}
          onMouseUp={stopLongPress}
          onMouseLeave={stopLongPress}
          onTouchStart={() =>
            startLongPress(increment, () => quantity < MAX_ITEMS && !isSubmitting)
          }
          onTouchEnd={stopLongPress}
          style={{ fontSize: '2rem', padding: '1rem 1.5rem', minWidth: 80 }}
        >
          +
        </button>
      </div>

      <p className="pfand-counter-projection">
        {quantity} {quantity === 1 ? 'Item' : 'Items'} &times; €
        {Number(pfandValuePerItem).toFixed(2)} = +€{projected.toFixed(2)} Credit
      </p>

      <button
        className="staff-btn staff-btn-primary"
        style={{
          width: '100%',
          marginTop: '1rem',
          opacity: canSubmit ? 1 : 0.5,
          cursor: canSubmit ? 'pointer' : 'not-allowed',
        }}
        disabled={!canSubmit}
        onClick={handleConfirm}
      >
        {isSubmitting ? <span>⏳ Processing…</span> : <span>✅ Confirm & Credit Wristband</span>}
      </button>

      {error && error !== 'VENDOR_NOT_ACTIVE' && (
        <p style={{ color: 'var(--staff-error)', marginTop: '0.75rem', fontSize: '0.875rem' }}>
          {error}
        </p>
      )}

      {!isSubmitting && (
        <button
          className="staff-btn staff-btn-secondary"
          style={{ width: '100%', marginTop: '0.75rem', fontSize: '1rem', padding: '0.75rem' }}
          onClick={onCancel}
        >
          Cancel / Back
        </button>
      )}
    </div>
  );
}
