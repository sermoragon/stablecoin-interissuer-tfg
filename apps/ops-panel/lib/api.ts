import type {
  CreateSimulatedPaymentRequest,
  ObservabilityMetricsSummary,
  PaymentDetailResponse,
  RecentPaymentsResponse,
  SettlePaymentRequest,
  SettlementResponse,
  SimulatedPaymentResponse
} from '../types/ops';

const DEFAULT_API_BASE_URL = 'http://localhost:3000';

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? DEFAULT_API_BASE_URL;

interface ApiResult<T> {
  data: T | null;
  error: string | null;
}

function buildApiUrl(path: string) {
  if (path.startsWith('/api/')) {
    return path;
  }

  return `${API_BASE_URL}${path}`;
}

async function apiGet<T>(path: string): Promise<ApiResult<T>> {
  const url = buildApiUrl(path);

  try {
    const response = await fetch(url, {
      method: 'GET',
      cache: 'no-store'
    });

    if (!response.ok) {
      const errorBody = await response.text();

      return {
        data: null,
        error: `API returned ${response.status} ${response.statusText}${
          errorBody ? `: ${errorBody}` : ''
        }`
      };
    }

    const data = (await response.json()) as T;

    return {
      data,
      error: null
    };
  } catch (error) {
    return {
      data: null,
      error:
        error instanceof Error
          ? error.message
          : 'Unknown error while calling API'
    };
  }
}

async function apiPost<TRequest, TResponse>(
  path: string,
  body: TRequest,
  headers: Record<string, string> = {}
): Promise<ApiResult<TResponse>> {
  const url = buildApiUrl(path);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...headers
      },
      body: JSON.stringify(body),
      cache: 'no-store'
    });

    if (!response.ok) {
      const errorBody = await response.text();

      return {
        data: null,
        error: `API returned ${response.status} ${response.statusText}${
          errorBody ? `: ${errorBody}` : ''
        }`
      };
    }

    const data = (await response.json()) as TResponse;

    return {
      data,
      error: null
    };
  } catch (error) {
    return {
      data: null,
      error:
        error instanceof Error
          ? error.message
          : 'Unknown error while calling API'
    };
  }
}

export async function getRecentPayments(limit = 10) {
  return apiGet<RecentPaymentsResponse>(`/ops/payments/recent?limit=${limit}`);
}

export async function getPaymentDetail(paymentId: string) {
  return apiGet<PaymentDetailResponse>(
    `/ops/payments/${encodeURIComponent(paymentId)}`
  );
}

export async function getPaymentDetailByCorrelationId(correlationId: string) {
  return apiGet<PaymentDetailResponse>(
    `/api/payments/by-correlation/${encodeURIComponent(correlationId)}`
  );
}

export async function getObservabilityMetricsSummary() {
  return apiGet<ObservabilityMetricsSummary>(
    '/observability/metrics/summary'
  );
}

export async function simulatePayment(
  input: CreateSimulatedPaymentRequest,
  idempotencyKey: string
) {
  return apiPost<CreateSimulatedPaymentRequest, SimulatedPaymentResponse>(
    '/issuer-a/payments/simulate',
    input,
    {
      'Idempotency-Key': idempotencyKey,
      'X-Correlation-Id': input.correlationId
    }
  );
}

export async function settlePaymentWithXrpl(
  paymentId: string,
  input: SettlePaymentRequest
) {
  return apiPost<SettlePaymentRequest, SettlementResponse>(
    `/api/payments/${encodeURIComponent(paymentId)}/settle-xrpl`,
    input
  );
}

export function getPaymentDetailApiUrl(paymentId: string) {
  return buildApiUrl(`/ops/payments/${encodeURIComponent(paymentId)}`);
}

export function getObservabilityMetricsSummaryApiUrl() {
  return buildApiUrl('/observability/metrics/summary');
}

export function getPaymentDetailPanelPath(paymentId: string) {
  return `/payments/${encodeURIComponent(paymentId)}`;
}

export function formatDateTime(value: string) {
  return new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'short',
    timeStyle: 'medium'
  }).format(new Date(value));
}

export function formatDurationMs(value: number | null | undefined) {
  if (value === null || typeof value === 'undefined') {
    return '—';
  }

  if (!Number.isFinite(value)) {
    return '—';
  }

  if (value < 1000) {
    return `${Math.round(value)} ms`;
  }

  const seconds = value / 1000;

  if (seconds < 60) {
    return `${formatDecimal(seconds)} s`;
  }

  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.round(seconds % 60);

  return `${minutes} min ${remainingSeconds} s`;
}

function formatDecimal(value: number) {
  return new Intl.NumberFormat('es-ES', {
    maximumFractionDigits: 2
  }).format(value);
}