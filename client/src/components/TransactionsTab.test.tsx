import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithClient } from '../test/utils';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ token: 'test-token' }),
}));

vi.mock('../api/events', () => ({
  fetchEventTransactions: vi.fn(),
  fetchAllEvents: vi.fn(),
  fetchEventStats: vi.fn(),
  fetchEventRefunds: vi.fn(),
  fetchEventWristbands: vi.fn(),
  generateWristbands: vi.fn(),
  createEvent: vi.fn(),
  createUser: vi.fn(),
  updateEventStatus: vi.fn(),
  updateEventFeatures: vi.fn(),
}));

import { fetchEventTransactions } from '../api/events';
import TransactionsTab from './TransactionsTab';

const mockedFetch = fetchEventTransactions as unknown as ReturnType<typeof vi.fn>;

describe('TransactionsTab', () => {
  beforeEach(() => {
    mockedFetch.mockReset();
  });

  it('renders transaction rows returned by the query', async () => {
    mockedFetch.mockResolvedValue({
      rows: [
        {
          id: 'tx1',
          wristbandUuid: '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
          type: 'TOPUP',
          amount: 10,
          operatorId: null,
          paymentReference: 'pi_123',
          createdAt: new Date('2026-07-01T12:00:00Z').toISOString(),
        },
      ],
      total: 1,
      page: 1,
      pageSize: 50,
    });

    renderWithClient(<TransactionsTab eventId="e1" />);

    // Wait on a value unique to the row (the payment ref), so the assertion
    // resolves only once the query data has rendered.
    expect(await screen.findByText('pi_123')).toBeInTheDocument();
    expect(screen.getByText('+€10.00')).toBeInTheDocument();
  });

  it('shows the empty state when there are no transactions', async () => {
    mockedFetch.mockResolvedValue({ rows: [], total: 0, page: 1, pageSize: 50 });

    renderWithClient(<TransactionsTab eventId="e1" />);

    expect(await screen.findByText(/no transactions found/i)).toBeInTheDocument();
  });
});
