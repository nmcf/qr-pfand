import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import {
  useEvents,
  useEventStats,
  useEventRefunds,
  useUpdateEventStatus,
  useUpdateEventFeatures,
  useMarkRefunded,
  useInvalidateEventData,
  apiErrorMessage,
} from '../../api/adminHooks';
import TransactionsTab from '../TransactionsTab';
import WristbandsTab from '../WristbandsTab';

type SubTab = 'stats' | 'refunds' | 'transactions' | 'wristbands';

interface Props {
  eventId: string;
  onBack: () => void;
}

const API_BASE = '/api';

export default function EventDetail({ eventId, onBack }: Props) {
  const { token } = useAuth();
  const [subTab, setSubTab] = useState<SubTab>('stats');

  const { data: events = [] } = useEvents();
  const currentEvent = events.find((e) => e.id === eventId);

  const statsQuery = useEventStats(eventId, subTab === 'stats');
  const refundsQuery = useEventRefunds(eventId, subTab === 'refunds');
  const updateStatus = useUpdateEventStatus(eventId);
  const updateFeatures = useUpdateEventFeatures(eventId);
  const markRefundedMut = useMarkRefunded(eventId);
  const invalidateEventData = useInvalidateEventData(eventId);

  const mutationError =
    (updateStatus.error && apiErrorMessage(updateStatus.error)) ||
    (updateFeatures.error && apiErrorMessage(updateFeatures.error)) ||
    (markRefundedMut.error && apiErrorMessage(markRefundedMut.error)) ||
    (statsQuery.error && apiErrorMessage(statsQuery.error)) ||
    (refundsQuery.error && apiErrorMessage(refundsQuery.error)) ||
    null;

  const downloadSepaCsv = () => {
    fetch(`${API_BASE}/events/${eventId}/refunds/export`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.blob())
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `sepa-payouts-event-${eventId}.csv`;
        a.click();
        URL.revokeObjectURL(url);
      })
      .catch(() => {
        /* surfaced to the user via a non-download; nothing else to do */
      });
  };

  const stats = statsQuery.data;
  const refunds = refundsQuery.data ?? [];

  return (
    <>
      <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1rem' }}>
        <button className="staff-btn staff-btn-secondary" onClick={onBack}>
          &larr; All Events
        </button>
      </div>

      {currentEvent && (
        <div className="staff-card" style={{ marginBottom: '1rem' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <span style={{ fontWeight: 700 }}>{currentEvent.name}</span>
              <span
                className={`status-badge ${currentEvent.status === 'ACTIVE' ? 'active' : currentEvent.status === 'ENDED' ? 'ended' : 'draft'}`}
              >
                {currentEvent.status}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <label style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                Change status:
              </label>
              <select
                value={currentEvent.status}
                onChange={(e) => {
                  const newStatus = e.target.value as 'DRAFT' | 'ACTIVE' | 'ENDED';
                  if (newStatus === 'ENDED') {
                    if (
                      !window.confirm(
                        `Change "${currentEvent.name}" to ENDED? This will freeze all wristbands and prevent new topups, purchases and refund requests.`
                      )
                    )
                      return;
                  }
                  updateStatus.mutate(newStatus);
                }}
                style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
              >
                <option value="DRAFT">DRAFT</option>
                <option value="ACTIVE">ACTIVE</option>
                <option value="ENDED">ENDED</option>
              </select>
            </div>
          </div>
          <div
            style={{ marginTop: '0.75rem', display: 'flex', gap: '1.5rem', alignItems: 'center' }}
          >
            <span style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>Features:</span>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.375rem',
                fontSize: '0.875rem',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={currentEvent.featuresPaymentsEnabled}
                onChange={(e) =>
                  updateFeatures.mutate({ featuresPaymentsEnabled: e.target.checked })
                }
              />
              Payments / Vendor Debit
            </label>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.375rem',
                fontSize: '0.875rem',
                cursor: 'pointer',
              }}
            >
              <input
                type="checkbox"
                checked={currentEvent.featuresTopUpEnabled}
                onChange={(e) => updateFeatures.mutate({ featuresTopUpEnabled: e.target.checked })}
              />
              Customer Top-Up
            </label>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.5rem' }}>
        {(['stats', 'refunds', 'transactions', 'wristbands'] as const).map((t) => (
          <button
            key={t}
            className={`staff-btn ${subTab === t ? 'staff-btn-primary' : 'staff-btn-secondary'}`}
            style={{ flex: 1 }}
            onClick={() => setSubTab(t)}
          >
            {t === 'stats'
              ? 'Statistics'
              : t === 'refunds'
                ? 'Refund Requests'
                : t === 'transactions'
                  ? 'Transactions'
                  : 'Wristbands'}
          </button>
        ))}
      </div>

      {mutationError && (
        <div className="staff-card" style={{ borderColor: 'var(--staff-error)' }}>
          <p style={{ color: 'var(--staff-error)' }}>{mutationError}</p>
        </div>
      )}

      {subTab === 'stats' && stats && (
        <div className="staff-card">
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '1rem' }}>
            Event Statistics
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div className="balance-card" style={{ gridColumn: 'span 2' }}>
              <span className="label">Total Wristbands</span>
              <span className="value" style={{ fontSize: '1.5rem' }}>
                {stats.totalWristbands}
              </span>
            </div>
            <div className="balance-card">
              <span className="label">Active</span>
              <span className="value" style={{ fontSize: '1.5rem' }}>
                {stats.active}
              </span>
            </div>
            <div className="balance-card">
              <span className="label" style={{ color: 'var(--warning)' }}>
                Refund Requested
              </span>
              <span className="value" style={{ fontSize: '1.5rem', color: 'var(--warning)' }}>
                {stats.refundRequested}
              </span>
            </div>
            <div className="balance-card cash">
              <span className="label">Total Cash Balance</span>
              <span className="value" style={{ fontSize: '1.5rem' }}>
                &euro;{Number(stats.totalCashBalance).toFixed(2)}
              </span>
            </div>
            <div className="balance-card pfand">
              <span className="label">Total Pfand Balance</span>
              <span className="value" style={{ fontSize: '1.5rem' }}>
                &euro;{Number(stats.totalPfandBalance).toFixed(2)}
              </span>
            </div>
          </div>
        </div>
      )}

      {subTab === 'stats' && statsQuery.isLoading && (
        <p style={{ color: 'var(--text-secondary)' }}>Loading...</p>
      )}

      {subTab === 'refunds' && (
        <div className="staff-card">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '1rem',
            }}
          >
            <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>
              Refund Requests ({refunds.length})
            </h2>
            <button className="staff-btn staff-btn-primary" onClick={downloadSepaCsv}>
              Export SEPA CSV
            </button>
          </div>

          {refunds.map((row) => {
            const marking = markRefundedMut.isPending && markRefundedMut.variables === row.uuid;
            return (
              <div
                key={row.uuid}
                className="staff-card"
                style={{ padding: '1rem', marginBottom: '0.75rem' }}
              >
                <div
                  style={{
                    fontSize: '0.75rem',
                    fontFamily: 'monospace',
                    marginBottom: '0.5rem',
                    wordBreak: 'break-all',
                  }}
                >
                  {row.uuid}
                </div>
                <div>
                  <strong>Name:</strong> {row.refundName || '—'}
                </div>
                <div>
                  <strong>IBAN:</strong> {row.refundIban || '—'}
                </div>
                <div>
                  <strong>BIC:</strong> {row.refundBic || '—'}
                </div>
                <div>
                  <strong>Pfand:</strong> &euro;{Number(row.pfandBalance).toFixed(2)}
                </div>
                <div>
                  <strong>Cash:</strong> &euro;{Number(row.cashBalance).toFixed(2)}
                </div>
                <button
                  className="staff-btn staff-btn-primary"
                  style={{ marginTop: '0.75rem', width: '100%' }}
                  disabled={marking}
                  onClick={() => markRefundedMut.mutate(row.uuid)}
                >
                  {marking ? 'Processing...' : 'Mark Refunded'}
                </button>
              </div>
            );
          })}
          {refunds.length === 0 && !refundsQuery.isLoading && (
            <p style={{ color: 'var(--text-secondary)', textAlign: 'center' }}>
              No refund requests found.
            </p>
          )}
        </div>
      )}

      {subTab === 'refunds' && refundsQuery.isLoading && (
        <p style={{ color: 'var(--text-secondary)' }}>Loading...</p>
      )}

      {subTab === 'transactions' && <TransactionsTab eventId={eventId} />}

      {subTab === 'wristbands' && (
        <WristbandsTab eventId={eventId} onBalanceChanged={invalidateEventData} />
      )}
    </>
  );
}
