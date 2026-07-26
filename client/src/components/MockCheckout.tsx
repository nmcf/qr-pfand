import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getDeviceId } from '../lib/device';
import axios from 'axios';

const API_BASE = '/api';

const labelStyle: React.CSSProperties = {
  display: 'block',
  color: 'var(--text-secondary)',
  fontSize: '0.75rem',
  marginBottom: '0.375rem',
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
};

const inputStyle: React.CSSProperties = {
  background: 'var(--bg-primary)',
  border: '1px solid var(--border-color)',
  borderRadius: 'var(--radius-sm)',
  padding: '0.75rem 1rem',
  color: 'var(--text-primary)',
  fontSize: '1rem',
  width: '100%',
  boxSizing: 'border-box',
};

export default function MockCheckout() {
  const [searchParams] = useSearchParams();

  const intentId = searchParams.get('intentId') || '';
  const amount = searchParams.get('amount') || '0';
  const returnUrl = searchParams.get('returnUrl') || '/';

  const [cardName, setCardName] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvc, setCvc] = useState('');
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const handleAuthorize = async (e: React.FormEvent) => {
    e.preventDefault();
    setProcessing(true);
    setError(null);

    try {
      await axios.post(`${API_BASE}/payments/mock/confirm`, { intentId, deviceId: getDeviceId() });
      const successUrl = new URL(returnUrl, window.location.origin);
      successUrl.searchParams.set('payment', 'success');
      window.location.href = successUrl.toString();
    } catch (err: any) {
      setError(err?.response?.data?.error || err.message || 'Payment confirmation failed');
      setProcessing(false);
    }
  };

  if (!intentId || !amount || !returnUrl) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div className="card" style={{ textAlign: 'center', maxWidth: 420, padding: '2rem' }}>
          <p style={{ color: 'var(--error)', marginBottom: '1rem' }}>Invalid payment session.</p>
          <a
            href="/"
            className="btn-primary"
            style={{ display: 'inline-block', padding: '0.75rem 1.5rem', textDecoration: 'none' }}
          >
            Return to Dashboard
          </a>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--bg-primary)',
        padding: '1rem',
      }}
    >
      <form
        onSubmit={handleAuthorize}
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: 420,
          background: 'var(--bg-secondary)',
          borderRadius: 'var(--radius-md)',
          padding: '2rem',
          boxShadow: '0 4px 24px rgba(0,0,0,0.35)',
        }}
      >
        <h2 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '0.25rem' }}>
          Mock Payment
        </h2>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', marginBottom: '1.5rem' }}>
          Amount: &euro;{Number(amount).toFixed(2)}
        </p>

        {processing && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'rgba(0,0,0,0.55)',
              borderRadius: 'var(--radius-md)',
              zIndex: 10,
            }}
          >
            <div className="spinner" />
          </div>
        )}

        <label style={labelStyle}>Name on Card</label>
        <input
          type="text"
          autoComplete="off"
          value={cardName}
          onChange={(e) => setCardName(e.target.value)}
          placeholder="Max Mustermann"
          disabled={processing}
          style={{ ...inputStyle, marginBottom: '1rem' }}
        />

        <label style={labelStyle}>Card Number</label>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={cardNumber}
          onChange={handleCardNumberChange}
          placeholder="4242 4242 4242 4242"
          maxLength={19}
          disabled={processing}
          style={{ ...inputStyle, marginBottom: '1rem' }}
        />

        <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.5rem' }}>
          <div style={{ flex: 1 }}>
            <label style={labelStyle}>Expiry (MM/YY)</label>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={expiry}
              onChange={handleExpiryChange}
              placeholder="MM/YY"
              maxLength={5}
              disabled={processing}
              style={{ ...inputStyle }}
            />
          </div>
          <div style={{ flex: 1 }}>
            <label style={labelStyle}>CVC</label>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={cvc}
              onChange={handleCvcChange}
              placeholder="123"
              maxLength={4}
              disabled={processing}
              style={{ ...inputStyle }}
            />
          </div>
        </div>

        {error && (
          <p style={{ color: 'var(--error)', fontSize: '0.875rem', marginBottom: '1rem' }}>
            {error}
          </p>
        )}

        <button
          type="submit"
          className="btn-primary"
          style={{ width: '100%' }}
          disabled={processing || !cardName || !cardNumber || !expiry || !cvc}
        >
          {processing ? 'Authorizing...' : 'Authorize Mock Payment'}
        </button>
      </form>
    </div>
  );
}
