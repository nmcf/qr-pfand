import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { markRefunded } from '../api/wristbands';
import { fetchAllEvents, createEvent, createUser, updateEventStatus, updateEventFeatures } from '../api/events';
import type { EventRow } from '../api/events';
import { fetchVendors } from '../api/vendors';
import type { VendorRow } from '../api/vendors';
import TransactionsTab from './TransactionsTab';
import WristbandsTab from './WristbandsTab';
import VendorDetail from './VendorDetail';
import axios from 'axios';

const API_BASE = '/api';

interface EventStats {
  totalWristbands: number;
  active: number;
  refundRequested: number;
  refundPaid: number;
  totalCashBalance: string;
  totalPfandBalance: string;
}

interface RefundRow {
  uuid: string;
  refundName: string | null;
  refundIban: string | null;
  refundBic: string | null;
  pfandBalance: string;
  cashBalance: string;
  email: string | null;
}

export default function AdminPanel() {
  const { token, user, purgeSession } = useAuth();
  type AdminTab = 'dashboard' | 'stats' | 'refunds' | 'transactions' | 'wristbands' | 'vendors';
  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [eventId, setEventId] = useState('');
  const [events, setEvents] = useState<EventRow[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [stats, setStats] = useState<EventStats | null>(null);
  const [refunds, setRefunds] = useState<RefundRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [marking, setMarking] = useState<string | null>(null);

  const [showCreateEvent, setShowCreateEvent] = useState(false);
  const [newEventName, setNewEventName] = useState('');
  const [newEventPfand, setNewEventPfand] = useState('0.25');
  const [newEventMinTopup, setNewEventMinTopup] = useState('5.00');
  const [creatingEvent, setCreatingEvent] = useState(false);

  const [vendorName, setVendorName] = useState('');
  const [vendorEmail, setVendorEmail] = useState('');
  const [vendorPassword, setVendorPassword] = useState('');
  const [vendorEventId, setVendorEventId] = useState('');
  const [creatingVendor, setCreatingVendor] = useState(false);
  const [vendorError, setVendorError] = useState<string | null>(null);
  const [vendorSuccess, setVendorSuccess] = useState<string | null>(null);

  const [selectedVendorId, setSelectedVendorId] = useState<string | null>(null);
  const [showCreateVendor, setShowCreateVendor] = useState(false);
  const [vendorFilterEventId, setVendorFilterEventId] = useState('');
  const [vendorPage, setVendorPage] = useState(1);
  const [paginatedVendors, setPaginatedVendors] = useState<{ rows: VendorRow[]; total: number; page: number; pageSize: number } | null>(null);
  const [vendorsLoading, setVendorsLoading] = useState(false);

  const headers = { Authorization: `Bearer ${token}` };

  const loadEvents = useCallback(async () => {
    if (!token) return;
    setEventsLoading(true);
    try {
      const data = await fetchAllEvents(token);
      setEvents(data);
    } catch { /* ignore */ }
    setEventsLoading(false);
  }, [token]);

  const fetchPaginatedVendors = useCallback(async () => {
    if (!token) return;
    setVendorsLoading(true);
    try {
      const result = await fetchVendors(token, {
        page: vendorPage,
        pageSize: 50,
        eventId: vendorFilterEventId || undefined,
      });
      setPaginatedVendors(result);
    } catch { /* ignore */ }
    setVendorsLoading(false);
  }, [token, vendorPage, vendorFilterEventId]);

  useEffect(() => {
    if (tab === 'dashboard' || tab === 'vendors') {
      loadEvents();
    }
  }, [tab, loadEvents]);

  useEffect(() => {
    if (tab === 'vendors' && !selectedVendorId) {
      fetchPaginatedVendors();
    }
  }, [tab, selectedVendorId, fetchPaginatedVendors]);

  const fetchStats = useCallback(async () => {
    if (!eventId) return;
    setLoading(true);
    setError(null);
    try {
      const { data } = await axios.get(`${API_BASE}/events/${eventId}/stats`, { headers });
      setStats(data);
    } catch (err: any) {
      setError(err?.response?.data?.error || err.message);
    } finally {
      setLoading(false);
    }
  }, [eventId, headers]);

  const fetchRefunds = useCallback(async () => {
    if (!eventId) return;
    setLoading(true);
    setError(null);
    try {
      const { data } = await axios.get(`${API_BASE}/events/${eventId}/refunds`, { headers });
      setRefunds(data);
    } catch (err: any) {
      setError(err?.response?.data?.error || err.message);
    } finally {
      setLoading(false);
    }
  }, [eventId, headers]);

  useEffect(() => {
    if (!eventId) return;
    if (tab === 'stats') fetchStats();
    else if (tab === 'refunds') fetchRefunds();
  }, [tab, eventId, fetchStats, fetchRefunds]);

  const handleManageEvent = (id: string) => {
    setEventId(id);
    setTab('stats');
    setError(null);
  };

  const handleBackToDashboard = () => {
    setEventId('');
    setTab('dashboard');
    setStats(null);
    setRefunds([]);
    setError(null);
  };

  const handleCreateEvent = async () => {
    if (!token) return;
    setCreatingEvent(true);
    setError(null);
    try {
      await createEvent(token, {
        name: newEventName,
        pfandValuePerItem: parseFloat(newEventPfand),
        minTopupAmount: parseFloat(newEventMinTopup),
      });
      setShowCreateEvent(false);
      setNewEventName('');
      setNewEventPfand('0.25');
      setNewEventMinTopup('5.00');
      await loadEvents();
    } catch (err: any) {
      setError(err?.response?.data?.error || err.message);
    } finally {
      setCreatingEvent(false);
    }
  };

  const handleCreateVendor = async () => {
    if (!token) return;
    setCreatingVendor(true);
    setVendorError(null);
    setVendorSuccess(null);
    try {
      await createUser(token, {
        name: vendorName,
        email: vendorEmail,
        password: vendorPassword,
        role: 'VENDOR',
        eventId: vendorEventId || undefined,
      });
      setVendorName('');
      setVendorEmail('');
      setVendorPassword('');
      setVendorEventId('');
      setVendorSuccess(`Vendor "${vendorName}" created successfully`);
      setShowCreateVendor(false);
      await fetchPaginatedVendors();
    } catch (err: any) {
      setVendorError(err?.response?.data?.error || err.message);
    } finally {
      setCreatingVendor(false);
    }
  };

  const handleMarkRefunded = async (uuid: string) => {
    setMarking(uuid);
    setError(null);
    try {
      await markRefunded(uuid, token!);
      fetchRefunds();
      fetchStats();
    } catch (err: any) {
      setError(err?.response?.data?.error || err.message);
    } finally {
      setMarking(null);
    }
  };

  const downloadSepaCsv = () => {
    if (!eventId) return;
    fetch(`${API_BASE}/events/${eventId}/refunds/export`, { headers })
      .then(res => res.blob())
      .then(blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `sepa-payouts-event-${eventId}.csv`;
        a.click();
        URL.revokeObjectURL(url);
      });
  };

  return (
    <div className="staff-terminal">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1>Admin Panel</h1>
        <button className="staff-btn staff-btn-danger" style={{ fontSize: '0.75rem', padding: '0.375rem 0.75rem' }} onClick={purgeSession}>
          Reset Session / Purge Cache
        </button>
      </div>
      <p style={{ color: 'var(--staff-text-secondary)', marginBottom: '1.5rem' }}>Logged in as {user?.name} ({user?.role})</p>

      {!eventId && (
        <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.5rem' }}>
          <button className={`staff-btn ${tab === 'dashboard' ? 'staff-btn-primary' : 'staff-btn-secondary'}`} style={{ flex: 1 }} onClick={() => setTab('dashboard')}>
            All Events
          </button>
          <button className={`staff-btn ${tab === 'vendors' ? 'staff-btn-primary' : 'staff-btn-secondary'}`} style={{ flex: 1 }} onClick={() => setTab('vendors')}>
            Vendors
          </button>
        </div>
      )}

      {eventId && (
        <>
          <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1rem' }}>
            <button className="staff-btn staff-btn-secondary" onClick={handleBackToDashboard}>
              &larr; All Events
            </button>
          </div>

          {(() => {
            const currentEvent = events.find(e => e.id === eventId);
            if (!currentEvent) return null;
            return (
              <div className="staff-card" style={{ marginBottom: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <span style={{ fontWeight: 700 }}>{currentEvent.name}</span>
                    <span className={`status-badge ${currentEvent.status === 'ACTIVE' ? 'active' : currentEvent.status === 'ENDED' ? 'ended' : 'draft'}`}>
                      {currentEvent.status}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <label style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Change status:</label>
                    <select
                      value={currentEvent.status}
                      onChange={async (e) => {
                        const newStatus = e.target.value as 'DRAFT' | 'ACTIVE' | 'ENDED';
                        if (newStatus === 'ENDED') {
                          if (!window.confirm(`Change "${currentEvent.name}" to ENDED? This will freeze all wristbands and prevent new topups, purchases and refund requests.`)) return;
                        }
                        try {
                          await updateEventStatus(token!, eventId, newStatus);
                          fetchStats();
                          loadEvents();
                        } catch (err: any) {
                          setError(err?.response?.data?.error || err.message);
                        }
                      }}
                      style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
                    >
                      <option value="DRAFT">DRAFT</option>
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="ENDED">ENDED</option>
                    </select>
                  </div>
                </div>
                <div style={{ marginTop: '0.75rem', display: 'flex', gap: '1.5rem', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.875rem', color: 'var(--text-secondary)' }}>Features:</span>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', fontSize: '0.875rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={currentEvent.featuresPaymentsEnabled}
                      onChange={async (e) => {
                        const checked = e.target.checked;
                        try {
                          await updateEventFeatures(token!, eventId, { featuresPaymentsEnabled: checked });
                          loadEvents();
                        } catch (err: any) {
                          setError(err?.response?.data?.error || err.message);
                        }
                      }}
                    />
                    Payments / Vendor Debit
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', fontSize: '0.875rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={currentEvent.featuresTopUpEnabled}
                      onChange={async (e) => {
                        const checked = e.target.checked;
                        try {
                          await updateEventFeatures(token!, eventId, { featuresTopUpEnabled: checked });
                          loadEvents();
                        } catch (err: any) {
                          setError(err?.response?.data?.error || err.message);
                        }
                      }}
                    />
                    Customer Top-Up
                  </label>
                </div>
              </div>
            );
          })()}
        </>
      )}

      {tab === 'dashboard' && !eventId && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Events ({events.length})</h2>
            <button className="staff-btn staff-btn-primary" onClick={() => { setShowCreateEvent(true); setError(null); }}>
              + New Event
            </button>
          </div>

          {showCreateEvent && (
            <div className="staff-card" style={{ marginBottom: '1rem' }}>
              <h3 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '0.75rem' }}>Create New Event</h3>
              <label style={{ display: 'block', color: 'var(--text-secondary)', fontSize: '0.875rem', marginBottom: '0.375rem' }}>Event Name</label>
              <input value={newEventName} onChange={e => setNewEventName(e.target.value)} placeholder="Summer Festival" style={{ width: '100%', marginBottom: '0.75rem' }} />
              <label style={{ display: 'block', color: 'var(--text-secondary)', fontSize: '0.875rem', marginBottom: '0.375rem' }}>Pfand Value Per Item (&euro;)</label>
              <input type="number" step="0.01" min="0.01" value={newEventPfand} onChange={e => setNewEventPfand(e.target.value)} style={{ width: '100%', marginBottom: '0.75rem' }} />
              <label style={{ display: 'block', color: 'var(--text-secondary)', fontSize: '0.875rem', marginBottom: '0.375rem' }}>Min Topup Amount (&euro;)</label>
              <input type="number" step="0.01" min="0.01" value={newEventMinTopup} onChange={e => setNewEventMinTopup(e.target.value)} style={{ width: '100%', marginBottom: '1rem' }} />
              <div style={{ display: 'flex', gap: '0.75rem' }}>
                <button className="staff-btn staff-btn-primary" disabled={creatingEvent || !newEventName.trim()} onClick={handleCreateEvent}>
                  {creatingEvent ? 'Creating...' : 'Create'}
                </button>
                <button className="staff-btn staff-btn-secondary" onClick={() => { setShowCreateEvent(false); setError(null); }}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="staff-card" style={{ borderColor: 'var(--staff-error)', marginBottom: '1rem' }}>
              <p style={{ color: 'var(--staff-error)' }}>{error}</p>
            </div>
          )}

          {eventsLoading && <p style={{ color: 'var(--text-secondary)' }}>Loading events...</p>}

          {!eventsLoading && events.length === 0 && (
            <div className="staff-card">
              <p style={{ color: 'var(--text-secondary)', textAlign: 'center' }}>No events found. Create one to get started.</p>
            </div>
          )}

          {!eventsLoading && events.length > 0 && (
            <div className="staff-card" style={{ padding: 0, overflow: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-secondary)' }}>
                    <th style={{ padding: '0.75rem', textAlign: 'left', fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Event Name</th>
                    <th style={{ padding: '0.75rem', textAlign: 'left', fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Status</th>
                    <th style={{ padding: '0.75rem', textAlign: 'right', fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Wristbands</th>
                    <th style={{ padding: '0.75rem', textAlign: 'right', fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Pfand/Item</th>
                    <th style={{ padding: '0.75rem', textAlign: 'right', fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Min Topup</th>
                    <th style={{ padding: '0.75rem', textAlign: 'center', fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((evt) => (
                    <tr key={evt.id} style={{ borderTop: '1px solid var(--border-color)' }}>
                      <td style={{ padding: '0.75rem', fontWeight: 600 }}>{evt.name}</td>
                      <td style={{ padding: '0.75rem' }}>
                        <span className={`status-badge ${evt.status === 'ACTIVE' ? 'active' : evt.status === 'ENDED' ? 'ended' : 'draft'}`}>
                          {evt.status}
                        </span>
                      </td>
                      <td style={{ padding: '0.75rem', textAlign: 'right', fontFamily: 'monospace' }}>{evt.totalWristbands}</td>
                      <td style={{ padding: '0.75rem', textAlign: 'right', fontFamily: 'monospace' }}>&euro;{Number(evt.pfandValuePerItem).toFixed(2)}</td>
                      <td style={{ padding: '0.75rem', textAlign: 'right', fontFamily: 'monospace' }}>&euro;{Number(evt.minTopupAmount).toFixed(2)}</td>
                      <td style={{ padding: '0.75rem', textAlign: 'center' }}>
                        <button className="staff-btn staff-btn-primary" style={{ fontSize: '0.75rem', padding: '0.375rem 0.75rem' }} onClick={() => handleManageEvent(evt.id)}>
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
      )}

      {tab === 'vendors' && !eventId && !selectedVendorId && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0 }}>Vendors ({paginatedVendors?.total ?? '...'})</h2>
            <button className="staff-btn staff-btn-primary" onClick={() => { setShowCreateVendor(true); setVendorError(null); setVendorSuccess(null); }}>
              + New Vendor
            </button>
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div style={{ flex: 1, minWidth: 200 }}>
              <label style={{ display: 'block', color: 'var(--text-secondary)', fontSize: '0.75rem', marginBottom: '0.25rem' }}>Filter by Event</label>
              <select
                value={vendorFilterEventId}
                onChange={e => { setVendorFilterEventId(e.target.value); setVendorPage(1); }}
                style={{ width: '100%' }}
              >
                <option value="">All events</option>
                {events.map((evt) => (
                  <option key={evt.id} value={evt.id}>{evt.name}</option>
                ))}
              </select>
            </div>
          </div>

          {showCreateVendor && vendorSuccess && (
            <div className="staff-card" style={{ borderColor: 'var(--success)', marginBottom: '1rem' }}>
              <p style={{ color: 'var(--success)' }}>{vendorSuccess}</p>
            </div>
          )}

          {showCreateVendor && vendorError && (
            <div className="staff-card" style={{ borderColor: 'var(--staff-error)', marginBottom: '1rem' }}>
              <p style={{ color: 'var(--staff-error)' }}>{vendorError}</p>
            </div>
          )}

          {showCreateVendor && (
            <div className="staff-card" style={{ marginBottom: '1rem' }}>
              <h3 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '0.75rem' }}>Create Vendor</h3>
              <label style={{ display: 'block', color: 'var(--text-secondary)', fontSize: '0.875rem', marginBottom: '0.375rem' }}>Vendor Name</label>
              <input value={vendorName} onChange={e => setVendorName(e.target.value)} placeholder="Vendor name" style={{ width: '100%', marginBottom: '0.75rem' }} />
              <label style={{ display: 'block', color: 'var(--text-secondary)', fontSize: '0.875rem', marginBottom: '0.375rem' }}>Email</label>
              <input type="email" value={vendorEmail} onChange={e => setVendorEmail(e.target.value)} placeholder="vendor@example.com" style={{ width: '100%', marginBottom: '0.75rem' }} />
              <label style={{ display: 'block', color: 'var(--text-secondary)', fontSize: '0.875rem', marginBottom: '0.375rem' }}>Password</label>
              <input type="password" value={vendorPassword} onChange={e => setVendorPassword(e.target.value)} placeholder="Min 6 characters" style={{ width: '100%', marginBottom: '0.75rem' }} />
              <label style={{ display: 'block', color: 'var(--text-secondary)', fontSize: '0.875rem', marginBottom: '0.375rem' }}>Assigned Event (optional)</label>
              <select value={vendorEventId} onChange={e => setVendorEventId(e.target.value)} style={{ width: '100%', marginBottom: '1rem' }}>
                <option value="">No event</option>
                {events.map((evt) => (
                  <option key={evt.id} value={evt.id}>{evt.name}</option>
                ))}
              </select>
              <div style={{ display: 'flex', gap: '0.75rem' }}>
                <button className="staff-btn staff-btn-primary" disabled={creatingVendor || !vendorName.trim() || !vendorEmail.trim() || !vendorPassword.trim()} onClick={handleCreateVendor}>
                  {creatingVendor ? 'Creating...' : 'Create Vendor'}
                </button>
                <button className="staff-btn staff-btn-secondary" onClick={() => { setShowCreateVendor(false); setVendorError(null); setVendorSuccess(null); }}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          {vendorsLoading && <p style={{ color: 'var(--text-secondary)' }}>Loading vendors...</p>}

          {!vendorsLoading && paginatedVendors && paginatedVendors.rows.length === 0 && (
            <p style={{ color: 'var(--text-secondary)', textAlign: 'center', padding: '2rem' }}>No vendors found.</p>
          )}

          {!vendorsLoading && paginatedVendors && paginatedVendors.rows.length > 0 && (
            <div className="staff-card" style={{ marginBottom: '1.5rem', padding: 0, overflow: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-secondary)' }}>
                    <th style={{ padding: '0.75rem', textAlign: 'left', fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Name</th>
                    <th style={{ padding: '0.75rem', textAlign: 'left', fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Email</th>
                    <th style={{ padding: '0.75rem', textAlign: 'left', fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Status</th>
                    <th style={{ padding: '0.75rem', textAlign: 'left', fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Events</th>
                    <th style={{ padding: '0.75rem', textAlign: 'center', fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedVendors.rows.map((v) => (
                    <tr key={v.id} style={{ borderTop: '1px solid var(--border-color)' }}>
                      <td style={{ padding: '0.75rem', fontWeight: 600 }}>{v.name}</td>
                      <td style={{ padding: '0.75rem' }}>{v.email}</td>
                      <td style={{ padding: '0.75rem' }}>
                        <span className={`status-badge ${v.status === 'ACTIVE' ? 'active' : v.status === 'INACTIVE' ? 'ended' : 'draft'}`}>
                          {v.status}
                        </span>
                      </td>
                      <td style={{ padding: '0.75rem', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                        {v.events.length > 0 ? v.events.map(e => e.name).join(', ') : '—'}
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

          {paginatedVendors && paginatedVendors.total > paginatedVendors.pageSize && (
            <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem', marginBottom: '1.5rem' }}>
              <button className="staff-btn staff-btn-secondary" style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
                      disabled={vendorPage <= 1} onClick={() => setVendorPage(p => p - 1)}>
                &laquo; Prev
              </button>
              <span style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', alignSelf: 'center' }}>
                Page {paginatedVendors.page} of {Math.ceil(paginatedVendors.total / paginatedVendors.pageSize)} ({paginatedVendors.total} total)
              </span>
              <button className="staff-btn staff-btn-secondary" style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
                      disabled={vendorPage >= Math.ceil(paginatedVendors.total / paginatedVendors.pageSize)} onClick={() => setVendorPage(p => p + 1)}>
                Next &raquo;
              </button>
            </div>
          )}

        </>
      )}

      {tab === 'vendors' && selectedVendorId && (
        <VendorDetail
          vendorId={selectedVendorId}
          token={token!}
          onBack={() => {
            setSelectedVendorId(null);
            setVendorPage(1);
            fetchPaginatedVendors();
          }}
        />
      )}

      {eventId && (
        <>
          <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.5rem' }}>
            <button className={`staff-btn ${tab === 'stats' ? 'staff-btn-primary' : 'staff-btn-secondary'}`} style={{ flex: 1 }} onClick={() => setTab('stats')}>
              Statistics
            </button>
            <button className={`staff-btn ${tab === 'refunds' ? 'staff-btn-primary' : 'staff-btn-secondary'}`} style={{ flex: 1 }} onClick={() => setTab('refunds')}>
              Refund Requests
            </button>
            <button className={`staff-btn ${tab === 'transactions' ? 'staff-btn-primary' : 'staff-btn-secondary'}`} style={{ flex: 1 }} onClick={() => setTab('transactions')}>
              Transactions
            </button>
            <button className={`staff-btn ${tab === 'wristbands' ? 'staff-btn-primary' : 'staff-btn-secondary'}`} style={{ flex: 1 }} onClick={() => setTab('wristbands')}>
              Wristbands
            </button>
          </div>

          {error && (
            <div className="staff-card" style={{ borderColor: 'var(--staff-error)' }}>
              <p style={{ color: 'var(--staff-error)' }}>{error}</p>
            </div>
          )}

          {tab === 'stats' && stats && (
            <div className="staff-card">
              <h2 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: '1rem' }}>Event Statistics</h2>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div className="balance-card" style={{ gridColumn: 'span 2' }}>
                  <span className="label">Total Wristbands</span>
                  <span className="value" style={{ fontSize: '1.5rem' }}>{stats.totalWristbands}</span>
                </div>
                <div className="balance-card">
                  <span className="label">Active</span>
                  <span className="value" style={{ fontSize: '1.5rem' }}>{stats.active}</span>
                </div>
                <div className="balance-card">
                  <span className="label" style={{ color: 'var(--warning)' }}>Refund Requested</span>
                  <span className="value" style={{ fontSize: '1.5rem', color: 'var(--warning)' }}>{stats.refundRequested}</span>
                </div>
                <div className="balance-card cash">
                  <span className="label">Total Cash Balance</span>
                  <span className="value" style={{ fontSize: '1.5rem' }}>&euro;{Number(stats.totalCashBalance).toFixed(2)}</span>
                </div>
                <div className="balance-card pfand">
                  <span className="label">Total Pfand Balance</span>
                  <span className="value" style={{ fontSize: '1.5rem' }}>&euro;{Number(stats.totalPfandBalance).toFixed(2)}</span>
                </div>
              </div>
            </div>
          )}

          {tab === 'stats' && loading && <p style={{ color: 'var(--text-secondary)' }}>Loading...</p>}

          {tab === 'refunds' && (
            <div className="staff-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Refund Requests ({refunds.length})</h2>
                <button className="staff-btn staff-btn-primary" onClick={downloadSepaCsv}>
                  Export SEPA CSV
                </button>
              </div>

              {refunds.map((row) => (
                <div key={row.uuid} className="staff-card" style={{ padding: '1rem', marginBottom: '0.75rem' }}>
                  <div style={{ fontSize: '0.75rem', fontFamily: 'monospace', marginBottom: '0.5rem', wordBreak: 'break-all' }}>{row.uuid}</div>
                  <div><strong>Name:</strong> {row.refundName || '—'}</div>
                  <div><strong>IBAN:</strong> {row.refundIban || '—'}</div>
                  <div><strong>BIC:</strong> {row.refundBic || '—'}</div>
                  <div><strong>Pfand:</strong> &euro;{Number(row.pfandBalance).toFixed(2)}</div>
                  <div><strong>Cash:</strong> &euro;{Number(row.cashBalance).toFixed(2)}</div>
                  <button
                    className="staff-btn staff-btn-primary"
                    style={{ marginTop: '0.75rem', width: '100%' }}
                    disabled={marking === row.uuid}
                    onClick={() => handleMarkRefunded(row.uuid)}
                  >
                    {marking === row.uuid ? 'Processing...' : 'Mark Refunded'}
                  </button>
                </div>
              ))}
              {refunds.length === 0 && !loading && (
                <p style={{ color: 'var(--text-secondary)', textAlign: 'center' }}>No refund requests found.</p>
              )}
            </div>
          )}

          {tab === 'refunds' && loading && <p style={{ color: 'var(--text-secondary)' }}>Loading...</p>}

          {tab === 'transactions' && (
            <TransactionsTab eventId={eventId} token={token!} />
          )}

          {tab === 'wristbands' && (
            <WristbandsTab eventId={eventId} token={token!} onBalanceChanged={() => { fetchStats(); fetchRefunds(); }} />
          )}
        </>
      )}
    </div>
  );
}
