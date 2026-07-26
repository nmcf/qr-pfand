import axios from 'axios';
import { getDeviceId } from '../lib/device';

const API_BASE = '/api';

export interface WristbandData {
  uuid: string;
  pfandBalance: number;
  cashBalance: number;
  status: string;
  eventName: string;
  eventStatus: string;
  pfandValuePerItem: number;
  featuresPaymentsEnabled: boolean;
  featuresTopUpEnabled: boolean;
  recentTransactions: Array<{
    id: string;
    type: string;
    amount: number;
    createdAt: string;
  }>;
}

export async function fetchWristband(uuid: string): Promise<WristbandData> {
  const { data } = await axios.get<WristbandData>(`${API_BASE}/codes/${uuid}`);
  return data;
}

export async function createTopupIntent(
  uuid: string,
  amount: number,
  email: string
): Promise<{ url: string }> {
  const { data } = await axios.post<{ url: string }>(`${API_BASE}/codes/${uuid}/topup/intent`, {
    amount,
    email,
  });
  return data;
}

export async function creditWristband(
  uuid: string,
  itemCount: number,
  itemType: 'CUP' | 'CAN',
  token: string
) {
  const { data } = await axios.post(
    `${API_BASE}/codes/${uuid}/credit`,
    { itemCount, itemType, deviceId: getDeviceId() },
    { headers: { Authorization: `Bearer ${token}` } }
  );
  return data;
}

export async function debitWristband(uuid: string, amount: number, token: string) {
  const { data } = await axios.post(
    `${API_BASE}/codes/${uuid}/debit`,
    { amount, deviceId: getDeviceId() },
    { headers: { Authorization: `Bearer ${token}` } }
  );
  return data;
}

export async function requestRefund(
  uuid: string,
  fullName: string,
  iban: string,
  bic: string,
  email: string
) {
  const { data } = await axios.post(`${API_BASE}/codes/${uuid}/refund-request`, {
    fullName,
    iban,
    bic,
    email,
  });
  return data;
}

export async function markRefunded(uuid: string, token: string) {
  const { data } = await axios.post(
    `${API_BASE}/codes/${uuid}/mark-refunded`,
    {},
    { headers: { Authorization: `Bearer ${token}` } }
  );
  return data;
}
