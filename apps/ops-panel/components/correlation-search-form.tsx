'use client';

import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  getPaymentDetailByCorrelationId,
  getPaymentDetailPanelPath
} from '../lib/api';

export function CorrelationSearchForm() {
  const router = useRouter();

  const [correlationId, setCorrelationId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmedCorrelationId = correlationId.trim();

    if (!trimmedCorrelationId) {
      setError('Introduce un correlationId.');
      return;
    }

    setIsSearching(true);
    setError(null);

    const response = await getPaymentDetailByCorrelationId(trimmedCorrelationId);

    setIsSearching(false);

    if (response.error || !response.data) {
      setError(
        response.error ??
          `No se encontró ningún pago con correlationId ${trimmedCorrelationId}.`
      );
      return;
    }

    router.push(getPaymentDetailPanelPath(response.data.payment.id));
  }

  return (
    <section className="section search-section">
      <div className="section-header">
        <h2>Buscar pago por correlationId</h2>
        <p>
          Localiza cualquier pago por su identificador de correlación y abre su
          detalle operativo completo.
        </p>
      </div>

      <div className="section-body">
        <form className="correlation-search-form" onSubmit={handleSubmit}>
          <label className="correlation-search-field">
            Correlation ID
            <input
              value={correlationId}
              onChange={(event) => setCorrelationId(event.target.value)}
              placeholder="CORR-UI-202606..."
              disabled={isSearching}
            />
          </label>

          <button
            className="button button-primary"
            type="submit"
            disabled={isSearching}
          >
            {isSearching ? 'Buscando...' : 'Buscar'}
          </button>
        </form>

        {error ? (
          <div className="error-box compact search-error">
            {error}
          </div>
        ) : null}
      </div>
    </section>
  );
}