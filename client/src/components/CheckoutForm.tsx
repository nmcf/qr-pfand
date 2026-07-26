import { useState } from 'react';
import { createTopupIntent } from '../api/wristbands';

interface Props {
  uuid: string;
  onSuccess: () => void;
  onCancel: () => void;
}

export default function CheckoutForm({ uuid, onSuccess, onCancel }: Props) {
  const [amount, setAmount] = useState('10');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const parsedAmount = parseFloat(amount);
      if (isNaN(parsedAmount) || parsedAmount <= 0) {
        setError('Enter a valid amount');
        setLoading(false);
        return;
      }

      const { url } = await createTopupIntent(uuid, parsedAmount, email.trim());
      onSuccess();
      window.location.href = url;
    } catch (err: any) {
      setError(err?.response?.data?.error || err.message || 'Payment failed');
      setLoading(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="card"
      style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
    >
      <h2 style={{ fontSize: '1.125rem', fontWeight: 600 }}>Top Up Balance</h2>

      <div>
        <label
          style={{
            display: 'block',
            color: 'var(--text-secondary)',
            fontSize: '0.875rem',
            marginBottom: '0.375rem',
          }}
        >
          Amount (&euro;)
        </label>
        <input
          type="number"
          step="0.01"
          min="1"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          disabled={loading}
        />
      </div>

      <div>
        <label
          style={{
            display: 'block',
            color: 'var(--text-secondary)',
            fontSize: '0.875rem',
            marginBottom: '0.375rem',
          }}
        >
          Email
        </label>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          required
          disabled={loading}
        />
        <p style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: '0.375rem' }}>
          Used to verify you if you request a refund of leftover cash after the event.
        </p>
      </div>

      {error && <p style={{ color: 'var(--error)', fontSize: '0.875rem' }}>{error}</p>}

      <div style={{ display: 'flex', gap: '0.75rem' }}>
        <button
          type="button"
          onClick={onCancel}
          style={{ flex: 1, background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
          disabled={loading}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="btn-primary"
          style={{ flex: 1 }}
          disabled={loading || !amount || !email}
        >
          {loading ? 'Redirecting...' : 'Pay'}
        </button>
      </div>
    </form>
  );
}
