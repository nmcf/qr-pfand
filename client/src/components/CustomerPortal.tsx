import { useState, useEffect } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { fetchWristband, requestRefund } from '../api/wristbands';
import CheckoutForm from './CheckoutForm';
import { QRCodeSVG } from 'qrcode.react';

export default function CustomerPortal() {
  const { uuid } = useParams<{ uuid: string }>();
  const [searchParams] = useSearchParams();
  const [showTopup, setShowTopup] = useState(false);
  const [fullName, setFullName] = useState('');
  const [iban, setIban] = useState('');
  const [bic, setBic] = useState('');
  const [refundEmail, setRefundEmail] = useState('');
  const [refunding, setRefunding] = useState(false);
  const [refundError, setRefundError] = useState<string | null>(null);
  const [refundDone, setRefundDone] = useState(false);
  const [paymentMessage, setPaymentMessage] = useState<string | null>(null);

  const paymentOutcome = searchParams.get('payment');

  useEffect(() => {
    if (paymentOutcome === 'success') {
      setPaymentMessage('Top-up successful!');
    } else if (paymentOutcome === 'cancelled') {
      setPaymentMessage('Payment was cancelled.');
    }

    if (paymentOutcome) {
      window.history.replaceState({}, '', window.location.pathname);
      const timer = setTimeout(() => setPaymentMessage(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [paymentOutcome]);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['wristband', uuid],
    queryFn: () => fetchWristband(uuid!),
    enabled: !!uuid,
  });

  useEffect(() => {
    if (paymentOutcome === 'success') {
      const timer = setTimeout(() => refetch(), 500);
      return () => clearTimeout(timer);
    }
  }, [paymentOutcome, refetch]);

  if (isLoading) {
    return (
      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          minHeight: '100vh',
        }}
      >
        <p style={{ color: 'var(--text-secondary)' }}>Loading...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          minHeight: '100vh',
        }}
      >
        <div className="card" style={{ textAlign: 'center', maxWidth: 400 }}>
          <p style={{ color: 'var(--error)', marginBottom: '0.5rem' }}>Failed to load wristband</p>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
            Check that the QR code URL is correct.
          </p>
        </div>
      </div>
    );
  }

  const statusClass =
    data.eventStatus === 'ACTIVE' ? 'active' : data.eventStatus === 'ENDED' ? 'ended' : 'draft';
  const isEnded = data.eventStatus === 'ENDED';

  const displayedTransactions = data.recentTransactions.filter((tx) => {
    if (!data.featuresTopUpEnabled && (tx.type === 'TOPUP' || tx.type === 'CASH_DEBIT')) {
      return false;
    }
    return true;
  });

  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRefunding(true);
    setRefundError(null);
    try {
      await requestRefund(uuid!, fullName, iban, bic, refundEmail.trim());
      setRefundDone(true);
      refetch();
    } catch (err: any) {
      const code = err?.response?.data?.error;
      const messages: Record<string, string> = {
        EMAIL_VERIFICATION_FAILED:
          'We could not verify this email against the one used to top up this wristband. Please use the same email, or ask event staff for help.',
        NO_BALANCE_TO_REFUND: 'There is no refundable cash balance on this wristband.',
        WRISTBAND_NOT_ACTIVE: 'A refund has already been requested for this wristband.',
        EVENT_NOT_ENDED: 'Refunds open once the event has ended.',
        RATE_LIMIT_EXCEEDED: 'Too many attempts. Please wait a minute and try again.',
      };
      setRefundError(messages[code] || code || err.message || 'Refund request failed');
    } finally {
      setRefunding(false);
    }
  };

  return (
    <div style={{ maxWidth: 480, margin: '0 auto', padding: '2rem 1rem', width: '100%' }}>
      <div style={{ marginBottom: '2rem' }}>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 700, marginBottom: '0.25rem' }}>
          {data.eventName}
        </h1>
        <span className={`status-badge ${statusClass}`}>{data.eventStatus}</span>
      </div>

      {paymentMessage && (
        <div
          className="card"
          style={{
            borderColor:
              paymentOutcome === 'success' ? 'var(--accent-primary)' : 'var(--text-secondary)',
            textAlign: 'center',
            marginBottom: '1rem',
          }}
        >
          <p
            style={{
              color:
                paymentOutcome === 'success' ? 'var(--accent-primary)' : 'var(--text-secondary)',
              fontWeight: 600,
            }}
          >
            {paymentMessage}
          </p>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '2rem' }}>
        {data.featuresTopUpEnabled && (
          <div className="balance-card cash">
            <span className="label">Prepaid Cash Balance</span>
            <span className="value">&euro;{Number(data.cashBalance).toFixed(2)}</span>
          </div>
        )}
        <div className="balance-card pfand">
          <span className="label">Pfand Balance</span>
          <span className="value">&euro;{Number(data.pfandBalance).toFixed(2)}</span>
        </div>
      </div>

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

      {displayedTransactions.length > 0 && (
        <div className="card" style={{ marginTop: '1rem' }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '0.75rem' }}>
            Recent Activity
          </h3>
          {displayedTransactions.map((tx) => (
            <div
              key={tx.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: '0.375rem 0',
                borderBottom: '1px solid var(--border-color)',
              }}
            >
              <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                {tx.type === 'TOPUP'
                  ? 'Top-up'
                  : tx.type === 'CASH_DEBIT'
                    ? 'Debit'
                    : tx.type === 'PFAND_CREDIT'
                      ? 'Pfand Credit'
                      : tx.type}
              </span>
              <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                €{Number(tx.amount).toFixed(2)}
              </span>
            </div>
          ))}
        </div>
      )}

      {!isEnded && data.eventStatus === 'ACTIVE' && data.featuresTopUpEnabled && (
        <>
          {showTopup ? (
            <CheckoutForm
              uuid={uuid!}
              onSuccess={() => {
                setShowTopup(false);
                refetch();
              }}
              onCancel={() => setShowTopup(false)}
            />
          ) : (
            <button
              className="btn-primary"
              style={{ width: '100%' }}
              onClick={() => setShowTopup(true)}
            >
              Top Up Cash Balance
            </button>
          )}
        </>
      )}

      {isEnded &&
        !refundDone &&
        data.status !== 'REFUND_REQUESTED' &&
        data.status !== 'REFUND_PAID' && (
          <div className="card">
            <h2 style={{ fontSize: '1.125rem', fontWeight: 600, marginBottom: '1rem' }}>
              Request Leftover Balance Refund
            </h2>
            <form
              onSubmit={handleRefundSubmit}
              style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}
            >
              <div>
                <label
                  style={{
                    display: 'block',
                    color: 'var(--text-secondary)',
                    fontSize: '0.875rem',
                    marginBottom: '0.375rem',
                  }}
                >
                  Full Name
                </label>
                <input value={fullName} onChange={(e) => setFullName(e.target.value)} required />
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
                  value={refundEmail}
                  onChange={(e) => setRefundEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                />
                <p
                  style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: '0.375rem' }}
                >
                  Use the same email you entered when topping up.
                </p>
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
                  IBAN
                </label>
                <input
                  value={iban}
                  onChange={(e) => setIban(e.target.value)}
                  placeholder="DE89370400440532013000"
                  required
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
                  BIC
                </label>
                <input
                  value={bic}
                  onChange={(e) => setBic(e.target.value)}
                  placeholder="COBADEFFXXX"
                  required
                />
              </div>
              {refundError && (
                <p style={{ color: 'var(--error)', fontSize: '0.875rem' }}>{refundError}</p>
              )}
              <button
                type="submit"
                className="btn-primary"
                style={{ width: '100%' }}
                disabled={refunding}
              >
                {refunding ? 'Submitting...' : 'Request Refund'}
              </button>
            </form>
          </div>
        )}

      {isEnded && refundDone && (
        <div className="card" style={{ textAlign: 'center' }}>
          <p style={{ color: 'var(--accent-primary)', fontWeight: 600 }}>
            Refund requested successfully.
          </p>
        </div>
      )}
    </div>
  );
}
