// Shared transaction presentation helpers, used by the event and vendor ledgers.

export const typeLabels: Record<string, { label: string; cls: string }> = {
  TOPUP: { label: 'Top-Up', cls: 'badge-success' },
  PFAND_CREDIT: { label: 'Pfand Credit', cls: 'badge-info' },
  PFAND_DEBIT: { label: 'Pfand Debit', cls: 'badge-warning' },
  CASH_DEBIT: { label: 'Cash Debit', cls: 'badge-danger' },
  REFUND_PAYOUT: { label: 'Refund Payout', cls: 'badge-neutral' },
};

export function formatAmount(type: string, amount: number): { text: string; cls: string } {
  if (type === 'TOPUP' || type === 'PFAND_CREDIT') {
    return { text: `+€${amount.toFixed(2)}`, cls: 'amount-positive' };
  }
  if (type === 'PFAND_DEBIT' || type === 'CASH_DEBIT') {
    return { text: `−€${amount.toFixed(2)}`, cls: 'amount-negative' };
  }
  return { text: `€${amount.toFixed(2)}`, cls: '' };
}
