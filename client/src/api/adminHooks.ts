import { useMutation, useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { useAuth } from '../context/AuthContext';
import {
  fetchAllEvents,
  fetchEventStats,
  fetchEventRefunds,
  createEvent,
  createUser,
  updateEventStatus,
  updateEventFeatures,
  fetchEventTransactions,
  fetchEventWristbands,
  generateWristbands,
} from './events';
import {
  fetchVendors,
  fetchVendor,
  updateVendor,
  fetchVendorTransactions,
  type VendorDetail,
} from './vendors';
import { markRefunded } from './wristbands';

interface PageParams {
  page: number;
  pageSize: number;
  type?: string;
  search?: string;
}

// Centralised TanStack Query hooks for the admin panel. These replace the
// hand-rolled useState+useEffect+fetch code, giving proper loading/error state,
// automatic de-duping, stale-response protection, and cache invalidation on
// mutations (so views refresh without manual re-fetch plumbing).

const keys = {
  events: ['admin', 'events'] as const,
  eventStats: (eventId: string) => ['admin', 'event-stats', eventId] as const,
  eventRefunds: (eventId: string) => ['admin', 'event-refunds', eventId] as const,
  eventTransactions: (eventId: string, params: PageParams) =>
    ['admin', 'event-transactions', eventId, params] as const,
  eventWristbands: (eventId: string, params: PageParams) =>
    ['admin', 'event-wristbands', eventId, params] as const,
  vendors: (page: number, eventId: string) => ['admin', 'vendors', { page, eventId }] as const,
  vendor: (vendorId: string) => ['admin', 'vendor', vendorId] as const,
  vendorTransactions: (vendorId: string, params: PageParams) =>
    ['admin', 'vendor-transactions', vendorId, params] as const,
};

export function useEvents() {
  const { token } = useAuth();
  return useQuery({
    queryKey: keys.events,
    queryFn: () => fetchAllEvents(token!),
    enabled: !!token,
  });
}

export function useEventStats(eventId: string, enabled = true) {
  const { token } = useAuth();
  return useQuery({
    queryKey: keys.eventStats(eventId),
    queryFn: () => fetchEventStats(token!, eventId),
    enabled: !!token && !!eventId && enabled,
  });
}

export function useEventRefunds(eventId: string, enabled = true) {
  const { token } = useAuth();
  return useQuery({
    queryKey: keys.eventRefunds(eventId),
    queryFn: () => fetchEventRefunds(token!, eventId),
    enabled: !!token && !!eventId && enabled,
  });
}

export function useVendors(page: number, eventId: string, enabled = true) {
  const { token } = useAuth();
  return useQuery({
    queryKey: keys.vendors(page, eventId),
    queryFn: () => fetchVendors(token!, { page, pageSize: 50, eventId: eventId || undefined }),
    enabled: !!token && enabled,
  });
}

export function useCreateEvent() {
  const { token } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { name: string; pfandValuePerItem: number; minTopupAmount: number }) =>
      createEvent(token!, payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.events }),
  });
}

export function useCreateVendor() {
  const { token } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      name: string;
      email: string;
      password: string;
      role: string;
      eventId?: string;
    }) => createUser(token!, payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'vendors'] }),
  });
}

export function useUpdateEventStatus(eventId: string) {
  const { token } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (status: 'DRAFT' | 'ACTIVE' | 'ENDED') =>
      updateEventStatus(token!, eventId, status),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.events });
      qc.invalidateQueries({ queryKey: keys.eventStats(eventId) });
    },
  });
}

export function useUpdateEventFeatures(eventId: string) {
  const { token } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { featuresPaymentsEnabled?: boolean; featuresTopUpEnabled?: boolean }) =>
      updateEventFeatures(token!, eventId, payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.events }),
  });
}

export function useMarkRefunded(eventId: string) {
  const { token } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (uuid: string) => markRefunded(uuid, token!),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.eventRefunds(eventId) });
      qc.invalidateQueries({ queryKey: keys.eventStats(eventId) });
    },
  });
}

export function useEventTransactions(eventId: string, params: PageParams) {
  const { token } = useAuth();
  return useQuery({
    queryKey: keys.eventTransactions(eventId, params),
    queryFn: () =>
      fetchEventTransactions(token!, eventId, {
        page: params.page,
        pageSize: params.pageSize,
        type: params.type || undefined,
        search: params.search || undefined,
      }),
    enabled: !!token && !!eventId,
    placeholderData: keepPreviousData,
  });
}

export function useEventWristbands(eventId: string, params: PageParams) {
  const { token } = useAuth();
  return useQuery({
    queryKey: keys.eventWristbands(eventId, params),
    queryFn: () =>
      fetchEventWristbands(token!, eventId, {
        page: params.page,
        pageSize: params.pageSize,
        search: params.search || undefined,
      }),
    enabled: !!token && !!eventId,
    placeholderData: keepPreviousData,
  });
}

export function useGenerateWristbands(eventId: string) {
  const { token } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (count: number) => generateWristbands(token!, eventId, count),
    onSuccess: () => {
      // The wristband count changed, so refresh the list, the event stats, and
      // the events table (which shows totalWristbands).
      qc.invalidateQueries({ queryKey: ['admin', 'event-wristbands', eventId] });
      qc.invalidateQueries({ queryKey: keys.eventStats(eventId) });
      qc.invalidateQueries({ queryKey: keys.events });
    },
  });
}

export function useVendor(vendorId: string) {
  const { token } = useAuth();
  return useQuery({
    queryKey: keys.vendor(vendorId),
    queryFn: () => fetchVendor(token!, vendorId),
    enabled: !!token && !!vendorId,
  });
}

export function useUpdateVendor(vendorId: string) {
  const { token } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { status?: string; eventIds?: string[] }) =>
      updateVendor(token!, vendorId, payload),
    onSuccess: (updated: VendorDetail) => {
      qc.setQueryData(keys.vendor(vendorId), updated);
      qc.invalidateQueries({ queryKey: ['admin', 'vendors'] });
    },
  });
}

export function useVendorTransactions(vendorId: string, params: PageParams) {
  const { token } = useAuth();
  return useQuery({
    queryKey: keys.vendorTransactions(vendorId, params),
    queryFn: () =>
      fetchVendorTransactions(token!, vendorId, {
        page: params.page,
        pageSize: params.pageSize,
        search: params.search || undefined,
      }),
    enabled: !!token && !!vendorId,
    placeholderData: keepPreviousData,
  });
}

/** Returns a callback that marks an event's stats + refunds queries stale. */
export function useInvalidateEventData(eventId: string) {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: keys.eventStats(eventId) });
    qc.invalidateQueries({ queryKey: keys.eventRefunds(eventId) });
  };
}

/** Consistent error-message extraction for mutations/queries. */
export function apiErrorMessage(err: unknown): string {
  const e = err as { response?: { data?: { error?: string } }; message?: string };
  return e?.response?.data?.error || e?.message || 'Something went wrong';
}
