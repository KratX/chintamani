import { ApiClientError } from './auth-client.ts';
import type { ShippingZoneCode } from '../data/india-pin-directory.ts';
import type {
  AdminShippingOverviewDto,
  DispatchConfigDto,
  DispatchHolidayDto,
  HolidayScope,
  PinDirectoryRecord,
  ServiceabilityRequest,
  ServiceabilityResultDto,
  ShippingZoneRuleDto,
} from '../services/shipping-store.ts';

interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: { code?: string; message?: string; details?: Record<string, unknown> };
}

async function requestShippingApi<T>(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'CHINTAMANI-SPA',
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const payload = (await res.json().catch(() => ({}))) as ApiEnvelope<T>;
  if (!res.ok || !payload.ok || payload.data === undefined) {
    throw new ApiClientError(
      res.status,
      payload.error?.code ?? 'SHIPPING_API_ERROR',
      payload.error?.message ?? 'Shipping request failed.',
      payload.error?.details,
    );
  }
  return payload.data;
}

/** Formats YYYY-MM-DD (IST) into a warm readable Indian date like "Wed, 03 Dec" */
export function formatIstShortDate(dateIso: string | null | undefined): string {
  if (!dateIso || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return '—';
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  });
}

export const shippingApi = {
  lookupPin(pinCode: string) {
    return requestShippingApi<{ pin: PinDirectoryRecord }>(
      `/api/v1/shipping/pin/${encodeURIComponent(pinCode.trim())}`,
    );
  },

  checkServiceability(input: ServiceabilityRequest) {
    return requestShippingApi<ServiceabilityResultDto>('/api/v1/shipping/serviceability', {
      method: 'POST',
      body: input,
    });
  },

  getPublicHolidays() {
    return requestShippingApi<{
      dispatchConfig: DispatchConfigDto;
      holidays: DispatchHolidayDto[];
    }>('/api/v1/shipping/holidays');
  },

  // Owner Admin MFA endpoints
  getAdminOverview(token: string, pinQuery = '') {
    const qs = pinQuery.trim() ? `?q=${encodeURIComponent(pinQuery.trim())}` : '';
    return requestShippingApi<AdminShippingOverviewDto>(`/api/v1/admin/shipping/overview${qs}`, {
      token,
    });
  },

  upsertPinOverride(
    token: string,
    pinCode: string,
    payload: {
      officeName?: string;
      city: string;
      district?: string;
      stateName: string;
      stateCode: string;
      regionZone: ShippingZoneCode;
      serviceable: boolean;
      codAvailable: boolean;
      transitDaysMin: number;
      transitDaysMax: number;
    },
  ) {
    return requestShippingApi<{ pin: PinDirectoryRecord }>(
      `/api/v1/admin/shipping/pins/${encodeURIComponent(pinCode.trim())}`,
      {
        method: 'PUT',
        token,
        body: payload,
      },
    );
  },

  updateZone(
    token: string,
    zoneCode: ShippingZoneCode,
    patch: Partial<{
      label: string;
      flatFeeMinor: number;
      freeShippingThresholdMinor: number;
      codFeeMinor: number;
      codMinOrderMinor: number;
      codMaxOrderMinor: number;
      transitDaysMin: number;
      transitDaysMax: number;
      active: boolean;
    }>,
  ) {
    return requestShippingApi<{ zone: ShippingZoneRuleDto }>(
      `/api/v1/admin/shipping/zones/${encodeURIComponent(zoneCode)}`,
      {
        method: 'PATCH',
        token,
        body: patch,
      },
    );
  },

  updateDispatchConfig(
    token: string,
    patch: Partial<{
      originPinCode: string;
      originCity: string;
      originStateCode: string;
      cutoffHourIst: number;
      processingWorkingDays: number;
    }>,
  ) {
    return requestShippingApi<{ dispatchConfig: DispatchConfigDto }>(
      '/api/v1/admin/shipping/dispatch-config',
      {
        method: 'PATCH',
        token,
        body: patch,
      },
    );
  },

  addHoliday(
    token: string,
    payload: {
      dateIst: string;
      name: string;
      scope: HolidayScope;
    },
  ) {
    return requestShippingApi<{ holiday: DispatchHolidayDto }>('/api/v1/admin/shipping/holidays', {
      method: 'POST',
      token,
      body: payload,
    });
  },

  toggleHoliday(token: string, id: string, active: boolean) {
    return requestShippingApi<{ holiday: DispatchHolidayDto }>(
      `/api/v1/admin/shipping/holidays/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        token,
        body: { active },
      },
    );
  },

  deleteHoliday(token: string, id: string) {
    return requestShippingApi<{ deleted: DispatchHolidayDto }>(
      `/api/v1/admin/shipping/holidays/${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
        token,
      },
    );
  },
};
