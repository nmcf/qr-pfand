import axios from 'axios';

const API_BASE = '/api';

export interface EventRow {
  id: string;
  name: string;
  status: string;
  pfandValuePerItem: number;
  minTopupAmount: number;
  totalWristbands: number;
  featuresPaymentsEnabled: boolean;
  featuresTopUpEnabled: boolean;
}

export interface UserRow {
  id: string;
  email: string;
  name: string;
  role: string;
  eventId: string | null;
}

export async function fetchAllEvents(token: string): Promise<EventRow[]> {
  const { data } = await axios.get<EventRow[]>(`${API_BASE}/events`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return data;
}

export async function createEvent(token: string, payload: {
  name: string; pfandValuePerItem: number; minTopupAmount: number;
}) {
  const { data } = await axios.post(`${API_BASE}/events`, payload, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return data;
}

export async function fetchAllUsers(token: string): Promise<UserRow[]> {
  const { data } = await axios.get<UserRow[]>(`${API_BASE}/auth/users`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return data;
}

export async function createUser(token: string, payload: {
  email: string; password: string; name: string; role: string; eventId?: string;
}) {
  const { data } = await axios.post(`${API_BASE}/auth/users`, payload, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return data;
}

export async function updateEventStatus(token: string, eventId: string, status: 'DRAFT' | 'ACTIVE' | 'ENDED') {
  const { data } = await axios.patch(
    `${API_BASE}/events/${eventId}/status`,
    { status },
    { headers: { Authorization: `Bearer ${token}` } },
  );
  return data;
}

export async function updateEventFeatures(
  token: string,
  eventId: string,
  payload: { featuresPaymentsEnabled?: boolean; featuresTopUpEnabled?: boolean },
) {
  const { data } = await axios.patch(
    `${API_BASE}/events/${eventId}`,
    payload,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  return data;
}

export interface TransactionRow {
  id: string;
  wristbandUuid: string;
  type: 'PFAND_CREDIT' | 'CASH_DEBIT' | 'PFAND_DEBIT' | 'TOPUP' | 'REFUND_PAYOUT';
  amount: number;
  operatorId: string | null;
  paymentReference: string | null;
  createdAt: string;
}

export interface PaginatedTransactions {
  rows: TransactionRow[];
  total: number;
  page: number;
  pageSize: number;
}

export async function fetchEventTransactions(
  token: string,
  eventId: string,
  params: { page?: number; pageSize?: number; type?: string; search?: string },
): Promise<PaginatedTransactions> {
  const { data } = await axios.get<PaginatedTransactions>(
    `${API_BASE}/events/${eventId}/transactions`,
    { headers: { Authorization: `Bearer ${token}` }, params },
  );
  return data;
}

export interface WristbandRow {
  uuid: string;
  cashBalance: number;
  pfandBalance: number;
  status: 'ACTIVE' | 'REFUND_REQUESTED' | 'REFUND_PAID';
}

export interface PaginatedWristbands {
  rows: WristbandRow[];
  total: number;
  page: number;
  pageSize: number;
}

export async function fetchEventWristbands(
  token: string,
  eventId: string,
  params: { page?: number; pageSize?: number; search?: string },
): Promise<PaginatedWristbands> {
  const { data } = await axios.get<PaginatedWristbands>(
    `${API_BASE}/events/${eventId}/wristbands`,
    { headers: { Authorization: `Bearer ${token}` }, params },
  );
  return data;
}
