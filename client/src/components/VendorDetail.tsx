import { useState } from 'react';
import { useVendor, useEvents, useUpdateVendor, apiErrorMessage } from '../api/adminHooks';
import VendorTransactionLedger from './VendorTransactionLedger';

interface Props {
  vendorId: string;
  onBack: () => void;
}

const statusOptions: { value: string; label: string }[] = [
  { value: 'ACTIVE', label: 'ACTIVE' },
  { value: 'INACTIVE', label: 'INACTIVE' },
  { value: 'PENDING', label: 'PENDING' },
];

export default function VendorDetail({ vendorId, onBack }: Props) {
  const { data: vendor, isLoading, error: loadError } = useVendor(vendorId);
  const { data: events = [] } = useEvents();
  const updateVendor = useUpdateVendor(vendorId);
  const [success, setSuccess] = useState<string | null>(null);

  const saving = updateVendor.isPending;
  const errorText =
    (updateVendor.error && apiErrorMessage(updateVendor.error)) ||
    (loadError && apiErrorMessage(loadError)) ||
    null;

  const selectedEventIds = new Set(vendor?.events.map((e) => e.id) ?? []);

  const handleToggleEvent = (eventId: string) => {
    if (!vendor) return;
    const next = selectedEventIds.has(eventId)
      ? vendor.events.filter((e) => e.id !== eventId).map((e) => e.id)
      : [...vendor.events.map((e) => e.id), eventId];
    setSuccess(null);
    updateVendor.mutate(
      { eventIds: next },
      { onSuccess: () => setSuccess('Event assignments updated') }
    );
  };

  const handleStatusChange = (status: string) => {
    setSuccess(null);
    updateVendor.mutate({ status }, { onSuccess: () => setSuccess(`Status changed to ${status}`) });
  };

  if (isLoading) {
    return (
      <p style={{ color: 'var(--text-secondary)', padding: '2rem' }}>Loading vendor details…</p>
    );
  }

  if (!vendor) {
    return (
      <div className="staff-card">
        <p style={{ color: 'var(--staff-error)' }}>{errorText || 'Vendor not found'}</p>
        <button
          className="staff-btn staff-btn-secondary"
          onClick={onBack}
          style={{ marginTop: '1rem' }}
        >
          &larr; Back to Vendors
        </button>
      </div>
    );
  }

  return (
    <div>
      <button
        className="staff-btn staff-btn-secondary"
        onClick={onBack}
        style={{ marginBottom: '1rem' }}
      >
        &larr; Back to Vendors
      </button>

      <div style={{ display: 'flex', gap: '1.5rem', alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 33%', maxWidth: '33%' }}>
          <div className="staff-card">
            <h2 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '0.25rem' }}>
              {vendor.name}
            </h2>
            <p
              style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}
            >
              {vendor.email}
            </p>

            <div style={{ marginBottom: '1rem' }}>
              <label
                style={{
                  display: 'block',
                  color: 'var(--text-secondary)',
                  fontSize: '0.75rem',
                  marginBottom: '0.25rem',
                }}
              >
                Status
              </label>
              <select
                value={vendor.status}
                onChange={(e) => handleStatusChange(e.target.value)}
                disabled={saving}
                style={{ width: '100%' }}
              >
                {statusOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                style={{
                  display: 'block',
                  color: 'var(--text-secondary)',
                  fontSize: '0.75rem',
                  marginBottom: '0.5rem',
                }}
              >
                Event Assignments
              </label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {events.map((evt) => (
                  <label
                    key={evt.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      fontSize: '0.8125rem',
                      cursor: 'pointer',
                      padding: '0.375rem 0',
                      borderBottom: '1px solid var(--border-color)',
                    }}
                  >
                    {evt.name}
                    <span
                      role="switch"
                      tabIndex={saving ? -1 : 0}
                      aria-checked={selectedEventIds.has(evt.id)}
                      aria-label={`Toggle ${evt.name}`}
                      onClick={() => !saving && handleToggleEvent(evt.id)}
                      onKeyDown={(e) => {
                        if (!saving && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          handleToggleEvent(evt.id);
                        }
                      }}
                      style={{
                        position: 'relative',
                        display: 'inline-block',
                        width: '36px',
                        height: '20px',
                        backgroundColor: selectedEventIds.has(evt.id)
                          ? 'var(--staff-accent)'
                          : '#555',
                        borderRadius: '10px',
                        transition: 'background-color 0.2s',
                        cursor: saving ? 'not-allowed' : 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      <span
                        style={{
                          position: 'absolute',
                          top: '2px',
                          left: selectedEventIds.has(evt.id) ? '18px' : '2px',
                          width: '16px',
                          height: '16px',
                          backgroundColor: '#fff',
                          borderRadius: '50%',
                          transition: 'left 0.2s',
                          boxShadow: '0 1px 2px rgba(0,0,0,0.2)',
                        }}
                      />
                    </span>
                  </label>
                ))}
              </div>
            </div>

            {saving && (
              <p
                style={{
                  fontSize: '0.75rem',
                  color: 'var(--text-secondary)',
                  marginTop: '0.75rem',
                }}
              >
                Saving…
              </p>
            )}

            {errorText && (
              <p style={{ fontSize: '0.75rem', color: 'var(--staff-error)', marginTop: '0.75rem' }}>
                {errorText}
              </p>
            )}

            {success && (
              <p style={{ fontSize: '0.75rem', color: 'var(--success)', marginTop: '0.75rem' }}>
                {success}
              </p>
            )}
          </div>
        </div>

        <div style={{ flex: '2 1 67%', minWidth: 0 }}>
          <VendorTransactionLedger vendorId={vendorId} />
        </div>
      </div>
    </div>
  );
}
