import { useState, useEffect, useCallback } from 'react';
import { fetchVendor, updateVendor } from '../api/vendors';
import { fetchAllEvents } from '../api/events';
import type { VendorDetail as VendorDetailType } from '../api/vendors';
import type { EventRow } from '../api/events';
import VendorTransactionLedger from './VendorTransactionLedger';

interface Props {
  vendorId: string;
  token: string;
  onBack: () => void;
}

const statusOptions: { value: string; label: string }[] = [
  { value: 'ACTIVE', label: 'ACTIVE' },
  { value: 'INACTIVE', label: 'INACTIVE' },
  { value: 'PENDING', label: 'PENDING' },
];

export default function VendorDetail({ vendorId, token, onBack }: Props) {
  const [vendor, setVendor] = useState<VendorDetailType | null>(null);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [v, e] = await Promise.all([
        fetchVendor(token, vendorId),
        fetchAllEvents(token),
      ]);
      setVendor(v);
      setEvents(e);
    } catch (err: any) {
      setError(err?.response?.data?.error || err.message);
    }
    setLoading(false);
  }, [token, vendorId]);

  useEffect(() => {
    load();
  }, [load]);

  const selectedEventIds = new Set(vendor?.events.map(e => e.id) ?? []);

  const handleToggleEvent = async (eventId: string) => {
    if (!vendor) return;
    const next = selectedEventIds.has(eventId)
      ? vendor.events.filter(e => e.id !== eventId).map(e => e.id)
      : [...vendor.events.map(e => e.id), eventId];
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await updateVendor(token, vendorId, { eventIds: next });
      setVendor(updated);
      setSuccess('Event assignments updated');
    } catch (err: any) {
      setError(err?.response?.data?.error || err.message);
    }
    setSaving(false);
  };

  const handleStatusChange = async (status: string) => {
    if (!vendor) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await updateVendor(token, vendorId, { status });
      setVendor(updated);
      setSuccess(`Status changed to ${status}`);
    } catch (err: any) {
      setError(err?.response?.data?.error || err.message);
    }
    setSaving(false);
  };

  if (loading) {
    return <p style={{ color: 'var(--text-secondary)', padding: '2rem' }}>Loading vendor details…</p>;
  }

  if (!vendor) {
    return (
      <div className="staff-card">
        <p style={{ color: 'var(--staff-error)' }}>{error || 'Vendor not found'}</p>
        <button className="staff-btn staff-btn-secondary" onClick={onBack} style={{ marginTop: '1rem' }}>
          &larr; Back to Vendors
        </button>
      </div>
    );
  }

  return (
    <div>
      <button className="staff-btn staff-btn-secondary" onClick={onBack} style={{ marginBottom: '1rem' }}>
        &larr; Back to Vendors
      </button>

      <div style={{ display: 'flex', gap: '1.5rem', alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 33%', maxWidth: '33%' }}>
          <div className="staff-card">
            <h2 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '0.25rem' }}>{vendor.name}</h2>
            <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>{vendor.email}</p>

            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', color: 'var(--text-secondary)', fontSize: '0.75rem', marginBottom: '0.25rem' }}>Status</label>
              <select
                value={vendor.status}
                onChange={e => handleStatusChange(e.target.value)}
                disabled={saving}
                style={{ width: '100%' }}
              >
                {statusOptions.map(o => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', color: 'var(--text-secondary)', fontSize: '0.75rem', marginBottom: '0.5rem' }}>
                Event Assignments
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.375rem' }}>
                {events.map(evt => (
                  <label
                    key={evt.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.375rem',
                      fontSize: '0.8125rem',
                      cursor: 'pointer',
                      padding: '0.25rem 0',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={selectedEventIds.has(evt.id)}
                      onChange={() => handleToggleEvent(evt.id)}
                      disabled={saving}
                    />
                    {evt.name}
                  </label>
                ))}
              </div>
            </div>

            {saving && <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.75rem' }}>Saving…</p>}

            {error && (
              <p style={{ fontSize: '0.75rem', color: 'var(--staff-error)', marginTop: '0.75rem' }}>{error}</p>
            )}

            {success && (
              <p style={{ fontSize: '0.75rem', color: 'var(--success)', marginTop: '0.75rem' }}>{success}</p>
            )}
          </div>
        </div>

        <div style={{ flex: '2 1 67%', minWidth: 0 }}>
          <VendorTransactionLedger vendorId={vendorId} token={token} />
        </div>
      </div>
    </div>
  );
}
