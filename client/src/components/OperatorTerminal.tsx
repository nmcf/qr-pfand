import { useState, useRef, useEffect, useCallback } from 'react';
import Scanner from './Scanner';
import { useAuth } from '../context/AuthContext';
import { getDeviceId } from '../lib/device';
import { isUuid } from '../lib/uuid';
import axios from 'axios';

const API_BASE = '/api';

const quickItems = [
  { label: '+1 Cup', itemCount: 1, itemType: 'CUP' as const },
  { label: '+5 Cups', itemCount: 5, itemType: 'CUP' as const },
  { label: '+1 Can', itemCount: 1, itemType: 'CAN' as const },
  { label: '+5 Cans', itemCount: 5, itemType: 'CAN' as const },
];

export default function OperatorTerminal() {
  const { token } = useAuth();
  const [uuid, setUuid] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  // Tracks the post-credit auto-clear timer so a new scan/entry can cancel a
  // pending clear — otherwise a stale timeout wipes the freshly scanned band.
  const autoClearRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelAutoClear = useCallback(() => {
    if (autoClearRef.current) {
      clearTimeout(autoClearRef.current);
      autoClearRef.current = null;
    }
  }, []);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => cancelAutoClear, [cancelAutoClear]);

  const headers = { Authorization: `Bearer ${token}` };

  const handleManualSubmit = () => {
    const trimmed = manualInput.trim();
    if (trimmed && isUuid(trimmed)) {
      cancelAutoClear();
      setUuid(trimmed);
      setMessage(null);
      setError(null);
      setManualInput('');
    }
  };

  const handleManualKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleManualSubmit();
    }
  };

  const handleScan = useCallback(
    (scanned: string) => {
      cancelAutoClear();
      setUuid(scanned);
      setMessage(null);
      setError(null);
    },
    [cancelAutoClear]
  );

  const handleCredit = async (itemCount: number, itemType: 'CUP' | 'CAN') => {
    if (!uuid) return;
    setLoading(true);
    setMessage(null);
    setError(null);
    try {
      await axios.post(
        `${API_BASE}/codes/${uuid}/credit`,
        { itemCount, itemType, deviceId: getDeviceId() },
        { headers }
      );
      setMessage(`Credited ${itemCount} ${itemType}(s)`);
      cancelAutoClear();
      autoClearRef.current = setTimeout(() => {
        setMessage(null);
        setUuid(null);
        autoClearRef.current = null;
      }, 2000);
    } catch (err: any) {
      setError(err?.response?.data?.error || err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="staff-terminal">
      <h1>Operator Terminal</h1>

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

      {uuid && <div className="staff-scanned-uuid">{uuid}</div>}

      {message && <div className="staff-success-card">{message}</div>}

      {error && (
        <div className="staff-error-overlay">
          <h2>Error</h2>
          <p>{error}</p>
          <button className="staff-btn staff-btn-danger" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      )}

      {uuid && (
        <div className="staff-card">
          <h2 style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '1rem' }}>
            Credit Items
          </h2>
          <div className="staff-credit-grid">
            {quickItems.map((item) => (
              <button
                key={item.label}
                className="staff-btn staff-btn-primary"
                disabled={loading}
                onClick={() => handleCredit(item.itemCount, item.itemType)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
