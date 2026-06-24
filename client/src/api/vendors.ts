import axios from 'axios';

const API_BASE = '/api';

export interface VendorEventRef {
  id: string;
  name: string;
}

export interface VendorRow {
  id: string;
  email: string;
  name: string;
  role: string;
  status: 'ACTIVE' | 'INACTIVE' | 'PENDING';
  eventId: string | null;
  events: VendorEventRef[];
}

export interface PaginatedVendors {
  rows: VendorRow[];
  total: number;
  page: number;
  pageSize: number;
}

export interface VendorDetail {
  id: string;
  email: string;
  name: string;
  role: string;
  status: 'ACTIVE' | 'INACTIVE' | 'PENDING';
  eventId: string | null;
  events: VendorEventRef[];
}

export interface VendorTransactionRow {
  id: string;
  wristbandUuid: string;
  type: string;
  amount: number;
  operatorId: string | null;
  paymentReference: string | null;
  createdAt: string;
  eventName: string;
  eventId: string;
}

export interface PaginatedVendorTransactions {
  rows: VendorTransactionRow[];
  total: number;
  page: number;
  pageSize: number;
}

export async function fetchVendors(
  token: string,
  params: { page?: number; pageSize?: number; search?: string; eventId?: string },
): Promise<PaginatedVendors> {
  const { data } = await axios.get<PaginatedVendors>(
    `${API_BASE}/vendors`,
    { headers: { Authorization: `Bearer ${token}` }, params },
  );
  return data;
}

export async function fetchVendor(token: string, vendorId: string): Promise<VendorDetail> {
  const { data } = await axios.get<VendorDetail>(
    `${API_BASE}/vendors/${vendorId}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  return data;
}

export async function updateVendor(
  token: string,
  vendorId: string,
  payload: { status?: string; eventIds?: string[] },
): Promise<VendorDetail> {
  const { data } = await axios.patch<VendorDetail>(
    `${API_BASE}/vendors/${vendorId}`,
    payload,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  return data;
}

export async function fetchVendorTransactions(
  token: string,
  vendorId: string,
  params: { page?: number; pageSize?: number; search?: string },
): Promise<PaginatedVendorTransactions> {
  const { data } = await axios.get<PaginatedVendorTransactions>(
    `${API_BASE}/vendors/${vendorId}/transactions`,
    { headers: { Authorization: `Bearer ${token}` }, params },
  );
  return data;
}
