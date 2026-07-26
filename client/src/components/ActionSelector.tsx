interface Props {
  wristbandUuid: string;
  pfandValue: number;
  paymentsEnabled: boolean;
  onSelectDebit: () => void;
  onSelectCredit: () => void;
  onCancel: () => void;
}

export default function ActionSelector({
  wristbandUuid,
  pfandValue,
  paymentsEnabled,
  onSelectDebit,
  onSelectCredit,
  onCancel,
}: Props) {
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.92)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 200,
        padding: '2rem',
      }}
    >
      <div
        style={{
          background: '#1a1a1a',
          border: '2px solid #2a2a2a',
          borderRadius: 16,
          padding: '2rem',
          maxWidth: 480,
          width: '100%',
          textAlign: 'center',
        }}
      >
        <p
          style={{
            fontSize: '0.875rem',
            color: '#a0a0a0',
            marginBottom: '0.25rem',
            wordBreak: 'break-all',
            fontFamily: 'monospace',
          }}
        >
          {wristbandUuid}
        </p>
        <p style={{ fontSize: '1rem', color: '#10b981', marginBottom: '1.5rem', fontWeight: 700 }}>
          Pfand Value: €{Number(pfandValue).toFixed(2)} / item
        </p>

        {paymentsEnabled && (
          <button
            className="staff-btn staff-btn-primary"
            style={{ width: '100%', marginBottom: '1rem', fontSize: '1.5rem', padding: '1.5rem' }}
            onClick={onSelectDebit}
          >
            🛒 Process Sale / Debit
          </button>
        )}

        <button
          className="staff-btn staff-btn-primary"
          style={{
            width: '100%',
            marginBottom: '1.5rem',
            fontSize: '1.5rem',
            padding: '1.5rem',
            background: '#3b82f6',
            color: '#fff',
          }}
          onClick={onSelectCredit}
        >
          🔄 Process Return / Pfand Credit
        </button>

        <button
          className="staff-btn staff-btn-secondary"
          style={{ width: '100%', fontSize: '1rem', padding: '0.75rem' }}
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
