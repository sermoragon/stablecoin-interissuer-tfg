import { API_BASE_URL } from './api';
import type { PaymentTimings } from '../types/observability';

interface ApiResult<T> {
  data: T | null;
  error: string | null;
}

export function getPaymentTimingsApiUrl(paymentId: string) {
  return `${API_BASE_URL}/observability/payments/${encodeURIComponent(
    paymentId
  )}/timings`;
}

export async function getPaymentTimings(
  paymentId: string
): Promise<ApiResult<PaymentTimings>> {
  const url = getPaymentTimingsApiUrl(paymentId);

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

    const data = (await response.json()) as PaymentTimings;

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
          : 'Unknown error while calling observability API'
    };
  }
}