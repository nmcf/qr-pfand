import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { renderWithClient } from '../../test/utils';

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ token: 'test-token' }),
}));

vi.mock('../../api/events', () => ({
  fetchAllEvents: vi.fn(),
  fetchEventStats: vi.fn(),
  fetchEventRefunds: vi.fn(),
  createEvent: vi.fn(),
  createUser: vi.fn(),
  updateEventStatus: vi.fn(),
  updateEventFeatures: vi.fn(),
}));

import { fetchAllEvents } from '../../api/events';
import EventsDashboard from './EventsDashboard';

const mockedFetch = fetchAllEvents as unknown as ReturnType<typeof vi.fn>;

const sampleEvent = {
  id: 'e1',
  name: 'Summer Fest',
  status: 'ACTIVE',
  pfandValuePerItem: 0.25,
  minTopupAmount: 5,
  totalWristbands: 42,
  featuresPaymentsEnabled: true,
  featuresTopUpEnabled: true,
};

describe('EventsDashboard', () => {
  beforeEach(() => {
    mockedFetch.mockReset();
  });

  it('renders events returned by the query', async () => {
    mockedFetch.mockResolvedValue([sampleEvent]);
    renderWithClient(<EventsDashboard onManageEvent={() => {}} />);

    expect(await screen.findByText('Summer Fest')).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();
  });

  it('shows the empty state when there are no events', async () => {
    mockedFetch.mockResolvedValue([]);
    renderWithClient(<EventsDashboard onManageEvent={() => {}} />);

    expect(await screen.findByText(/no events found/i)).toBeInTheDocument();
  });

  it('calls onManageEvent with the event id when Manage is clicked', async () => {
    const onManage = vi.fn();
    mockedFetch.mockResolvedValue([sampleEvent]);
    renderWithClient(<EventsDashboard onManageEvent={onManage} />);

    fireEvent.click(await screen.findByRole('button', { name: /manage/i }));
    expect(onManage).toHaveBeenCalledWith('e1');
  });
});
