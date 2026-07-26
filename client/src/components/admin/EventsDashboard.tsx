import { useState } from 'react';
import { useEvents, useCreateEvent, apiErrorMessage } from '../../api/adminHooks';

interface Props {
  onManageEvent: (id: string) => void;
}

const thStyle = (align: 'left' | 'right' | 'center'): React.CSSProperties => ({
  padding: '0.75rem',
  textAlign: align,
  fontSize: '0.75rem',
  color: 'var(--text-secondary)',
  fontWeight: 600,
});

export default function EventsDashboard({ onManageEvent }: Props) {
  const { data: events = [], isLoading, error: loadError } = useEvents();
  const createEvent = useCreateEvent();

  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [pfand, setPfand] = useState('0.25');
  const [minTopup, setMinTopup] = useState('5.00');

  const handleCreate = () => {
    createEvent.mutate(
      { name, pfandValuePerItem: parseFloat(pfand), minTopupAmount: parseFloat(minTopup) },
      {
        onSuccess: () => {
          setShowCreate(false);
          setName('');
          setPfand('0.25');
          setMinTopup('5.00');
        },
      }
    );
  };

  const errorText =
    (loadError && apiErrorMessage(loadError)) ||
    (createEvent.error && apiErrorMessage(createEvent.error)) ||
    null;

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
        <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Events ({events.length})</h2>
        <button className="staff-btn staff-btn-primary" onClick={() => setShowCreate(true)}>
          + New Event
        </button>
      </div>

      {showCreate && (
        <div className="staff-card" style={{ marginBottom: '1rem' }}>
          <h3 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '0.75rem' }}>
            Create New Event
          </h3>
          <label
            style={{
              display: 'block',
              color: 'var(--text-secondary)',
              fontSize: '0.875rem',
              marginBottom: '0.375rem',
            }}
          >
            Event Name
          </label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Summer Festival"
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
            Pfand Value Per Item (&euro;)
          </label>
          <input
            type="number"
            step="0.01"
            min="0.01"
            value={pfand}
            onChange={(e) => setPfand(e.target.value)}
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
            Min Topup Amount (&euro;)
          </label>
          <input
            type="number"
            step="0.01"
            min="0.01"
            value={minTopup}
            onChange={(e) => setMinTopup(e.target.value)}
            style={{ width: '100%', marginBottom: '1rem' }}
          />
          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <button
              className="staff-btn staff-btn-primary"
              disabled={createEvent.isPending || !name.trim()}
              onClick={handleCreate}
            >
              {createEvent.isPending ? 'Creating...' : 'Create'}
            </button>
            <button className="staff-btn staff-btn-secondary" onClick={() => setShowCreate(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {errorText && (
        <div
          className="staff-card"
          style={{ borderColor: 'var(--staff-error)', marginBottom: '1rem' }}
        >
          <p style={{ color: 'var(--staff-error)' }}>{errorText}</p>
        </div>
      )}

      {isLoading && <p style={{ color: 'var(--text-secondary)' }}>Loading events...</p>}

      {!isLoading && events.length === 0 && (
        <div className="staff-card">
          <p style={{ color: 'var(--text-secondary)', textAlign: 'center' }}>
            No events found. Create one to get started.
          </p>
        </div>
      )}

      {!isLoading && events.length > 0 && (
        <div className="staff-card" style={{ padding: 0, overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: 'var(--bg-secondary)' }}>
                <th style={thStyle('left')}>Event Name</th>
                <th style={thStyle('left')}>Status</th>
                <th style={thStyle('right')}>Wristbands</th>
                <th style={thStyle('right')}>Pfand/Item</th>
                <th style={thStyle('right')}>Min Topup</th>
                <th style={thStyle('center')}>Action</th>
              </tr>
            </thead>
            <tbody>
              {events.map((evt) => (
                <tr key={evt.id} style={{ borderTop: '1px solid var(--border-color)' }}>
                  <td style={{ padding: '0.75rem', fontWeight: 600 }}>{evt.name}</td>
                  <td style={{ padding: '0.75rem' }}>
                    <span
                      className={`status-badge ${evt.status === 'ACTIVE' ? 'active' : evt.status === 'ENDED' ? 'ended' : 'draft'}`}
                    >
                      {evt.status}
                    </span>
                  </td>
                  <td style={{ padding: '0.75rem', textAlign: 'right', fontFamily: 'monospace' }}>
                    {evt.totalWristbands}
                  </td>
                  <td style={{ padding: '0.75rem', textAlign: 'right', fontFamily: 'monospace' }}>
                    &euro;{Number(evt.pfandValuePerItem).toFixed(2)}
                  </td>
                  <td style={{ padding: '0.75rem', textAlign: 'right', fontFamily: 'monospace' }}>
                    &euro;{Number(evt.minTopupAmount).toFixed(2)}
                  </td>
                  <td style={{ padding: '0.75rem', textAlign: 'center' }}>
                    <button
                      className="staff-btn staff-btn-primary"
                      style={{ fontSize: '0.75rem', padding: '0.375rem 0.75rem' }}
                      onClick={() => onManageEvent(evt.id)}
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
    </>
  );
}
