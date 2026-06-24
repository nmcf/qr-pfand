import { useState, useEffect, useCallback } from 'react';
import { fetchEventTransactions } from '../api/events';
import type { PaginatedTransactions } from '../api/events';

interface Props {
  eventId: string;
  token: string;
}

const PAGE_SIZES = [25, 50, 100, 200];

const typeLabels: Record<string, { label: string; cls: string }> = {
  TOPUP:         { label: 'Top-Up',         cls: 'badge-success' },
  PFAND_CREDIT:  { label: 'Pfand Credit',   cls: 'badge-info' },
  PFAND_DEBIT:   { label: 'Pfand Debit',    cls: 'badge-warning' },
  CASH_DEBIT:    { label: 'Cash Debit',     cls: 'badge-danger' },
  REFUND_PAYOUT: { label: 'Refund Payout',  cls: 'badge-neutral' },
};

function formatAmount(type: string, amount: number): { text: string; cls: string } {
  if (type === 'TOPUP' || type === 'PFAND_CREDIT') {
    return { text: `+€${amount.toFixed(2)}`, cls: 'amount-positive' };
  }
  if (type === 'PFAND_DEBIT' || type === 'CASH_DEBIT') {
    return { text: `−€${amount.toFixed(2)}`, cls: 'amount-negative' };
  }
  return { text: `€${amount.toFixed(2)}`, cls: '' };
}

export default function TransactionsTab({ eventId, token }: Props) {
  const [data, setData] = useState<PaginatedTransactions | null>(null);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [typeFilter, setTypeFilter] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const result = await fetchEventTransactions(token, eventId, {
        page,
        pageSize,
        type: typeFilter || undefined,
        search: debouncedSearch || undefined,
      });
      setData(result);
    } catch {
      /* ignore */
    }
    setLoading(false);
  }, [token, eventId, page, pageSize, typeFilter, debouncedSearch]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const totalPages = data ? Math.ceil(data.total / data.pageSize) : 0;

  return (
    <div className="staff-card">
      <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div style={{ flex: 1, minWidth: 150 }}>
          <label style={{ display: 'block', color: 'var(--text-secondary)', fontSize: '0.75rem', marginBottom: '0.25rem' }}>Filter by Type</label>
          <select value={typeFilter} onChange={e => { setTypeFilter(e.target.value); setPage(1); }} style={{ width: '100%' }}>
            <option value="">All</option>
            <option value="TOPUP">Top-Up</option>
            <option value="PFAND_CREDIT">Pfand Credit</option>
            <option value="PFAND_DEBIT">Pfand Debit</option>
            <option value="CASH_DEBIT">Cash Debit</option>
            <option value="REFUND_PAYOUT">Refund Payout</option>
          </select>
        </div>
        <div style={{ flex: 2, minWidth: 200 }}>
          <label style={{ display: 'block', color: 'var(--text-secondary)', fontSize: '0.75rem', marginBottom: '0.25rem' }}>
            Search (full UUID or payment ref)
          </label>
          <input
            type="text"
            value={searchTerm}
            onChange={e => { setSearchTerm(e.target.value); setPage(1); }}
            placeholder="Search by full UUID or payment reference…"
            style={{ width: '100%' }}
            title="UUID searches must use the complete 36-character format"
          />
        </div>
      </div>

      {loading && <p style={{ color: 'var(--text-secondary)' }}>Loading transactions…</p>}

      {!loading && data && data.rows.length === 0 && (
        <p style={{ color: 'var(--text-secondary)', textAlign: 'center', padding: '2rem' }}>
          No transactions found. Adjust filters or generate some activity.
        </p>
      )}

      {!loading && data && data.rows.length > 0 && (
        <>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8125rem' }}>
              <thead>
                <tr style={{ background: 'var(--bg-secondary)' }}>
                  <th style={{ padding: '0.5rem 0.75rem', textAlign: 'left', fontWeight: 600 }}>Timestamp</th>
                  <th style={{ padding: '0.5rem 0.75rem', textAlign: 'left', fontWeight: 600 }}>Wristband ID</th>
                  <th style={{ padding: '0.5rem 0.75rem', textAlign: 'left', fontWeight: 600 }}>Type</th>
                  <th style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontWeight: 600 }}>Amount</th>
                  <th style={{ padding: '0.5rem 0.75rem', textAlign: 'left', fontWeight: 600 }}>Operator</th>
                  <th style={{ padding: '0.5rem 0.75rem', textAlign: 'left', fontWeight: 600 }}>Reference</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => {
                  const badge = typeLabels[row.type] || { label: row.type, cls: '' };
                  const amount = formatAmount(row.type, Number(row.amount));
                  return (
                    <tr key={row.id} style={{ borderTop: '1px solid var(--border-color)' }}>
                      <td style={{ padding: '0.5rem 0.75rem', whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>
                        {new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(row.createdAt))}
                      </td>
                      <td style={{ padding: '0.5rem 0.75rem', fontFamily: 'monospace', fontSize: '0.75rem' }}>
                        <span
                          style={{ cursor: 'pointer', userSelect: 'all' }}
                          onClick={() => navigator.clipboard.writeText(row.wristbandUuid)}
                          title={row.wristbandUuid}
                        >
                          {row.wristbandUuid.slice(0, 8)}&hellip;
                        </span>
                      </td>
                      <td style={{ padding: '0.5rem 0.75rem' }}>
                        <span className={`status-badge ${badge.cls}`}>{badge.label}</span>
                      </td>
                      <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontFamily: 'monospace', fontWeight: 600, color: amount.cls ? `var(--${amount.cls === 'amount-positive' ? 'success' : 'error'})` : undefined }}>
                        {amount.text}
                      </td>
                      <td style={{ padding: '0.5rem 0.75rem', color: 'var(--text-secondary)', fontSize: '0.75rem' }}>
                        {row.operatorId ? `${row.operatorId.slice(0, 8)}…` : '—'}
                      </td>
                      <td style={{ padding: '0.5rem 0.75rem', fontFamily: 'monospace', fontSize: '0.75rem', color: 'var(--text-secondary)', wordBreak: 'break-all', maxWidth: 200 }}>
                        {row.paymentReference || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>Rows per page:</span>
              <select
                value={pageSize}
                onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }}
                style={{ fontSize: '0.8125rem', padding: '0.25rem' }}
              >
                {PAGE_SIZES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <button className="staff-btn staff-btn-secondary" style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
                      disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
                &laquo; Prev
              </button>
              <span style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                Page {data.page} of {totalPages || 1} ({data.total} total)
              </span>
              <button className="staff-btn staff-btn-secondary" style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
                      disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>
                Next &raquo;
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
