import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import EventsDashboard from './admin/EventsDashboard';
import VendorsView from './admin/VendorsView';
import EventDetail from './admin/EventDetail';

type TopTab = 'events' | 'vendors';

export default function AdminPanel() {
  const { user, purgeSession } = useAuth();
  const [topTab, setTopTab] = useState<TopTab>('events');
  const [eventId, setEventId] = useState('');

  return (
    <div className="staff-terminal">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1>Admin Panel</h1>
        <button
          className="staff-btn staff-btn-danger"
          style={{ fontSize: '0.75rem', padding: '0.375rem 0.75rem' }}
          onClick={purgeSession}
        >
          Reset Session / Purge Cache
        </button>
      </div>
      <p style={{ color: 'var(--staff-text-secondary)', marginBottom: '1.5rem' }}>
        Logged in as {user?.name} ({user?.role})
      </p>

      {eventId ? (
        <EventDetail eventId={eventId} onBack={() => setEventId('')} />
      ) : (
        <>
          <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.5rem' }}>
            <button
              className={`staff-btn ${topTab === 'events' ? 'staff-btn-primary' : 'staff-btn-secondary'}`}
              style={{ flex: 1 }}
              onClick={() => setTopTab('events')}
            >
              All Events
            </button>
            <button
              className={`staff-btn ${topTab === 'vendors' ? 'staff-btn-primary' : 'staff-btn-secondary'}`}
              style={{ flex: 1 }}
              onClick={() => setTopTab('vendors')}
            >
              Vendors
            </button>
          </div>

          {topTab === 'events' ? (
            <EventsDashboard onManageEvent={(id) => setEventId(id)} />
          ) : (
            <VendorsView />
          )}
        </>
      )}
    </div>
  );
}
