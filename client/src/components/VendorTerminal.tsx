import { useState, useRef, useEffect, useCallback } from 'react';
import Scanner from './Scanner';
import ActionSelector from './ActionSelector';
import PfandCounter from './PfandCounter';
import { useAuth } from '../context/AuthContext';
import { useScannerListener } from '../hooks/useScannerListener';
import { debitWristband, fetchWristband } from '../api/wristbands';
import { handleVendorApiError } from '../api/vendorErrors';
import type { WristbandData } from '../api/wristbands';
import { isUuid } from '../lib/uuid';

type TerminalState = 'idle' | 'actionSelect' | 'debit' | 'credit';

export default function VendorTerminal() {
  const { token, purgeSession } = useAuth();
  const [state, setState] = useState<TerminalState>('idle');
  const [wristbandUuid, setWristbandUuid] = useState<string | null>(null);
  const [wristbandData, setWristbandData] = useState<WristbandData | null>(null);
  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [lockedOut, setLockedOut] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const handleScan = useCallback(async (uuid: string) => {
    const cleaned = uuid.trim().toLowerCase();
    if (!isUuid(cleaned)) return;
    setWristbandUuid(cleaned);
    setError(null);
    setSuccess(null);
    setAmount('');
    try {
      const data = await fetchWristband(cleaned);
      setWristbandData(data);
      setState(data.featuresPaymentsEnabled ? 'actionSelect' : 'credit');
    } catch {
      const msg = 'Wristband not found. Check the UUID and try again.';
      setError(msg);
      setTimeout(() => setError((prev) => (prev === msg ? null : prev)), 3000);
    }
  }, []);

  useScannerListener(handleScan);

  useEffect(() => {
    inputRef.current?.focus();
  }, [state]);

  const handleManualSubmit = () => {
    const trimmed = manualInput.trim().toLowerCase();
    if (trimmed && isUuid(trimmed)) {
      handleScan(trimmed);
      setManualInput('');
    }
  };

  const handleManualKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleManualSubmit();
    }
  };

  const lockout = () => {
    setLockedOut(true);
  };

  const handleDebit = async () => {
    if (!wristbandUuid || !amount || !token) return;
    const parsed = parseFloat(amount);
    if (isNaN(parsed) || parsed <= 0) return;

    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      await debitWristband(wristbandUuid, parsed, token);
      setSuccess(`Charged €${parsed.toFixed(2)}`);
      setAmount('');
      setTimeout(() => {
        setSuccess(null);
        setWristbandUuid(null);
        setWristbandData(null);
        setState('idle');
      }, 2000);
    } catch (err: any) {
      const msg = handleVendorApiError(err, lockout);
      if (msg === 'INSUFFICIENT_FUNDS') {
        setError('INSUFFICIENT_FUNDS');
      } else if (msg !== 'VENDOR_NOT_ACTIVE') {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCreditSuccess = () => {
    setSuccess('Pfand credited successfully');
    setTimeout(() => {
      setSuccess(null);
      setWristbandUuid(null);
      setWristbandData(null);
      setState('idle');
    }, 2000);
  };

  const handleCancel = () => {
    setWristbandUuid(null);
    setWristbandData(null);
    setState('idle');
  };

  const handleNumpad = (key: string) => {
    if (key === 'CLR') {
      setAmount('');
      return;
    }
    if (key === '.') {
      if (amount.includes('.')) return;
      setAmount((prev) => prev + '.');
      return;
    }
    setAmount((prev) => {
      if (prev.includes('.')) {
        const parts = prev.split('.');
        if (parts[1].length >= 2) return prev;
      }
      return prev + key;
    });
  };

  if (lockedOut) {
    return (
      <div className="staff-terminal">
        <div className="vendor-lockout-overlay">
          <h1 style={{ fontSize: '3rem' }}>⛔</h1>
          <h2>VENDOR ACCOUNT LOCKED</h2>
          <p>Your vendor account is not active. Please contact an administrator.</p>
          <button className="staff-btn staff-btn-danger" onClick={purgeSession}>
            Purge Session / Reset Cache
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="staff-terminal">
      <h1>Vendor Terminal</h1>

      {state === 'idle' && (
        <>
          <Scanner onScan={handleScan} />

          <div className="staff-card" style={{ marginTop: '0.75rem', padding: '0.75rem' }}>
            <label
              style={{
                display: 'block',
                color: 'var(--text-secondary)',
                fontSize: '0.875rem',
                marginBottom: '0.375rem',
              }}
            >
              Manual UUID Entry
            </label>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <input
                ref={inputRef}
                type="text"
                placeholder="Paste wristband UUID"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                onKeyDown={handleManualKeyDown}
                style={{ flex: 1 }}
              />
              <button
                className="staff-btn staff-btn-primary"
                onClick={handleManualSubmit}
                disabled={!manualInput.trim()}
              >
                Apply
              </button>
            </div>
          </div>
        </>
      )}

      {success && <div className="staff-success-card">{success}</div>}

      {error === 'INSUFFICIENT_FUNDS' && (
        <div className="staff-error-overlay">
          <h2>Insufficient Funds</h2>
          <p>Collect Cash</p>
          <button className="staff-btn staff-btn-danger" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      )}

      {error && error !== 'INSUFFICIENT_FUNDS' && error !== 'VENDOR_NOT_ACTIVE' && (
        <div className="staff-error-overlay">
          <h2>Error</h2>
          <p>{error}</p>
          <button className="staff-btn staff-btn-danger" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      )}

      {state === 'actionSelect' && wristbandData && (
        <ActionSelector
          wristbandUuid={wristbandUuid!}
          pfandValue={wristbandData.pfandValuePerItem}
          paymentsEnabled={wristbandData.featuresPaymentsEnabled}
          onSelectDebit={() => setState('debit')}
          onSelectCredit={() => setState('credit')}
          onCancel={handleCancel}
        />
      )}

      {state === 'debit' && wristbandUuid && (
        <div className="staff-card">
          <div className="staff-scanned-uuid">{wristbandUuid}</div>
          <div className="staff-amount-display">€{amount || '0.00'}</div>

          <div className="staff-numpad">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => (
              <button
                key={k}
                className="staff-btn staff-btn-secondary"
                onClick={() => handleNumpad(k)}
                disabled={loading}
              >
                {k}
              </button>
            ))}
            <button
              className="staff-btn staff-btn-secondary"
              onClick={() => handleNumpad('.')}
              disabled={loading}
            >
              .
            </button>
            <button
              className="staff-btn staff-btn-secondary"
              onClick={() => handleNumpad('0')}
              disabled={loading}
            >
              0
            </button>
            <button
              className="staff-btn staff-btn-secondary"
              onClick={() => handleNumpad('CLR')}
              disabled={loading}
            >
              CLR
            </button>
          </div>

          <button
            className="staff-btn staff-btn-primary"
            style={{ width: '100%', marginTop: '1rem' }}
            disabled={loading || !amount}
            onClick={handleDebit}
          >
            {loading ? 'Processing...' : `Charge €${amount || '0.00'}`}
          </button>

          <button
            className="staff-btn staff-btn-secondary"
            style={{ width: '100%', marginTop: '0.75rem', fontSize: '1rem', padding: '0.75rem' }}
            onClick={handleCancel}
            disabled={loading}
          >
            Cancel
          </button>
        </div>
      )}

      {state === 'credit' && wristbandUuid && (
        <PfandCounter
          wristbandUuid={wristbandUuid}
          pfandValuePerItem={wristbandData?.pfandValuePerItem ?? 0}
          onSuccess={handleCreditSuccess}
          onCancel={handleCancel}
          onLockout={lockout}
        />
      )}
    </div>
  );
}
