import { useState } from 'react';
import { useEvents, useVendors, useCreateVendor, apiErrorMessage } from '../../api/adminHooks';
import VendorDetail from '../VendorDetail';

const thStyle: React.CSSProperties = {
  padding: '0.75rem',
  textAlign: 'left',
  fontSize: '0.75rem',
  color: 'var(--text-secondary)',
  fontWeight: 600,
};

export default function VendorsView() {
  const { data: events = [] } = useEvents();

  const [page, setPage] = useState(1);
  const [filterEventId, setFilterEventId] = useState('');
  const [selectedVendorId, setSelectedVendorId] = useState<string | null>(null);

  const { data: vendors, isLoading } = useVendors(page, filterEventId, !selectedVendorId);
  const createVendor = useCreateVendor();

  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [assignedEventId, setAssignedEventId] = useState('');
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (selectedVendorId) {
    return (
      <VendorDetail
        vendorId={selectedVendorId}
        onBack={() => {
          setSelectedVendorId(null);
          setPage(1);
        }}
      />
    );
  }

  const handleCreate = () => {
    setSuccessMsg(null);
    createVendor.mutate(
      { name, email, password, role: 'VENDOR', eventId: assignedEventId || undefined },
      {
        onSuccess: () => {
          setSuccessMsg(`Vendor "${name}" created successfully`);
          setName('');
          setEmail('');
          setPassword('');
          setAssignedEventId('');
          setShowCreate(false);
        },
      }
    );
  };

  const totalPages = vendors ? Math.ceil(vendors.total / vendors.pageSize) : 0;

  return (
    <>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '1rem',
        }}
      >
        <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0 }}>
          Vendors ({vendors?.total ?? '...'})
        </h2>
        <button
          className="staff-btn staff-btn-primary"
          onClick={() => {
            setShowCreate(true);
            setSuccessMsg(null);
          }}
        >
          + New Vendor
        </button>
      </div>

      <div
        style={{
          display: 'flex',
          gap: '0.75rem',
          marginBottom: '1rem',
          flexWrap: 'wrap',
          alignItems: 'flex-end',
        }}
      >
        <div style={{ flex: 1, minWidth: 200 }}>
          <label
            style={{
              display: 'block',
              color: 'var(--text-secondary)',
              fontSize: '0.75rem',
              marginBottom: '0.25rem',
            }}
          >
            Filter by Event
          </label>
          <select
            value={filterEventId}
            onChange={(e) => {
              setFilterEventId(e.target.value);
              setPage(1);
            }}
            style={{ width: '100%' }}
          >
            <option value="">All events</option>
            {events.map((evt) => (
              <option key={evt.id} value={evt.id}>
                {evt.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {showCreate && successMsg && (
        <div className="staff-card" style={{ borderColor: 'var(--success)', marginBottom: '1rem' }}>
          <p style={{ color: 'var(--success)' }}>{successMsg}</p>
        </div>
      )}

      {showCreate && createVendor.error && (
        <div
          className="staff-card"
          style={{ borderColor: 'var(--staff-error)', marginBottom: '1rem' }}
        >
          <p style={{ color: 'var(--staff-error)' }}>{apiErrorMessage(createVendor.error)}</p>
        </div>
      )}

      {showCreate && (
        <div className="staff-card" style={{ marginBottom: '1rem' }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '0.75rem' }}>
            Create Vendor
          </h3>
          <label
            style={{
              display: 'block',
              color: 'var(--text-secondary)',
              fontSize: '0.875rem',
              marginBottom: '0.375rem',
            }}
          >
            Vendor Name
          </label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Vendor name"
            style={{ width: '100%', marginBottom: '0.75rem' }}
          />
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
            placeholder="vendor@example.com"
            style={{ width: '100%', marginBottom: '0.75rem' }}
          />
          <label
            style={{
              display: 'block',
              color: 'var(--text-secondary)',
              fontSize: '0.875rem',
              marginBottom: '0.375rem',
            }}
          >
            Password
          </label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Min 8 characters"
            style={{ width: '100%', marginBottom: '0.75rem' }}
          />
          <label
            style={{
              display: 'block',
              color: 'var(--text-secondary)',
              fontSize: '0.875rem',
              marginBottom: '0.375rem',
            }}
          >
            Assigned Event (optional)
          </label>
          <select
            value={assignedEventId}
            onChange={(e) => setAssignedEventId(e.target.value)}
            style={{ width: '100%', marginBottom: '1rem' }}
          >
            <option value="">No event</option>
            {events.map((evt) => (
              <option key={evt.id} value={evt.id}>
                {evt.name}
              </option>
            ))}
          </select>
          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <button
              className="staff-btn staff-btn-primary"
              disabled={createVendor.isPending || !name.trim() || !email.trim() || !password.trim()}
              onClick={handleCreate}
            >
              {createVendor.isPending ? 'Creating...' : 'Create Vendor'}
            </button>
            <button className="staff-btn staff-btn-secondary" onClick={() => setShowCreate(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {isLoading && <p style={{ color: 'var(--text-secondary)' }}>Loading vendors...</p>}

      {!isLoading && vendors && vendors.rows.length === 0 && (
        <p style={{ color: 'var(--text-secondary)', textAlign: 'center', padding: '2rem' }}>
          No vendors found.
        </p>
      )}

      {!isLoading && vendors && vendors.rows.length > 0 && (
        <div
          className="staff-card"
          style={{ marginBottom: '1.5rem', padding: 0, overflow: 'hidden' }}
        >
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'var(--bg-secondary)' }}>
                <th style={thStyle}>Name</th>
                <th style={thStyle}>Email</th>
                <th style={thStyle}>Status</th>
                <th style={thStyle}>Events</th>
                <th style={{ ...thStyle, textAlign: 'center' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {vendors.rows.map((v) => (
                <tr key={v.id} style={{ borderTop: '1px solid var(--border-color)' }}>
                  <td style={{ padding: '0.75rem', fontWeight: 600 }}>{v.name}</td>
                  <td style={{ padding: '0.75rem' }}>{v.email}</td>
                  <td style={{ padding: '0.75rem' }}>
                    <span
                      className={`status-badge ${v.status === 'ACTIVE' ? 'active' : v.status === 'INACTIVE' ? 'ended' : 'draft'}`}
                    >
                      {v.status}
                    </span>
                  </td>
                  <td
                    style={{
                      padding: '0.75rem',
                      fontSize: '0.875rem',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {v.events.length > 0 ? v.events.map((e) => e.name).join(', ') : '—'}
                  </td>
                  <td style={{ padding: '0.75rem', textAlign: 'center' }}>
                    <button
                      className="staff-btn staff-btn-primary"
                      style={{ fontSize: '0.75rem', padding: '0.375rem 0.75rem' }}
                      onClick={() => setSelectedVendorId(v.id)}
                    >
                      Manage
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {vendors && vendors.total > vendors.pageSize && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'center',
            gap: '0.5rem',
            marginBottom: '1.5rem',
          }}
        >
          <button
            className="staff-btn staff-btn-secondary"
            style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            &laquo; Prev
          </button>
          <span
            style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', alignSelf: 'center' }}
          >
            Page {vendors.page} of {totalPages} ({vendors.total} total)
          </span>
          <button
            className="staff-btn staff-btn-secondary"
            style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next &raquo;
          </button>
        </div>
      )}
    </>
  );
}
