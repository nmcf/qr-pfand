import { useState, useEffect } from 'react';
import { useEventWristbands, useGenerateWristbands, apiErrorMessage } from '../api/adminHooks';

const PAGE_SIZES = [25, 50, 100, 200];

const statusConfig: Record<string, { cls: string; label: string }> = {
  ACTIVE: { cls: 'active', label: 'Active' },
  REFUND_REQUESTED: { cls: 'draft', label: 'Refund Requested' },
  REFUND_PAID: { cls: 'ended', label: 'Refund Paid' },
};

interface Props {
  eventId: string;
  onBalanceChanged?: () => void;
}

export default function WristbandsTab({ eventId, onBalanceChanged }: Props) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [count, setCount] = useState(10);
  const [generatedUuids, setGeneratedUuids] = useState<string[]>([]);
  const [showGenerate, setShowGenerate] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchTerm), 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const { data, isLoading, error } = useEventWristbands(eventId, {
    page,
    pageSize,
    search: debouncedSearch,
  });
  const generate = useGenerateWristbands(eventId);

  const handleGenerate = () => {
    setGeneratedUuids([]);
    generate.mutate(count, {
      onSuccess: (result) => {
        setGeneratedUuids(result.uuids);
        onBalanceChanged?.();
      },
    });
  };

  const totalPages = data ? Math.ceil(data.total / data.pageSize) : 0;

  return (
    <div>
      <div className="staff-card" style={{ marginBottom: '1rem' }}>
        <div style={{ marginBottom: '1rem' }}>
          <label
            style={{
              display: 'block',
              color: 'var(--text-secondary)',
              fontSize: '0.75rem',
              marginBottom: '0.25rem',
            }}
          >
            Search by full UUID
          </label>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
            placeholder="Search by full UUID…"
            style={{ width: '100%' }}
            title="Only complete 36-character UUIDs produce results; partial strings return empty."
          />
        </div>

        {isLoading && <p style={{ color: 'var(--text-secondary)' }}>Loading wristbands…</p>}

        {error && <p style={{ color: 'var(--staff-error)' }}>{apiErrorMessage(error)}</p>}

        {!isLoading && data && data.rows.length === 0 && (
          <p style={{ color: 'var(--text-secondary)', textAlign: 'center', padding: '2rem' }}>
            {debouncedSearch
              ? 'No wristbands match this UUID.'
              : 'No wristbands generated for this event yet.'}
          </p>
        )}

        {!isLoading && data && data.rows.length > 0 && (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8125rem' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-secondary)' }}>
                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'left', fontWeight: 600 }}>
                      Wristband UUID
                    </th>
                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontWeight: 600 }}>
                      Cash Balance
                    </th>
                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontWeight: 600 }}>
                      Pfand Balance
                    </th>
                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'left', fontWeight: 600 }}>
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row, i) => {
                    const cfg = statusConfig[row.status] || { cls: '', label: row.status };
                    return (
                      <tr
                        key={row.uuid}
                        style={{
                          borderTop: '1px solid var(--border-color)',
                          background: i % 2 === 0 ? undefined : 'var(--bg-secondary)',
                        }}
                      >
                        <td
                          style={{
                            padding: '0.5rem 0.75rem',
                            fontFamily: 'monospace',
                            fontSize: '0.75rem',
                          }}
                        >
                          <span
                            style={{ cursor: 'pointer', userSelect: 'all' }}
                            onClick={() => navigator.clipboard.writeText(row.uuid).catch(() => {})}
                            title="Click to copy UUID"
                          >
                            {row.uuid}
                          </span>
                        </td>
                        <td
                          style={{
                            padding: '0.5rem 0.75rem',
                            textAlign: 'right',
                            fontFamily: 'monospace',
                          }}
                        >
                          &euro;{Number(row.cashBalance).toFixed(2)}
                        </td>
                        <td
                          style={{
                            padding: '0.5rem 0.75rem',
                            textAlign: 'right',
                            fontFamily: 'monospace',
                          }}
                        >
                          &euro;{Number(row.pfandBalance).toFixed(2)}
                        </td>
                        <td style={{ padding: '0.5rem 0.75rem' }}>
                          <span className={`status-badge ${cfg.cls}`}>{cfg.label}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginTop: '1rem',
                flexWrap: 'wrap',
                gap: '0.5rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                  Rows per page:
                </span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  style={{ fontSize: '0.8125rem', padding: '0.25rem' }}
                >
                  {PAGE_SIZES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <button
                  className="staff-btn staff-btn-secondary"
                  style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  &laquo; Prev
                </button>
                <span style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)' }}>
                  Page {data.page} of {totalPages || 1} ({data.total} total)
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
            </div>
          </>
        )}
      </div>

      <details
        open={showGenerate}
        onToggle={(e) => setShowGenerate(e.currentTarget.open)}
        className="staff-card"
        style={{ padding: '1rem' }}
      >
        <summary style={{ fontWeight: 600, cursor: 'pointer', fontSize: '1rem' }}>
          Generate Wristband Codes
        </summary>
        <div style={{ marginTop: '1rem' }}>
          <label
            style={{
              display: 'block',
              color: 'var(--text-secondary)',
              fontSize: '0.875rem',
              marginBottom: '0.375rem',
            }}
          >
            Number of codes to generate (max 5,000)
          </label>
          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
            <input
              type="number"
              min={1}
              max={5000}
              value={count}
              onChange={(e) => setCount(Math.min(5000, Math.max(1, parseInt(e.target.value) || 1)))}
              style={{ flex: 1 }}
            />
            <button
              className="staff-btn staff-btn-primary"
              disabled={generate.isPending}
              onClick={handleGenerate}
            >
              {generate.isPending ? 'Generating…' : 'Generate Wristband Codes'}
            </button>
          </div>

          {generate.error && (
            <p style={{ color: 'var(--staff-error)', marginTop: '0.75rem' }}>
              {apiErrorMessage(generate.error)}
            </p>
          )}

          {generatedUuids.length > 0 && (
            <div style={{ marginTop: '1.5rem' }}>
              <p style={{ color: 'var(--success)', fontWeight: 600, marginBottom: '0.75rem' }}>
                Generated {generatedUuids.length} code{generatedUuids.length !== 1 ? 's' : ''}
              </p>
              <div
                style={{
                  maxHeight: '300px',
                  overflowY: 'auto',
                  fontSize: '0.75rem',
                  fontFamily: 'monospace',
                }}
              >
                {generatedUuids.map((uuid) => (
                  <div
                    key={uuid}
                    style={{
                      padding: '0.375rem 0.5rem',
                      cursor: 'pointer',
                      borderRadius: '4px',
                      userSelect: 'all',
                    }}
                    onClick={() => navigator.clipboard.writeText(uuid).catch(() => {})}
                    title="Click to copy"
                  >
                    {uuid}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </details>
    </div>
  );
}
